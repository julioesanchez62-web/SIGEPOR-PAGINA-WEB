const express = require('express');
const router = express.Router();
const { pool, getSchemaKeys } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');
const { verifyToken } = require('../../middlewares/auth.middleware');

router.use(verifyToken);

// GET: Obtener todas las enfermedades diagnosticadas de la granja activa
router.get('/', async (req, res, next) => {
  try {
    const granjaId = getGranjaId();
    const { porcinos: porcinoPk } = await getSchemaKeys();
    const [rows] = await pool.execute(`
      SELECT
        e.id,
        e.granja_id,
        e.porcino_id,
        COALESCE(p.identificacion, CONCAT('ID #', e.porcino_id)) AS porcino_identificacion,
        e.tipo_enfermedad,
        DATE_FORMAT(e.fecha_diagnostico, '%Y-%m-%d') AS fecha_diagnostico,
        e.tratamiento,
        e.estado
      FROM enfermedades e
      LEFT JOIN porcinos p ON e.porcino_id = p.\`${porcinoPk}\` AND p.granja_id = e.granja_id
      WHERE e.granja_id = ?
      ORDER BY e.id DESC
    `, [granjaId]);
    return res.status(200).json({
      status: 'success',
      data: rows
    });
  } catch (error) {
    next(error);
  }
});

// POST: Registrar un nuevo diagnóstico de enfermedad validando pertenencia a granja
router.post('/', async (req, res, next) => {
  try {
    const granjaId = getGranjaId();
    const { porcinos: porcinoPk } = await getSchemaKeys();
    const { porcino_id, tipo_enfermedad, fecha_diagnostico, tratamiento, estado } = req.body;

    if (!porcino_id || !tipo_enfermedad || !fecha_diagnostico || !tratamiento) {
      return res.status(400).json({
        status: 'fail',
        message: 'Todos los campos obligatorios deben ser diligenciados'
      });
    }

    const porcinoIdNum = parseInt(porcino_id, 10);
    const [porcs] = await pool.execute(
      `SELECT \`${porcinoPk}\` FROM porcinos WHERE \`${porcinoPk}\` = ? AND granja_id = ? LIMIT 1`,
      [porcinoIdNum, granjaId]
    );
    if (porcs.length === 0) {
      return res.status(404).json({
        status: 'fail',
        message: 'El porcino indicado no existe en esta granja.'
      });
    }

    const [result] = await pool.execute(`
      INSERT INTO enfermedades (granja_id, porcino_id, tipo_enfermedad, fecha_diagnostico, tratamiento, estado)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [
      granjaId,
      porcinoIdNum,
      tipo_enfermedad,
      fecha_diagnostico,
      tratamiento,
      estado || 'En Tratamiento'
    ]);

    const [nuevo] = await pool.execute('SELECT * FROM enfermedades WHERE id = ? AND granja_id = ?', [result.insertId, granjaId]);

    return res.status(201).json({
      status: 'success',
      message: '¡Diagnóstico médico de enfermedad registrado exitosamente!',
      data: nuevo[0]
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
