const { pool, getSchemaKeys } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

// --- ALIMENTACION ---
async function getAlimentos() {
  const granjaId = getGranjaId();
  const [rows] = await pool.execute(`
    SELECT id, granja_id, id_porcino, id_usuario, tipo_alimento, cantidad, DATE_FORMAT(fecha_suministro, '%Y-%m-%d') AS fecha_suministro, proveedor, corral
    FROM alimentacion
    WHERE granja_id = ?
    ORDER BY fecha_suministro DESC
  `, [granjaId]);
  return rows;
}

async function createAlimento(datos) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const { tipo_alimento, cantidad, fecha_suministro, proveedor, corral, id_porcino, id_usuario } = datos;

  if (id_porcino) {
    const [porc] = await pool.execute(
      `SELECT \`${porcinoPk}\` FROM porcinos WHERE \`${porcinoPk}\` = ? AND granja_id = ? LIMIT 1`,
      [Number(id_porcino), granjaId]
    );
    if (porc.length === 0) {
      const err = new Error('El porcino indicado no pertenece a esta granja.');
      err.statusCode = 400;
      throw err;
    }
  }

  const [res] = await pool.execute(`
    INSERT INTO alimentacion (granja_id, tipo_alimento, cantidad, fecha_suministro, proveedor, corral, id_porcino, id_usuario)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    granjaId,
    tipo_alimento,
    cantidad,
    fecha_suministro,
    proveedor || '',
    corral || '',
    id_porcino ? Number(id_porcino) : null,
    id_usuario ? Number(id_usuario) : null
  ]);
  return { id: res.insertId, granja_id: granjaId, ...datos };
}

async function deleteAlimento(id) {
  const granjaId = getGranjaId();
  const [res] = await pool.execute('DELETE FROM alimentacion WHERE id = ? AND granja_id = ?', [id, granjaId]);
  return res.affectedRows > 0;
}

// --- CORRALES ---
async function getCorrales() {
  const granjaId = getGranjaId();
  const { corrales: corralPk } = await getSchemaKeys();
  const [rows] = await pool.execute(
    `SELECT \`${corralPk}\` AS id_corral, \`${corralPk}\` AS id, granja_id, nombre, capacidad, tipo_alimentacion, estado_limpieza, ubicacion
     FROM corrales
     WHERE granja_id = ?
     ORDER BY \`${corralPk}\` ASC`,
    [granjaId]
  );
  return rows;
}

async function createCorral(datos) {
  const granjaId = getGranjaId();
  const { nombre, capacidad, tipo_alimentacion, estado_limpieza, ubicacion } = datos;
  const [res] = await pool.execute(`
    INSERT INTO corrales (granja_id, nombre, capacidad, tipo_alimentacion, estado_limpieza, ubicacion)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [granjaId, nombre, capacidad || 10, tipo_alimentacion || 'Balanceado', estado_limpieza || 'Limpio', ubicacion || 'Granja Principal']);
  return { id_corral: res.insertId, id: res.insertId, granja_id: granjaId, ...datos };
}

// --- PROVEEDORES ---
async function getProveedores() {
  const granjaId = getGranjaId();
  const [rows] = await pool.execute('SELECT * FROM proveedores WHERE granja_id = ? ORDER BY nombre ASC', [granjaId]);
  return rows;
}

async function createProveedor(datos) {
  const granjaId = getGranjaId();
  const { nombre, telefono, email, direccion } = datos;
  const [res] = await pool.execute(`
    INSERT INTO proveedores (granja_id, nombre, telefono, email, direccion)
    VALUES (?, ?, ?, ?, ?)
  `, [granjaId, nombre, telefono || '', email || '', direccion || '']);
  return { id: res.insertId, granja_id: granjaId, ...datos };
}

module.exports = {
  getAlimentos,
  createAlimento,
  deleteAlimento,
  getCorrales,
  createCorral,
  getProveedores,
  createProveedor
};
