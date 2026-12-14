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
 * Verifica si una columna existe en una tabla y la agrega de forma segura si falta.
 * Idempotente y compatible con MySQL 8.0 / TiDB Cloud.
 */
async function ensureColumn(executor, tableName, columnName, columnDefinition, preloadedColumns = null) {
  let colNames = preloadedColumns;

  if (!colNames) {
    const cols = await getTableColumns(executor, tableName);
    if (cols.length === 0) {
      // Verificar si la tabla existe (getTableColumns vacío podría significar que la tabla no existe)
      const [tables] = await executor.execute(
        `SELECT TABLE_NAME
         FROM INFORMATION_SCHEMA.TABLES
         WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
         LIMIT 1`,
        [db.database, tableName]
      );
      if (!tables || tables.length === 0) {
        return false;
      }
    }
    colNames = new Set(cols.map((c) => String(c.COLUMN_NAME).toLowerCase()));
  }

  if (colNames.has(String(columnName).toLowerCase())) {
    return false;
  }

  try {
    await executor.execute(
      `ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${columnDefinition}`
    );
    colNames.add(String(columnName).toLowerCase());
    console.log(`[Auto-Migration] ✓ Columna '${tableName}.${columnName}' agregada automáticamente.`);
    return true;
  } catch (err) {
    if (err && (err.code === 'ER_DUP_FIELDNAME' || err.errno === 1060)) {
      colNames.add(String(columnName).toLowerCase());
      return false;
    }
    throw err;
  }
}

