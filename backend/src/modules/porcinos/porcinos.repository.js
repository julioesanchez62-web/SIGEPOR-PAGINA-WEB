const { pool, getSchemaKeys } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

/**
 * Obtener todos los porcinos de la granja activa con nombre de veterinario y corral
 */
async function getAllPorcinos() {
  try {
    const granjaId = getGranjaId();
    const { porcinos: porcinoPk, veterinarios: vetPk, corrales: corralPk } = await getSchemaKeys();
    const [rows] = await pool.execute(`
      SELECT
        p.\`${porcinoPk}\` AS id_porcino,
        p.\`${porcinoPk}\` AS id,
        p.granja_id,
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
      LEFT JOIN veterinarios v ON p.veterinario_id = v.\`${vetPk}\` AND v.granja_id = p.granja_id
      LEFT JOIN corrales c ON p.id_corral = c.\`${corralPk}\` AND c.granja_id = p.granja_id
      WHERE p.granja_id = ?
      ORDER BY p.\`${porcinoPk}\` DESC
    `, [granjaId]);
    return rows;
  } catch (error) {
    console.error('❌ Error en getAllPorcinos:', error.message);
    throw error;
  }
}

/**
 * Obtener un porcino por su ID o Identificación dentro de la granja activa
 */
async function getPorcinoByIdOrIdentificacion(identificador) {
  try {
    const granjaId = getGranjaId();
    const { porcinos: porcinoPk, veterinarios: vetPk, corrales: corralPk } = await getSchemaKeys();
    const isNum = /^\d+$/.test(String(identificador).trim());
    const query = `
      SELECT
        p.\`${porcinoPk}\` AS id_porcino,
        p.\`${porcinoPk}\` AS id,
        p.granja_id,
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
      LEFT JOIN veterinarios v ON p.veterinario_id = v.\`${vetPk}\` AND v.granja_id = p.granja_id
      LEFT JOIN corrales c ON p.id_corral = c.\`${corralPk}\` AND c.granja_id = p.granja_id
      WHERE p.granja_id = ? AND (${isNum ? `p.\`${porcinoPk}\` = ? OR p.identificacion = ?` : 'p.identificacion = ?'})
      LIMIT 1
    `;
    const params = isNum
      ? [granjaId, Number(identificador), String(identificador)]
      : [granjaId, String(identificador)];
    const [rows] = await pool.execute(query, params);
    return rows[0] || null;
  } catch (error) {
    console.error('❌ Error en getPorcinoByIdOrIdentificacion:', error.message);
    throw error;
  }
}

async function validateTenantReferences(granjaId, vetId, corrId) {
  const { veterinarios: vetPk, corrales: corralPk } = await getSchemaKeys();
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
  if (corrId) {
    const [corrales] = await pool.execute(
      `SELECT \`${corralPk}\` FROM corrales WHERE \`${corralPk}\` = ? AND granja_id = ? LIMIT 1`,
      [Number(corrId), granjaId]
    );
    if (corrales.length === 0) {
      const err = new Error('El corral seleccionado no pertenece a esta granja.');
      err.statusCode = 400;
      throw err;
    }
  }
}

/**
 * Crear un nuevo porcino en la granja activa
 */
async function createPorcino(datos) {
  try {
    const granjaId = getGranjaId();
    const { veterinario_id, id_veterinario, id_corral, corral_id, identificacion, raza, peso, estado_salud, fecha_nacimiento, genero } = datos;
    const vetId = id_veterinario || veterinario_id;
    const corrId = id_corral || corral_id;
    const fecha_registro = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const identificacionTexto = String(identificacion || '').trim();

    await validateTenantReferences(granjaId, vetId, corrId);

    const [resultado] = await pool.execute(`
      INSERT INTO porcinos
      (granja_id, veterinario_id, id_corral, identificacion, raza, peso, estado_salud, fecha_nacimiento, genero, fecha_registro)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      granjaId,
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
 * Actualizar datos de un porcino dentro de la granja activa
 */
async function updatePorcino(id, datos) {
  try {
    const granjaId = getGranjaId();
    const { porcinos: porcinoPk } = await getSchemaKeys();
    const { veterinario_id, id_veterinario, id_corral, corral_id, identificacion, raza, peso, estado_salud, fecha_nacimiento, genero } = datos;
    const vetId = id_veterinario || veterinario_id;
    const corrId = id_corral || corral_id;
    const identificacionTexto = String(identificacion || '').trim();
    const isNumericId = /^\d+$/.test(String(id).trim());
    const whereClause = isNumericId ? `\`${porcinoPk}\` = ? AND granja_id = ?` : 'identificacion = ? AND granja_id = ?';
    const whereParam = isNumericId ? Number(id) : String(id).trim();

    await validateTenantReferences(granjaId, vetId, corrId);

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
      whereParam,
      granjaId
    ]);

    return await getPorcinoByIdOrIdentificacion(whereParam);
  } catch (error) {
    console.error('❌ Error en updatePorcino:', error.message);
    throw error;
  }
}

/**
 * Eliminar un porcino por ID o Identificación dentro de la granja activa
 */
async function deletePorcino(id) {
  try {
    const granjaId = getGranjaId();
    const { porcinos: porcinoPk } = await getSchemaKeys();
    const isNum = /^\d+$/.test(String(id).trim());
    const [result] = isNum
      ? await pool.execute(`DELETE FROM porcinos WHERE \`${porcinoPk}\` = ? AND granja_id = ?`, [Number(id), granjaId])
      : await pool.execute('DELETE FROM porcinos WHERE identificacion = ? AND granja_id = ?', [String(id).trim(), granjaId]);
    return result.affectedRows > 0;
  } catch (error) {
    console.error('❌ Error en deletePorcino:', error.message);
    throw error;
  }
}

/**
 * Obtener lista de veterinarios activos de la granja para el formulario
 */
async function getVeterinarios() {
  try {
    const granjaId = getGranjaId();
    const { veterinarios: vetPk } = await getSchemaKeys();
    const [rows] = await pool.execute(
      `SELECT \`${vetPk}\` AS id_veterinario, \`${vetPk}\` AS id, nombre, activo
       FROM veterinarios
       WHERE granja_id = ?
       ORDER BY nombre ASC`,
      [granjaId]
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
