const { AsyncLocalStorage } = require('node:async_hooks');

const tenantStorage = new AsyncLocalStorage();

/**
 * Ejecuta una función dentro de un contexto de granja (AsyncLocalStorage)
 */
function runWithTenant(context, fn) {
  return tenantStorage.run(context, fn);
}

/**
 * Obtiene el contexto de tenant actual (o null si no hay contexto activo)
 */
function getTenantContext() {
  return tenantStorage.getStore() || null;
}

/**
 * Obtiene el granja_id activo del contexto.
 * Falla cerrado con HTTP 401 si no existe granja_id válido en el contexto.
 */
function getGranjaId() {
  const store = tenantStorage.getStore();
  const granjaId = store && store.granja_id ? Number(store.granja_id) : 0;

  if (!granjaId || Number.isNaN(granjaId) || granjaId <= 0) {
    const error = new Error('Sesión sin granja asignada. Por favor, inicia sesión de nuevo.');
    error.statusCode = 401;
    throw error;
  }

  return granjaId;
}

/**
 * Indica si el usuario en el contexto actual es super administrador
 */
function isSuperAdmin() {
  return Boolean(tenantStorage.getStore()?.es_superadmin);
}

module.exports = {
  runWithTenant,
  getTenantContext,
  getGranjaId,
  isSuperAdmin
};
