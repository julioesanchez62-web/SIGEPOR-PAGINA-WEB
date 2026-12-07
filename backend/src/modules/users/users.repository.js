const { pool, getPrimaryKeyColumn, getTableColumns } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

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

  cachedUserSchema = {
    idCol,
    passCol,
    rolePk,
    hasGranjaId: userCols.length === 0 || userCols.includes('granja_id'),
    hasEsSuperAdmin: userCols.length === 0 || userCols.includes('es_superadmin')
  };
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
    granja_id: row.granja_id !== undefined && row.granja_id !== null ? Number(row.granja_id) : null,
    es_superadmin: Boolean(Number(row.es_superadmin || 0)),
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
 * Buscar usuario por correo o nombre de usuario (uso en login y OAuth)
 */
async function findByEmailOrUsername(email, usuario, granjaId = null) {
  try {
    const emailSeguro = email !== undefined && email !== null ? email : null;
    const usuarioSeguro = usuario !== undefined && usuario !== null ? usuario : null;
    const { rolePk } = await getUserSchema();

    const granjaFilter = granjaId ? 'AND u.granja_id = ?' : '';
    const params = granjaId ? [emailSeguro, usuarioSeguro, Number(granjaId)] : [emailSeguro, usuarioSeguro];

    const [rows] = await pool.execute(
      `SELECT u.*, COALESCE(r.nombre_rol, 'Cliente') AS rol_nombre
       FROM usuarios u
       LEFT JOIN roles r ON u.idRol = r.\`${rolePk}\`
       WHERE (u.email = ? OR u.usuario = ?) ${granjaFilter}
       LIMIT 1`,
      params
    );
    return normalizeUserRow(rows[0], true);
  } catch (error) {
    console.error('Error en findByEmailOrUsername:', error.message);
    throw error;
  }
}

/**
 * Buscar usuario por ID sin filtro de granja (uso interno exclusivo de Passport deserializeUser)
 */
async function getUserByIdUnscoped(id) {
  const { idCol, rolePk } = await getUserSchema();
  const [rows] = await pool.execute(
    `SELECT u.*, COALESCE(r.nombre_rol, 'Cliente') AS rol_nombre
     FROM usuarios u
     LEFT JOIN roles r ON u.idRol = r.\`${rolePk}\`
     WHERE u.\`${idCol}\` = ? LIMIT 1`,
    [id]
  );
  return normalizeUserRow(rows[0], false);
}

/**
 * Buscar usuario por ID dentro de la granja activa
 */
async function getUserById(id, explicitGranjaId = null) {
  try {
    const granjaId = explicitGranjaId ? Number(explicitGranjaId) : getGranjaId();
    const { idCol, rolePk } = await getUserSchema();
    const [rows] = await pool.execute(
      `SELECT u.*, COALESCE(r.nombre_rol, 'Cliente') AS rol_nombre
       FROM usuarios u
       LEFT JOIN roles r ON u.idRol = r.\`${rolePk}\`
       WHERE u.\`${idCol}\` = ? AND u.granja_id = ? LIMIT 1`,
      [id, granjaId]
    );
    return normalizeUserRow(rows[0], false);
  } catch (error) {
    console.error('Error en getUserById:', error.message);
    throw error;
  }
}

/**
 * Obtener todos los usuarios de la granja activa
 */
async function getAllUsers() {
  try {
    const granjaId = getGranjaId();
    const { idCol, rolePk } = await getUserSchema();
    const [rows] = await pool.execute(
      `SELECT u.*, COALESCE(r.nombre_rol, 'Cliente') AS rol_nombre
       FROM usuarios u
       LEFT JOIN roles r ON u.idRol = r.\`${rolePk}\`
       WHERE u.granja_id = ?
       ORDER BY u.\`${idCol}\` DESC`,
      [granjaId]
    );
    return rows.map((row) => normalizeUserRow(row, false));
  } catch (error) {
    console.error('Error en getAllUsers:', error.message);
    throw error;
  }
}

/**
 * Crear nuevo usuario en la tabla 'usuarios' asignando granja_id
 */
