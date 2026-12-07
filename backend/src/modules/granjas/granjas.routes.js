const express = require('express');
const router = express.Router();
const granjasService = require('./granjas.service');
const { verifyToken } = require('../../middlewares/auth.middleware');
const { requireSuperAdmin } = require('../../middlewares/tenantGuard');

/**
 * Endpoint para Cron diario de Vercel (protegido con Bearer CRON_SECRET)
 */
router.get('/cron/recordatorios', async (req, res, next) => {
  try {
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = String(req.headers.authorization || '');
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({
        status: 'fail',
        message: 'Cron no autorizado.'
      });
    }

    const result = await granjasService.ejecutarRecordatorios();
    res.json({ status: 'success', data: result });
  } catch (error) {
    next(error);
  }
});

// Todas las rutas administrativas requieren JWT válido + es_superadmin = true
router.use(verifyToken, requireSuperAdmin);

router.get('/resumen', async (req, res, next) => {
  try {
    const data = await granjasService.getResumen();
    res.json({ status: 'success', data });
  } catch (error) {
    next(error);
  }
});

router.get('/planes', async (req, res, next) => {
  try {
    const planes = await granjasService.getPlanes(false);
    res.json({ status: 'success', data: planes });
  } catch (error) {
    next(error);
  }
});

router.patch('/planes/:id', async (req, res, next) => {
  try {
    const updated = await granjasService.updatePlan(req.params.id, req.body || {});
    res.json({ status: 'success', message: 'Plan actualizado correctamente.', data: updated });
  } catch (error) {
    next(error);
  }
});

router.get('/pagos', async (req, res, next) => {
  try {
    const granjaId = req.query.granja_id ? Number(req.query.granja_id) : null;
    const pagos = await granjasService.getPagos({ granjaId });
    res.json({ status: 'success', data: pagos });
  } catch (error) {
    next(error);
  }
});

router.post('/recordatorios/ejecutar', async (req, res, next) => {
  try {
    const result = await granjasService.ejecutarRecordatorios();
    res.json({
      status: 'success',
      message: `Proceso ejecutado: ${result.total_enviados} recordatorio(s) procesado(s).`,
      data: result
    });
  } catch (error) {
    next(error);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const granjas = await granjasService.listarGranjas({
      filtro: req.query.filtro,
      search: req.query.search
    });
    res.json({ status: 'success', data: granjas });
  } catch (error) {
    next(error);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const created = await granjasService.crearGranjaConDemo(req.body || {});
    res.status(201).json({
      status: 'success',
      message: 'Granja y administrador creados con suscripción demo de 30 días.',
      data: created
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const granja = await granjasService.obtenerGranja(req.params.id);
    res.json({ status: 'success', data: granja });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id', async (req, res, next) => {
  try {
    const updated = await granjasService.actualizarGranja(req.params.id, req.body || {});
    res.json({ status: 'success', message: 'Granja actualizada correctamente.', data: updated });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/activar', async (req, res, next) => {
  try {
    const registrador = req.user?.id_usuario || req.user?.id || null;
    const updated = await granjasService.activarORenovarPlan(req.params.id, req.body || {}, registrador);
    res.json({
      status: 'success',
      message: 'Plan activado / renovado y pago registrado correctamente.',
      data: updated
    });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/extender', async (req, res, next) => {
  try {
    const updated = await granjasService.extenderSuscripcion(req.params.id, req.body || {});
    res.json({
      status: 'success',
      message: 'Suscripción extendida correctamente.',
      data: updated
    });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/suspender', async (req, res, next) => {
  try {
    const updated = await granjasService.suspenderGranja(req.params.id, req.body || {});
    res.json({
      status: 'success',
      message: 'Granja suspendida. Su acceso pasó a modo solo lectura.',
      data: updated
    });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/reanudar', async (req, res, next) => {
  try {
    const updated = await granjasService.reanudarGranja(req.params.id);
    res.json({
      status: 'success',
      message: 'Granja reanudada correctamente.',
      data: updated
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
