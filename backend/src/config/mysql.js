/**
 * Configuración de MySQL / TiDB Cloud con Pool de Conexiones
 * SIGEPOR
 */

const mysql = require('mysql2/promise');
const { db } = require('./env');

const isRemoteDB = Boolean(db.host && db.host !== 'localhost' && db.host !== '127.0.0.1');

const pool = mysql.createPool({
  host: db.host,
  port: parseInt(db.port, 10) || (isRemoteDB ? 4000 : 3306),
  user: db.user,
  password: db.password,
  database: db.database,
  waitForConnections: true,
  connectionLimit: isRemoteDB ? 3 : 10,
  queueLimit: 0,
  connectTimeout: 15000,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  ssl: isRemoteDB ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined
});

/**
 * Obtener lista de columnas existentes en una tabla (solo lectura)
 */
async function getTableColumns(executor, table) {
  const [rows] = await executor.execute(
    `SELECT COLUMN_NAME, COLUMN_KEY
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
    [db.database, table]
  );
  return rows || [];
}

/**
 * Detectar dinámicamente la columna de llave primaria real de una tabla
 * (soporta tanto 'id_<tabla>' como 'id').
 */
async function getPrimaryKeyColumn(executor, table, preferredCandidates = []) {
  try {
    const cols = await getTableColumns(executor, table);
    if (cols.length === 0) return null;

    const colNames = cols.map((c) => c.COLUMN_NAME);

    for (const candidate of preferredCandidates) {
      if (colNames.includes(candidate)) {
        return candidate;
      }
    }

    const priCol = cols.find((c) => c.COLUMN_KEY === 'PRI');
    if (priCol) return priCol.COLUMN_NAME;

    if (colNames.includes('id')) return 'id';
    return colNames[0] || null;
  } catch (err) {
    console.warn(`⚠️ No se pudo detectar la llave primaria de '${table}':`, err.message);
    return null;
  }
}

let cachedSchemaKeys = null;

/**
 * Obtiene y cachea los nombres reales de llaves primarias de las tablas principales
 * (soporta tanto 'id' como 'id_*' según el esquema existente en TiDB Cloud / MySQL local).
 */
async function getSchemaKeys() {
  if (cachedSchemaKeys) return cachedSchemaKeys;

  const [usuarios, veterinarios, porcinos, corrales, roles] = await Promise.all([
    getPrimaryKeyColumn(pool, 'usuarios', ['id_usuario', 'id']),
    getPrimaryKeyColumn(pool, 'veterinarios', ['id_veterinario', 'id']),
    getPrimaryKeyColumn(pool, 'porcinos', ['id_porcino', 'id']),
    getPrimaryKeyColumn(pool, 'corrales', ['id_corral', 'id']),
    getPrimaryKeyColumn(pool, 'roles', ['id_rol', 'id'])
  ]);

  const resolved = {
    usuarios: usuarios || 'id_usuario',
    veterinarios: veterinarios || 'id_veterinario',
    porcinos: porcinos || 'id_porcino',
    corrales: corrales || 'id_corral',
    roles: roles || 'id_rol'
  };

  if (usuarios && veterinarios && porcinos && corrales && roles) {
    cachedSchemaKeys = resolved;
  }

  return resolved;
}

/**
 * Validar conexión viva a MySQL / TiDB Cloud sin ejecutar migraciones DDL.
 */
async function connectMySQL() {
  const [rows] = await pool.execute('SELECT 1 AS ok');

  if (!rows || rows.length === 0 || rows[0].ok !== 1) {
    throw new Error('MySQL health check failed');
  }

  console.log('✓ MySQL connected successfully');
  return true;
}

module.exports = {
  pool,
  connectMySQL,
  getPrimaryKeyColumn,
  getSchemaKeys,
  getTableColumns
};
