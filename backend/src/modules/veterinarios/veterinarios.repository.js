/**
 * Repository del módulo de veterinarios
 * Soporta dinámicamente llaves primarias 'id' e 'id_veterinario'.
 */

const { pool, getSchemaKeys } = require('../../config/mysql');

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
 * Obtener todos los veterinarios registrados
 */
async function getAllVeterinarios() {
  try {
    const { veterinarios: vetPk } = await getSchemaKeys();
    const [rows] = await pool.execute(
      `SELECT \`${vetPk}\` AS id_veterinario, \`${vetPk}\` AS id, id_usuario, nombre, email, usuario, DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro, activo
       FROM veterinarios
       ORDER BY \`${vetPk}\` ASC`
    );
    return rows;
  } catch (error) {
    console.error('❌ Error en getAllVeterinarios:', error.message);
    throw error;
  }
}

/**
 * Obtener veterinario por su ID
 */
async function getVeterinarioById(id) {
  try {
    const { veterinarios: vetPk } = await getSchemaKeys();
    const [rows] = await pool.execute(
      `SELECT \`${vetPk}\` AS id_veterinario, \`${vetPk}\` AS id, id_usuario, nombre, email, usuario, DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro, activo
       FROM veterinarios
       WHERE \`${vetPk}\` = ?
       LIMIT 1`,
      [id]
    );
    return normalizeVetRow(rows[0]);
  } catch (error) {
    console.error('❌ Error en getVeterinarioById:', error.message);
    throw error;
  }
}

/**
 * Buscar veterinario por email o nombre de usuario
 */
async function findByEmailOrUsername(email, usuario) {
  try {
    const { veterinarios: vetPk } = await getSchemaKeys();
    const [rows] = await pool.execute(
      `SELECT \`${vetPk}\` AS id_veterinario, \`${vetPk}\` AS id, id_usuario, nombre, email, usuario, contraseña, DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha_registro, activo
       FROM veterinarios
       WHERE (LOWER(TRIM(email)) = LOWER(TRIM(?)) AND ? != '')
          OR (LOWER(TRIM(usuario)) = LOWER(TRIM(?)) AND ? != '')
       LIMIT 1`,
      [email || '', email || '', usuario || '', usuario || '']
    );
    return normalizeVetRow(rows[0]);
  } catch (error) {
    console.error('❌ Error en findByEmailOrUsername:', error.message);
    throw error;
  }
}

/**
 * Crear un nuevo veterinario
 */
async function createVeterinario(datos) {
  try {
    const { veterinarios: vetPk } = await getSchemaKeys();
    const { id, id_veterinario, id_usuario, nombre, email, usuario, contraseña, fecha_registro, activo } = datos;
    const targetId = id_veterinario || id;
    const estadoActivo = activo !== undefined && activo !== null ? Number(activo) : 1;
    const fecha = fecha_registro || new Date().toISOString().slice(0, 10);

    if (targetId && Number(targetId) > 0) {
      await pool.execute(
        `INSERT INTO veterinarios (\`${vetPk}\`, id_usuario, nombre, email, usuario, contraseña, fecha_registro, activo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [Number(targetId), id_usuario || null, nombre, email, usuario, contraseña, fecha, estadoActivo]
      );
      return await getVeterinarioById(Number(targetId));
    }

    const [res] = await pool.execute(
      `INSERT INTO veterinarios (id_usuario, nombre, email, usuario, contraseña, fecha_registro, activo)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id_usuario || null, nombre, email, usuario, contraseña, fecha, estadoActivo]
    );
    return await getVeterinarioById(res.insertId);
  } catch (error) {
    console.error('❌ Error en createVeterinario:', error.message);
    throw error;
  }
}

/**
 * Actualizar datos de un veterinario existente
 */
async function updateVeterinario(id, datos) {
  try {
    const { veterinarios: vetPk } = await getSchemaKeys();
    const { id_usuario, nombre, email, usuario, contraseña, fecha_registro, activo } = datos;
    const estadoActivo = activo !== undefined && activo !== null ? Number(activo) : 1;
    const fecha = fecha_registro || new Date().toISOString().slice(0, 10);

    if (contraseña && contraseña.trim() !== '') {
      await pool.execute(
        `UPDATE veterinarios
         SET id_usuario = COALESCE(?, id_usuario), nombre = ?, email = ?, usuario = ?, contraseña = ?, fecha_registro = ?, activo = ?
         WHERE \`${vetPk}\` = ?`,
        [id_usuario || null, nombre, email, usuario, contraseña, fecha, estadoActivo, id]
      );
    } else {
      await pool.execute(
        `UPDATE veterinarios
         SET id_usuario = COALESCE(?, id_usuario), nombre = ?, email = ?, usuario = ?, fecha_registro = ?, activo = ?
         WHERE \`${vetPk}\` = ?`,
        [id_usuario || null, nombre, email, usuario, fecha, estadoActivo, id]
      );
    }

    return await getVeterinarioById(id);
  } catch (error) {
    console.error('❌ Error en updateVeterinario:', error.message);
    throw error;
  }
}

/**
 * Eliminar un veterinario por su ID
 */
async function deleteVeterinario(id) {
  try {
    const { veterinarios: vetPk } = await getSchemaKeys();
    const [result] = await pool.execute(
      `DELETE FROM veterinarios WHERE \`${vetPk}\` = ?`,
      [id]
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
  createVeterinario,
  updateVeterinario,
  deleteVeterinario
};
