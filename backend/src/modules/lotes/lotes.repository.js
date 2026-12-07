const { pool, getSchemaKeys, getTableColumns } = require('../../config/mysql');

let cachedPorcinoHasCorral = null;
async function porcinoHasIdCorral() {
  if (cachedPorcinoHasCorral !== null) return cachedPorcinoHasCorral;
  const cols = await getTableColumns(pool, 'porcinos').catch(() => []);
  cachedPorcinoHasCorral = cols.some((c) => c.COLUMN_NAME === 'id_corral');
  return cachedPorcinoHasCorral;
}

let cachedLotesNotesCol = undefined;
async function getLotesNotesCol() {
  if (cachedLotesNotesCol !== undefined) return cachedLotesNotesCol;
  const cols = (await getTableColumns(pool, 'lotes').catch(() => [])).map((c) => c.COLUMN_NAME);
  cachedLotesNotesCol = cols.length === 0
    ? 'notas'
    : cols.includes('notas')
      ? 'notas'
      : cols.includes('observaciones')
        ? 'observaciones'
        : null;
  return cachedLotesNotesCol;
}

/**
 * Calcular métricas zootécnicas (ICA, GDP y costo por kg ganado) para una lista de lotes
 */
async function enrichLotesMetrics(lotes) {
  if (!lotes || lotes.length === 0) return [];
  const { porcinos: porcinoPk } = await getSchemaKeys();

  const [miembros] = await pool.execute(
    `SELECT
       lp.lote_id,
       lp.porcino_id,
       lp.fecha_ingreso,
       lp.fecha_salida,
       lp.peso_ingreso,
       lp.peso_salida,
       p.peso AS peso_actual,
       GREATEST(DATEDIFF(COALESCE(lp.fecha_salida, CURDATE()), lp.fecha_ingreso), 1) AS dias_en_lote
     FROM lote_porcinos lp
     INNER JOIN porcinos p ON lp.porcino_id = p.\`${porcinoPk}\``
  );

  const [consumos] = await pool.execute(
    `SELECT
       id_lote,
       COALESCE(SUM(cantidad), 0) AS alimento_consumido_kg,
       COALESCE(SUM(costo_total), 0) AS costo_alimento_total
     FROM alimentacion
     WHERE id_lote IS NOT NULL
     GROUP BY id_lote`
  );

  const consumoMap = new Map();
  for (const c of consumos) {
    consumoMap.set(Number(c.id_lote), {
      alimento_consumido_kg: Number(c.alimento_consumido_kg || 0),
      costo_alimento_total: Number(c.costo_alimento_total || 0)
    });
  }

  return lotes.map((lote) => {
    const loteId = Number(lote.id);
    const delLote = miembros.filter((m) => Number(m.lote_id) === loteId);
    const activos = delLote.filter((m) => m.fecha_salida === null || m.fecha_salida === undefined);

    let gananciaTotalKg = 0;
    let diasAnimalTotal = 0;

    for (const m of delLote) {
      const esActivo = m.fecha_salida === null || m.fecha_salida === undefined;
      const pesoIni = Number(m.peso_ingreso ?? 0);
      const pesoFin = Number(esActivo ? (m.peso_actual ?? pesoIni) : (m.peso_salida ?? m.peso_actual ?? pesoIni));
      gananciaTotalKg += Math.max(0, pesoFin - pesoIni);
      diasAnimalTotal += Number(m.dias_en_lote || 1);
    }

    gananciaTotalKg = Number(gananciaTotalKg.toFixed(2));
    const consumo = consumoMap.get(loteId) || { alimento_consumido_kg: 0, costo_alimento_total: 0 };
    const gdpKgDia = diasAnimalTotal > 0 ? Number((gananciaTotalKg / diasAnimalTotal).toFixed(3)) : 0;
    const gdpGramosDia = Number((gdpKgDia * 1000).toFixed(1));
    const ica = gananciaTotalKg > 0 && consumo.alimento_consumido_kg > 0
      ? Number((consumo.alimento_consumido_kg / gananciaTotalKg).toFixed(2))
      : null;
    const costoPorKg = gananciaTotalKg > 0 && consumo.costo_alimento_total > 0
      ? Number((consumo.costo_alimento_total / gananciaTotalKg).toFixed(2))
      : null;

    return {
      ...lote,
      total_porcinos_activos: activos.length,
      total_porcinos_historial: delLote.length,
      ganancia_total_kg: gananciaTotalKg,
      gdp_kg_dia: gdpKgDia,
      gdp_gramos_dia: gdpGramosDia,
      alimento_consumido_kg: Number(consumo.alimento_consumido_kg.toFixed(2)),
      costo_alimento_total: Number(consumo.costo_alimento_total.toFixed(2)),
      ica,
      costo_por_kg_ganado: costoPorKg
    };
  });
}

