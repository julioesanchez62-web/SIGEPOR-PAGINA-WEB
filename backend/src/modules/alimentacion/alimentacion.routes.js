const express = require('express');
const router = express.Router();
const repository = require('./alimentacion.repository');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');

router.use(verifyToken);

// --- INSUMOS Y MOVIMIENTOS ---
router.get('/insumos', async (req, res, next) => {
  try {
    const insumos = await repository.getAllInsumos();
    return res.status(200).json({
      status: 'success',
      data: insumos
    });
  } catch (error) {
    next(error);
  }
});

router.post('/insumos', requireRole(['Administrador', 'Empleado', 'Veterinario']), async (req, res, next) => {
  try {
    const { nombre } = req.body;
    if (!nombre || String(nombre).trim() === '') {
      return res.status(400).json({
        status: 'fail',
        message: 'El nombre del insumo es obligatorio.'
      });
    }

    const creado = await repository.createInsumo({
      ...req.body,
      usuario_id: req.user?.id_usuario || req.user?.id || null
    });

    return res.status(201).json({
      status: 'success',
      message: 'Insumo creado exitosamente.',
      data: creado
    });
  } catch (error) {
    next(error);
  }
});

router.post('/insumos/:id/entrada', requireRole(['Administrador', 'Empleado', 'Veterinario']), async (req, res, next) => {
  try {
    const { cantidad } = req.body;
    if (!cantidad || Number(cantidad) <= 0) {
      return res.status(400).json({
        status: 'fail',
        message: 'La cantidad de entrada debe ser mayor a 0.'
      });
    }

    const actualizado = await repository.registrarEntradaStock(req.params.id, {
      ...req.body,
      usuario_id: req.user?.id_usuario || req.user?.id || null
    });

    return res.status(200).json({
      status: 'success',
      message: 'Entrada de stock registrada exitosamente.',
      data: actualizado
    });
  } catch (error) {
    next(error);
  }
});

router.put('/insumos/:id', requireRole(['Administrador']), async (req, res, next) => {
  try {
    if (req.body.nombre !== undefined && String(req.body.nombre).trim() === '') {
      return res.status(400).json({
        status: 'fail',
        message: 'El nombre del insumo no puede quedar vacío.'
      });
    }

    const actualizado = await repository.updateInsumo(req.params.id, {
      ...req.body,
      usuario_id: req.user?.id_usuario || req.user?.id || null
    });

    return res.status(200).json({
      status: 'success',
      message: 'Insumo y stock actualizados correctamente.',
      data: actualizado
    });
  } catch (error) {
    next(error);
  }
});

router.delete('/insumos/:id', requireRole(['Administrador']), async (req, res, next) => {
  try {
    const result = await repository.deleteInsumo(req.params.id);
    return res.status(200).json({
      status: 'success',
      message: result.message,
      softDeleted: result.softDeleted
    });
  } catch (error) {
    next(error);
  }
});

router.get('/movimientos', async (req, res, next) => {
  try {
    const movimientos = await repository.getMovimientos(req.query.insumo_id || null);
    return res.status(200).json({
      status: 'success',
      data: movimientos
    });
  } catch (error) {
    next(error);
  }
});

// --- SUMINISTROS DE ALIMENTACIÓN ---
router.get('/', async (req, res, next) => {
  try {
    const suministros = await repository.getAllSuministros();
    return res.status(200).json({
      status: 'success',
      data: suministros
    });
  } catch (error) {
    next(error);
  }
});

router.post('/', requireRole(['Administrador', 'Empleado', 'Veterinario']), async (req, res, next) => {
  try {
    const { id_insumo, cantidad } = req.body;
    if (!id_insumo || !cantidad || Number(cantidad) <= 0) {
      return res.status(400).json({
        status: 'fail',
        message: 'Debe seleccionar un insumo e ingresar una cantidad mayor a 0.'
      });
    }

    const creado = await repository.createSuministro({
      ...req.body,
      id_usuario: req.user?.id_usuario || req.user?.id || null
    });

    return res.status(201).json({
      status: 'success',
      message: 'Suministro registrado y descontado del inventario correctamente.',
      data: creado
    });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', requireRole(['Administrador', 'Veterinario']), async (req, res, next) => {
  try {
    await repository.deleteSuministro(req.params.id, req.user?.id_usuario || req.user?.id || null);
    return res.status(200).json({
      status: 'success',
      message: `Suministro #${req.params.id} eliminado y stock devuelto al inventario.`
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