const MULTITENANT_DDL = [
  `CREATE TABLE IF NOT EXISTS \`granjas\` (
    \`id\` INT NOT NULL AUTO_INCREMENT,
    \`nombre\` VARCHAR(150) NOT NULL,
    \`nit\` VARCHAR(50) DEFAULT NULL,
    \`ciudad\` VARCHAR(100) DEFAULT NULL,
    \`telefono\` VARCHAR(30) DEFAULT NULL,
    \`email_contacto\` VARCHAR(150) DEFAULT NULL,
    \`propietario_nombre\` VARCHAR(150) DEFAULT NULL,
    \`activa\` TINYINT(1) NOT NULL DEFAULT 1,
    \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS \`planes\` (
    \`id\` INT NOT NULL AUTO_INCREMENT,
    \`codigo\` VARCHAR(30) NOT NULL,
    \`nombre\` VARCHAR(100) NOT NULL,
    \`duracion_dias\` INT DEFAULT NULL,
    \`duracion_meses\` INT DEFAULT NULL,
    \`precio\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    \`activo\` TINYINT(1) NOT NULL DEFAULT 1,
    \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`uk_planes_codigo\` (\`codigo\`)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS \`suscripciones\` (
    \`id\` INT NOT NULL AUTO_INCREMENT,
    \`granja_id\` INT NOT NULL,
    \`plan_id\` INT NOT NULL,
    \`estado\` ENUM('demo', 'activa', 'vencida', 'suspendida') NOT NULL DEFAULT 'demo',
    \`fecha_inicio\` DATE NOT NULL,
    \`fecha_fin\` DATE DEFAULT NULL,
    \`notas\` TEXT DEFAULT NULL,
    \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`uk_suscripciones_granja\` (\`granja_id\`),
    KEY \`idx_suscripciones_estado_fin\` (\`estado\`, \`fecha_fin\`),
    CONSTRAINT \`fk_susc_granja\` FOREIGN KEY (\`granja_id\`) REFERENCES \`granjas\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT \`fk_susc_plan\` FOREIGN KEY (\`plan_id\`) REFERENCES \`planes\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS \`pagos_suscripcion\` (
    \`id\` INT NOT NULL AUTO_INCREMENT,
    \`granja_id\` INT NOT NULL,
    \`suscripcion_id\` INT DEFAULT NULL,
    \`plan_id\` INT NOT NULL,
    \`monto\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    \`metodo_pago\` VARCHAR(50) NOT NULL DEFAULT 'Transferencia',
    \`referencia\` VARCHAR(120) DEFAULT NULL,
    \`fecha_pago\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    \`periodo_inicio\` DATE NOT NULL,
    \`periodo_fin\` DATE DEFAULT NULL,
    \`registrado_por\` INT DEFAULT NULL,
    \`notas\` VARCHAR(255) DEFAULT NULL,
    PRIMARY KEY (\`id\`),
    KEY \`idx_pagos_granja\` (\`granja_id\`, \`fecha_pago\`),
    CONSTRAINT \`fk_pagos_granja\` FOREIGN KEY (\`granja_id\`) REFERENCES \`granjas\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT \`fk_pagos_susc\` FOREIGN KEY (\`suscripcion_id\`) REFERENCES \`suscripciones\` (\`id\`) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT \`fk_pagos_plan\` FOREIGN KEY (\`plan_id\`) REFERENCES \`planes\` (\`id\`) ON DELETE RESTRICT ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS \`suscripcion_avisos\` (
    \`id\` INT NOT NULL AUTO_INCREMENT,
    \`granja_id\` INT NOT NULL,
    \`suscripcion_id\` INT NOT NULL,
    \`dias_aviso\` INT NOT NULL,
    \`fecha_objetivo\` DATE NOT NULL,
    \`email_destino\` VARCHAR(150) NOT NULL,
    \`simulado\` TINYINT(1) NOT NULL DEFAULT 0,
    \`enviado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (\`id\`),
    UNIQUE KEY \`uk_aviso_unico\` (\`suscripcion_id\`, \`dias_aviso\`, \`fecha_objetivo\`),
    KEY \`idx_avisos_granja\` (\`granja_id\`),
    CONSTRAINT \`fk_avisos_granja\` FOREIGN KEY (\`granja_id\`) REFERENCES \`granjas\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT \`fk_avisos_susc\` FOREIGN KEY (\`suscripcion_id\`) REFERENCES \`suscripciones\` (\`id\`) ON DELETE CASCADE ON UPDATE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
];

const MULTITENANT_COLUMNS = {
  granjas: [
    ['nombre', "VARCHAR(150) NOT NULL DEFAULT ''"],
    ['nit', 'VARCHAR(50) DEFAULT NULL'],
    ['ciudad', 'VARCHAR(100) DEFAULT NULL'],
    ['telefono', 'VARCHAR(30) DEFAULT NULL'],
    ['email_contacto', 'VARCHAR(150) DEFAULT NULL'],
    ['propietario_nombre', 'VARCHAR(150) DEFAULT NULL'],
    ['activa', 'TINYINT(1) NOT NULL DEFAULT 1'],
    ['created_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP']
  ],
  planes: [
    ['codigo', "VARCHAR(30) NOT NULL DEFAULT ''"],
    ['nombre', "VARCHAR(100) NOT NULL DEFAULT ''"],
    ['duracion_dias', 'INT DEFAULT NULL'],
    ['duracion_meses', 'INT DEFAULT NULL'],
    ['precio', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00'],
    ['activo', 'TINYINT(1) NOT NULL DEFAULT 1'],
    ['created_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP']
  ],
  suscripciones: [
    ['granja_id', 'INT NOT NULL DEFAULT 1'],
    ['plan_id', 'INT NOT NULL DEFAULT 1'],
    ['estado', "ENUM('demo', 'activa', 'vencida', 'suspendida') NOT NULL DEFAULT 'demo'"],
    ['fecha_inicio', 'DATE DEFAULT NULL'],
    ['fecha_fin', 'DATE DEFAULT NULL'],
    ['notas', 'TEXT DEFAULT NULL'],
    ['updated_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
    ['created_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP']
  ],
  pagos_suscripcion: [
    ['granja_id', 'INT NOT NULL DEFAULT 1'],
    ['suscripcion_id', 'INT DEFAULT NULL'],
    ['plan_id', 'INT NOT NULL DEFAULT 1'],
    ['monto', 'DECIMAL(12,2) NOT NULL DEFAULT 0.00'],
    ['metodo_pago', "VARCHAR(50) NOT NULL DEFAULT 'Transferencia'"],
    ['referencia', 'VARCHAR(120) DEFAULT NULL'],
    ['fecha_pago', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP'],
    ['periodo_inicio', 'DATE DEFAULT NULL'],
    ['periodo_fin', 'DATE DEFAULT NULL'],
    ['registrado_por', 'INT DEFAULT NULL'],
    ['notas', 'VARCHAR(255) DEFAULT NULL']
  ],
  suscripcion_avisos: [
    ['granja_id', 'INT NOT NULL DEFAULT 1'],
    ['suscripcion_id', 'INT NOT NULL DEFAULT 1'],
    ['dias_aviso', 'INT NOT NULL DEFAULT 0'],
    ['fecha_objetivo', 'DATE DEFAULT NULL'],
    ['email_destino', "VARCHAR(150) NOT NULL DEFAULT ''"],
    ['simulado', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['enviado_en', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP']
  ]
};

const TENANT_OPERATIONAL_TABLES = [
  'usuarios',
  'porcinos',
  'corrales',
  'veterinarios',
  'vacunacion',
  'alimentacion',
  'eventos_reproductivos',
  'reproduccion',
  'enfermedades',
  'proveedores',
  'logs_actividad',
  'lotes',
  'lote_porcinos',
  'pesajes',
  'ciclos_reproductivos',
  'insumos',
  'movimientos_insumos',
  'desparasitacion'
];

let schemaReady = false;
let schemaSyncPromise = null;

/**
 * Sincroniza de forma segura e idempotente las tablas y columnas multi-tenant
 * en MySQL / TiDB Cloud (crea tablas nuevas y agrega columnas faltantes sin perder datos).
 * Usa una sola consulta a INFORMATION_SCHEMA y bloqueo por promesa para Vercel Serverless.
 */
async function ensureMultiTenantSchema(executor = pool) {
  if (schemaReady) return true;
  if (schemaSyncPromise) return schemaSyncPromise;

  schemaSyncPromise = (async () => {
    const [existingRows] = await executor.execute(
      `SELECT TABLE_NAME, COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ?`,
      [db.database]
    );

    const tableColsMap = new Map();
    for (const row of existingRows || []) {
      const tName = String(row.TABLE_NAME).toLowerCase();
      if (!tableColsMap.has(tName)) {
        tableColsMap.set(tName, new Set());
      }
      tableColsMap.get(tName).add(String(row.COLUMN_NAME).toLowerCase());
    }

    const coreTableNames = ['granjas', 'planes', 'suscripciones', 'pagos_suscripcion', 'suscripcion_avisos'];
    let createdAnyCoreTable = false;

    for (let i = 0; i < coreTableNames.length; i += 1) {
      const tableName = coreTableNames[i];
      if (!tableColsMap.has(tableName)) {
        await executor.execute(MULTITENANT_DDL[i]);
        createdAnyCoreTable = true;
      }
    }

    // Recargar mapa solo si se creó alguna tabla nueva
    if (createdAnyCoreTable) {
      const [refreshedRows] = await executor.execute(
        `SELECT TABLE_NAME, COLUMN_NAME
         FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = ?`,
        [db.database]
      );
      tableColsMap.clear();
      for (const row of refreshedRows || []) {
        const tName = String(row.TABLE_NAME).toLowerCase();
        if (!tableColsMap.has(tName)) {
          tableColsMap.set(tName, new Set());
        }
        tableColsMap.get(tName).add(String(row.COLUMN_NAME).toLowerCase());
      }
    }

    // Verificar todas las columnas de las 5 tablas multi-tenant
    for (const [tableName, columns] of Object.entries(MULTITENANT_COLUMNS)) {
      const colSet = tableColsMap.get(tableName);
      if (!colSet) continue;
      for (const [colName, colDef] of columns) {
        await ensureColumn(executor, tableName, colName, colDef, colSet);
      }
    }

    // Verificar granja_id en tablas operativas existentes (y es_superadmin en usuarios)
    for (const tableName of TENANT_OPERATIONAL_TABLES) {
      const colSet = tableColsMap.get(tableName);
      if (!colSet) continue;
      await ensureColumn(executor, tableName, 'granja_id', 'INT NOT NULL DEFAULT 1', colSet);
      if (tableName === 'usuarios') {
        await ensureColumn(executor, 'usuarios', 'es_superadmin', 'TINYINT(1) NOT NULL DEFAULT 0', colSet);
      }
    }

    // Asegurar planes iniciales, Granja Principal (id=1) y suscripción interna
    await executor.execute(
      `INSERT IGNORE INTO \`planes\` (\`codigo\`, \`nombre\`, \`duracion_dias\`, \`duracion_meses\`, \`precio\`, \`activo\`) VALUES
       ('demo', 'Demo 30 días', 30, NULL, 0.00, 1),
       ('trimestral', 'Plan Trimestral (3 meses)', NULL, 3, 0.00, 1),
       ('semestral', 'Plan Semestral (6 meses)', NULL, 6, 0.00, 1),
       ('anual', 'Plan Anual (12 meses)', NULL, 12, 0.00, 1),
       ('interno', 'Plan Interno (Sin vencimiento)', NULL, NULL, 0.00, 1)`
    );

    await executor.execute(
      `INSERT IGNORE INTO \`granjas\` (\`id\`, \`nombre\`, \`activa\`) VALUES (1, 'Granja Principal', 1)`
    );

    await executor.execute(
      `INSERT IGNORE INTO \`suscripciones\` (\`granja_id\`, \`plan_id\`, \`estado\`, \`fecha_inicio\`, \`fecha_fin\`, \`notas\`)
       SELECT 1, p.\`id\`, 'activa', CURDATE(), NULL, 'Suscripción interna principal sin vencimiento'
       FROM \`planes\` p
       WHERE p.\`codigo\` = 'interno'
       LIMIT 1`
    );

    schemaReady = true;
    return true;
  })().catch((err) => {
    schemaSyncPromise = null;
    console.warn('⚠️ Advertencia al sincronizar esquema multi-tenant:', err.message);
    throw err;
  });

  return schemaSyncPromise;
}

/**
 * Validar conexión viva a MySQL / TiDB Cloud y sincronizar columnas multi-tenant faltantes.
 */
async function connectMySQL() {
  const [rows] = await pool.execute('SELECT 1 AS ok');

  if (!rows || rows.length === 0 || rows[0].ok !== 1) {
    throw new Error('MySQL health check failed');
  }

  await ensureMultiTenantSchema(pool);

  console.log('✓ MySQL connected successfully');
  return true;
}

module.exports = {
  pool,
  connectMySQL,
  ensureColumn,
  ensureMultiTenantSchema,
  getPrimaryKeyColumn,
  getSchemaKeys,
  getTableColumns
};