async function getAllLotes() {
  const { corrales: corralPk } = await getSchemaKeys();
  const notesCol = await getLotesNotesCol();
  const notesSelect = notesCol
    ? `l.\`${notesCol}\` AS notas, l.\`${notesCol}\` AS observaciones`
    : 'NULL AS notas, NULL AS observaciones';

  const [rows] = await pool.execute(
    `SELECT
       l.id,
       l.codigo,
       l.nombre,
       l.etapa,
       l.corral_id,
       c.\`${corralPk}\` AS id_corral,
       c.nombre AS corral_nombre,
       DATE_FORMAT(l.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
       DATE_FORMAT(l.fecha_cierre, '%Y-%m-%d') AS fecha_cierre,
       l.estado,
       ${notesSelect}
     FROM lotes l
     LEFT JOIN corrales c ON l.corral_id = c.\`${corralPk}\`
     ORDER BY l.estado ASC, l.id DESC`
  );

  return await enrichLotesMetrics(rows);
}

async function getLoteById(id) {
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const notesCol = await getLotesNotesCol();
  const notesSelect = notesCol
    ? `l.\`${notesCol}\` AS notas, l.\`${notesCol}\` AS observaciones`
    : 'NULL AS notas, NULL AS observaciones';
  const loteId = Number(id);

  const [rows] = await pool.execute(
    `SELECT
       l.id,
       l.codigo,
       l.nombre,
       l.etapa,
       l.corral_id,
       c.\`${corralPk}\` AS id_corral,
       c.nombre AS corral_nombre,
       DATE_FORMAT(l.fecha_inicio, '%Y-%m-%d') AS fecha_inicio,
       DATE_FORMAT(l.fecha_cierre, '%Y-%m-%d') AS fecha_cierre,
       l.estado,
       ${notesSelect}
     FROM lotes l
     LEFT JOIN corrales c ON l.corral_id = c.\`${corralPk}\`
     WHERE l.id = ?
     LIMIT 1`,
    [loteId]
  );

  if (rows.length === 0) return null;
  const [enriched] = await enrichLotesMetrics(rows);

  const [porcinos] = await pool.execute(
    `SELECT
       lp.id AS asignacion_id,
       lp.lote_id,
       lp.porcino_id,
       p.\`${porcinoPk}\` AS id_porcino,
       p.\`${porcinoPk}\` AS id,
       p.identificacion,
       p.raza,
       p.genero,
       p.estado_salud,
       p.peso AS peso_actual,
       lp.peso_ingreso,
       lp.peso_salida,
       DATE_FORMAT(lp.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso,
       DATE_FORMAT(lp.fecha_salida, '%Y-%m-%d') AS fecha_salida,
       CASE WHEN lp.fecha_salida IS NULL THEN 1 ELSE 0 END AS activo
     FROM lote_porcinos lp
     INNER JOIN porcinos p ON lp.porcino_id = p.\`${porcinoPk}\`
     WHERE lp.lote_id = ?
     ORDER BY (lp.fecha_salida IS NULL) DESC, lp.fecha_ingreso DESC, lp.id DESC`,
    [loteId]
  );

  return {
    ...enriched,
    porcinos
  };
}

