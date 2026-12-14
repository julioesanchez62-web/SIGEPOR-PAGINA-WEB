const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pool, getSchemaKeys, getTableColumns, ensureMultiTenantSchema } = require('../../config/mysql');

let cachedUserCols = null;
async function getUsuariosColumnsInfo() {
  if (cachedUserCols) return cachedUserCols;
  const cols = (await getTableColumns(pool, 'usuarios').catch(() => [])).map((c) => c.COLUMN_NAME);
  const idCol = cols.includes('id_usuario') ? 'id_usuario' : 'id';
  const passCol = cols.includes('contraseña')
    ? 'contraseña'
    : cols.includes('contrasena')
      ? 'contrasena'
      : cols.includes('clave')
        ? 'clave'
        : 'password';
  cachedUserCols = { cols, idCol, passCol };
  return cachedUserCols;
}

async function getPlanes(soloActivos = false) {
  await ensureMultiTenantSchema();
  const where = soloActivos ? 'WHERE activo = 1' : '';
  const [rows] = await pool.execute(
    `SELECT id, codigo, nombre, duracion_dias, duracion_meses, precio, activo, created_at
     FROM planes
     ${where}
     ORDER BY id ASC`
  );
  return rows;
}

async function getPlanById(id) {
  const [rows] = await pool.execute(
    'SELECT id, codigo, nombre, duracion_dias, duracion_meses, precio, activo FROM planes WHERE id = ? LIMIT 1',
    [Number(id)]
  );
  return rows[0] || null;
}

async function getPlanByCodigo(codigo) {
  const [rows] = await pool.execute(
    'SELECT id, codigo, nombre, duracion_dias, duracion_meses, precio, activo FROM planes WHERE codigo = ? LIMIT 1',
    [String(codigo).trim()]
  );
  return rows[0] || null;
}

async function updatePlan(id, datos) {
  const plan = await getPlanById(id);
  if (!plan) {
    const err = new Error(`El plan #${id} no existe.`);
    err.statusCode = 404;
    throw err;
  }

  const nombre = datos.nombre !== undefined ? String(datos.nombre).trim() : plan.nombre;
  const precio = datos.precio !== undefined ? Number(datos.precio) : Number(plan.precio);
  const duracionDias = datos.duracion_dias !== undefined
    ? (datos.duracion_dias === null || datos.duracion_dias === '' ? null : Number(datos.duracion_dias))
    : plan.duracion_dias;
  const duracionMeses = datos.duracion_meses !== undefined
    ? (datos.duracion_meses === null || datos.duracion_meses === '' ? null : Number(datos.duracion_meses))
    : plan.duracion_meses;
  const activo = datos.activo !== undefined ? (datos.activo ? 1 : 0) : plan.activo;

  await pool.execute(
    `UPDATE planes
     SET nombre = ?, precio = ?, duracion_dias = ?, duracion_meses = ?, activo = ?
     WHERE id = ?`,
    [nombre, precio, duracionDias, duracionMeses, activo, Number(id)]
  );

  return await getPlanById(id);
}

async function getAllGranjasRaw() {
  await ensureMultiTenantSchema();
  const [rows] = await pool.execute(
    `SELECT
       g.id,
       g.nombre,
       g.nit,
       g.ciudad,
       g.telefono,
       g.email_contacto,
       g.propietario_nombre,
       g.activa,
       g.created_at,
       s.id AS suscripcion_id,
       s.plan_id,
       s.estado,
       DATE_FORMAT(s.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
       DATE_FORMAT(s.fecha_fin, '%Y-%m-%d') AS fecha_fin,
       s.notas AS suscripcion_notas,
       p.codigo AS plan_codigo,
       p.nombre AS plan_nombre,
       p.duracion_dias,
       p.duracion_meses,
       p.precio AS plan_precio,
       COALESCE(uc.total_usuarios, 0) AS total_usuarios,
       COALESCE(pc.total_porcinos, 0) AS total_porcinos
     FROM granjas g
     LEFT JOIN suscripciones s ON g.id = s.granja_id
     LEFT JOIN planes p ON s.plan_id = p.id
     LEFT JOIN (
       SELECT granja_id, COUNT(*) AS total_usuarios
       FROM usuarios
       GROUP BY granja_id
     ) uc ON g.id = uc.granja_id
     LEFT JOIN (
       SELECT granja_id, COUNT(*) AS total_porcinos
       FROM porcinos
       GROUP BY granja_id
     ) pc ON g.id = pc.granja_id
     ORDER BY g.id ASC`
  );
  return rows;
}

