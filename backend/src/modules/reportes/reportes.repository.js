const { pool, getSchemaKeys } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

/**
 * Obtener alertas sanitarias, reproductivas y operativas de la granja activa en tiempo real
 */
async function getAlertasSistema() {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();

  // 1. Salud General: Porcinos con estado de salud no óptimo
  const [porcinosSalud] = await pool.execute(`
    SELECT
      \`${porcinoPk}\` AS id_porcino,
      \`${porcinoPk}\` AS id,
      identificacion,
      raza,
      estado_salud,
      DATE_FORMAT(fecha_registro, '%Y-%m-%d') AS fecha
    FROM porcinos
    WHERE granja_id = ? AND LOWER(estado_salud) != 'saludable' AND LOWER(estado_salud) != 'sano'
    ORDER BY \`${porcinoPk}\` DESC
  `, [granjaId]);

  // 2. Módulo de Sanidad: Diagnósticos de enfermedades activas o en tratamiento
  const [enfermedadesActivas] = await pool.execute(`
    SELECT
      e.id,
      e.porcino_id,
      COALESCE(p.identificacion, CONCAT('ID-', e.porcino_id)) AS identificacion,
      e.tipo_enfermedad,
      e.tratamiento,
      e.estado,
      DATE_FORMAT(e.fecha_diagnostico, '%Y-%m-%d') AS fecha_diagnostico
    FROM enfermedades e
    LEFT JOIN porcinos p ON (e.porcino_id = p.\`${porcinoPk}\` OR e.porcino_id = p.identificacion) AND p.granja_id = e.granja_id
    WHERE e.granja_id = ? AND LOWER(e.estado) NOT IN ('curado', 'recuperado', 'inactivo', 'cerrado')
    ORDER BY e.fecha_diagnostico DESC, e.id DESC
  `, [granjaId]);

  // 3. Módulo de Vacunación: Vacunas pendientes, programadas, retrasadas o aplicadas con refuerzo
  const [vacunasPendientes] = await pool.execute(`
    SELECT
      v.id,
      v.porcino_id,
      COALESCE(p.identificacion, CONCAT('ID-', v.porcino_id)) AS identificacion,
      v.nombre_vacuna,
      v.estado,
      v.dosis,
      DATE_FORMAT(v.fecha_aplicacion, '%Y-%m-%d') AS fecha_aplicacion,
      v.proxima_vacuna_dias
    FROM vacunacion v
    LEFT JOIN porcinos p ON (v.porcino_id = p.\`${porcinoPk}\` OR v.porcino_id = p.identificacion) AND p.granja_id = v.granja_id
    WHERE v.granja_id = ?
      AND (LOWER(v.estado) IN ('pendiente', 'retrasada', 'programada')
        OR (v.estado = 'Aplicada' AND v.proxima_vacuna_dias > 0 AND DATE_ADD(v.fecha_aplicacion, INTERVAL v.proxima_vacuna_dias DAY) <= DATE_ADD(CURRENT_DATE(), INTERVAL 15 DAY)))
    ORDER BY v.fecha_aplicacion ASC, v.id DESC
  `, [granjaId]);

  // 4. Módulo de Reproducción: Partos próximos estimados o eventos de gestación
  const [partosProximos] = await pool.execute(`
    SELECT
      e.id,
      e.porcino_id,
      COALESCE(p.identificacion, CONCAT('ID-', e.porcino_id)) AS identificacion,
      e.tipo_evento,
      DATE_FORMAT(e.fecha_evento, '%Y-%m-%d') AS fecha_evento,
      DATE_FORMAT(e.fecha_probable_parto, '%Y-%m-%d') AS fecha_probable_parto,
      e.observaciones
    FROM eventos_reproductivos e
    LEFT JOIN porcinos p ON (e.porcino_id = p.\`${porcinoPk}\` OR e.porcino_id = p.identificacion) AND p.granja_id = e.granja_id
    WHERE e.granja_id = ?
      AND e.fecha_probable_parto IS NOT NULL
      AND e.fecha_probable_parto >= DATE_SUB(CURRENT_DATE(), INTERVAL 10 DAY)
    ORDER BY e.fecha_probable_parto ASC, e.id DESC
  `, [granjaId]);

  // 5. Módulo de Inventario / Insumos: Stock crítico de la granja
  let inventarioCritico = [];
  try {
    const [insumosBajos] = await pool.execute(`
      SELECT
        id,
        nombre AS tipo_alimento,
        stock_actual AS cantidad,
        stock_minimo,
        CURDATE() AS fecha_suministro,
        'Bodega de Insumos' AS proveedor,
        'Inventario General' AS corral
      FROM insumos
      WHERE granja_id = ? AND stock_actual <= stock_minimo
      ORDER BY stock_actual ASC, id DESC
    `, [granjaId]);
    inventarioCritico = insumosBajos;
  } catch {
    const [alimCritico] = await pool.execute(`
      SELECT
        id,
        tipo_alimento,
        cantidad,
        DATE_FORMAT(fecha_suministro, '%Y-%m-%d') AS fecha_suministro,
        proveedor,
        corral
      FROM alimentacion
      WHERE granja_id = ? AND (cantidad <= 30.00 OR cantidad IS NULL)
      ORDER BY cantidad ASC, id DESC
    `, [granjaId]);
    inventarioCritico = alimCritico;
  }

  return {
    salud: porcinosSalud,
    enfermedades: enfermedadesActivas,
    vacunacion: vacunasPendientes,
    reproduccion: partosProximos,
    inventario: inventarioCritico
  };
}

/**
 * Obtener trazabilidad completa (Hoja de Vida) de un porcino dentro de la granja activa
 */
async function getTrazabilidadPorcino(id) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const isNumeric = /^\d+$/.test(String(id).trim());
  const [porcino] = isNumeric
    ? await pool.execute(
      `SELECT * FROM porcinos WHERE granja_id = ? AND (\`${porcinoPk}\` = ? OR identificacion = ?) LIMIT 1`,
      [granjaId, Number(id), String(id)]
    )
    : await pool.execute(
      'SELECT * FROM porcinos WHERE granja_id = ? AND identificacion = ? LIMIT 1',
      [granjaId, String(id)]
    );

  if (!porcino || !porcino[0]) return null;

  const targetId = porcino[0].id_porcino || porcino[0].id;
  const targetCodigo = porcino[0].identificacion;

  const [vacunas] = await pool.execute(
    'SELECT * FROM vacunacion WHERE granja_id = ? AND (porcino_id = ? OR porcino_id = ?) ORDER BY fecha_aplicacion DESC',
    [granjaId, targetId, targetCodigo]
  );
  const [enfermedades] = await pool.execute(
    'SELECT * FROM enfermedades WHERE granja_id = ? AND (porcino_id = ? OR porcino_id = ?) ORDER BY fecha_diagnostico DESC',
    [granjaId, targetId, targetCodigo]
  );
  const [reproduccion] = await pool.execute(
    'SELECT * FROM eventos_reproductivos WHERE granja_id = ? AND (porcino_id = ? OR porcino_id = ?) ORDER BY fecha_evento DESC',
    [granjaId, targetId, targetCodigo]
  );

  return {
    porcino: porcino[0],
    historial: {
      vacunas,
      enfermedades,
      reproduccion
    }
  };
}

module.exports = {
  getAlertasSistema,
  getTrazabilidadPorcino
};
