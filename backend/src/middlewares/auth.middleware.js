/**
 * Middleware de Autenticación JWT, Multi-Tenant Guard y Control de Acceso por Roles (RBAC)
 * SIGEPOR
 */

const jwt = require('jsonwebtoken');
const { jwtSecret } = require('../config/env');
const { tenantGuard } = require('./tenantGuard');

const JWT_SECRET = jwtSecret || process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET no está configurado en el archivo .env');
}

// Mapeo de Roles del sistema
const ROLES = {
  1: 'Administrador',
  2: 'Empleado',
  3: 'Veterinario',
  4: 'Cliente'
};

/**
 * Verificar token JWT de la solicitud y ejecutar tenantGuard
 */
function verifyToken(req, res, next) {
  const authHeader = req.headers['authorization'] || req.headers['x-access-token'];
  let token = null;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  } else if (typeof authHeader === 'string') {
    token = authHeader;
  }

  if (!token) {
    return res.status(401).json({
      status: 'fail',
      message: 'Acceso denegado. Se requiere un token de autenticación.'
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    if (!decoded.granja_id || Number(decoded.granja_id) <= 0) {
      return res.status(401).json({
        status: 'fail',
        message: 'Sesión desactualizada sin granja asignada. Por favor, inicia sesión de nuevo.'
      });
    }

    req.user = {
      ...decoded,
      granja_id: Number(decoded.granja_id),
      es_superadmin: Boolean(decoded.es_superadmin),
      rolNombre: ROLES[decoded.idRol] || 'Usuario'
    };

    return tenantGuard(req, res, next);
  } catch (error) {
    return res.status(401).json({
      status: 'fail',
      message: 'Token de sesión inválido o expirado. Por favor, inicie sesión nuevamente.'
    });
  }
}

/**
 * Middleware para requerir roles específicos (RBAC)
 * @param {Array<number|string>} allowedRoles Lista de IDs o Nombres de rol permitidos
 */
function requireRole(allowedRoles = []) {
  return (req, res, next) => {
    if (!req.user || !req.user.idRol) {
      return res.status(401).json({
        status: 'fail',
        message: 'Acceso no autorizado. Debe autenticarse primero.'
      });
    }

    const userRolId = Number(req.user.idRol);
    const userRolNombre = req.user.rolNombre;

    const hasPermission = allowedRoles.some(role => {
      if (typeof role === 'number') return role === userRolId;
      if (typeof role === 'string') return role.toLowerCase() === (userRolNombre || '').toLowerCase();
      return false;
    });

    if (!hasPermission) {
      return res.status(403).json({
        status: 'fail',
        message: `Acceso restringido. Su rol actual (${userRolNombre || 'Sin rol'}) no tiene permisos para esta acción.`
      });
    }

    next();
  };
}

module.exports = {
  verifyToken,
  requireRole,
  ROLES,
  JWT_SECRET
};
