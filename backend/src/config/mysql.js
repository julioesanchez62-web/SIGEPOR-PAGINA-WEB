/**
 * Configuración de MySQL con Pool de Conexiones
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
 * Obtener lista de columnas existentes en una tabla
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
 * (soporta tanto 'id' como 'id_*' según el entorno: local o TiDB Cloud).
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
 * Asegurar que una columna exista en una tabla (Auto-Migración)
 */
async function ensureColumn(executor, table, column, typeDef) {
  try {
    const [cols] = await executor.execute(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [db.database, table, column]
    );

    if (!cols || cols.length === 0) {
      console.log(`🔧 Migrando esquema: añadiendo columna '${column}' a la tabla '${table}'...`);
      await executor.execute(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${typeDef}`);
    }
  } catch (err) {
    console.warn(`⚠️ Aviso al migrar columna ${column} en ${table}:`, err.message);
  }
}

/**
 * Crear o validar una llave foránea de forma segura sin detener el arranque ni lanzar HTTP 500.
 * Detecta dinámicamente la llave primaria real (id o id_<tabla>) de la tabla referenciada.
 */
async function ensureForeignKey(
  executor,
  {
    table,
    constraintName,
    column,
    refTable,
    preferredRefColumns = [],
    onDelete = 'SET NULL',
    onUpdate = 'CASCADE'
  }
) {
  try {
    const tableCols = (await getTableColumns(executor, table)).map((c) => c.COLUMN_NAME);
    if (!tableCols.includes(column)) {
      console.warn(`FK omitida: la columna '${column}' no existe en '${table}'.`);
      return;
    }

    const refColumn = await getPrimaryKeyColumn(executor, refTable, preferredRefColumns);
    if (!refColumn) {
      console.warn(`FK omitida: no se encontró llave primaria en '${refTable}'.`);
      return;
    }

    const [existing] = await executor.execute(
      `SELECT CONSTRAINT_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
       FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? AND REFERENCED_TABLE_NAME IS NOT NULL`,
      [db.database, table, constraintName]
    );

    if (existing && existing.length > 0) {
      return;
    }

    await executor.execute(
      `ALTER TABLE \`${table}\`
       ADD CONSTRAINT \`${constraintName}\`
       FOREIGN KEY (\`${column}\`) REFERENCES \`${refTable}\` (\`${refColumn}\`)
       ON DELETE ${onDelete} ON UPDATE ${onUpdate}`
    );
  } catch (err) {
    console.warn('FK omitida:', err.message);
  }
}

/**
 * Conectar y validar MySQL (Fail Fast con Migración Automática de Esquema)
 */
async function connectMySQL() {
  const conn = await pool.getConnection();
  try {
    const [rows] = await conn.execute('SELECT 1 AS ok');

    if (!rows || rows.length === 0 || rows[0].ok !== 1) {
      throw new Error('MySQL health check failed');
    }

    console.log('✓ MySQL connected successfully');

    // 1. Roles
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS roles (
        id_rol INT NOT NULL AUTO_INCREMENT,
        nombre_rol VARCHAR(100) NOT NULL,
        PRIMARY KEY (id_rol)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    await conn.execute(`
      INSERT IGNORE INTO roles (id_rol, nombre_rol) VALUES
      (1, 'Administrador'),
      (2, 'Empleado'),
      (3, 'Veterinario'),
      (4, 'Cliente');
    `);

    // 2. Usuarios
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id_usuario INT NOT NULL AUTO_INCREMENT,
        nombre VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        usuario VARCHAR(100) NOT NULL,
        contraseña VARCHAR(255) NOT NULL,
        idRol INT DEFAULT '2',
        fecha_registro TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        activo TINYINT(1) NOT NULL DEFAULT '1',
        PRIMARY KEY (id_usuario),
        UNIQUE KEY email_UNIQUE (email),
        UNIQUE KEY usuario_UNIQUE (usuario)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 3. Veterinarios
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS veterinarios (
        id_veterinario INT NOT NULL AUTO_INCREMENT,
        nombre VARCHAR(100) NOT NULL,
        email VARCHAR(100) NOT NULL,
        usuario VARCHAR(50) NOT NULL,
        contraseña VARCHAR(255) NOT NULL,
        fecha_registro DATE NOT NULL,
        activo TINYINT(1) NOT NULL DEFAULT '1',
        PRIMARY KEY (id_veterinario),
        UNIQUE KEY email_UNIQUE (email),
        UNIQUE KEY usuario_UNIQUE (usuario)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 4. Porcinos
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS porcinos (
        id_porcino INT NOT NULL AUTO_INCREMENT,
        identificacion VARCHAR(50) NOT NULL,
        raza VARCHAR(50) NOT NULL,
        peso DECIMAL(10,2) NOT NULL,
        estado_salud VARCHAR(50) NOT NULL,
        fecha_nacimiento DATE NOT NULL,
        genero VARCHAR(20) NOT NULL,
        veterinario_id INT DEFAULT NULL,
        fecha_registro DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id_porcino)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 5. Eventos Reproductivos
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS eventos_reproductivos (
        id INT NOT NULL AUTO_INCREMENT,
        porcino_id INT NOT NULL,
        tipo_evento VARCHAR(50) NOT NULL,
        fecha_evento DATE NOT NULL,
        fecha_probable_parto DATE DEFAULT NULL,
        lechones_nacidos INT DEFAULT '0',
        observaciones TEXT,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 6. Vacunacion
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS vacunacion (
        id INT NOT NULL AUTO_INCREMENT,
        porcino_id INT NOT NULL,
        nombre_vacuna VARCHAR(100) NOT NULL,
        fecha_aplicacion DATE NOT NULL,
        estado VARCHAR(50) NOT NULL DEFAULT 'Aplicada',
        dosis DECIMAL(5,2) NOT NULL DEFAULT '2.00',
        proxima_vacuna_dias INT DEFAULT '14',
        notas TEXT,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 7. Enfermedades
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS enfermedades (
        id INT NOT NULL AUTO_INCREMENT,
        porcino_id INT NOT NULL,
        tipo_enfermedad VARCHAR(100) NOT NULL,
        fecha_diagnostico DATE NOT NULL,
        tratamiento TEXT NOT NULL,
        estado VARCHAR(50) NOT NULL DEFAULT 'En Tratamiento',
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 8. Alimentacion
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS alimentacion (
        id INT NOT NULL AUTO_INCREMENT,
        tipo_alimento VARCHAR(100) NOT NULL,
        cantidad DECIMAL(10,2) NOT NULL DEFAULT '0.00',
        fecha_suministro DATE NOT NULL,
        proveedor VARCHAR(100) DEFAULT NULL,
        corral VARCHAR(50) DEFAULT NULL,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 9. Corrales
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS corrales (
        id_corral INT NOT NULL AUTO_INCREMENT,
        nombre VARCHAR(50) NOT NULL,
        capacidad INT NOT NULL DEFAULT '10',
        tipo_alimentacion VARCHAR(50) NOT NULL,
        estado_limpieza VARCHAR(50) DEFAULT 'Limpio',
        ubicacion VARCHAR(100) DEFAULT 'Granja Principal',
        PRIMARY KEY (id_corral)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 10. Proveedores
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS proveedores (
        id INT NOT NULL AUTO_INCREMENT,
        nombre VARCHAR(100) NOT NULL,
        telefono VARCHAR(50) DEFAULT NULL,
        email VARCHAR(100) DEFAULT NULL,
        direccion VARCHAR(150) DEFAULT NULL,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // 11. Logs
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS logs_actividad (
        id INT NOT NULL AUTO_INCREMENT,
        usuario_id INT DEFAULT NULL,
        usuario_nombre VARCHAR(100) DEFAULT NULL,
        accion VARCHAR(100) NOT NULL,
        detalles TEXT,
        fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);

    // Nota: No se renombran las llaves primarias 'id' existentes para preservar compatibilidad con TiDB Cloud.

    // 12. AUTO-MIGRACIÓN DE COLUMNAS REQUERIDAS
    await ensureColumn(conn, 'veterinarios', 'id_usuario', 'INT NULL');
    await ensureColumn(conn, 'porcinos', 'id_corral', 'INT NULL');
    await ensureColumn(conn, 'alimentacion', 'id_porcino', 'INT NULL');
    await ensureColumn(conn, 'alimentacion', 'id_usuario', 'INT NULL');
    await ensureColumn(conn, 'vacunacion', 'id_veterinario', 'INT NULL');
    await ensureColumn(conn, 'logs_actividad', 'id_usuario', 'INT NULL');

    await ensureColumn(conn, 'vacunacion', 'porcino_id', 'INT NULL DEFAULT 1');
    await ensureColumn(conn, 'vacunacion', 'nombre_vacuna', "VARCHAR(100) NOT NULL DEFAULT 'Vacuna General'");
    await ensureColumn(conn, 'vacunacion', 'estado', "VARCHAR(50) NOT NULL DEFAULT 'Aplicada'");
    await ensureColumn(conn, 'vacunacion', 'dosis', "DECIMAL(5,2) NOT NULL DEFAULT '2.00'");
    await ensureColumn(conn, 'vacunacion', 'proxima_vacuna_dias', "INT DEFAULT '14'");
    await ensureColumn(conn, 'vacunacion', 'notas', 'TEXT NULL');

    await ensureColumn(conn, 'enfermedades', 'porcino_id', 'INT NULL DEFAULT 1');
    await ensureColumn(conn, 'enfermedades', 'estado', "VARCHAR(50) NOT NULL DEFAULT 'En Tratamiento'");

    await ensureColumn(conn, 'alimentacion', 'proveedor', 'VARCHAR(100) NULL');
    await ensureColumn(conn, 'alimentacion', 'corral', 'VARCHAR(50) NULL');

    await ensureColumn(conn, 'corrales', 'nombre', "VARCHAR(50) NOT NULL DEFAULT 'Corral Principal'");
    await ensureColumn(conn, 'corrales', 'ubicacion', "VARCHAR(100) NULL DEFAULT 'Granja Principal'");

    await ensureColumn(conn, 'proveedores', 'nombre', "VARCHAR(100) NOT NULL DEFAULT 'Proveedor General'");
    await ensureColumn(conn, 'proveedores', 'email', 'VARCHAR(100) NULL');

    await ensureColumn(conn, 'porcinos', 'identificacion', "VARCHAR(50) NOT NULL DEFAULT 'P-001'");
    await ensureColumn(conn, 'porcinos', 'genero', "VARCHAR(20) NOT NULL DEFAULT 'Hembra'");

    await ensureColumn(conn, 'usuarios', 'telefono', 'VARCHAR(50) NULL');
    await ensureColumn(conn, 'logs_actividad', 'veterinario_id', 'INT NULL DEFAULT 1');
    await ensureColumn(conn, 'logs_actividad', 'accion', "VARCHAR(255) NOT NULL DEFAULT 'Acción General'");
    await ensureColumn(conn, 'logs_actividad', 'descripcion', 'TEXT NULL');
    await ensureColumn(conn, 'logs_actividad', 'fecha_hora', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP');

    // 13. AUTO-MIGRACIÓN AISLADA DE LLAVES FORÁNEAS (con detección dinámica de PK real y try/catch individual)
    try {
      await ensureForeignKey(conn, {
        table: 'usuarios',
        constraintName: 'fk_usuarios_roles',
        column: 'idRol',
        refTable: 'roles',
        preferredRefColumns: ['id_rol', 'id'],
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      });
    } catch (err) {
      console.warn('FK omitida:', err.message);
    }

    try {
      await ensureForeignKey(conn, {
        table: 'porcinos',
        constraintName: 'fk_porcinos_veterinarios',
        column: 'veterinario_id',
        refTable: 'veterinarios',
        preferredRefColumns: ['id', 'id_veterinario'],
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      });
    } catch (err) {
      console.warn('FK omitida:', err.message);
    }

    try {
      await ensureForeignKey(conn, {
        table: 'porcinos',
        constraintName: 'fk_porcinos_corrales',
        column: 'id_corral',
        refTable: 'corrales',
        preferredRefColumns: ['id', 'id_corral'],
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      });
    } catch (err) {
      console.warn('FK omitida:', err.message);
    }

    try {
      await ensureForeignKey(conn, {
        table: 'eventos_reproductivos',
        constraintName: 'fk_eventos_porcinos',
        column: 'porcino_id',
        refTable: 'porcinos',
        preferredRefColumns: ['id', 'id_porcino'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      });
    } catch (err) {
      console.warn('FK omitida:', err.message);
    }

    try {
      await ensureForeignKey(conn, {
        table: 'vacunacion',
        constraintName: 'fk_vacunacion_porcinos',
        column: 'porcino_id',
        refTable: 'porcinos',
        preferredRefColumns: ['id', 'id_porcino'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      });
    } catch (err) {
      console.warn('FK omitida:', err.message);
    }

    try {
      await ensureForeignKey(conn, {
        table: 'enfermedades',
        constraintName: 'fk_enfermedades_porcinos',
        column: 'porcino_id',
        refTable: 'porcinos',
        preferredRefColumns: ['id', 'id_porcino'],
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      });
    } catch (err) {
      console.warn('FK omitida:', err.message);
    }

    try {
      await ensureForeignKey(conn, {
        table: 'logs_actividad',
        constraintName: 'fk_logs_veterinarios',
        column: 'veterinario_id',
        refTable: 'veterinarios',
        preferredRefColumns: ['id', 'id_veterinario'],
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      });
    } catch (err) {
      console.warn('FK omitida:', err.message);
    }

    cachedSchemaKeys = null;
    console.log('✓ Auto-migración en MySQL completadas exitosamente.');
    return true;
  } catch (error) {
    console.error('✗ MySQL connection failed:', error.message);
    throw error;
  } finally {
    conn.release();
  }
}

let dbReady = false;
let dbInitPromise = null;

/**
 * Inicialización perezosa e idempotente para entornos Serverless (Vercel).
 * Verifica la existencia de las tablas principales sin alterar llaves primarias existentes.
 */
async function ensureDatabaseReady() {
  if (dbReady) return true;
  if (!dbInitPromise) {
    dbInitPromise = (async () => {
      try {
        await pool.execute('SELECT 1 FROM usuarios LIMIT 1');
        await pool.execute('SELECT id_corral FROM porcinos LIMIT 1');
        await pool.execute('SELECT id_usuario FROM veterinarios LIMIT 1');
        await pool.execute('SELECT 1 FROM corrales LIMIT 1');
        dbReady = true;
        return true;
      } catch (err) {
        if (err.code === 'ER_NO_SUCH_TABLE' || err.code === 'ER_BAD_FIELD_ERROR') {
          await connectMySQL();
          dbReady = true;
          return true;
        }
        throw err;
      }
    })().catch((err) => {
      dbInitPromise = null;
      throw err;
    });
  }
  return dbInitPromise;
}

module.exports = {
  pool,
  connectMySQL,
  ensureDatabaseReady,
  ensureColumn,
  ensureForeignKey,
  getPrimaryKeyColumn,
  getSchemaKeys,
  getTableColumns
};
