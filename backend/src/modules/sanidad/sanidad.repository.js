const { pool, getSchemaKeys } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

async function validatePorcinoInGranja(porcinoId, granjaId) {
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const isNum = /^\d+$/.test(String(porcinoId).trim());
  const [rows] = isNum
    ? await pool.execute(
      `SELECT \`${porcinoPk}\` AS id FROM porcinos WHERE (\`${porcinoPk}\` = ? OR identificacion = ?) AND granja_id = ? LIMIT 1`,
      [Number(porcinoId), String(porcinoId), granjaId]
    )
    : await pool.execute(
      `SELECT \`${porcinoPk}\` AS id FROM porcinos WHERE identificacion = ? AND granja_id = ? LIMIT 1`,
      [String(porcinoId), granjaId]
    );

  if (rows.length === 0) {
    const err = new Error('El porcino indicado no existe o no pertenece a tu granja.');
    err.statusCode = 404;
    throw err;
  }
}

// --- VACUNAS ---
async function getAllVacunas() {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk, veterinarios: vetPk } = await getSchemaKeys();
  const [rows] = await pool.execute(`
    SELECT
      v.id,
      v.granja_id,
      v.porcino_id,
      v.id_veterinario,
      p.identificacion AS porcino_codigo,
      vet.nombre AS veterinario_nombre,
      v.nombre_vacuna,
      DATE_FORMAT(v.fecha_aplicacion, '%Y-%m-%d') AS fecha_aplicacion,
      v.estado,
      v.dosis,
      v.proxima_vacuna_dias,
      v.notas
    FROM vacunacion v
    LEFT JOIN porcinos p ON (v.porcino_id = p.\`${porcinoPk}\` OR v.porcino_id = p.identificacion) AND p.granja_id = v.granja_id
    LEFT JOIN veterinarios vet ON v.id_veterinario = vet.\`${vetPk}\` AND vet.granja_id = v.granja_id
    WHERE v.granja_id = ?
    ORDER BY v.fecha_aplicacion DESC
  `, [granjaId]);
  return rows;
}

async function createVacuna(datos) {
  const granjaId = getGranjaId();
  const { veterinarios: vetPk } = await getSchemaKeys();
  const { porcino_id, id_veterinario, veterinario_id, nombre_vacuna, fecha_aplicacion, estado, dosis, proxima_vacuna_dias, notas } = datos;
  const vetId = id_veterinario || veterinario_id;

  await validatePorcinoInGranja(porcino_id, granjaId);

  if (vetId) {
    const [vets] = await pool.execute(
      `SELECT \`${vetPk}\` FROM veterinarios WHERE \`${vetPk}\` = ? AND granja_id = ? LIMIT 1`,
      [Number(vetId), granjaId]
    );
    if (vets.length === 0) {
      const err = new Error('El veterinario seleccionado no pertenece a esta granja.');
      err.statusCode = 400;
      throw err;
    }
  }

  const [res] = await pool.execute(`
    INSERT INTO vacunacion (granja_id, porcino_id, id_veterinario, nombre_vacuna, fecha_aplicacion, estado, dosis, proxima_vacuna_dias, notas)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    granjaId,
    porcino_id,
    vetId ? Number(vetId) : null,
    nombre_vacuna,
    fecha_aplicacion,
    estado || 'Aplicada',
    dosis || 2.0,
    proxima_vacuna_dias || 14,
    notas || ''
  ]);
  return { id: res.insertId, granja_id: granjaId, ...datos };
}

async function deleteVacuna(id) {
  const granjaId = getGranjaId();
  const [res] = await pool.execute('DELETE FROM vacunacion WHERE id = ? AND granja_id = ?', [id, granjaId]);
  return res.affectedRows > 0;
}

// --- ENFERMEDADES ---
async function getAllEnfermedades() {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const [rows] = await pool.execute(`
    SELECT
      e.id,
      e.granja_id,
      e.porcino_id,
      p.identificacion AS porcino_codigo,
      e.tipo_enfermedad,
      DATE_FORMAT(e.fecha_diagnostico, '%Y-%m-%d') AS fecha_diagnostico,
      e.tratamiento,
      e.estado
    FROM enfermedades e
    LEFT JOIN porcinos p ON (e.porcino_id = p.\`${porcinoPk}\` OR e.porcino_id = p.identificacion) AND p.granja_id = e.granja_id
    WHERE e.granja_id = ?
    ORDER BY e.fecha_diagnostico DESC
  `, [granjaId]);
  return rows;
}

async function createEnfermedad(datos) {
  const granjaId = getGranjaId();
  const { porcino_id, tipo_enfermedad, fecha_diagnostico, tratamiento, estado } = datos;

  await validatePorcinoInGranja(porcino_id, granjaId);

  const [res] = await pool.execute(`
    INSERT INTO enfermedades (granja_id, porcino_id, tipo_enfermedad, fecha_diagnostico, tratamiento, estado)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [
    granjaId,
    porcino_id,
    tipo_enfermedad,
    fecha_diagnostico,
    tratamiento,
    estado || 'En Tratamiento'
  ]);
  return { id: res.insertId, granja_id: granjaId, ...datos };
}

async function deleteEnfermedad(id) {
  const granjaId = getGranjaId();
  const [res] = await pool.execute('DELETE FROM enfermedades WHERE id = ? AND granja_id = ?', [id, granjaId]);
  return res.affectedRows > 0;
}

module.exports = {
  getAllVacunas,
  createVacuna,
  deleteVacuna,
  getAllEnfermedades,
  createEnfermedad,
  deleteEnfermedad
};
