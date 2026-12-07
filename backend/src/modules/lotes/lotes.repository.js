const { pool, getSchemaKeys, getTableColumns } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

let cachedPorcinoHasCorral = null;
async function porcinoHasIdCorral() {
  if (cachedPorcinoHasCorral !== null) return cachedPorcinoHasCorral;
  const cols = await getTableColumns(pool, 'porcinos').catch(() => []);
  cachedPorcinoHasCorral = cols.some((c) => c.COLUMN_NAME === 'id_corral');
  return cachedPorcinoHasCorral;
}

let cachedLotesSchema = null;
async function getLotesSchema() {
  if (cachedLotesSchema) return cachedLotesSchema;
  const cols = (await getTableColumns(pool, 'lotes').catch(() => [])).map((c) => c.COLUMN_NAME);

  cachedLotesSchema = {
    codeCol: cols.length === 0
      ? 'codigo'
      : cols.includes('codigo_lote')
        ? 'codigo_lote'
        : cols.includes('codigo')
          ? 'codigo'
          : null,
    corralCol: cols.length === 0
      ? 'corral_id'
      : cols.includes('corral_id')
        ? 'corral_id'
        : cols.includes('id_corral')
          ? 'id_corral'
          : null,
    fechaInicioCol: cols.length === 0
      ? 'fecha_inicio'
      : cols.includes('fecha_inicio')
        ? 'fecha_inicio'
        : cols.includes('fecha_creacion')
          ? 'fecha_creacion'
          : null,
    fechaCierreCol: cols.length === 0 || cols.includes('fecha_cierre') ? 'fecha_cierre' : null,
    hasEstado: cols.length === 0 || cols.includes('estado'),
    hasEtapa: cols.length === 0 || cols.includes('etapa'),
    notesCol: cols.length === 0
      ? 'notas'
      : cols.includes('notas')
        ? 'notas'
        : cols.includes('observaciones')
          ? 'observaciones'
          : null
  };
  return cachedLotesSchema;
}

let cachedLotePorcinosSchema = null;
async function getLotePorcinosSchema() {
  if (cachedLotePorcinosSchema) return cachedLotePorcinosSchema;
  const cols = (await getTableColumns(pool, 'lote_porcinos').catch(() => [])).map((c) => c.COLUMN_NAME);
  cachedLotePorcinosSchema = {
    hasPesoIngreso: cols.includes('peso_ingreso'),
    hasPesoSalida: cols.includes('peso_salida'),
    hasFechaIngreso: cols.length === 0 || cols.includes('fecha_ingreso'),
    hasFechaSalida: cols.length === 0 || cols.includes('fecha_salida')
  };
  return cachedLotePorcinosSchema;
}

let cachedAlimHasLoteCols = null;
async function getAlimLoteSchema() {
  if (cachedAlimHasLoteCols) return cachedAlimHasLoteCols;
  const cols = (await getTableColumns(pool, 'alimentacion').catch(() => [])).map((c) => c.COLUMN_NAME);
  cachedAlimHasLoteCols = {
    hasIdLote: cols.includes('id_lote'),
    hasCostoTotal: cols.includes('costo_total')
  };
  return cachedAlimHasLoteCols;
}

