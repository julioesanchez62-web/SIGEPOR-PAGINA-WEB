/**
 * Script idempotente de migración segura a SIGEPOR Multi-Granja (Multi-Tenant)
 *
 * Opciones CLI:
 *   --solo-revisar          Inspecciona la BD sin ejecutar cambios DDL/DML
 *   --superadmin <correo>   Marca al usuario indicado con es_superadmin = 1
 *   --quitar-default        Remueve DEFAULT 1 de granja_id en tablas migradas
 *
 * NUNCA usa DROP TABLE, TRUNCATE ni borra datos.
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
require('dotenv').config();

const { pool } = require('../src/config/mysql');
const { db } = require('../src/config/env');

const TENANT_TABLES = [
  'porcinos',
  'corrales',
  'proveedores',
  'veterinarios',
  'usuarios',
  'vacunacion',
  'enfermedades',
  'eventos_reproductivos',
  'reproduccion',
  'alimentacion',
  'logs_actividad',
  'lotes',
  'lote_porcinos',
  'pesajes',
  'ciclos_reproductivos',
  'insumos',
  'movimientos_insumos',
  'desparasitacion'
];

const MULTITENANT_CORE_COLUMNS = {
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

const COMPOSITE_UNIQUES = [
  { table: 'porcinos', candidates: ['identificacion'], newIndex: 'uk_porcinos_granja_ident' },
  { table: 'corrales', candidates: ['nombre'], newIndex: 'uk_corrales_granja_nombre' },
  { table: 'proveedores', candidates: ['nombre'], newIndex: 'uk_proveedores_granja_nombre' },
  { table: 'lotes', candidates: ['codigo_lote', 'codigo'], newIndex: 'uk_lotes_granja_codigo' },
  { table: 'insumos', candidates: ['nombre'], newIndex: 'uk_insumos_granja_nombre' }
];

function parseArgs(argv) {
  const args = {
    soloRevisar: false,
    quitarDefault: false,
    superadminEmail: null
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--solo-revisar') {
      args.soloRevisar = true;
    } else if (a === '--quitar-default') {
      args.quitarDefault = true;
    } else if (a === '--superadmin' && argv[i + 1]) {
      args.superadminEmail = String(argv[i + 1]).trim();
      i += 1;
    } else if (a.startsWith('--superadmin=')) {
      args.superadminEmail = a.slice('--superadmin='.length).trim();
    }
  }
  return args;
}

async function tableExists(connection, tableName) {
  const [rows] = await connection.execute(
    `SELECT TABLE_NAME
     FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
     LIMIT 1`,
    [db.database, tableName]
  );
  return rows.length > 0;
}

async function getColumnsInfo(connection, tableName) {
  const [rows] = await connection.execute(
    `SELECT COLUMN_NAME, COLUMN_DEFAULT, IS_NULLABLE, COLUMN_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
    [db.database, tableName]
  );
  return rows;
}

async function getIndexesInfo(connection, tableName) {
  const [rows] = await connection.execute(
    `SELECT INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
     ORDER BY INDEX_NAME, SEQ_IN_INDEX`,
    [db.database, tableName]
  );

  const grouped = new Map();
  for (const r of rows) {
    if (!grouped.has(r.INDEX_NAME)) {
      grouped.set(r.INDEX_NAME, {
        name: r.INDEX_NAME,
        unique: Number(r.NON_UNIQUE) === 0,
        columns: []
      });
    }
    grouped.get(r.INDEX_NAME).columns.push(r.COLUMN_NAME);
  }
  return Array.from(grouped.values());
}

async function execOrPlan(connection, soloRevisar, label, sql, params = []) {
  if (soloRevisar) {
    console.log(`[DRY-RUN] ${label}`);
    return null;
  }
  const [res] = await connection.execute(sql, params);
  console.log(`[OK] ${label}`);
  return res;
}

async function runMigration() {
  const args = parseArgs(process.argv.slice(2));
  const connection = await pool.getConnection();

  console.log(`=== MIGRACIÓN MULTI-TENANT SIGEPOR (${args.soloRevisar ? 'MODO SOLO REVISAR' : 'EJECUCIÓN REAL'}) ===`);

  try {
    // 1. Tablas nuevas (idempotentes)
    const ddlStatements = [
      {
        label: 'Crear tabla granjas (si no existe)',
        sql: `CREATE TABLE IF NOT EXISTS \`granjas\` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
      },
      {
        label: 'Crear tabla planes (si no existe)',
        sql: `CREATE TABLE IF NOT EXISTS \`planes\` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
      },
      {
        label: 'Crear tabla suscripciones (si no existe)',
        sql: `CREATE TABLE IF NOT EXISTS \`suscripciones\` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
      },
      {
        label: 'Crear tabla pagos_suscripcion (si no existe)',
        sql: `CREATE TABLE IF NOT EXISTS \`pagos_suscripcion\` (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
      },
      {
        label: 'Crear tabla suscripcion_avisos (si no existe)',
        sql: `CREATE TABLE IF NOT EXISTS \`suscripcion_avisos\` (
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
      }
    ];

    for (const stmt of ddlStatements) {
      await execOrPlan(connection, args.soloRevisar, stmt.label, stmt.sql);
    }

    // 1.1 Verificar y agregar columnas faltantes en tablas multi-tenant existentes
    for (const [tableName, expectedCols] of Object.entries(MULTITENANT_CORE_COLUMNS)) {
      if (!(await tableExists(connection, tableName))) continue;
      const existingCols = (await getColumnsInfo(connection, tableName)).map((c) => c.COLUMN_NAME.toLowerCase());
      for (const [colName, colDef] of expectedCols) {
        if (!existingCols.includes(colName.toLowerCase())) {
          await execOrPlan(
            connection,
            args.soloRevisar,
            `Agregar columna faltante '${tableName}.${colName}'`,
            `ALTER TABLE \`${tableName}\` ADD COLUMN \`${colName}\` ${colDef}`
          );
        }
      }
    }

    // 2. Planes iniciales y Granja Principal
    await execOrPlan(
      connection,
      args.soloRevisar,
      'Insertar planes iniciales (demo, trimestral, semestral, anual, interno)',
      `INSERT IGNORE INTO \`planes\` (\`codigo\`, \`nombre\`, \`duracion_dias\`, \`duracion_meses\`, \`precio\`, \`activo\`) VALUES
        ('demo', 'Demo 30 días', 30, NULL, 0.00, 1),
        ('trimestral', 'Plan Trimestral (3 meses)', NULL, 3, 0.00, 1),
        ('semestral', 'Plan Semestral (6 meses)', NULL, 6, 0.00, 1),
        ('anual', 'Plan Anual (12 meses)', NULL, 12, 0.00, 1),
        ('interno', 'Plan Interno (Sin vencimiento)', NULL, NULL, 0.00, 1)`
    );

    await execOrPlan(
      connection,
      args.soloRevisar,
      'Asegurar Granja Principal (id=1)',
      `INSERT IGNORE INTO \`granjas\` (\`id\`, \`nombre\`, \`activa\`) VALUES (1, 'Granja Principal', 1)`
    );

    await execOrPlan(
      connection,
      args.soloRevisar,
      'Asegurar suscripción activa sin vencimiento para Granja Principal (id=1)',
      `INSERT IGNORE INTO \`suscripciones\` (\`granja_id\`, \`plan_id\`, \`estado\`, \`fecha_inicio\`, \`fecha_fin\`, \`notas\`)
       SELECT 1, p.\`id\`, 'activa', CURDATE(), NULL, 'Suscripción interna principal sin vencimiento'
       FROM \`planes\` p
       WHERE p.\`codigo\` = 'interno'
       LIMIT 1`
    );

    // 3. Agregar granja_id + índice a todas las tablas operativas
    for (const table of TENANT_TABLES) {
      const exists = await tableExists(connection, table);
      if (!exists) {
        console.warn(`[OMITIDA] La tabla '${table}' no existe en la base de datos.`);
        continue;
      }

      const cols = await getColumnsInfo(connection, table);
      const granjaCol = cols.find((c) => c.COLUMN_NAME === 'granja_id');

      if (!granjaCol) {
        const defaultClause = args.quitarDefault ? '' : ' DEFAULT 1';
        await execOrPlan(
          connection,
          args.soloRevisar,
          `Agregar columna granja_id a '${table}'`,
          `ALTER TABLE \`${table}\` ADD COLUMN \`granja_id\` INT NOT NULL${defaultClause}`
        );
      } else if (args.quitarDefault && granjaCol.COLUMN_DEFAULT !== null) {
        await execOrPlan(
          connection,
          args.soloRevisar,
          `Quitar DEFAULT de granja_id en '${table}'`,
          `ALTER TABLE \`${table}\` MODIFY COLUMN \`granja_id\` INT NOT NULL`
        );
      } else {
        console.log(`[SKIP] '${table}.granja_id' ya está configurado.`);
      }

      const indexes = await getIndexesInfo(connection, table);
      const hasGranjaIdx = indexes.some(
        (idx) => idx.columns.length >= 1 && idx.columns[0] === 'granja_id'
      );
      if (!hasGranjaIdx) {
        await execOrPlan(
          connection,
          args.soloRevisar,
          `Agregar índice idx_${table}_granja en '${table}'`,
          `ALTER TABLE \`${table}\` ADD INDEX \`idx_${table}_granja\` (\`granja_id\`)`
        );
      }
    }

    // 4. Columna usuarios.es_superadmin y promoción opcional
    if (await tableExists(connection, 'usuarios')) {
      const userCols = await getColumnsInfo(connection, 'usuarios');
      const hasSuperAdmin = userCols.some((c) => c.COLUMN_NAME === 'es_superadmin');
      if (!hasSuperAdmin) {
        await execOrPlan(
          connection,
          args.soloRevisar,
          "Agregar columna 'es_superadmin' a 'usuarios'",
          'ALTER TABLE `usuarios` ADD COLUMN `es_superadmin` TINYINT(1) NOT NULL DEFAULT 0'
        );
      } else {
        console.log("[SKIP] 'usuarios.es_superadmin' ya existe.");
      }

      if (args.superadminEmail) {
        const [found] = await connection.execute(
          'SELECT id, nombre, email FROM usuarios WHERE LOWER(TRIM(email)) = LOWER(TRIM(?)) LIMIT 1',
          [args.superadminEmail]
        ).catch(async () => {
          const [rows] = await connection.execute(
            'SELECT id_usuario AS id, nombre, email FROM usuarios WHERE LOWER(TRIM(email)) = LOWER(TRIM(?)) LIMIT 1',
            [args.superadminEmail]
          );
          return [rows];
        });

        if (!found || found.length === 0) {
          console.warn(`[AVISO] No se encontró usuario con correo '${args.superadminEmail}' para marcar como superadmin.`);
        } else {
          await execOrPlan(
            connection,
            args.soloRevisar,
            `Marcar como superadmin al usuario '${args.superadminEmail}'`,
            'UPDATE `usuarios` SET `es_superadmin` = 1 WHERE LOWER(TRIM(`email`)) = LOWER(TRIM(?))',
            [args.superadminEmail]
          );
        }
      }
    }

    // 5. Reemplazar índices únicos globales por compuestos (granja_id, campo)
    for (const item of COMPOSITE_UNIQUES) {
      if (!(await tableExists(connection, item.table))) continue;
      const cols = (await getColumnsInfo(connection, item.table)).map((c) => c.COLUMN_NAME);
      const targetCol = item.candidates.find((c) => cols.includes(c));
      if (!targetCol) {
        console.warn(`[OMITIDO] Ninguna columna [${item.candidates.join(', ')}] encontrada en '${item.table}'.`);
        continue;
      }

      const indexes = await getIndexesInfo(connection, item.table);
      const hasComposite = indexes.some(
        (idx) => idx.unique && idx.columns.length === 2 && idx.columns[0] === 'granja_id' && idx.columns[1] === targetCol
      );

      // Eliminar índices únicos globales de una sola columna sobre targetCol
      for (const idx of indexes) {
        if (idx.unique && idx.name !== 'PRIMARY' && idx.columns.length === 1 && idx.columns[0] === targetCol) {
          await execOrPlan(
            connection,
            args.soloRevisar,
            `Eliminar índice único global '${idx.name}' en '${item.table}(${targetCol})'`,
            `ALTER TABLE \`${item.table}\` DROP INDEX \`${idx.name}\``
          );
        }
      }

      if (!hasComposite) {
        await execOrPlan(
          connection,
          args.soloRevisar,
          `Crear índice único compuesto '${item.newIndex}' en '${item.table}(granja_id, ${targetCol})'`,
          `ALTER TABLE \`${item.table}\` ADD UNIQUE KEY \`${item.newIndex}\` (\`granja_id\`, \`${targetCol}\`)`
        );
      } else {
        console.log(`[SKIP] Índice único compuesto en '${item.table}(granja_id, ${targetCol})' ya existe.`);
      }
    }

    console.log('=== MIGRACIÓN FINALIZADA ===');
  } finally {
    connection.release();
    await pool.end().catch(() => {});
  }
}

runMigration().catch((err) => {
  console.error('❌ Error en migración multi-tenant:', err.message);
  process.exit(1);
});
