const { pool, ensureMultiTenantSchema } = require('../config/mysql');
const { runWithTenant } = require('../config/tenant');
const { calcularEstado, getBogotaTodayStr } = require('../utils/suscripcion.utils');

const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

async function defaultGetSuscripcionPorGranja(granjaId) {
  await ensureMultiTenantSchema();
  const [rows] = await pool.execute(
    `SELECT s.id, s.granja_id, s.plan_id, s.estado, s.fecha_inicio, s.fecha_fin, g.activa AS granja_activa
     FROM suscripciones s
     INNER JOIN granjas g ON s.granja_id = g.id
     WHERE s.granja_id = ?
     LIMIT 1`,
    [Number(granjaId)]
  );
  return rows[0] || null;
}

/**
 * Factory de middleware tenantGuard (inyectable para pruebas unitarias)
 */
function createTenantGuard({
  getSuscripcionPorGranja = defaultGetSuscripcionPorGranja,
  getHoyBogota = getBogotaTodayStr
} = {}) {
  return async function tenantGuard(req, res, next) {
    if (!req.user || !req.user.granja_id || Number(req.user.granja_id) <= 0) {
      return res.status(401).json({
        status: 'fail',
        message: 'Token desactualizado sin granja asignada. Por favor, inicia sesión de nuevo.'
      });
    }

    const granjaId = Number(req.user.granja_id);
    const esSuperAdmin = Boolean(req.user.es_superadmin);
    const tenantCtx = {
      granja_id: granjaId,
      es_superadmin: esSuperAdmin,
      user_id: req.user.id_usuario || req.user.id || null,
      idRol: req.user.idRol || null
    };

    // El super administrador nunca se bloquea
    if (esSuperAdmin) {
      return runWithTenant(tenantCtx, next);
    }

    const method = String(req.method || 'GET').toUpperCase();
    const urlPath = String(req.originalUrl || req.url || '');
    const isSuscripcionRoute = /^\/(?:api\/)?suscripcion(?:\/|\?|$)/i.test(urlPath);

    if (READ_ONLY_METHODS.has(method) || isSuscripcionRoute) {
      return runWithTenant(tenantCtx, next);
    }

    try {
      const suscripcion = await getSuscripcionPorGranja(granjaId);

      if (suscripcion && Number(suscripcion.granja_activa) === 0) {
        return res.status(402).json({
          status: 'fail',
          estado_suscripcion: 'suspendida',
          contacto_soporte: 'sigeporsoporte@gmail.com',
          message: 'Tu granja se encuentra suspendida. Solo tienes acceso de lectura hasta reactivar la suscripción (soporte: sigeporsoporte@gmail.com).'
        });
      }

      const estadoEfectivo = calcularEstado(suscripcion, getHoyBogota());
      if (estadoEfectivo === 'vencida' || estadoEfectivo === 'suspendida') {
        const msg = estadoEfectivo === 'suspendida'
          ? 'Tu granja se encuentra suspendida. Contacta a sigeporsoporte@gmail.com para reactivarla.'
          : 'Tu suscripción ha vencido. Solo tienes acceso de lectura y exportación hasta renovar tu plan en sigeporsoporte@gmail.com.';
        return res.status(402).json({
          status: 'fail',
          estado_suscripcion: estadoEfectivo,
          contacto_soporte: 'sigeporsoporte@gmail.com',
          message: msg
        });
      }

      return runWithTenant(tenantCtx, next);
    } catch (error) {
      return next(error);
    }
  };
}

const tenantGuard = createTenantGuard();

/**
 * Middleware exclusivo para Super Administrador
 */
function requireSuperAdmin(req, res, next) {
  if (!req.user || !req.user.es_superadmin) {
    return res.status(403).json({
      status: 'fail',
      message: 'Acceso restringido. Esta acción es exclusiva para el Super Administrador.'
    });
  }
  return next();
}

module.exports = {
  createTenantGuard,
  tenantGuard,
  requireSuperAdmin
};