async function generateNextCodigoLote(connection, codeCol, granjaId) {
  if (!codeCol) return `LOTE-${String(Date.now()).slice(-4)}`;
  const [rows] = await connection.execute(
    `SELECT \`${codeCol}\` AS codigo FROM lotes WHERE granja_id = ? AND \`${codeCol}\` IS NOT NULL AND \`${codeCol}\` <> ''`,
    [granjaId]
  );
  let maxNum = 0;
  for (const r of rows) {
    const match = String(r.codigo || '').trim().match(/^(?:LOTE-|LOT-)(\d+)$/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `LOTE-${String(maxNum + 1).padStart(4, '0')}`;
}

/**
 * Obtener primer pesaje registrado por porcino para estimar peso inicial cuando lote_porcinos no tiene peso_ingreso
 */
async function getFirstWeightsMap(granjaId) {
  try {
    const [rows] = await pool.execute(
      `SELECT porcino_id, peso_kg, DATE_FORMAT(fecha_pesaje, '%Y-%m-%d') AS fecha_pesaje
       FROM pesajes
       WHERE granja_id = ?
       ORDER BY fecha_pesaje ASC, id ASC`,
      [granjaId]
    );
    const map = new Map();
    for (const r of rows) {
      const pid = Number(r.porcino_id);
      if (!map.has(pid)) {
        map.set(pid, Number(r.peso_kg || 0));
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

/**
 * Calcular métricas zootécnicas (ICA, GDP y costo por kg ganado) para una lista de lotes
 */
async function enrichLotesMetrics(lotes, granjaId) {
  if (!lotes || lotes.length === 0) return [];
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const lpSchema = await getLotePorcinosSchema();
  const alimSchema = await getAlimLoteSchema();

  const lpSelectCols = [
    'lp.lote_id',
    'lp.porcino_id',
    lpSchema.hasFechaIngreso ? "DATE_FORMAT(lp.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso" : 'CURDATE() AS fecha_ingreso',
    lpSchema.hasFechaSalida ? "DATE_FORMAT(lp.fecha_salida, '%Y-%m-%d') AS fecha_salida" : 'NULL AS fecha_salida',
    lpSchema.hasPesoIngreso ? 'lp.peso_ingreso' : 'NULL AS peso_ingreso',
    lpSchema.hasPesoSalida ? 'lp.peso_salida' : 'NULL AS peso_salida',
    'p.peso AS peso_actual',
    lpSchema.hasFechaIngreso && lpSchema.hasFechaSalida
      ? 'GREATEST(DATEDIFF(COALESCE(lp.fecha_salida, CURDATE()), lp.fecha_ingreso), 1) AS dias_en_lote'
      : '1 AS dias_en_lote'
  ];

  const [miembros] = await pool.execute(
    `SELECT ${lpSelectCols.join(', ')}
     FROM lote_porcinos lp
     INNER JOIN porcinos p ON lp.porcino_id = p.\`${porcinoPk}\` AND p.granja_id = lp.granja_id
     WHERE lp.granja_id = ?`,
    [granjaId]
  );

  const firstWeights = lpSchema.hasPesoIngreso ? new Map() : await getFirstWeightsMap(granjaId);

  let consumos = [];
  if (alimSchema.hasIdLote) {
    const costoExpr = alimSchema.hasCostoTotal ? 'COALESCE(SUM(costo_total), 0)' : '0';
    const [consRows] = await pool.execute(
      `SELECT
         id_lote,
         COALESCE(SUM(cantidad), 0) AS alimento_consumido_kg,
         ${costoExpr} AS costo_alimento_total
       FROM alimentacion
       WHERE id_lote IS NOT NULL AND granja_id = ?
       GROUP BY id_lote`,
      [granjaId]
    );
    consumos = consRows;
  }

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
      const pesoActual = Number(m.peso_actual ?? 0);
      const pesoIni = m.peso_ingreso !== null && m.peso_ingreso !== undefined
        ? Number(m.peso_ingreso)
        : (firstWeights.get(Number(m.porcino_id)) ?? pesoActual);
      const pesoFin = Number(esActivo ? pesoActual : (m.peso_salida ?? pesoActual));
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
  const granjaId = getGranjaId();
  const { corrales: corralPk } = await getSchemaKeys();
  const s = await getLotesSchema();

  const selectCols = [
    'l.id',
    s.codeCol ? `l.\`${s.codeCol}\` AS codigo, l.\`${s.codeCol}\` AS codigo_lote` : "CONCAT('LOTE-', LPAD(l.id, 4, '0')) AS codigo, CONCAT('LOTE-', LPAD(l.id, 4, '0')) AS codigo_lote",
    'l.nombre',
    s.hasEtapa ? 'l.etapa' : "'Levante' AS etapa",
    s.corralCol ? `l.\`${s.corralCol}\` AS corral_id, c.\`${corralPk}\` AS id_corral, c.nombre AS corral_nombre` : 'NULL AS corral_id, NULL AS id_corral, NULL AS corral_nombre',
    s.fechaInicioCol ? `DATE_FORMAT(l.\`${s.fechaInicioCol}\`, '%Y-%m-%d') AS fecha_inicio` : 'NULL AS fecha_inicio',
    s.fechaCierreCol ? `DATE_FORMAT(l.\`${s.fechaCierreCol}\`, '%Y-%m-%d') AS fecha_cierre` : 'NULL AS fecha_cierre',
    s.hasEstado ? 'l.estado' : "'Activo' AS estado",
    s.notesCol ? `l.\`${s.notesCol}\` AS notas, l.\`${s.notesCol}\` AS observaciones` : 'NULL AS notas, NULL AS observaciones'
  ];

  const corralJoin = s.corralCol ? `LEFT JOIN corrales c ON l.\`${s.corralCol}\` = c.\`${corralPk}\` AND c.granja_id = l.granja_id` : '';
  const orderBy = s.hasEstado ? 'ORDER BY l.estado ASC, l.id DESC' : 'ORDER BY l.id DESC';

  const [rows] = await pool.execute(
    `SELECT ${selectCols.join(', ')}
     FROM lotes l
     ${corralJoin}
     WHERE l.granja_id = ?
     ${orderBy}`,
    [granjaId]
  );

  return await enrichLotesMetrics(rows, granjaId);
}

async function getLoteById(id) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const s = await getLotesSchema();
  const lpSchema = await getLotePorcinosSchema();
  const loteId = Number(id);

  const selectCols = [
    'l.id',
    s.codeCol ? `l.\`${s.codeCol}\` AS codigo, l.\`${s.codeCol}\` AS codigo_lote` : "CONCAT('LOTE-', LPAD(l.id, 4, '0')) AS codigo, CONCAT('LOTE-', LPAD(l.id, 4, '0')) AS codigo_lote",
    'l.nombre',
    s.hasEtapa ? 'l.etapa' : "'Levante' AS etapa",
    s.corralCol ? `l.\`${s.corralCol}\` AS corral_id, c.\`${corralPk}\` AS id_corral, c.nombre AS corral_nombre` : 'NULL AS corral_id, NULL AS id_corral, NULL AS corral_nombre',
    s.fechaInicioCol ? `DATE_FORMAT(l.\`${s.fechaInicioCol}\`, '%Y-%m-%d') AS fecha_inicio` : 'NULL AS fecha_inicio',
    s.fechaCierreCol ? `DATE_FORMAT(l.\`${s.fechaCierreCol}\`, '%Y-%m-%d') AS fecha_cierre` : 'NULL AS fecha_cierre',
    s.hasEstado ? 'l.estado' : "'Activo' AS estado",
    s.notesCol ? `l.\`${s.notesCol}\` AS notas, l.\`${s.notesCol}\` AS observaciones` : 'NULL AS notas, NULL AS observaciones'
  ];

  const corralJoin = s.corralCol ? `LEFT JOIN corrales c ON l.\`${s.corralCol}\` = c.\`${corralPk}\` AND c.granja_id = l.granja_id` : '';

  const [rows] = await pool.execute(
    `SELECT ${selectCols.join(', ')}
     FROM lotes l
     ${corralJoin}
     WHERE l.id = ? AND l.granja_id = ?
     LIMIT 1`,
    [loteId, granjaId]
  );

  if (rows.length === 0) return null;
  const [enriched] = await enrichLotesMetrics(rows, granjaId);

  const firstWeights = lpSchema.hasPesoIngreso ? new Map() : await getFirstWeightsMap(granjaId);
  const lpSelectCols = [
    'lp.id AS asignacion_id',
    'lp.lote_id',
    'lp.porcino_id',
    `p.\`${porcinoPk}\` AS id_porcino`,
    `p.\`${porcinoPk}\` AS id`,
    'p.identificacion',
    'p.raza',
    'p.genero',
    'p.estado_salud',
    'p.peso AS peso_actual',
    lpSchema.hasPesoIngreso ? 'lp.peso_ingreso' : 'NULL AS peso_ingreso',
    lpSchema.hasPesoSalida ? 'lp.peso_salida' : 'NULL AS peso_salida',
    lpSchema.hasFechaIngreso ? "DATE_FORMAT(lp.fecha_ingreso, '%Y-%m-%d') AS fecha_ingreso" : 'NULL AS fecha_ingreso',
    lpSchema.hasFechaSalida ? "DATE_FORMAT(lp.fecha_salida, '%Y-%m-%d') AS fecha_salida" : 'NULL AS fecha_salida',
    lpSchema.hasFechaSalida ? 'CASE WHEN lp.fecha_salida IS NULL THEN 1 ELSE 0 END AS activo' : '1 AS activo'
  ];

  const lpOrder = lpSchema.hasFechaSalida && lpSchema.hasFechaIngreso
    ? 'ORDER BY (lp.fecha_salida IS NULL) DESC, lp.fecha_ingreso DESC, lp.id DESC'
    : 'ORDER BY lp.id DESC';

  const [porcinosRaw] = await pool.execute(
    `SELECT ${lpSelectCols.join(', ')}
     FROM lote_porcinos lp
     INNER JOIN porcinos p ON lp.porcino_id = p.\`${porcinoPk}\` AND p.granja_id = lp.granja_id
     WHERE lp.lote_id = ? AND lp.granja_id = ?
     ${lpOrder}`,
    [loteId, granjaId]
  );

  const porcinos = porcinosRaw.map((row) => ({
    ...row,
    peso_ingreso: row.peso_ingreso !== null && row.peso_ingreso !== undefined
      ? row.peso_ingreso
      : (firstWeights.get(Number(row.porcino_id)) ?? row.peso_actual ?? null)
  }));

  return {
    ...enriched,
    porcinos
  };
}

async function createLote(datos) {
  const granjaId = getGranjaId();
  const { corrales: corralPk } = await getSchemaKeys();
  const s = await getLotesSchema();
  const rawCode = datos.codigo_lote !== undefined ? datos.codigo_lote : datos.codigo;
  const nombre = String(datos.nombre || '').trim();
  const etapa = datos.etapa || 'Levante';
  const corralId = datos.corral_id ? Number(datos.corral_id) : null;
  const fechaInicio = datos.fecha_inicio || new Date().toISOString().slice(0, 10);
  const textoNota = datos.notas !== undefined ? datos.notas : datos.observaciones;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (corralId) {
      const [corrales] = await connection.execute(
        `SELECT \`${corralPk}\` FROM corrales WHERE \`${corralPk}\` = ? AND granja_id = ? LIMIT 1`,
        [corralId, granjaId]
      );
      if (corrales.length === 0) {
        const err = new Error(`El corral con ID ${corralId} no existe en esta granja.`);
        err.statusCode = 404;
        throw err;
      }
    }

    let codigoFinal = rawCode !== undefined && rawCode !== null ? String(rawCode).trim() : '';
    if (!codigoFinal) {
      codigoFinal = await generateNextCodigoLote(connection, s.codeCol, granjaId);
    }

    const cols = ['granja_id', 'nombre'];
    const vals = [granjaId, nombre];

    if (s.codeCol) { cols.push(s.codeCol); vals.push(codigoFinal); }
    if (s.hasEtapa) { cols.push('etapa'); vals.push(etapa); }
    if (s.corralCol) { cols.push(s.corralCol); vals.push(corralId); }
    if (s.fechaInicioCol) { cols.push(s.fechaInicioCol); vals.push(fechaInicio); }
    if (s.hasEstado) { cols.push('estado'); vals.push('Activo'); }
    if (s.notesCol) { cols.push(s.notesCol); vals.push(textoNota ? String(textoNota).trim() : null); }

    const colsSql = cols.map((c) => `\`${c}\``).join(', ');
    const placeholders = cols.map(() => '?').join(', ');

    const [result] = await connection.execute(
      `INSERT INTO lotes (${colsSql}) VALUES (${placeholders})`,
      vals
    );

    await connection.commit();
    return await getLoteById(result.insertId);
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      const dupErr = new Error('El código de lote ya existe. Usa otro código.');
      dupErr.statusCode = 409;
      throw dupErr;
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function updateLote(id, datos) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const s = await getLotesSchema();
  const lpSchema = await getLotePorcinosSchema();
  const loteId = Number(id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.execute('SELECT * FROM lotes WHERE id = ? AND granja_id = ? LIMIT 1', [loteId, granjaId]);
    if (existing.length === 0) {
      const err = new Error(`El lote #${loteId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    if (datos.corral_id) {
      const corralIdNum = Number(datos.corral_id);
      const [corrales] = await connection.execute(
        `SELECT \`${corralPk}\` FROM corrales WHERE \`${corralPk}\` = ? AND granja_id = ? LIMIT 1`,
        [corralIdNum, granjaId]
      );
      if (corrales.length === 0) {
        const err = new Error(`El corral con ID ${corralIdNum} no existe en esta granja.`);
        err.statusCode = 404;
        throw err;
      }
    }

    const curr = existing[0];
    const nuevoEstado = datos.estado || (s.hasEstado ? curr.estado : 'Activo');
    const fechaCierre = nuevoEstado === 'Cerrado'
      ? (datos.fecha_cierre || (s.fechaCierreCol ? curr[s.fechaCierreCol] : null) || new Date().toISOString().slice(0, 10))
      : null;

    const rawCode = datos.codigo_lote !== undefined ? datos.codigo_lote : datos.codigo;
    const textoNota = datos.notas !== undefined ? datos.notas : datos.observaciones;

    const setClauses = ['nombre = ?'];
    const params = [datos.nombre !== undefined ? String(datos.nombre).trim() : curr.nombre];

    if (s.codeCol && rawCode !== undefined) {
      const trimmedCode = String(rawCode || '').trim();
      setClauses.push(`\`${s.codeCol}\` = ?`);
      params.push(trimmedCode || curr[s.codeCol]);
    }
    if (s.hasEtapa) {
      setClauses.push('etapa = ?');
      params.push(datos.etapa || curr.etapa);
    }
    if (s.corralCol) {
      setClauses.push(`\`${s.corralCol}\` = ?`);
      params.push(datos.corral_id !== undefined ? (datos.corral_id ? Number(datos.corral_id) : null) : curr[s.corralCol]);
    }
    if (s.fechaInicioCol && datos.fecha_inicio !== undefined) {
      setClauses.push(`\`${s.fechaInicioCol}\` = ?`);
      params.push(datos.fecha_inicio || curr[s.fechaInicioCol]);
    }
    if (s.fechaCierreCol) {
      setClauses.push(`\`${s.fechaCierreCol}\` = ?`);
      params.push(fechaCierre);
    }
    if (s.hasEstado) {
      setClauses.push('estado = ?');
      params.push(nuevoEstado);
    }
    if (s.notesCol) {
      setClauses.push(`\`${s.notesCol}\` = ?`);
      params.push(textoNota !== undefined ? textoNota : curr[s.notesCol]);
    }

    params.push(loteId, granjaId);

    await connection.execute(
      `UPDATE lotes SET ${setClauses.join(', ')} WHERE id = ? AND granja_id = ?`,
      params
    );

    if (nuevoEstado === 'Cerrado' && lpSchema.hasFechaSalida) {
      if (lpSchema.hasPesoSalida) {
        await connection.execute(
          `UPDATE lote_porcinos lp
           INNER JOIN porcinos p ON lp.porcino_id = p.\`${porcinoPk}\` AND p.granja_id = lp.granja_id
           SET lp.fecha_salida = ?,
               lp.peso_salida = COALESCE(lp.peso_salida, p.peso)
           WHERE lp.lote_id = ? AND lp.granja_id = ? AND lp.fecha_salida IS NULL`,
          [fechaCierre, loteId, granjaId]
        );
      } else {
        await connection.execute(
          `UPDATE lote_porcinos
           SET fecha_salida = ?
           WHERE lote_id = ? AND granja_id = ? AND fecha_salida IS NULL`,
          [fechaCierre, loteId, granjaId]
        );
      }
    }

    await connection.commit();
    return await getLoteById(loteId);
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      const dupErr = new Error('El código de lote ya existe. Usa otro código.');
      dupErr.statusCode = 409;
      throw dupErr;
    }
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Asignar/trasladar un porcino a un lote aplicando traslado único de lote activo (fecha_salida IS NULL)
 */
async function assignPorcinoToLote(loteId, datos) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const hasIdCorral = await porcinoHasIdCorral();
  const s = await getLotesSchema();
  const lpSchema = await getLotePorcinosSchema();

  const targetLoteId = Number(loteId);
  const porcinoId = Number(datos.porcino_id || datos.id_porcino);
  const fechaIngreso = datos.fecha_ingreso || new Date().toISOString().slice(0, 10);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const corralSel = s.corralCol ? `\`${s.corralCol}\` AS corral_id` : 'NULL AS corral_id';
    const estadoSel = s.hasEstado ? 'estado' : "'Activo' AS estado";

    const [lotes] = await connection.execute(
      `SELECT id, ${corralSel}, ${estadoSel} FROM lotes WHERE id = ? AND granja_id = ? LIMIT 1 FOR UPDATE`,
      [targetLoteId, granjaId]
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
      `SELECT \`${porcinoPk}\` AS id_porcino, peso FROM porcinos WHERE \`${porcinoPk}\` = ? AND granja_id = ? LIMIT 1`,
      [porcinoId, granjaId]
    );
    if (porcinos.length === 0) {
      const err = new Error(`El porcino con ID ${porcinoId} no existe en esta granja.`);
      err.statusCode = 404;
      throw err;
    }

    const pesoActualPorcino = Number(porcinos[0].peso || 0);
    const pesoIngreso = datos.peso_ingreso !== undefined && datos.peso_ingreso !== null && datos.peso_ingreso !== ''
      ? Number(datos.peso_ingreso)
      : pesoActualPorcino;

    const activeCond = lpSchema.hasFechaSalida ? 'AND fecha_salida IS NULL' : '';
    const [activos] = await connection.execute(
      `SELECT id, lote_id FROM lote_porcinos WHERE porcino_id = ? AND granja_id = ? ${activeCond} FOR UPDATE`,
      [porcinoId, granjaId]
    );

    if (activos.some((a) => Number(a.lote_id) === targetLoteId)) {
      const err = new Error('El porcino ya se encuentra activo en este lote.');
      err.statusCode = 409;
      throw err;
    }

    let trasladadoDesdeLote = null;
    if (activos.length > 0 && lpSchema.hasFechaSalida) {
      trasladadoDesdeLote = activos[0].lote_id;
      if (lpSchema.hasPesoSalida) {
        await connection.execute(
          `UPDATE lote_porcinos
           SET fecha_salida = ?, peso_salida = ?
           WHERE porcino_id = ? AND granja_id = ? AND fecha_salida IS NULL`,
          [fechaIngreso, pesoActualPorcino, porcinoId, granjaId]
        );
      } else {
        await connection.execute(
          `UPDATE lote_porcinos
           SET fecha_salida = ?
           WHERE porcino_id = ? AND granja_id = ? AND fecha_salida IS NULL`,
          [fechaIngreso, porcinoId, granjaId]
        );
      }
    }

    const insertCols = ['granja_id', 'lote_id', 'porcino_id'];
    const insertVals = [granjaId, targetLoteId, porcinoId];
    if (lpSchema.hasFechaIngreso) { insertCols.push('fecha_ingreso'); insertVals.push(fechaIngreso); }
    if (lpSchema.hasPesoIngreso) { insertCols.push('peso_ingreso'); insertVals.push(pesoIngreso); }

    const colsSql = insertCols.map((c) => `\`${c}\``).join(', ');
    const placeholders = insertCols.map(() => '?').join(', ');

    await connection.execute(
      `INSERT INTO lote_porcinos (${colsSql}) VALUES (${placeholders})`,
      insertVals
    );

    if (lotes[0].corral_id && hasIdCorral) {
      await connection.execute(
        `UPDATE porcinos SET id_corral = ? WHERE \`${porcinoPk}\` = ? AND granja_id = ?`,
        [lotes[0].corral_id, porcinoId, granjaId]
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
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const lpSchema = await getLotePorcinosSchema();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [porcinos] = await connection.execute(
      `SELECT \`${porcinoPk}\` AS id_porcino, peso FROM porcinos WHERE \`${porcinoPk}\` = ? AND granja_id = ? LIMIT 1`,
      [Number(porcinoId), granjaId]
    );
    const pesoSalida = porcinos.length > 0 ? Number(porcinos[0].peso || 0) : null;
    const hoy = new Date().toISOString().slice(0, 10);

    let res;
    if (lpSchema.hasFechaSalida) {
      if (lpSchema.hasPesoSalida) {
        [res] = await connection.execute(
          `UPDATE lote_porcinos
           SET fecha_salida = ?, peso_salida = ?
           WHERE lote_id = ? AND porcino_id = ? AND granja_id = ? AND fecha_salida IS NULL`,
          [hoy, pesoSalida, Number(loteId), Number(porcinoId), granjaId]
        );
      } else {
        [res] = await connection.execute(
          `UPDATE lote_porcinos
           SET fecha_salida = ?
           WHERE lote_id = ? AND porcino_id = ? AND granja_id = ? AND fecha_salida IS NULL`,
          [hoy, Number(loteId), Number(porcinoId), granjaId]
        );
      }
    } else {
      [res] = await connection.execute(
        'DELETE FROM lote_porcinos WHERE lote_id = ? AND porcino_id = ? AND granja_id = ?',
        [Number(loteId), Number(porcinoId), granjaId]
      );
    }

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
  const granjaId = getGranjaId();
  const [res] = await pool.execute('DELETE FROM lotes WHERE id = ? AND granja_id = ?', [Number(id), granjaId]);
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
