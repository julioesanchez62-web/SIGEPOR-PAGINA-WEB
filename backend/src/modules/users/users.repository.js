const { pool, getPrimaryKeyColumn, getTableColumns } = require('../../config/mysql');

let cachedUserSchema = null;

async function getUserSchema() {
  if (cachedUserSchema) return cachedUserSchema;

  const userCols = (await getTableColumns(pool, 'usuarios').catch(() => [])).map((c) => c.COLUMN_NAME);
  const idCol = userCols.includes('id_usuario')
    ? 'id_usuario'
    : userCols.includes('id')
      ? 'id'
      : (await getPrimaryKeyColumn(pool, 'usuarios', ['id_usuario', 'id'])) || 'id_usuario';

  const passCol = userCols.includes('contraseña')
    ? 'contraseña'
    : userCols.includes('password')
      ? 'password'
      : 'contraseña';

  const rolePk = (await getPrimaryKeyColumn(pool, 'roles', ['id_rol', 'id'])) || 'id_rol';

  cachedUserSchema = { idCol, passCol, rolePk };
  return cachedUserSchema;
}

function normalizeUserRow(row, includePassword = false) {
  if (!row) return null;
  const normalizedId = row.id_usuario ?? row.id;
  const normalizedPass = row.contraseña ?? row.contrasena ?? row.password;
  const base = {
    id_usuario: normalizedId,
    id: normalizedId,
    nombre: row.nombre,
    correo: row.email || row.correo,
    email: row.email || row.correo,
    usuario: row.usuario,
    idRol: row.idRol,
    rol_nombre: row.rol_nombre || 'Cliente',
    telefono: row.telefono ?? '',
    fecha_registro: row.fecha_registro,
    activo: row.activo
  };

  if (includePassword) {
    base.contraseña = normalizedPass;
    base.password = normalizedPass;
  }

  return base;
}

/**
 * Buscar usuario por correo o nombre de usuario
 */
async function findByEmailOrUsername(email, usuario) {
  try {
    const emailSeguro = email !== undefined && email !== null ? email : null;
    const usuarioSeguro = usuario !== undefined && usuario !== null ? usuario : null;
    const { rolePk } = await getUserSchema();

    const [rows] = await pool.execute(
      `SELECT u.*, COALESCE(r.nombre_rol, 'Cliente') AS rol_nombre
       FROM usuarios u
       LEFT JOIN roles r ON u.idRol = r.\`${rolePk}\`
       WHERE u.email = ? OR u.usuario = ? LIMIT 1`,
      [emailSeguro, usuarioSeguro]
    );
    return normalizeUserRow(rows[0], true);
  } catch (error) {
    console.error('Error en findByEmailOrUsername:', error.message);
    throw error;
  }
}

/**
 * Buscar usuario por ID
 */
async function getUserById(id) {
  try {
    const { idCol, rolePk } = await getUserSchema();
    const [rows] = await pool.execute(
      `SELECT u.*, COALESCE(r.nombre_rol, 'Cliente') AS rol_nombre
       FROM usuarios u
       LEFT JOIN roles r ON u.idRol = r.\`${rolePk}\`
       WHERE u.\`${idCol}\` = ? LIMIT 1`,
      [id]
    );
    return normalizeUserRow(rows[0], false);
  } catch (error) {
    console.error('Error en getUserById:', error.message);
    throw error;
  }
}

/**
 * Obtener todos los usuarios del sistema (con nombre de rol para panel administrativo)
 */
async function getAllUsers() {
  try {
    const { idCol, rolePk } = await getUserSchema();
    const [rows] = await pool.execute(
      `SELECT u.*, COALESCE(r.nombre_rol, 'Cliente') AS rol_nombre
       FROM usuarios u
       LEFT JOIN roles r ON u.idRol = r.\`${rolePk}\`
       ORDER BY u.\`${idCol}\` DESC`
    );
    return rows.map((row) => normalizeUserRow(row, false));
  } catch (error) {
    console.error('Error en getAllUsers:', error.message);
    throw error;
  }
}

/**
 * Crear nuevo usuario en la tabla 'usuarios'
 */