async function createLote(datos) {
  const notesCol = await getLotesNotesCol();
  const { codigo, nombre, etapa, corral_id, fecha_inicio, notas, observaciones } = datos;
  const textoNota = notas !== undefined ? notas : observaciones;

  const cols = ['codigo', 'nombre', 'etapa', 'corral_id', 'fecha_inicio', 'estado'];
  const vals = [
    String(codigo).trim(),
    String(nombre).trim(),
    etapa || 'Levante',
    corral_id ? Number(corral_id) : null,
    fecha_inicio || new Date().toISOString().slice(0, 10),
    'Activo'
  ];

  if (notesCol) {
    cols.push(notesCol);
    vals.push(textoNota ? String(textoNota).trim() : null);
  }

  const placeholders = cols.map(() => '?').join(', ');
  const colsSql = cols.map((c) => `\`${c}\``).join(', ');

  const [result] = await pool.execute(
    `INSERT INTO lotes (${colsSql}) VALUES (${placeholders})`,
    vals
  );

  return await getLoteById(result.insertId);
}

async function updateLote(id, datos) {
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const notesCol = await getLotesNotesCol();
  const loteId = Number(id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.execute('SELECT * FROM lotes WHERE id = ? LIMIT 1', [loteId]);
    if (existing.length === 0) {
      const err = new Error(`El lote #${loteId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const curr = existing[0];
    const nuevoEstado = datos.estado || curr.estado;
    const fechaCierre = nuevoEstado === 'Cerrado'
      ? (datos.fecha_cierre || curr.fecha_cierre || new Date().toISOString().slice(0, 10))
      : null;

    const textoNota = datos.notas !== undefined ? datos.notas : datos.observaciones;

    const setClauses = [
      'codigo = ?',
      'nombre = ?',
      'etapa = ?',
      'corral_id = ?',
      'fecha_inicio = ?',
      'fecha_cierre = ?',
      'estado = ?'
    ];
    const params = [
      datos.codigo !== undefined ? String(datos.codigo).trim() : curr.codigo,
      datos.nombre !== undefined ? String(datos.nombre).trim() : curr.nombre,
      datos.etapa || curr.etapa,
      datos.corral_id !== undefined ? (datos.corral_id ? Number(datos.corral_id) : null) : curr.corral_id,
      datos.fecha_inicio || curr.fecha_inicio,
      fechaCierre,
      nuevoEstado
    ];

    if (notesCol) {
      setClauses.push(`\`${notesCol}\` = ?`);
      params.push(textoNota !== undefined ? textoNota : curr[notesCol]);
    }

    params.push(loteId);

    await connection.execute(
      `UPDATE lotes SET ${setClauses.join(', ')} WHERE id = ?`,
      params
    );

    if (nuevoEstado === 'Cerrado') {
      await connection.execute(
        `UPDATE lote_porcinos lp
         INNER JOIN porcinos p ON lp.porcino_id = p.\`${porcinoPk}\`
         SET lp.fecha_salida = ?,
             lp.peso_salida = COALESCE(lp.peso_salida, p.peso)
         WHERE lp.lote_id = ? AND lp.fecha_salida IS NULL`,
        [fechaCierre, loteId]
      );
    }

    await connection.commit();
    return await getLoteById(loteId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Asignar/trasladar un porcino a un lote aplicando traslado único de lote activo (fecha_salida IS NULL)
 */
async function assignPorcinoToLote(loteId, datos) {
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const hasIdCorral = await porcinoHasIdCorral();
  const targetLoteId = Number(loteId);
  const porcinoId = Number(datos.porcino_id || datos.id_porcino);
  const fechaIngreso = datos.fecha_ingreso || new Date().toISOString().slice(0, 10);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [lotes] = await connection.execute(
      'SELECT id, corral_id, estado FROM lotes WHERE id = ? LIMIT 1 FOR UPDATE',
      [targetLoteId]
    );
    if (lotes.length === 0) {
      const err = new Error(`El lote #${targetLoteId} no existe.`);
      err.statusCode = 404;
      throw err;
    }
    if (lotes[0].estado !== 'Activo') {
      const err = new Error('No se pueden asignar porcinos a un lote cerrado.');
      err.statusCode = 400;
      throw err;
    }

    const [porcinos] = await connection.execute(
      `SELECT \`${porcinoPk}\` AS id_porcino, peso FROM porcinos WHERE \`${porcinoPk}\` = ? LIMIT 1`,
      [porcinoId]
    );
    if (porcinos.length === 0) {
      const err = new Error(`El porcino con ID ${porcinoId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const pesoActualPorcino = Number(porcinos[0].peso || 0);
    const pesoIngreso = datos.peso_ingreso !== undefined && datos.peso_ingreso !== null && datos.peso_ingreso !== ''
      ? Number(datos.peso_ingreso)
      : pesoActualPorcino;

    const [activos] = await connection.execute(
      'SELECT id, lote_id FROM lote_porcinos WHERE porcino_id = ? AND fecha_salida IS NULL FOR UPDATE',
      [porcinoId]
    );

    if (activos.some((a) => Number(a.lote_id) === targetLoteId)) {
      const err = new Error('El porcino ya se encuentra activo en este lote.');
      err.statusCode = 409;
      throw err;
    }

    let trasladadoDesdeLote = null;
    if (activos.length > 0) {
      trasladadoDesdeLote = activos[0].lote_id;
      await connection.execute(
        `UPDATE lote_porcinos
         SET fecha_salida = ?, peso_salida = ?
         WHERE porcino_id = ? AND fecha_salida IS NULL`,
        [fechaIngreso, pesoActualPorcino, porcinoId]
      );
    }

    await connection.execute(
      `INSERT INTO lote_porcinos (lote_id, porcino_id, fecha_ingreso, peso_ingreso)
       VALUES (?, ?, ?, ?)`,
      [targetLoteId, porcinoId, fechaIngreso, pesoIngreso]
    );

    if (lotes[0].corral_id && hasIdCorral) {
      await connection.execute(
        `UPDATE porcinos SET id_corral = ? WHERE \`${porcinoPk}\` = ?`,
        [lotes[0].corral_id, porcinoId]
      );
    }

    await connection.commit();
    return {
      lote: await getLoteById(targetLoteId),
      trasladado_desde_lote_id: trasladadoDesdeLote
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function removePorcinoFromLote(loteId, porcinoId) {
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [porcinos] = await connection.execute(
      `SELECT \`${porcinoPk}\` AS id_porcino, peso FROM porcinos WHERE \`${porcinoPk}\` = ? LIMIT 1`,
      [Number(porcinoId)]
    );
    const pesoSalida = porcinos.length > 0 ? Number(porcinos[0].peso || 0) : null;
    const hoy = new Date().toISOString().slice(0, 10);

    const [res] = await connection.execute(
      `UPDATE lote_porcinos
       SET fecha_salida = ?, peso_salida = ?
       WHERE lote_id = ? AND porcino_id = ? AND fecha_salida IS NULL`,
      [hoy, pesoSalida, Number(loteId), Number(porcinoId)]
    );

    if (res.affectedRows === 0) {
      const err = new Error('El porcino no tiene una asignación activa en este lote.');
      err.statusCode = 404;
      throw err;
    }

    await connection.commit();
    return await getLoteById(loteId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteLote(id) {
  const [res] = await pool.execute('DELETE FROM lotes WHERE id = ?', [Number(id)]);
  if (res.affectedRows === 0) {
    const err = new Error(`El lote #${id} no existe.`);
    err.statusCode = 404;
    throw err;
  }
  return true;
}

module.exports = {
  getAllLotes,
  getLoteById,
  createLote,
  updateLote,
  assignPorcinoToLote,
  removePorcinoFromLote,
  deleteLote
};
