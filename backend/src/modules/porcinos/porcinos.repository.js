/**
 * Repository del módulo de porcinos
 * Soporta dinámicamente llaves primarias 'id' e 'id_*' en porcinos, veterinarios y corrales.
 */

const { pool, getSchemaKeys } = require('../../config/mysql');

/**
 * Obtener todos los porcinos registrados con nombre de veterinario y corral asignado
 */
async function getAllPorcinos() {
  try {
    const { porcinos: porcinoPk, veterinarios: vetPk, corrales: corralPk } = await getSchemaKeys();
    const [rows] = await pool.execute(`
      SELECT
        p.\`${porcinoPk}\` AS id_porcino,
        p.\`${porcinoPk}\` AS id,
        p.identificacion,
        p.raza,
        p.peso,
        p.estado_salud,
        DATE_FORMAT(p.fecha_nacimiento, '%Y-%m-%d') AS fecha_nacimiento,
        p.genero,
        p.veterinario_id,
        p.id_corral,
        DATE_FORMAT(p.fecha_registro, '%Y-%m-%d %H:%i:%s') AS fecha_registro,
        v.nombre AS veterinario_nombre,
        c.nombre AS corral_nombre
      FROM porcinos p
      LEFT JOIN veterinarios v ON p.veterinario_id = v.\`${vetPk}\`
      LEFT JOIN corrales c ON p.id_corral = c.\`${corralPk}\`
      ORDER BY p.\`${porcinoPk}\` DESC
    `);
    return rows;
  } catch (error) {
    console.error('❌ Error en getAllPorcinos:', error.message);
    throw error;
  }
}

/**
 * Obtener un porcino por su ID o Identificación
 */
async function getPorcinoByIdOrIdentificacion(identificador) {
  try {
    const { porcinos: porcinoPk, veterinarios: vetPk, corrales: corralPk } = await getSchemaKeys();
    const isNum = Number.isInteger(Number(identificador)) && String(identificador).trim() !== '' && !isNaN(identificador);
    const query = `
      SELECT
        p.\`${porcinoPk}\` AS id_porcino,
        p.\`${porcinoPk}\` AS id,
        p.identificacion,
        p.raza,
        p.peso,
        p.estado_salud,
        DATE_FORMAT(p.fecha_nacimiento, '%Y-%m-%d') AS fecha_nacimiento,
        p.genero,
        p.veterinario_id,
        p.id_corral,
        DATE_FORMAT(p.fecha_registro, '%Y-%m-%d %H:%i:%s') AS fecha_registro,
        v.nombre AS veterinario_nombre,
        c.nombre AS corral_nombre
      FROM porcinos p
      LEFT JOIN veterinarios v ON p.veterinario_id = v.\`${vetPk}\`
      LEFT JOIN corrales c ON p.id_corral = c.\`${corralPk}\`
      WHERE ${isNum ? `p.\`${porcinoPk}\` = ? OR p.identificacion = ?` : 'p.identificacion = ?'}
      LIMIT 1
    `;
    const params = isNum ? [Number(identificador), String(identificador)] : [String(identificador)];
    const [rows] = await pool.execute(query, params);
    return rows[0] || null;
  } catch (error) {
    console.error('❌ Error en getPorcinoByIdOrIdentificacion:', error.message);
    throw error;
  }
}

/**
 * Crear un nuevo porcino
 */
async function createPorcino(datos) {
  try {
    const { veterinario_id, id_veterinario, id_corral, corral_id, identificacion, raza, peso, estado_salud, fecha_nacimiento, genero } = datos;
    const vetId = id_veterinario || veterinario_id;
    const corrId = id_corral || corral_id;
    const fecha_registro = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const identificacionTexto = String(identificacion || '').trim();

    const [resultado] = await pool.execute(`
      INSERT INTO porcinos
      (veterinario_id, id_corral, identificacion, raza, peso, estado_salud, fecha_nacimiento, genero, fecha_registro)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      vetId ? Number(vetId) : null,
      corrId ? Number(corrId) : null,
      identificacionTexto,
      String(raza || '').trim(),
      parseFloat(peso),
      String(estado_salud || 'Saludable').trim(),
      String(fecha_nacimiento).slice(0, 10),
      String(genero || 'Macho').trim(),
      fecha_registro
    ]);

    return await getPorcinoByIdOrIdentificacion(resultado.insertId);
  } catch (error) {
    console.error('❌ Error en createPorcino:', error.message);
    throw error;
  }
}

/**
 * Actualizar datos de un porcino
 */
async function updatePorcino(id, datos) {
  try {
    const { porcinos: porcinoPk } = await getSchemaKeys();
    const { veterinario_id, id_veterinario, id_corral, corral_id, identificacion, raza, peso, estado_salud, fecha_nacimiento, genero } = datos;
    const vetId = id_veterinario || veterinario_id;
    const corrId = id_corral || corral_id;
    const identificacionTexto = String(identificacion || '').trim();
    const isNumericId = /^\d+$/.test(String(id).trim());
    const whereClause = isNumericId ? `\`${porcinoPk}\` = ?` : 'identificacion = ?';
    const whereParam = isNumericId ? Number(id) : String(id).trim();

    await pool.execute(`
      UPDATE porcinos
      SET
        veterinario_id = ?,
        id_corral = ?,
        identificacion = ?,
        raza = ?,
        peso = ?,
        estado_salud = ?,
        fecha_nacimiento = ?,
        genero = ?
      WHERE ${whereClause}
    `, [
      vetId ? Number(vetId) : null,
      corrId ? Number(corrId) : null,
      identificacionTexto,
      String(raza || '').trim(),
      parseFloat(peso),
      String(estado_salud || 'Saludable').trim(),
      String(fecha_nacimiento).slice(0, 10),
      String(genero || 'Macho').trim(),
      whereParam
    ]);

    return await getPorcinoByIdOrIdentificacion(whereParam);
  } catch (error) {
    console.error('❌ Error en updatePorcino:', error.message);
    throw error;
  }
}

/**
 * Eliminar un porcino por ID o Identificación
 */
async function deletePorcino(id) {
  try {
    const { porcinos: porcinoPk } = await getSchemaKeys();
    const isNum = /^\d+$/.test(String(id).trim());
    const [result] = isNum
      ? await pool.execute(`DELETE FROM porcinos WHERE \`${porcinoPk}\` = ?`, [Number(id)])
      : await pool.execute('DELETE FROM porcinos WHERE identificacion = ?', [String(id).trim()]);
    return result.affectedRows > 0;
  } catch (error) {
    console.error('❌ Error en deletePorcino:', error.message);
    throw error;
  }
}

/**
 * Obtener lista de veterinarios activos para el formulario
 */
async function getVeterinarios() {
  try {
    const { veterinarios: vetPk } = await getSchemaKeys();
    const [rows] = await pool.execute(
      `SELECT \`${vetPk}\` AS id_veterinario, \`${vetPk}\` AS id, nombre, activo FROM veterinarios ORDER BY nombre ASC`
    );
    return rows;
  } catch (error) {
    console.error('❌ Error en getVeterinarios:', error.message);
    throw error;
  }
}

module.exports = {
  getAllPorcinos,
  getPorcinoByIdOrIdentificacion,
  createPorcino,
  updatePorcino,
  deletePorcino,
  getVeterinarios
};
