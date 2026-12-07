const express = require('express');
const router = express.Router();
const repository = require('./lotes.repository');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');

router.use(verifyToken);

// GET /api/lotes
router.get('/', async (req, res, next) => {
  try {
    const lotes = await repository.getAllLotes();
    return res.status(200).json({
      status: 'success',
      data: lotes
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/lotes/:id
router.get('/:id', async (req, res, next) => {
  try {
    const lote = await repository.getLoteById(req.params.id);
    if (!lote) {
      return res.status(404).json({
        status: 'fail',
        message: `El lote #${req.params.id} no fue encontrado.`
      });
    }
    return res.status(200).json({
      status: 'success',
      data: lote
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/lotes
router.post('/', requireRole(['Administrador', 'Veterinario', 'Empleado']), async (req, res, next) => {
  try {
    const { codigo, nombre } = req.body;
    if (!codigo || !nombre) {
      return res.status(400).json({
        status: 'fail',
        message: 'El código y el nombre del lote son obligatorios.'
      });
    }

    const lote = await repository.createLote(req.body);
    return res.status(201).json({
      status: 'success',
      message: 'Lote creado exitosamente.',
      data: lote
    });
  } catch (error) {
    next(error);
  }
});

// PUT /api/lotes/:id
router.put('/:id', requireRole(['Administrador', 'Veterinario', 'Empleado']), async (req, res, next) => {
  try {
    const lote = await repository.updateLote(req.params.id, req.body);
    return res.status(200).json({
      status: 'success',
      message: 'Lote actualizado exitosamente.',
      data: lote
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/lotes/:id/porcinos (Traslado único de lote activo)
router.post('/:id/porcinos', requireRole(['Administrador', 'Veterinario', 'Empleado']), async (req, res, next) => {
  try {
    const porcinoId = req.body.porcino_id || req.body.id_porcino;
    if (!porcinoId) {
      return res.status(400).json({
        status: 'fail',
        message: 'Debe especificar porcino_id para asignar al lote.'
      });
    }

    const result = await repository.assignPorcinoToLote(req.params.id, req.body);
    const msg = result.trasladado_desde_lote_id
      ? `Porcino trasladado automáticamente desde el lote #${result.trasladado_desde_lote_id} al nuevo lote activo.`
      : 'Porcino asignado al lote exitosamente.';

    return res.status(200).json({
      status: 'success',
      message: msg,
      data: result.lote,
      trasladado_desde_lote_id: result.trasladado_desde_lote_id
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/lotes/:id/porcinos/:porcinoId
router.delete('/:id/porcinos/:porcinoId', requireRole(['Administrador', 'Veterinario', 'Empleado']), async (req, res, next) => {
  try {
    const lote = await repository.removePorcinoFromLote(req.params.id, req.params.porcinoId);
    return res.status(200).json({
      status: 'success',
      message: 'Porcino retirado del lote activo.',
      data: lote
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/lotes/:id
router.delete('/:id', requireRole(['Administrador', 'Veterinario']), async (req, res, next) => {
  try {
    await repository.deleteLote(req.params.id);
    return res.status(200).json({
      status: 'success',
      message: `Lote #${req.params.id} eliminado correctamente.`
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