async function createUser(datos) {
  try {
    const { nombre, correo, email, usuario, contraseña, password, idRol, telefono } = datos;
    const { passCol } = await getUserSchema();
    const emailFinal = email || correo;
    const usuarioFinal = usuario || (emailFinal ? emailFinal.split('@')[0] : 'user_' + Date.now());
    const passwordFinal = contraseña || password;
    const telefonoFinal = (telefono !== undefined && telefono !== null && String(telefono).trim() !== '')
      ? String(telefono).trim()
      : 'Sin teléfono';

    const [result] = await pool.execute(
      `INSERT INTO usuarios (nombre, email, usuario, \`${passCol}\`, idRol, telefono, fecha_registro, activo) VALUES (?, ?, ?, ?, ?, ?, NOW(), 1)`,
      [nombre, emailFinal, usuarioFinal, passwordFinal, idRol || 4, telefonoFinal]
    );

    if (!result || !result.insertId) {
      throw new Error('La base de datos no pudo generar un ID válido para el nuevo registro.');
    }

    return await getUserById(result.insertId);
  } catch (error) {
    console.error('Error en createUser:', error.message);
    throw error;
  }
}

/**
 * Actualizar usuario completo (Maneja PUT completo)
 */
async function updateUser(id, datos) {
  try {
    const { nombre, correo, email, contraseña, password, idRol, telefono } = datos;
    const { idCol, passCol } = await getUserSchema();
    const emailFinal = email || correo;
    const passwordFinal = contraseña || password;
    let telefono_db;
    if (telefono === undefined) {
      const existing = await getUserById(id);
      telefono_db = (existing && existing.telefono !== undefined && existing.telefono !== null && String(existing.telefono).trim() !== '')
        ? String(existing.telefono).trim()
        : 'Sin teléfono';
    } else {
      telefono_db = (telefono !== null && String(telefono).trim() !== '')
        ? String(telefono).trim()
        : 'Sin teléfono';
    }

    if (passwordFinal) {
      await pool.execute(
        `UPDATE usuarios SET nombre = ?, email = ?, \`${passCol}\` = ?, idRol = ?, telefono = ? WHERE \`${idCol}\` = ?`,
        [nombre, emailFinal, passwordFinal, idRol, telefono_db, id]
      );
    } else {
      await pool.execute(
        `UPDATE usuarios SET nombre = ?, email = ?, idRol = ?, telefono = ? WHERE \`${idCol}\` = ?`,
        [nombre, emailFinal, idRol, telefono_db, id]
      );
    }

    return await getUserById(id);
  } catch (error) {
    console.error('Error en repository.updateUser (PUT):', error.message);
    throw error;
  }
}

/**
 * Actualización parcial (Maneja PATCH dinámico)
 */
async function patchUser(id, camposCambiados) {
  try {
    const { idCol, passCol } = await getUserSchema();
    const mapped = { ...camposCambiados };
    if (mapped.telefono !== undefined) {
      mapped.telefono = (mapped.telefono !== null && String(mapped.telefono).trim() !== '')
        ? String(mapped.telefono).trim()
        : 'Sin teléfono';
    }
    if (mapped.contraseña !== undefined && passCol !== 'contraseña') {
      mapped[passCol] = mapped.contraseña;
      delete mapped.contraseña;
    } else if (mapped.password !== undefined && passCol !== 'password') {
      mapped[passCol] = mapped.password;
      delete mapped.password;
    }

    const keys = Object.keys(mapped);
    if (keys.length === 0) return await getUserById(id);

    const asignaciones = keys.map((key) => `\`${key}\` = ?`).join(', ');
    const valores = Object.values(mapped);
    valores.push(id);

    const sql = `UPDATE usuarios SET ${asignaciones} WHERE \`${idCol}\` = ?`;
    await pool.execute(sql, valores);

    return await getUserById(id);
  } catch (error) {
    console.error('Error en repository.patchUser (PATCH):', error.message);
    throw error;
  }
}

/**
 * Eliminar usuario por ID
 */
async function deleteUser(id) {
  try {
    const { idCol } = await getUserSchema();
    await pool.execute(`DELETE FROM usuarios WHERE \`${idCol}\` = ?`, [id]);
    return true;
  } catch (error) {
    console.error('Error en deleteUser:', error.message);
    throw error;
  }
}

module.exports = {
  findByEmailOrUsername,
  getUserById,
  createUser,
  getAllUsers,
  updateUser,
  patchUser,
  deleteUser,
  pool
};
