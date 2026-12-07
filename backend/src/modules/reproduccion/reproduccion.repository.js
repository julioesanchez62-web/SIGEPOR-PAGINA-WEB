const { pool, getSchemaKeys } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

async function getAllEventos() {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const [rows] = await pool.execute(`
    SELECT
      e.id,
      e.granja_id,
      e.porcino_id,
      p.identificacion AS porcino_codigo,
      p.raza AS porcino_raza,
      e.tipo_evento,
      DATE_FORMAT(e.fecha_evento, '%Y-%m-%d') AS fecha_evento,
      DATE_FORMAT(e.fecha_probable_parto, '%Y-%m-%d') AS fecha_probable_parto,
      e.lechones_nacidos,
      e.observaciones
    FROM eventos_reproductivos e
    LEFT JOIN porcinos p ON (e.porcino_id = p.\`${porcinoPk}\` OR e.porcino_id = p.identificacion) AND p.granja_id = e.granja_id
    WHERE e.granja_id = ?
    ORDER BY e.fecha_evento DESC
  `, [granjaId]);
  return rows;
}

async function getEventoById(id) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const [rows] = await pool.execute(`
    SELECT
      e.id,
      e.granja_id,
      e.porcino_id,
      p.identificacion AS porcino_codigo,
      e.tipo_evento,
      DATE_FORMAT(e.fecha_evento, '%Y-%m-%d') AS fecha_evento,
      DATE_FORMAT(e.fecha_probable_parto, '%Y-%m-%d') AS fecha_probable_parto,
      e.lechones_nacidos,
      e.observaciones
    FROM eventos_reproductivos e
    LEFT JOIN porcinos p ON (e.porcino_id = p.\`${porcinoPk}\` OR e.porcino_id = p.identificacion) AND p.granja_id = e.granja_id
    WHERE e.id = ? AND e.granja_id = ?
    LIMIT 1
  `, [id, granjaId]);
  return rows[0] || null;
}

async function createEvento(datos) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const { porcino_id, tipo_evento, fecha_evento, fecha_probable_parto, lechones_nacidos, observaciones } = datos;

  const isNum = /^\d+$/.test(String(porcino_id).trim());
  const [porc] = isNum
    ? await pool.execute(
      `SELECT \`${porcinoPk}\` FROM porcinos WHERE (\`${porcinoPk}\` = ? OR identificacion = ?) AND granja_id = ? LIMIT 1`,
      [Number(porcino_id), String(porcino_id), granjaId]
    )
    : await pool.execute(
      `SELECT \`${porcinoPk}\` FROM porcinos WHERE identificacion = ? AND granja_id = ? LIMIT 1`,
      [String(porcino_id), granjaId]
    );
  if (porc.length === 0) {
    const err = new Error('El porcino indicado no existe o no pertenece a tu granja.');
    err.statusCode = 404;
    throw err;
  }

  const [res] = await pool.execute(`
    INSERT INTO eventos_reproductivos (granja_id, porcino_id, tipo_evento, fecha_evento, fecha_probable_parto, lechones_nacidos, observaciones)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `, [
    granjaId,
    porcino_id,
    tipo_evento,
    fecha_evento,
    fecha_probable_parto || null,
    lechones_nacidos || 0,
    observaciones || ''
  ]);

  return await getEventoById(res.insertId);
}

async function deleteEvento(id) {
  const granjaId = getGranjaId();
  const [res] = await pool.execute('DELETE FROM eventos_reproductivos WHERE id = ? AND granja_id = ?', [id, granjaId]);
  return res.affectedRows > 0;
}

module.exports = {
  getAllEventos,
  getEventoById,
  createEvento,
  deleteEvento
};
