const { pool, getSchemaKeys, getTableColumns } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

let cachedPorcinoHasCorral = null;
async function porcinoHasIdCorral() {
  if (cachedPorcinoHasCorral !== null) return cachedPorcinoHasCorral;
  const cols = await getTableColumns(pool, 'porcinos').catch(() => []);
  cachedPorcinoHasCorral = cols.some((c) => c.COLUMN_NAME === 'id_corral');
  return cachedPorcinoHasCorral;
}

let cachedCiclosSchema = null;
async function getCiclosSchema() {
  if (cachedCiclosSchema) return cachedCiclosSchema;
  const cols = (await getTableColumns(pool, 'ciclos_reproductivos').catch(() => [])).map((c) => c.COLUMN_NAME);

  const partoCol = cols.length === 0
    ? 'fecha_parto'
    : cols.includes('fecha_parto')
      ? 'fecha_parto'
      : cols.includes('fecha_parto_real')
        ? 'fecha_parto_real'
        : null;

  const notesCol = cols.length === 0
    ? 'observaciones'
    : cols.includes('observaciones')
      ? 'observaciones'
      : cols.includes('notas')
        ? 'notas'
        : null;

  cachedCiclosSchema = {
    partoCol,
    notesCol,
    hasDestete: cols.length === 0 || cols.includes('fecha_destete'),
    hasNacidosVivos: cols.length === 0 || cols.includes('nacidos_vivos'),
    hasNacidosMuertos: cols.length === 0 || cols.includes('nacidos_muertos'),
    hasDestetados: cols.length === 0 || cols.includes('destetados')
  };
  return cachedCiclosSchema;
}

function addDaysISO(dateStr, days) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

async function getAllCiclos(estado = null) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const hasCorral = await porcinoHasIdCorral();
  const { partoCol, notesCol, hasDestete, hasNacidosVivos, hasNacidosMuertos, hasDestetados } = await getCiclosSchema();

  const corralSelect = hasCorral
    ? 'p.id_corral, c.nombre AS corral_nombre,'
    : 'NULL AS id_corral, NULL AS corral_nombre,';
  const corralJoin = hasCorral
    ? `LEFT JOIN corrales c ON p.id_corral = c.\`${corralPk}\` AND c.granja_id = p.granja_id`
    : '';
  const partoSelect = partoCol
    ? `DATE_FORMAT(cr.\`${partoCol}\`, '%Y-%m-%d') AS fecha_parto, DATE_FORMAT(cr.\`${partoCol}\`, '%Y-%m-%d') AS fecha_parto_real,`
    : 'NULL AS fecha_parto, NULL AS fecha_parto_real,';
  const desteteSelect = hasDestete
    ? "DATE_FORMAT(cr.fecha_destete, '%Y-%m-%d') AS fecha_destete,"
    : 'NULL AS fecha_destete,';
  const notesSelect = notesCol
    ? `cr.\`${notesCol}\` AS observaciones, cr.\`${notesCol}\` AS notas,`
    : 'NULL AS observaciones, NULL AS notas,';
  const metricsSelect = [
    hasNacidosVivos ? 'cr.nacidos_vivos' : '0 AS nacidos_vivos',
    hasNacidosMuertos ? 'cr.nacidos_muertos' : '0 AS nacidos_muertos',
    hasDestetados ? 'cr.destetados' : '0 AS destetados'
  ].join(', ');

  const whereClause = estado ? 'WHERE cr.granja_id = ? AND cr.estado = ?' : 'WHERE cr.granja_id = ?';
  const params = estado ? [granjaId, estado] : [granjaId];

  const [rows] = await pool.execute(
    `SELECT
       cr.id,
       cr.porcino_id,
       p.\`${porcinoPk}\` AS id_porcino,
       p.identificacion AS madre_codigo,
       p.raza AS madre_raza,
       ${corralSelect}
       cr.verraco_id,
       v.\`${porcinoPk}\` AS verraco_id_porcino,
       v.identificacion AS verraco_codigo,
       cr.tipo_servicio,
       DATE_FORMAT(cr.fecha_servicio, '%Y-%m-%d') AS fecha_servicio,
       DATE_FORMAT(cr.fecha_probable_parto, '%Y-%m-%d') AS fecha_probable_parto,
       ${partoSelect}
       ${desteteSelect}
       ${metricsSelect},
       cr.estado,
       ${notesSelect}
       DATEDIFF(CURDATE(), cr.fecha_servicio) AS dias_gestacion,
       DATEDIFF(cr.fecha_probable_parto, CURDATE()) AS dias_para_parto
     FROM ciclos_reproductivos cr
     INNER JOIN porcinos p ON cr.porcino_id = p.\`${porcinoPk}\` AND p.granja_id = cr.granja_id
     LEFT JOIN porcinos v ON cr.verraco_id = v.\`${porcinoPk}\` AND v.granja_id = cr.granja_id
     ${corralJoin}
     ${whereClause}
     ORDER BY cr.fecha_servicio DESC, cr.id DESC`,
    params
  );

  return rows;
}

