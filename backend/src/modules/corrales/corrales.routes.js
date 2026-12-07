const express = require('express');
const router = express.Router();
const { pool, getSchemaKeys } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');
const { verifyToken } = require('../../middlewares/auth.middleware');

router.use(verifyToken);

// GET: Obtener todos los corrales de la granja activa
router.get('/', async (req, res, next) => {
  try {
    const granjaId = getGranjaId();
    const { corrales: corralPk } = await getSchemaKeys();
    const [rows] = await pool.execute(`
      SELECT \`${corralPk}\` AS id_corral, \`${corralPk}\` AS id, granja_id, nombre, capacidad, tipo_alimentacion, estado_limpieza, ubicacion
      FROM corrales
      WHERE granja_id = ?
      ORDER BY \`${corralPk}\` DESC
    `, [granjaId]);
    return res.status(200).json({
      status: 'success',
      data: rows
    });
  } catch (error) {
    next(error);
  }
});

// POST: Registrar un nuevo corral en la granja activa
router.post('/', async (req, res, next) => {
  try {
    const granjaId = getGranjaId();
    const { corrales: corralPk } = await getSchemaKeys();
    const { nombre, capacidad, tipo_alimentacion, estado_limpieza, ubicacion } = req.body;

    if (!nombre) {
      return res.status(400).json({
        status: 'fail',
        message: 'El nombre del corral es obligatorio'
      });
    }

    const [result] = await pool.execute(`
      INSERT INTO corrales (granja_id, nombre, capacidad, tipo_alimentacion, estado_limpieza, ubicacion)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [
      granjaId,
      nombre,
      parseInt(capacidad, 10) || 10,
      tipo_alimentacion || 'Balanceado',
      estado_limpieza || 'Limpio',
      ubicacion || 'Nave Principal'
    ]);

    const [nuevo] = await pool.execute(
      `SELECT \`${corralPk}\` AS id_corral, \`${corralPk}\` AS id, granja_id, nombre, capacidad, tipo_alimentacion, estado_limpieza, ubicacion FROM corrales WHERE \`${corralPk}\` = ? AND granja_id = ?`,
      [result.insertId, granjaId]
    );

    return res.status(201).json({
      status: 'success',
      message: '¡Corral registrado exitosamente!',
      data: nuevo[0]
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
