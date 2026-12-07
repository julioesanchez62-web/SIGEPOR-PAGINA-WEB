const express = require('express');
const router = express.Router();
const { pool } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');
const { verifyToken } = require('../../middlewares/auth.middleware');

router.use(verifyToken);

// GET: Obtener todos los proveedores de la granja activa
router.get('/', async (req, res, next) => {
  try {
    const granjaId = getGranjaId();
    const [rows] = await pool.execute(`
      SELECT id, granja_id, nombre, telefono, email, direccion
      FROM proveedores
      WHERE granja_id = ?
      ORDER BY id DESC
    `, [granjaId]);
    return res.status(200).json({
      status: 'success',
      data: rows
    });
  } catch (error) {
    next(error);
  }
});

// POST: Registrar un nuevo proveedor en la granja activa
router.post('/', async (req, res, next) => {
  try {
    const granjaId = getGranjaId();
    const { nombre, telefono, email, direccion } = req.body;

    if (!nombre) {
      return res.status(400).json({
        status: 'fail',
        message: 'El nombre del proveedor es obligatorio'
      });
    }

    const [result] = await pool.execute(`
      INSERT INTO proveedores (granja_id, nombre, telefono, email, direccion)
      VALUES (?, ?, ?, ?, ?)
    `, [
      granjaId,
      nombre,
      telefono || '',
      email || '',
      direccion || ''
    ]);

    const [nuevo] = await pool.execute('SELECT * FROM proveedores WHERE id = ? AND granja_id = ?', [result.insertId, granjaId]);

    return res.status(201).json({
      status: 'success',
      message: '¡Proveedor registrado exitosamente!',
      data: nuevo[0]
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
