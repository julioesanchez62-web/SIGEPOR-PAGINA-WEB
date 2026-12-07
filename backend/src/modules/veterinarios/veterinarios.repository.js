const { pool, getSchemaKeys } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

function normalizeVetRow(row) {
  if (!row) return null;
  const vetId = row.id_veterinario ?? row.id;
  return {
    ...row,
    id_veterinario: vetId,
    id: vetId
  };
}

/**
 * Obtener todos los veterinarios de la granja activa
 */
async function getAllVeterinarios() {
  try {
    const granjaId = getGranjaId();
    const { veterinarios: vetPk } = await getSchemaKeys();
    const [rows] = await pool.execute(
      `SELECT \`${vetPk}\` AS id_veterinario, \`${vetPk}\` AS id, granja_id, id_usuario, nombre, email, usuario, DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro, activo
       FROM veterinarios
       WHERE granja_id = ?
       ORDER BY \`${vetPk}\` ASC`,
      [granjaId]
    );
    return rows;
  } catch (error) {
    console.error('❌ Error en getAllVeterinarios:', error.message);
    throw error;
  }
}

/**
 * Obtener veterinario por su ID dentro de la granja activa
 */
async function getVeterinarioById(id, explicitGranjaId = null) {
  try {
    const granjaId = explicitGranjaId ? Number(explicitGranjaId) : getGranjaId();
    const { veterinarios: vetPk } = await getSchemaKeys();
    const [rows] = await pool.execute(
      `SELECT \`${vetPk}\` AS id_veterinario, \`${vetPk}\` AS id, granja_id, id_usuario, nombre, email, usuario, DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro, activo
       FROM veterinarios
       WHERE \`${vetPk}\` = ? AND granja_id = ?
       LIMIT 1`,
      [id, granjaId]
    );
    return normalizeVetRow(rows[0]);
  } catch (error) {
    console.error('❌ Error en getVeterinarioById:', error.message);
    throw error;
  }
}

/**
 * Buscar veterinario por email o nombre de usuario sin filtro de granja (uso exclusivo en login)
 */
async function findByEmailOrUsernameUnscoped(email, usuario) {
  const { veterinarios: vetPk } = await getSchemaKeys();
  const [rows] = await pool.execute(
    `SELECT \`${vetPk}\` AS id_veterinario, \`${vetPk}\` AS id, granja_id, id_usuario, nombre, email, usuario, contraseña, DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro, activo
     FROM veterinarios
     WHERE (LOWER(TRIM(email)) = LOWER(TRIM(?)) AND ? != '')
        OR (LOWER(TRIM(usuario)) = LOWER(TRIM(?)) AND ? != '')
     LIMIT 1`,
    [email || '', email || '', usuario || '', usuario || '']
  );
  return normalizeVetRow(rows[0]);
}

/**
 * Buscar veterinario por email o nombre de usuario dentro de la granja activa
 */
async function findByEmailOrUsername(email, usuario, explicitGranjaId = null) {
  try {
    const granjaId = explicitGranjaId ? Number(explicitGranjaId) : getGranjaId();
    const { veterinarios: vetPk } = await getSchemaKeys();
    const [rows] = await pool.execute(
      `SELECT \`${vetPk}\` AS id_veterinario, \`${vetPk}\` AS id, granja_id, id_usuario, nombre, email, usuario, contraseña, DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro, activo
       FROM veterinarios
       WHERE granja_id = ?
         AND ((LOWER(TRIM(email)) = LOWER(TRIM(?)) AND ? != '')
           OR (LOWER(TRIM(usuario)) = LOWER(TRIM(?)) AND ? != ''))
       LIMIT 1`,
      [granjaId, email || '', email || '', usuario || '', usuario || '']
    );
    return normalizeVetRow(rows[0]);
  } catch (error) {
    console.error('❌ Error en findByEmailOrUsername:', error.message);
    throw error;
  }
}

/**
 * Crear un nuevo veterinario asignando granja_id
 */
async function createVeterinario(datos) {
  try {
    const granjaId = datos.granja_id ? Number(datos.granja_id) : getGranjaId();
    const { veterinarios: vetPk } = await getSchemaKeys();
    const { id, id_veterinario, id_usuario, nombre, email, usuario, contraseña, fecha_registro, activo } = datos;
    const targetId = id_veterinario || id;
    const estadoActivo = activo !== undefined && activo !== null ? Number(activo) : 1;
    const fecha = fecha_registro || new Date().toISOString().slice(0, 10);

    if (targetId && Number(targetId) > 0) {
      await pool.execute(
        `INSERT INTO veterinarios (\`${vetPk}\`, granja_id, id_usuario, nombre, email, usuario, contraseña, fecha_registro, activo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [Number(targetId), granjaId, id_usuario || null, nombre, email, usuario, contraseña, fecha, estadoActivo]
      );
      return await getVeterinarioById(Number(targetId), granjaId);
    }

    const [res] = await pool.execute(
      `INSERT INTO veterinarios (granja_id, id_usuario, nombre, email, usuario, contraseña, fecha_registro, activo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [granjaId, id_usuario || null, nombre, email, usuario, contraseña, fecha, estadoActivo]
    );
    return await getVeterinarioById(res.insertId, granjaId);
  } catch (error) {
    console.error('❌ Error en createVeterinario:', error.message);
    throw error;
  }
}

/**
 * Actualizar datos de un veterinario existente dentro de la granja activa
 */
async function updateVeterinario(id, datos) {
  try {
    const granjaId = getGranjaId();
    const { veterinarios: vetPk } = await getSchemaKeys();
    const { id_usuario, nombre, email, usuario, contraseña, fecha_registro, activo } = datos;
    const estadoActivo = activo !== undefined && activo !== null ? Number(activo) : 1;
    const fecha = fecha_registro || new Date().toISOString().slice(0, 10);

    if (contraseña && contraseña.trim() !== '') {
      await pool.execute(
        `UPDATE veterinarios
         SET id_usuario = COALESCE(?, id_usuario), nombre = ?, email = ?, usuario = ?, contraseña = ?, fecha_registro = ?, activo = ?
         WHERE \`${vetPk}\` = ? AND granja_id = ?`,
        [id_usuario || null, nombre, email, usuario, contraseña, fecha, estadoActivo, id, granjaId]
      );
    } else {
      await pool.execute(
        `UPDATE veterinarios
         SET id_usuario = COALESCE(?, id_usuario), nombre = ?, email = ?, usuario = ?, fecha_registro = ?, activo = ?
         WHERE \`${vetPk}\` = ? AND granja_id = ?`,
        [id_usuario || null, nombre, email, usuario, fecha, estadoActivo, id, granjaId]
      );
    }

    return await getVeterinarioById(id, granjaId);
  } catch (error) {
    console.error('❌ Error en updateVeterinario:', error.message);
    throw error;
  }
}

/**
 * Eliminar un veterinario por su ID dentro de la granja activa
 */
async function deleteVeterinario(id) {
  try {
    const granjaId = getGranjaId();
    const { veterinarios: vetPk } = await getSchemaKeys();
    const [result] = await pool.execute(
      `DELETE FROM veterinarios WHERE \`${vetPk}\` = ? AND granja_id = ?`,
      [id, granjaId]
    );
    return result.affectedRows > 0;
  } catch (error) {
    console.error('❌ Error en deleteVeterinario:', error.message);
    throw error;
  }
}

module.exports = {
  getAllVeterinarios,
  getVeterinarioById,
  findByEmailOrUsername,
  findByEmailOrUsernameUnscoped,
  createVeterinario,
  updateVeterinario,
  deleteVeterinario
};
