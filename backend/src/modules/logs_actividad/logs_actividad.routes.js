const express = require('express');
const router = express.Router();
const { pool, getSchemaKeys } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');
const { verifyToken } = require('../../middlewares/auth.middleware');

router.use(verifyToken);

// GET: Obtener todos los logs de actividad de la granja activa
router.get('/', async (req, res, next) => {
  try {
    const granjaId = getGranjaId();
    const { veterinarios: vetPk, usuarios: userPk } = await getSchemaKeys();
    const [rows] = await pool.execute(`
      SELECT
        l.id,
        l.granja_id,
        l.veterinario_id,
        l.id_usuario,
        COALESCE(v.nombre, u.nombre, 'Administrador / Personal') AS veterinario_nombre,
        l.accion,
        l.descripcion,
        DATE_FORMAT(l.fecha_hora, '%Y-%m-%d %H:%i:%s') AS fecha_hora
      FROM logs_actividad l
      LEFT JOIN veterinarios v ON l.veterinario_id = v.\`${vetPk}\` AND v.granja_id = l.granja_id
      LEFT JOIN usuarios u ON (l.id_usuario = u.\`${userPk}\` OR l.veterinario_id = u.\`${userPk}\`) AND u.granja_id = l.granja_id
      WHERE l.granja_id = ?
      ORDER BY l.id DESC
    `, [granjaId]);
    return res.status(200).json({
      status: 'success',
      data: rows
    });
  } catch (error) {
    next(error);
  }
});

// POST: Registrar un nuevo log de actividad en la granja activa
router.post('/', async (req, res, next) => {
  try {
    const granjaId = getGranjaId();
    const { veterinarios: vetPk } = await getSchemaKeys();
    const { veterinario_id, id_veterinario, id_usuario, accion, descripcion } = req.body;
    const vetId = id_veterinario || veterinario_id;

    if (!accion) {
      return res.status(400).json({
        status: 'fail',
        message: 'La acción del log es obligatoria'
      });
    }

    if (vetId) {
      const [vets] = await pool.execute(
        `SELECT \`${vetPk}\` FROM veterinarios WHERE \`${vetPk}\` = ? AND granja_id = ? LIMIT 1`,
        [parseInt(vetId, 10), granjaId]
      );
      if (vets.length === 0) {
        return res.status(400).json({
          status: 'fail',
          message: 'El veterinario indicado no pertenece a esta granja.'
        });
      }
    }

    const [result] = await pool.execute(`
      INSERT INTO logs_actividad (granja_id, veterinario_id, id_usuario, accion, descripcion, fecha_hora)
      VALUES (?, ?, ?, ?, ?, NOW())
    `, [
      granjaId,
      vetId ? parseInt(vetId, 10) : null,
      id_usuario ? parseInt(id_usuario, 10) : (req.user?.id_usuario || req.user?.id || null),
      accion,
      descripcion || ''
    ]);

    const [nuevo] = await pool.execute('SELECT * FROM logs_actividad WHERE id = ? AND granja_id = ?', [result.insertId, granjaId]);

    return res.status(201).json({
      status: 'success',
      message: '¡Log de actividad registrado exitosamente!',
      data: nuevo[0]
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
