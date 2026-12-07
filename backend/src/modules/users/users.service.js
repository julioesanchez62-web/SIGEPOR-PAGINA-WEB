const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const usersRepository = require('./users.repository');
const veterinariosRepository = require('../veterinarios/veterinarios.repository');
const { JWT_SECRET, ROLES } = require('../../middlewares/auth.middleware');
const { getGranjaId } = require('../../config/tenant');

/**
 * Crear un nuevo usuario en el sistema con contraseña encriptada (Bcrypt)
 */
async function createUser(datosOParam, correoArg, contrasenaArg, idRolArg) {
  let nombre, correo, usuario, contraseña, idRol, telefono, granja_id;

  if (typeof datosOParam === 'object' && datosOParam !== null) {
    nombre = datosOParam.nombre;
    correo = datosOParam.correo;
    usuario = datosOParam.usuario;
    contraseña = datosOParam.contraseña;
    idRol = datosOParam.idRol;
    telefono = datosOParam.telefono;
    granja_id = datosOParam.granja_id;
  } else {
    nombre = datosOParam;
    correo = correoArg;
    contraseña = contrasenaArg;
    idRol = idRolArg;
  }

  const granjaFinal = granja_id ? Number(granja_id) : getGranjaId();
  const rolDefecto = Number(idRol) || 2;
  const salt = await bcrypt.genSalt(10);
  const hashContrasena = await bcrypt.hash(contraseña, salt);
  const telefonoSeguro = (telefono !== undefined && telefono !== null && String(telefono).trim() !== '')
    ? String(telefono).trim()
    : 'Sin teléfono';

  const nuevoUsuario = await usersRepository.createUser({
    nombre,
    correo,
    usuario: usuario || (correo ? correo.split('@')[0] : 'user_' + Date.now()),
    contraseña: hashContrasena,
    idRol: rolDefecto,
    telefono: telefonoSeguro,
    granja_id: granjaFinal
  });

  // Si se registra con rol 3 (Veterinario), sincronizar con la tabla veterinarios de la misma granja
  if (rolDefecto === 3) {
    try {
      const usuarioDefecto = (correo || '').split('@')[0];
      const vetExistente = await veterinariosRepository.findByEmailOrUsername(correo, usuarioDefecto, granjaFinal);
      if (!vetExistente) {
        await veterinariosRepository.createVeterinario({
          nombre,
          email: correo,
          usuario: usuarioDefecto,
          contraseña: hashContrasena,
          fecha_registro: new Date().toISOString().slice(0, 10),
          activo: 1,
          granja_id: granjaFinal
        });
      }
    } catch (e) {
      console.warn('⚠️ Sincronización secundaria a tabla veterinarios omitida:', e.message);
    }
  }

  return nuevoUsuario;
}

/**
 * Lógica para iniciar sesión con Bcrypt y generación de Token JWT (incluye granja_id y es_superadmin)
 */
async function loginUser(identificador, contraseña) {
  let usuario = await usersRepository.findByEmailOrUsername(identificador);

  if (!usuario) {
    const vet = await veterinariosRepository.findByEmailOrUsernameUnscoped(identificador, identificador);
    if (vet && Number(vet.activo) !== 0) {
      usuario = {
        id: vet.id,
        nombre: vet.nombre,
        email: vet.email,
        correo: vet.email,
        usuario: vet.usuario,
        contraseña: vet.contraseña,
        idRol: 3,
        granja_id: vet.granja_id,
        es_superadmin: false
      };
    }
  }

  if (!usuario) return null;

  if (usuario.activo !== undefined && (Number(usuario.activo) === 0 || usuario.activo === false)) {
    const error = new Error('Acceso denegado: El usuario se encuentra inactivo en el sistema. Contacte al administrador.');
    error.statusCode = 403;
    throw error;
  }

  const contrasenaBD = usuario.contraseña || usuario.password;

  let passwordMatch = false;
  if (contrasenaBD && (contrasenaBD.startsWith('$2a$') || contrasenaBD.startsWith('$2b$'))) {
    passwordMatch = await bcrypt.compare(contraseña, contrasenaBD);
  } else {
    passwordMatch = false;
  }

  if (!passwordMatch) return null;

  if (!usuario.granja_id || Number(usuario.granja_id) <= 0) {
    const error = new Error('Tu cuenta no tiene una granja asignada. Contacta al administrador.');
    error.statusCode = 401;
    throw error;
  }

  const idRolCalculado = usuario.idRol || 2;
  const granjaId = Number(usuario.granja_id);
  const esSuperAdmin = Boolean(usuario.es_superadmin);

  const tokenPayload = {
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.correo || usuario.email,
    idRol: idRolCalculado,
    rolNombre: ROLES[idRolCalculado] || 'Empleado',
    granja_id: granjaId,
    es_superadmin: esSuperAdmin
  };

  const token = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: '24h' });

  const { contraseña: _, password: __, ...userClean } = usuario;

  return {
    ...userClean,
    idRol: idRolCalculado,
    rolNombre: ROLES[idRolCalculado] || 'Empleado',
    granja_id: granjaId,
    es_superadmin: esSuperAdmin,
    token
  };
}

async function getAllUsers() {
  return await usersRepository.getAllUsers();
}

async function getUserById(id) {
  return await usersRepository.getUserById(id);
}

async function updateUser(id, datosActualizados) {
  if (datosActualizados.contraseña && !datosActualizados.contraseña.startsWith('$2a$') && !datosActualizados.contraseña.startsWith('$2b$')) {
    const salt = await bcrypt.genSalt(10);
    datosActualizados.contraseña = await bcrypt.hash(datosActualizados.contraseña, salt);
  }

  const usuarioActualizado = await usersRepository.updateUser(id, datosActualizados);

  if (usuarioActualizado && Number(usuarioActualizado.idRol) === 3) {
    try {
      const granjaId = usuarioActualizado.granja_id || getGranjaId();
      const usuarioDefecto = (usuarioActualizado.correo || '').split('@')[0];
      const vetExistente = await veterinariosRepository.findByEmailOrUsername(usuarioActualizado.correo, usuarioDefecto, granjaId);
      if (!vetExistente) {
        await veterinariosRepository.createVeterinario({
          nombre: usuarioActualizado.nombre,
          email: usuarioActualizado.correo,
          usuario: usuarioDefecto,
          contraseña: usuarioActualizado.contraseña,
          fecha_registro: new Date().toISOString().slice(0, 10),
          activo: 1,
          granja_id: granjaId
        });
      }
    } catch (e) {
      console.warn('⚠️ Sincronización secundaria a tabla veterinarios omitida:', e.message);
    }
  }

  return usuarioActualizado;
}

async function patchUser(id, camposCambiados) {
  return await usersRepository.patchUser(id, camposCambiados);
}

async function deleteUser(id) {
  return await usersRepository.deleteUser(id);
}

module.exports = {
  createUser,
  loginUser,
  getAllUsers,
  getUserById,
  updateUser,
  patchUser,
  deleteUser
};