async function createUser(datos) {
  try {
    const { nombre, correo, email, usuario, contraseña, password, idRol, telefono } = datos;
    const granjaId = datos.granja_id ? Number(datos.granja_id) : getGranjaId();
    const { passCol } = await getUserSchema();
    const emailFinal = email || correo;
    const usuarioFinal = usuario || (emailFinal ? emailFinal.split('@')[0] : 'user_' + Date.now());
    const passwordFinal = contraseña || password;
    const telefonoFinal = (telefono !== undefined && telefono !== null && String(telefono).trim() !== '')
      ? String(telefono).trim()
      : 'Sin teléfono';

    const [result] = await pool.execute(
      `INSERT INTO usuarios (granja_id, nombre, email, usuario, \`${passCol}\`, idRol, telefono, fecha_registro, activo)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), 1)`,
      [granjaId, nombre, emailFinal, usuarioFinal, passwordFinal, idRol || 4, telefonoFinal]
    );

    if (!result || !result.insertId) {
      throw new Error('La base de datos no pudo generar un ID válido para el nuevo registro.');
    }

    return await getUserById(result.insertId, granjaId);
  } catch (error) {
    console.error('Error en createUser:', error.message);
    throw error;
  }
}

/**
 * Actualizar usuario completo (Maneja PUT completo dentro de la granja activa)
 */
async function updateUser(id, datos) {
  try {
    const granjaId = getGranjaId();
    const { nombre, correo, email, contraseña, password, idRol, telefono } = datos;
    const { idCol, passCol } = await getUserSchema();
    const emailFinal = email || correo;
    const passwordFinal = contraseña || password;
    let telefono_db;
    if (telefono === undefined) {
      const existing = await getUserById(id, granjaId);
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
        `UPDATE usuarios SET nombre = ?, email = ?, \`${passCol}\` = ?, idRol = ?, telefono = ? WHERE \`${idCol}\` = ? AND granja_id = ?`,
        [nombre, emailFinal, passwordFinal, idRol, telefono_db, id, granjaId]
      );
    } else {
      await pool.execute(
        `UPDATE usuarios SET nombre = ?, email = ?, idRol = ?, telefono = ? WHERE \`${idCol}\` = ? AND granja_id = ?`,
        [nombre, emailFinal, idRol, telefono_db, id, granjaId]
      );
    }

    return await getUserById(id, granjaId);
  } catch (error) {
    console.error('Error en repository.updateUser (PUT):', error.message);
    throw error;
  }
}

/**
 * Actualización parcial (Maneja PATCH dinámico).
 * NUNCA permite modificar granja_id ni es_superadmin.
 */
async function patchUser(id, camposCambiados) {
  try {
    const granjaId = getGranjaId();
    const { idCol, passCol } = await getUserSchema();
    const mapped = { ...camposCambiados };

    // Blindaje estricto multi-tenant: prohibido mutar granja_id, es_superadmin o PK
    delete mapped.granja_id;
    delete mapped.es_superadmin;
    delete mapped.id;
    delete mapped.id_usuario;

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
    if (keys.length === 0) return await getUserById(id, granjaId);

    const asignaciones = keys.map((key) => `\`${key}\` = ?`).join(', ');
    const valores = Object.values(mapped);
    valores.push(id, granjaId);

    const sql = `UPDATE usuarios SET ${asignaciones} WHERE \`${idCol}\` = ? AND granja_id = ?`;
    await pool.execute(sql, valores);

    return await getUserById(id, granjaId);
  } catch (error) {
    console.error('Error en repository.patchUser (PATCH):', error.message);
    throw error;
  }
}

/**
 * Eliminar usuario por ID dentro de la granja activa
 */
async function deleteUser(id) {
  try {
    const granjaId = getGranjaId();
    const { idCol } = await getUserSchema();
    await pool.execute(`DELETE FROM usuarios WHERE \`${idCol}\` = ? AND granja_id = ?`, [id, granjaId]);
    return true;
  } catch (error) {
    console.error('Error en deleteUser:', error.message);
    throw error;
  }
}

module.exports = {
  findByEmailOrUsername,
  getUserById,
  getUserByIdUnscoped,
  createUser,
  getAllUsers,
  updateUser,
  patchUser,
  deleteUser,
  pool
};
