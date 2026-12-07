const express = require('express');
const router = express.Router();
const granjasService = require('./granjas.service');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');
const { getGranjaId } = require('../../config/tenant');

/**
 * GET /api/suscripcion/mi
 * Devuelve el estado de suscripción de la granja del usuario autenticado.
 * Permitido incluso cuando la suscripción está vencida o suspendida.
 */
router.get('/mi', verifyToken, async (req, res, next) => {
  try {
    const granjaId = getGranjaId();
    const data = await granjasService.getMiSuscripcion(granjaId);
    res.json({ status: 'success', data });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/suscripcion/exportar
 * Descarga respaldo JSON completo de la granja activa (sin contraseñas).
 * Permitido exclusivamente para Administrador, incluso en modo solo lectura.
 */
router.get('/exportar', verifyToken, requireRole(['Administrador']), async (req, res, next) => {
  try {
    const granjaId = getGranjaId();
    const payload = await granjasService.exportarDatosGranja(granjaId);
    const fecha = new Date().toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sigepor-respaldo-granja-${granjaId}-${fecha}.json"`
    );
    res.json(payload);
  } catch (error) {
    next(error);
  }
});

module.exports = router;