async function getCicloById(id) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const hasCorral = await porcinoHasIdCorral();
  const { partoCol, notesCol, hasDestete, hasNacidosVivos, hasNacidosMuertos, hasDestetados } = await getCiclosSchema();

  const corralSelect = hasCorral
    ? 'p.id_corral, c.nombre AS corral_nombre,'
    : 'NULL AS id_corral, NULL AS corral_nombre,';
  const corralJoin = hasCorral
    ? `LEFT JOIN corrales c ON p.id_corral = c.\`${corralPk}\` AND c.granja_id = p.granja_id`
    : '';
  const partoSelect = partoCol
    ? `DATE_FORMAT(cr.\`${partoCol}\`, '%Y-%m-%d') AS fecha_parto, DATE_FORMAT(cr.\`${partoCol}\`, '%Y-%m-%d') AS fecha_parto_real,`
    : 'NULL AS fecha_parto, NULL AS fecha_parto_real,';
  const desteteSelect = hasDestete
    ? "DATE_FORMAT(cr.fecha_destete, '%Y-%m-%d') AS fecha_destete,"
    : 'NULL AS fecha_destete,';
  const notesSelect = notesCol
    ? `cr.\`${notesCol}\` AS observaciones, cr.\`${notesCol}\` AS notas,`
    : 'NULL AS observaciones, NULL AS notas,';
  const metricsSelect = [
    hasNacidosVivos ? 'cr.nacidos_vivos' : '0 AS nacidos_vivos',
    hasNacidosMuertos ? 'cr.nacidos_muertos' : '0 AS nacidos_muertos',
    hasDestetados ? 'cr.destetados' : '0 AS destetados'
  ].join(', ');

  const [rows] = await pool.execute(
    `SELECT
       cr.id,
       cr.porcino_id,
       p.\`${porcinoPk}\` AS id_porcino,
       p.identificacion AS madre_codigo,
       p.raza AS madre_raza,
       ${corralSelect}
       cr.verraco_id,
       v.identificacion AS verraco_codigo,
       cr.tipo_servicio,
       DATE_FORMAT(cr.fecha_servicio, '%Y-%m-%d') AS fecha_servicio,
       DATE_FORMAT(cr.fecha_probable_parto, '%Y-%m-%d') AS fecha_probable_parto,
       ${partoSelect}
       ${desteteSelect}
       ${metricsSelect},
       cr.estado,
       ${notesSelect}
       DATEDIFF(CURDATE(), cr.fecha_servicio) AS dias_gestacion,
       DATEDIFF(cr.fecha_probable_parto, CURDATE()) AS dias_para_parto
     FROM ciclos_reproductivos cr
     INNER JOIN porcinos p ON cr.porcino_id = p.\`${porcinoPk}\` AND p.granja_id = cr.granja_id
     LEFT JOIN porcinos v ON cr.verraco_id = v.\`${porcinoPk}\` AND v.granja_id = cr.granja_id
     ${corralJoin}
     WHERE cr.id = ? AND cr.granja_id = ?
     LIMIT 1`,
    [Number(id), granjaId]
  );
  return rows[0] || null;
}

async function getAlertasParto(diasVentana = 15) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const hasCorral = await porcinoHasIdCorral();
  const corralSelect = hasCorral
    ? 'p.id_corral, c.nombre AS corral_nombre,'
    : 'NULL AS id_corral, NULL AS corral_nombre,';
  const corralJoin = hasCorral
    ? `LEFT JOIN corrales c ON p.id_corral = c.\`${corralPk}\` AND c.granja_id = p.granja_id`
    : '';
  const dias = Math.max(0, Number(diasVentana) || 15);

  const [rows] = await pool.execute(
    `SELECT
       cr.id,
       cr.porcino_id,
       p.\`${porcinoPk}\` AS id_porcino,
       p.identificacion AS madre_codigo,
       p.raza AS madre_raza,
       ${corralSelect}
       cr.verraco_id,
       v.identificacion AS verraco_codigo,
       cr.tipo_servicio,
       DATE_FORMAT(cr.fecha_servicio, '%Y-%m-%d') AS fecha_servicio,
       DATE_FORMAT(cr.fecha_probable_parto, '%Y-%m-%d') AS fecha_probable_parto,
       DATEDIFF(CURDATE(), cr.fecha_servicio) AS dias_gestacion,
       DATEDIFF(cr.fecha_probable_parto, CURDATE()) AS dias_restantes,
       CASE
         WHEN DATEDIFF(cr.fecha_probable_parto, CURDATE()) < 0 THEN 'Vencido'
         WHEN DATEDIFF(cr.fecha_probable_parto, CURDATE()) <= 3 THEN 'Inminente'
         WHEN DATEDIFF(cr.fecha_probable_parto, CURDATE()) <= 7 THEN 'Próximo'
         ELSE 'En ventana'
       END AS nivel_alerta
     FROM ciclos_reproductivos cr
     INNER JOIN porcinos p ON cr.porcino_id = p.\`${porcinoPk}\` AND p.granja_id = cr.granja_id
     LEFT JOIN porcinos v ON cr.verraco_id = v.\`${porcinoPk}\` AND v.granja_id = cr.granja_id
     ${corralJoin}
     WHERE cr.granja_id = ?
       AND cr.estado IN ('Gestante', 'Servida')
       AND DATEDIFF(cr.fecha_probable_parto, CURDATE()) <= ?
     ORDER BY cr.fecha_probable_parto ASC, cr.id ASC`,
    [granjaId, dias]
  );

  return rows;
}

