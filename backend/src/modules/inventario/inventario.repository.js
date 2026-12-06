const { pool, getSchemaKeys } = require('../../config/mysql');

// --- ALIMENTACION ---
async function getAlimentos() {
  const [rows] = await pool.execute(`
    SELECT id, id_porcino, id_usuario, tipo_alimento, cantidad, DATE_FORMAT(fecha_suministro, '%Y-%m-%d') AS fecha_suministro, proveedor, corral
    FROM alimentacion
    ORDER BY fecha_suministro DESC
  `);
  return rows;
}

async function createAlimento(datos) {
  const { tipo_alimento, cantidad, fecha_suministro, proveedor, corral, id_porcino, id_usuario } = datos;
  const [res] = await pool.execute(`
    INSERT INTO alimentacion (tipo_alimento, cantidad, fecha_suministro, proveedor, corral, id_porcino, id_usuario)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `, [
    tipo_alimento, 
    cantidad, 
    fecha_suministro, 
    proveedor || '', 
    corral || '', 
    id_porcino ? Number(id_porcino) : null, 
    id_usuario ? Number(id_usuario) : null
  ]);
  return { id: res.insertId, ...datos };
}

async function deleteAlimento(id) {
  const [res] = await pool.execute('DELETE FROM alimentacion WHERE id = ?', [id]);
  return res.affectedRows > 0;
}

// --- CORRALES ---
async function getCorrales() {
  const { corrales: corralPk } = await getSchemaKeys();
  const [rows] = await pool.execute(`SELECT \`${corralPk}\` AS id_corral, \`${corralPk}\` AS id, nombre, capacidad, tipo_alimentacion, estado_limpieza, ubicacion FROM corrales ORDER BY \`${corralPk}\` ASC`);
  return rows;
}

async function createCorral(datos) {
  const { nombre, capacidad, tipo_alimentacion, estado_limpieza, ubicacion } = datos;
  const [res] = await pool.execute(`
    INSERT INTO corrales (nombre, capacidad, tipo_alimentacion, estado_limpieza, ubicacion)
    VALUES (?, ?, ?, ?, ?)
  `, [nombre, capacidad || 10, tipo_alimentacion || 'Balanceado', estado_limpieza || 'Limpio', ubicacion || 'Granja Principal']);
  return { id_corral: res.insertId, id: res.insertId, ...datos };
}

// --- PROVEEDORES ---
async function getProveedores() {
  const [rows] = await pool.execute('SELECT * FROM proveedores ORDER BY nombre ASC');
  return rows;
}

async function createProveedor(datos) {
  const { nombre, telefono, email, direccion } = datos;
  const [res] = await pool.execute(`
    INSERT INTO proveedores (nombre, telefono, email, direccion)
    VALUES (?, ?, ?, ?)
  `, [nombre, telefono || '', email || '', direccion || '']);
  return { id: res.insertId, ...datos };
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
