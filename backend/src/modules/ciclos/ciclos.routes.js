const express = require('express');
const router = express.Router();
const repository = require('./ciclos.repository');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');

router.use(verifyToken);

// GET /api/ciclos/alertas
router.get('/alertas', async (req, res, next) => {
  try {
    const dias = req.query.dias || 15;
    const alertas = await repository.getAlertasParto(dias);
    return res.status(200).json({
      status: 'success',
      data: alertas,
      total: alertas.length
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/ciclos
router.get('/', async (req, res, next) => {
  try {
    const estado = req.query.estado || null;
    const ciclos = await repository.getAllCiclos(estado);
    return res.status(200).json({
      status: 'success',
      data: ciclos
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/ciclos
router.post('/', requireRole(['Administrador', 'Veterinario', 'Empleado']), async (req, res, next) => {
  try {
    const porcinoId = req.body.porcino_id || req.body.id_porcino;
    if (!porcinoId || !req.body.fecha_servicio) {
      return res.status(400).json({
        status: 'fail',
        message: 'La cerda (porcino_id) y la fecha_servicio son obligatorias.'
      });
    }

    const creado = await repository.createCiclo(req.body);
    return res.status(201).json({
      status: 'success',
      message: 'Ciclo reproductivo registrado con fecha probable de parto (+114 días) y sincronizado.',
      data: creado
    });
  } catch (error) {
    next(error);
  }
});

// PUT /api/ciclos/:id
router.put('/:id', requireRole(['Administrador', 'Veterinario', 'Empleado']), async (req, res, next) => {
  try {
    const actualizado = await repository.updateCiclo(req.params.id, req.body);
    return res.status(200).json({
      status: 'success',
      message: 'Ciclo reproductivo actualizado exitosamente.',
      data: actualizado
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/ciclos/:id
router.delete('/:id', requireRole(['Administrador', 'Veterinario']), async (req, res, next) => {
  try {
    await repository.deleteCiclo(req.params.id);
    return res.status(200).json({
      status: 'success',
      message: `Ciclo reproductivo #${req.params.id} eliminado correctamente.`
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