async function createCiclo(datos) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const { notesCol } = await getCiclosSchema();
  const porcinoId = Number(datos.porcino_id || datos.id_porcino);
  const verracoId = datos.verraco_id ? Number(datos.verraco_id) : null;
  const tipoServicio = datos.tipo_servicio || 'Inseminación Artificial';
  const fechaServicio = datos.fecha_servicio || new Date().toISOString().slice(0, 10);
  const fechaProbableParto = addDaysISO(fechaServicio, 114);
  const textoNota = datos.notas !== undefined ? datos.notas : datos.observaciones;
  const notaTrim = textoNota ? String(textoNota).trim() : null;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [madres] = await connection.execute(
      `SELECT \`${porcinoPk}\` AS id_porcino FROM porcinos WHERE \`${porcinoPk}\` = ? AND granja_id = ? LIMIT 1`,
      [porcinoId, granjaId]
    );
    if (madres.length === 0) {
      const err = new Error(`La cerda con ID ${porcinoId} no existe en esta granja.`);
      err.statusCode = 404;
      throw err;
    }

    if (verracoId) {
      if (verracoId === porcinoId) {
        const err = new Error('La madre y el verraco no pueden ser el mismo porcino.');
        err.statusCode = 400;
        throw err;
      }
      const [verracos] = await connection.execute(
        `SELECT \`${porcinoPk}\` AS id_porcino FROM porcinos WHERE \`${porcinoPk}\` = ? AND granja_id = ? LIMIT 1`,
        [verracoId, granjaId]
      );
      if (verracos.length === 0) {
        const err = new Error(`El verraco con ID ${verracoId} no existe en esta granja.`);
        err.statusCode = 404;
        throw err;
      }
    }

    const cols = ['granja_id', 'porcino_id', 'verraco_id', 'tipo_servicio', 'fecha_servicio', 'fecha_probable_parto', 'estado'];
    const vals = [granjaId, porcinoId, verracoId, tipoServicio, fechaServicio, fechaProbableParto, 'Gestante'];
    if (notesCol) {
      cols.push(notesCol);
      vals.push(notaTrim);
    }

    const placeholders = cols.map(() => '?').join(', ');
    const colsSql = cols.map((c) => `\`${c}\``).join(', ');

    const [result] = await connection.execute(
      `INSERT INTO ciclos_reproductivos (${colsSql}) VALUES (${placeholders})`,
      vals
    );

    // Espejo en tabla histórica eventos_reproductivos
    await connection.execute(
      `INSERT INTO eventos_reproductivos
       (granja_id, porcino_id, tipo_evento, fecha_evento, fecha_probable_parto, lechones_nacidos, observaciones)
       VALUES (?, ?, ?, ?, ?, 0, ?)`,
      [
        granjaId,
        porcinoId,
        tipoServicio,
        fechaServicio,
        fechaProbableParto,
        notaTrim || `Ciclo reproductivo #${result.insertId} (${tipoServicio})`
      ]
    );

    await connection.commit();
    return await getCicloById(result.insertId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function updateCiclo(id, datos) {
  const granjaId = getGranjaId();
  const { partoCol, notesCol, hasDestete, hasNacidosVivos, hasNacidosMuertos, hasDestetados } = await getCiclosSchema();
  const cicloId = Number(id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.execute(
      'SELECT * FROM ciclos_reproductivos WHERE id = ? AND granja_id = ? LIMIT 1 FOR UPDATE',
      [cicloId, granjaId]
    );
    if (existing.length === 0) {
      const err = new Error(`El ciclo reproductivo #${cicloId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const curr = existing[0];
    const hoy = new Date().toISOString().slice(0, 10);
    const nuevoEstado = datos.estado || curr.estado;
    const fechaServicio = datos.fecha_servicio || (curr.fecha_servicio instanceof Date ? curr.fecha_servicio.toISOString().slice(0, 10) : String(curr.fecha_servicio).slice(0, 10));
    const fechaProbable = datos.fecha_servicio ? addDaysISO(fechaServicio, 114) : curr.fecha_probable_parto;

    const currParto = partoCol ? curr[partoCol] : null;
    const inputParto = datos.fecha_parto !== undefined ? datos.fecha_parto : datos.fecha_parto_real;
    let fechaParto = inputParto !== undefined ? (inputParto || null) : currParto;
    if ((nuevoEstado === 'Lactancia' || nuevoEstado === 'Parida') && !fechaParto) {
      fechaParto = hoy;
    }

    let fechaDestete = datos.fecha_destete !== undefined ? (datos.fecha_destete || null) : (curr.fecha_destete ?? null);
    if (nuevoEstado === 'Destetada' && !fechaDestete) {
      fechaDestete = hoy;
    }

    const nacidosVivos = datos.nacidos_vivos !== undefined ? Number(datos.nacidos_vivos || 0) : (curr.nacidos_vivos ?? 0);
    const nacidosMuertos = datos.nacidos_muertos !== undefined ? Number(datos.nacidos_muertos || 0) : (curr.nacidos_muertos ?? 0);
    const destetados = datos.destetados !== undefined ? Number(datos.destetados || 0) : (curr.destetados ?? 0);
    const textoNota = datos.notas !== undefined ? datos.notas : datos.observaciones;
    const notaFinal = textoNota !== undefined ? textoNota : (notesCol ? curr[notesCol] : null);

    const setClauses = [
      'tipo_servicio = ?',
      'fecha_servicio = ?',
      'fecha_probable_parto = ?',
      'estado = ?'
    ];
    const params = [
      datos.tipo_servicio || curr.tipo_servicio,
      fechaServicio,
      fechaProbable,
      nuevoEstado
    ];

    if (partoCol) {
      setClauses.push(`\`${partoCol}\` = ?`);
      params.push(fechaParto);
    }
    if (hasDestete) {
      setClauses.push('fecha_destete = ?');
      params.push(fechaDestete);
    }
    if (hasNacidosVivos) {
      setClauses.push('nacidos_vivos = ?');
      params.push(nacidosVivos);
    }
    if (hasNacidosMuertos) {
      setClauses.push('nacidos_muertos = ?');
      params.push(nacidosMuertos);
    }
    if (hasDestetados) {
      setClauses.push('destetados = ?');
      params.push(destetados);
    }
    if (notesCol) {
      setClauses.push(`\`${notesCol}\` = ?`);
      params.push(notaFinal);
    }

    params.push(cicloId, granjaId);

    await connection.execute(
      `UPDATE ciclos_reproductivos SET ${setClauses.join(', ')} WHERE id = ? AND granja_id = ?`,
      params
    );

    // Espejo de evento de Parto si acaba de registrarse fecha_parto
    if (!currParto && fechaParto) {
      await connection.execute(
        `INSERT INTO eventos_reproductivos
         (granja_id, porcino_id, tipo_evento, fecha_evento, fecha_probable_parto, lechones_nacidos, observaciones)
         VALUES (?, ?, 'Parto', ?, ?, ?, ?)`,
        [
          granjaId,
          curr.porcino_id,
          fechaParto,
          fechaProbable,
          nacidosVivos,
          notaFinal || `Parto registrado desde ciclo #${cicloId}. Vivos: ${nacidosVivos}, Muertos: ${nacidosMuertos}`
        ]
      );
    }

    // Espejo de evento de Destete si acaba de registrarse fecha_destete
    if (!curr.fecha_destete && fechaDestete) {
      await connection.execute(
        `INSERT INTO eventos_reproductivos
         (granja_id, porcino_id, tipo_evento, fecha_evento, fecha_probable_parto, lechones_nacidos, observaciones)
         VALUES (?, ?, 'Destete', ?, NULL, ?, ?)`,
        [
          granjaId,
          curr.porcino_id,
          fechaDestete,
          destetados,
          notaFinal || `Destete registrado desde ciclo #${cicloId}. Destetados: ${destetados}`
        ]
      );
    }

    await connection.commit();
    return await getCicloById(cicloId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function deleteCiclo(id) {
  const granjaId = getGranjaId();
  const [res] = await pool.execute('DELETE FROM ciclos_reproductivos WHERE id = ? AND granja_id = ?', [Number(id), granjaId]);
  if (res.affectedRows === 0) {
    const err = new Error(`El ciclo reproductivo #${id} no existe.`);
    err.statusCode = 404;
    throw err;
  }
  return true;
}

module.exports = {
  getAllCiclos,
  getCicloById,
  getAlertasParto,
  createCiclo,
  updateCiclo,
  deleteCiclo
};
