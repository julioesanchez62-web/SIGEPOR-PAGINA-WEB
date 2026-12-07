const express = require('express');
const router = express.Router();
const repository = require('./pesajes.repository');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');

router.use(verifyToken);

// GET /api/pesajes
router.get('/', async (req, res, next) => {
  try {
    const porcinoId = req.query.porcino_id || null;
    const rows = await repository.getPesajes(porcinoId);
    const conGdp = rows.filter((r) => r.gdp_gramos_dia !== null);
    const promedioGdpGramos = conGdp.length > 0
      ? Number((conGdp.reduce((acc, r) => acc + Number(r.gdp_gramos_dia), 0) / conGdp.length).toFixed(1))
      : 0;

    return res.status(200).json({
      status: 'success',
      data: rows,
      stats: {
        total: rows.length,
        promedio_gdp_gramos: promedioGdpGramos
      }
    });
  } catch (error) {
    next(error);
  }
});

// GET /api/pesajes/porcino/:porcinoId
router.get('/porcino/:porcinoId', async (req, res, next) => {
  try {
    const rows = await repository.getPesajes(req.params.porcinoId);
    return res.status(200).json({
      status: 'success',
      data: rows
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/pesajes
router.post('/', requireRole(['Administrador', 'Veterinario', 'Empleado']), async (req, res, next) => {
  try {
    const { porcino_id, id_porcino, fecha_pesaje, peso_kg, observaciones } = req.body;
    const porcinoId = porcino_id || id_porcino;

    if (!porcinoId || !fecha_pesaje || peso_kg === undefined || peso_kg === null || Number(peso_kg) <= 0) {
      return res.status(400).json({
        status: 'fail',
        message: 'porcino_id, fecha_pesaje y un peso_kg mayor a 0 son obligatorios.'
      });
    }

    const creado = await repository.createPesaje({
      porcino_id: porcinoId,
      fecha_pesaje,
      peso_kg,
      observaciones,
      registrado_por: req.user?.id_usuario || req.user?.id || null
    });

    return res.status(201).json({
      status: 'success',
      message: 'Pesaje registrado y peso del porcino actualizado.',
      data: creado
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/pesajes/:id
router.delete('/:id', requireRole(['Administrador', 'Veterinario']), async (req, res, next) => {
  try {
    await repository.deletePesaje(req.params.id);
    return res.status(200).json({
      status: 'success',
      message: `Pesaje #${req.params.id} eliminado correctamente.`
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
