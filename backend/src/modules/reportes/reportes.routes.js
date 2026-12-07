const express = require('express');
const router = express.Router();
const controller = require('./reportes.controller');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');

router.use(verifyToken);

router.get('/', controller.getAlertas);
router.get('/alertas', controller.getAlertas);
router.get('/consolidado', requireRole(['Administrador', 'Veterinario', 'Empleado']), controller.getConsolidado);
router.get('/trazabilidad/:id', controller.getTrazabilidad);
router.get('/exportar/:tipo', requireRole(['Administrador', 'Veterinario', 'Empleado']), controller.exportarDatos);

module.exports = router;