async function getGranjaByIdRaw(id) {
  await ensureMultiTenantSchema();
  const [rows] = await pool.execute(
    `SELECT
       g.id,
       g.nombre,
       g.nit,
       g.ciudad,
       g.telefono,
       g.email_contacto,
       g.propietario_nombre,
       g.activa,
       g.created_at,
       s.id AS suscripcion_id,
       s.plan_id,
       s.estado,
       DATE_FORMAT(s.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
       DATE_FORMAT(s.fecha_fin, '%Y-%m-%d') AS fecha_fin,
       s.notas AS suscripcion_notas,
       p.codigo AS plan_codigo,
       p.nombre AS plan_nombre,
       p.duracion_dias,
       p.duracion_meses,
       p.precio AS plan_precio
     FROM granjas g
     LEFT JOIN suscripciones s ON g.id = s.granja_id
     LEFT JOIN planes p ON s.plan_id = p.id
     WHERE g.id = ?
     LIMIT 1`,
    [Number(id)]
  );
  return rows[0] || null;
}

async function createGranjaConAdmin({ granja, admin, plan, periodoInicial }) {
  await ensureMultiTenantSchema();
  const { cols, idCol, passCol } = await getUsuariosColumnsInfo();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const adminEmail = String(admin.email || '').trim().toLowerCase();
    const adminUsuario = String(admin.usuario || adminEmail.split('@')[0] || `admin_${Date.now()}`).trim();
    const adminNombre = String(admin.nombre || granja.propietario_nombre || `Admin ${granja.nombre}`).trim();
    const adminTelefono = String(admin.telefono || granja.telefono || 'Sin teléfono').trim();
    const passwordTemporal = admin.password && String(admin.password).trim().length >= 6
      ? String(admin.password).trim()
      : `Sigepor${crypto.randomBytes(3).toString('hex')}!`;

    const [dupUsers] = await connection.execute(
      `SELECT \`${idCol}\` AS id FROM usuarios WHERE email = ? OR usuario = ? LIMIT 1`,
      [adminEmail, adminUsuario]
    );
    if (dupUsers.length > 0) {
      const err = new Error('Ya existe un usuario registrado con ese correo o nombre de usuario.');
      err.statusCode = 409;
      throw err;
    }

    const [granjaRes] = await connection.execute(
      `INSERT INTO granjas (nombre, nit, ciudad, telefono, email_contacto, propietario_nombre, activa)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [
        String(granja.nombre).trim(),
        granja.nit ? String(granja.nit).trim() : null,
        granja.ciudad ? String(granja.ciudad).trim() : null,
        granja.telefono ? String(granja.telefono).trim() : null,
        granja.email_contacto ? String(granja.email_contacto).trim() : adminEmail,
        granja.propietario_nombre ? String(granja.propietario_nombre).trim() : adminNombre
      ]
    );

    const granjaId = granjaRes.insertId;

    await connection.execute(
      `INSERT INTO suscripciones (granja_id, plan_id, estado, fecha_inicio, fecha_fin, notas)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        granjaId,
        plan.id,
        periodoInicial.estado,
        periodoInicial.fecha_inicio,
        periodoInicial.fecha_fin,
        `Suscripción inicial (${plan.nombre})`
      ]
    );

    const hash = await bcrypt.hash(passwordTemporal, 10);
    const userCols = ['granja_id', 'nombre', 'email', 'usuario', passCol, 'idRol'];
    const userVals = [granjaId, adminNombre, adminEmail, adminUsuario, hash, 1];

    if (cols.includes('telefono')) {
      userCols.push('telefono');
      userVals.push(adminTelefono);
    }
    if (cols.includes('fecha_registro')) {
      userCols.push('fecha_registro');
      userVals.push(new Date());
    }
    if (cols.includes('activo')) {
      userCols.push('activo');
      userVals.push(1);
    }
    if (cols.includes('es_superadmin')) {
      userCols.push('es_superadmin');
      userVals.push(0);
    }

    const colsSql = userCols.map((c) => `\`${c}\``).join(', ');
    const placeholders = userCols.map(() => '?').join(', ');

    const [userRes] = await connection.execute(
      `INSERT INTO usuarios (${colsSql}) VALUES (${placeholders})`,
      userVals
    );

    await connection.commit();

    return {
      granja: await getGranjaByIdRaw(granjaId),
      admin_creado: {
        id: userRes.insertId,
        granja_id: granjaId,
        nombre: adminNombre,
        email: adminEmail,
        usuario: adminUsuario,
        idRol: 1,
        password_temporal: passwordTemporal
      }
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function updateGranja(id, datos) {
  const curr = await getGranjaByIdRaw(id);
  if (!curr) {
    const err = new Error(`La granja #${id} no existe.`);
    err.statusCode = 404;
    throw err;
  }

  const nombre = datos.nombre !== undefined ? String(datos.nombre).trim() : curr.nombre;
  const nit = datos.nit !== undefined ? (datos.nit ? String(datos.nit).trim() : null) : curr.nit;
  const ciudad = datos.ciudad !== undefined ? (datos.ciudad ? String(datos.ciudad).trim() : null) : curr.ciudad;
  const telefono = datos.telefono !== undefined ? (datos.telefono ? String(datos.telefono).trim() : null) : curr.telefono;
  const emailContacto = datos.email_contacto !== undefined ? (datos.email_contacto ? String(datos.email_contacto).trim() : null) : curr.email_contacto;
  const propietario = datos.propietario_nombre !== undefined ? (datos.propietario_nombre ? String(datos.propietario_nombre).trim() : null) : curr.propietario_nombre;
  const activa = datos.activa !== undefined ? (datos.activa ? 1 : 0) : curr.activa;

  await pool.execute(
    `UPDATE granjas
     SET nombre = ?, nit = ?, ciudad = ?, telefono = ?, email_contacto = ?, propietario_nombre = ?, activa = ?
     WHERE id = ?`,
    [nombre, nit, ciudad, telefono, emailContacto, propietario, activa, Number(id)]
  );

  return await getGranjaByIdRaw(id);
}

async function activarORenovarPlanTx({ granjaId, plan, computePeriodo, monto, metodoPago, referencia, notas, registradoPor }) {
  await ensureMultiTenantSchema();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [granjas] = await connection.execute('SELECT id FROM granjas WHERE id = ? LIMIT 1 FOR UPDATE', [Number(granjaId)]);
    if (granjas.length === 0) {
      const err = new Error(`La granja #${granjaId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const [subs] = await connection.execute(
      `SELECT id, granja_id, plan_id, estado,
              DATE_FORMAT(fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
              DATE_FORMAT(fecha_fin, '%Y-%m-%d') AS fecha_fin
       FROM suscripciones
       WHERE granja_id = ?
       LIMIT 1
       FOR UPDATE`,
      [Number(granjaId)]
    );

    const suscripcionActual = subs[0] || null;
    const periodo = computePeriodo(suscripcionActual);

    let suscripcionId;
    if (suscripcionActual) {
      suscripcionId = suscripcionActual.id;
      await connection.execute(
        `UPDATE suscripciones
         SET plan_id = ?, estado = ?, fecha_inicio = ?, fecha_fin = ?, notas = COALESCE(?, notas)
         WHERE id = ?`,
        [plan.id, periodo.estado, periodo.fecha_inicio, periodo.fecha_fin, notas || null, suscripcionId]
      );
    } else {
      const [subRes] = await connection.execute(
        `INSERT INTO suscripciones (granja_id, plan_id, estado, fecha_inicio, fecha_fin, notas)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [Number(granjaId), plan.id, periodo.estado, periodo.fecha_inicio, periodo.fecha_fin, notas || null]
      );
      suscripcionId = subRes.insertId;
    }

    await connection.execute('UPDATE granjas SET activa = 1 WHERE id = ?', [Number(granjaId)]);

    const montoFinal = monto !== undefined && monto !== null && monto !== ''
      ? Number(monto)
      : Number(plan.precio || 0);

    await connection.execute(
      `INSERT INTO pagos_suscripcion
       (granja_id, suscripcion_id, plan_id, monto, metodo_pago, referencia, periodo_inicio, periodo_fin, registrado_por, notas)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(granjaId),
        suscripcionId,
        plan.id,
        montoFinal,
        metodoPago || 'Transferencia',
        referencia || null,
        periodo.periodo_inicio,
        periodo.periodo_fin,
        registradoPor ? Number(registradoPor) : null,
        notas || `Activación / renovación ${plan.nombre}`
      ]
    );

    await connection.commit();
    return await getGranjaByIdRaw(granjaId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function extenderSuscripcionTx({ granjaId, computeExtension, notas }) {
  await ensureMultiTenantSchema();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [subs] = await connection.execute(
      `SELECT id, granja_id, plan_id, estado,
              DATE_FORMAT(fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
              DATE_FORMAT(fecha_fin, '%Y-%m-%d') AS fecha_fin
       FROM suscripciones
       WHERE granja_id = ?
       LIMIT 1
       FOR UPDATE`,
      [Number(granjaId)]
    );

    if (subs.length === 0) {
      const err = new Error(`La granja #${granjaId} no tiene una suscripción registrada.`);
      err.statusCode = 404;
      throw err;
    }

    const curr = subs[0];
    const { nuevoEstado, nuevaFechaFin } = computeExtension(curr);

    await connection.execute(
      `UPDATE suscripciones
       SET estado = ?, fecha_fin = ?, notas = COALESCE(?, notas)
       WHERE id = ?`,
      [nuevoEstado, nuevaFechaFin, notas || null, curr.id]
    );

    await connection.execute('UPDATE granjas SET activa = 1 WHERE id = ?', [Number(granjaId)]);

    await connection.commit();
    return await getGranjaByIdRaw(granjaId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function suspenderGranjaTx(granjaId, notas = null) {
  await ensureMultiTenantSchema();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [granjas] = await connection.execute('SELECT id FROM granjas WHERE id = ? LIMIT 1 FOR UPDATE', [Number(granjaId)]);
    if (granjas.length === 0) {
      const err = new Error(`La granja #${granjaId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    await connection.execute('UPDATE granjas SET activa = 0 WHERE id = ?', [Number(granjaId)]);
    await connection.execute(
      `UPDATE suscripciones
       SET estado = 'suspendida', notas = COALESCE(?, notas)
       WHERE granja_id = ?`,
      [notas || null, Number(granjaId)]
    );

    await connection.commit();
    return await getGranjaByIdRaw(granjaId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function reanudarGranjaTx(granjaId, resolveEstadoFn) {
  await ensureMultiTenantSchema();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [subs] = await connection.execute(
      `SELECT s.id, s.estado,
              DATE_FORMAT(s.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
              DATE_FORMAT(s.fecha_fin, '%Y-%m-%d') AS fecha_fin,
              p.codigo AS plan_codigo
       FROM suscripciones s
       INNER JOIN planes p ON s.plan_id = p.id
       WHERE s.granja_id = ?
       LIMIT 1
       FOR UPDATE`,
      [Number(granjaId)]
    );

    if (subs.length === 0) {
      const err = new Error(`La granja #${granjaId} no existe o no tiene suscripción.`);
      err.statusCode = 404;
      throw err;
    }

    const curr = subs[0];
    const estadoRestaurado = resolveEstadoFn(curr);

    await connection.execute('UPDATE granjas SET activa = 1 WHERE id = ?', [Number(granjaId)]);
    await connection.execute('UPDATE suscripciones SET estado = ? WHERE id = ?', [estadoRestaurado, curr.id]);

    await connection.commit();
    return await getGranjaByIdRaw(granjaId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function getPagos({ granjaId = null, limit = 100 } = {}) {
  await ensureMultiTenantSchema();
  const { idCol } = await getUsuariosColumnsInfo();
  const where = granjaId ? 'WHERE pg.granja_id = ?' : '';
  const params = granjaId ? [Number(granjaId)] : [];

  const [rows] = await pool.execute(
    `SELECT
       pg.id,
       pg.granja_id,
       g.nombre AS granja_nombre,
       pg.suscripcion_id,
       pg.plan_id,
       p.codigo AS plan_codigo,
       p.nombre AS plan_nombre,
       pg.monto,
       pg.metodo_pago,
       pg.referencia,
       DATE_FORMAT(pg.fecha_pago, '%Y-%m-%d %H:%i:%s') AS fecha_pago,
       DATE_FORMAT(pg.periodo_inicio, '%Y-%m-%d') AS periodo_inicio,
       DATE_FORMAT(pg.periodo_fin, '%Y-%m-%d') AS periodo_fin,
       pg.registrado_por,
       u.nombre AS registrado_por_nombre,
       pg.notas
     FROM pagos_suscripcion pg
     INNER JOIN granjas g ON pg.granja_id = g.id
     INNER JOIN planes p ON pg.plan_id = p.id
     LEFT JOIN usuarios u ON pg.registrado_por = u.\`${idCol}\`
     ${where}
     ORDER BY pg.fecha_pago DESC, pg.id DESC
     LIMIT ${Math.min(500, Math.max(1, Number(limit) || 100))}`,
    params
  );
  return rows;
}

async function getIngresosResumen() {
  await ensureMultiTenantSchema();
  const [rows] = await pool.execute(
    `SELECT
       COALESCE(SUM(monto), 0) AS total_ingresos,
       COALESCE(SUM(CASE
         WHEN YEAR(fecha_pago) = YEAR(CURDATE()) AND MONTH(fecha_pago) = MONTH(CURDATE())
         THEN monto ELSE 0 END), 0) AS ingresos_mes_actual,
       COUNT(*) AS total_pagos
     FROM pagos_suscripcion`
  );
  return rows[0] || { total_ingresos: 0, ingresos_mes_actual: 0, total_pagos: 0 };
}

async function getAdminEmailsGranja(granjaId) {
  const [rows] = await pool.execute(
    `SELECT email FROM usuarios WHERE granja_id = ? AND idRol = 1 AND email IS NOT NULL AND email <> ''`,
    [Number(granjaId)]
  );
  return rows.map((r) => String(r.email).trim()).filter(Boolean);
}

async function markSuscripcionVencidaIfNeeded(suscripcionId) {
  await pool.execute(
    `UPDATE suscripciones SET estado = 'vencida' WHERE id = ? AND estado IN ('demo', 'activa')`,
    [Number(suscripcionId)]
  );
}

async function avisoYaEnviado({ suscripcionId, diasAviso, fechaObjetivo }) {
  const [rows] = await pool.execute(
    `SELECT id FROM suscripcion_avisos
     WHERE suscripcion_id = ? AND dias_aviso = ? AND fecha_objetivo = ?
     LIMIT 1`,
    [Number(suscripcionId), Number(diasAviso), fechaObjetivo]
  );
  return rows.length > 0;
}

async function registrarAvisoEnviado({ granjaId, suscripcionId, diasAviso, fechaObjetivo, emailDestino, simulado }) {
  await pool.execute(
    `INSERT IGNORE INTO suscripcion_avisos
     (granja_id, suscripcion_id, dias_aviso, fecha_objetivo, email_destino, simulado)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [Number(granjaId), Number(suscripcionId), Number(diasAviso), fechaObjetivo, String(emailDestino || ''), simulado ? 1 : 0]
  );
}

async function safeSelectByGranja(table, granjaId, sanitizeRow = null) {
  try {
    const [rows] = await pool.execute(`SELECT * FROM \`${table}\` WHERE granja_id = ?`, [Number(granjaId)]);
    return sanitizeRow ? rows.map(sanitizeRow) : rows;
  } catch (err) {
    if (err && (err.code === 'ER_NO_SUCH_TABLE' || err.code === 'ER_BAD_FIELD_ERROR')) {
      return [];
    }
    throw err;
  }
}

async function exportarDatosGranja(granjaId) {
  const gid = Number(granjaId);
  const granjaInfo = await getGranjaByIdRaw(gid);
  const { passCol } = await getUsuariosColumnsInfo();

  const sanitizeUser = (row) => {
    const copy = { ...row };
    delete copy[passCol];
    delete copy.contrasena;
    delete copy['contraseña'];
    delete copy.clave;
    delete copy.password;
    return copy;
  };

  const tables = [
    ['usuarios', sanitizeUser],
    ['corrales', null],
    ['porcinos', null],
    ['lotes', null],
    ['lote_porcinos', null],
    ['pesajes', null],
    ['ciclos_reproductivos', null],
    ['alimentacion', null],
    ['insumos', null],
    ['movimientos_insumos', null],
    ['vacunacion', null],
    ['desparasitacion', null],
    ['eventos_reproductivos', null],
    ['proveedores', null],
    ['enfermedades', null],
    ['veterinarios', null],
    ['logs_actividad', null]
  ];

  const datos = {};
  for (const [table, sanitizer] of tables) {
    datos[table] = await safeSelectByGranja(table, gid, sanitizer);
  }

  return {
    exportado_en: new Date().toISOString(),
    granja_id: gid,
    granja: granjaInfo,
    tablas: datos
  };
}

module.exports = {
  getPlanes,
  getPlanById,
  getPlanByCodigo,
  updatePlan,
  getAllGranjasRaw,
  getGranjaByIdRaw,
  createGranjaConAdmin,
  updateGranja,
  activarORenovarPlanTx,
  extenderSuscripcionTx,
  suspenderGranjaTx,
  reanudarGranjaTx,
  getPagos,
  getIngresosResumen,
  getAdminEmailsGranja,
  markSuscripcionVencidaIfNeeded,
  avisoYaEnviado,
  registrarAvisoEnviado,
  exportarDatosGranja
};
