const { pool, getSchemaKeys, getTableColumns } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

let cachedPesajesCols = null;
async function getPesajesSchema() {
  if (cachedPesajesCols) return cachedPesajesCols;
  const cols = (await getTableColumns(pool, 'pesajes').catch(() => [])).map((c) => c.COLUMN_NAME);
  const notesCol = cols.includes('notas')
    ? 'notas'
    : cols.includes('observaciones')
      ? 'observaciones'
      : null;
  const userCol = cols.includes('registrado_por')
    ? 'registrado_por'
    : cols.includes('usuario_id')
      ? 'usuario_id'
      : cols.includes('id_usuario')
        ? 'id_usuario'
        : null;
  cachedPesajesCols = {
    notesCol: cols.length === 0 ? 'notas' : notesCol,
    userCol: cols.length === 0 ? 'registrado_por' : userCol
  };
  return cachedPesajesCols;
}

/**
 * Sincronizar el campo peso en la tabla porcinos con el pesaje más reciente
 */
async function syncPorcinoUltimoPeso(connection, porcinoId, porcinoPk, granjaId) {
  const [latest] = await connection.execute(
    `SELECT peso_kg
     FROM pesajes
     WHERE porcino_id = ? AND granja_id = ?
     ORDER BY fecha_pesaje DESC, id DESC
     LIMIT 1`,
    [porcinoId, granjaId]
  );

  if (latest.length > 0) {
    await connection.execute(
      `UPDATE porcinos SET peso = ? WHERE \`${porcinoPk}\` = ? AND granja_id = ?`,
      [Number(latest[0].peso_kg), porcinoId, granjaId]
    );
  }
}

/**
 * Obtener pesajes con cálculo de GDP usando función de ventana LAG()
 */
async function getPesajes(porcinoId = null) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const { notesCol, userCol } = await getPesajesSchema();
  const notesSelect = notesCol
    ? `ps.\`${notesCol}\` AS notas, ps.\`${notesCol}\` AS observaciones,`
    : 'NULL AS notas, NULL AS observaciones,';
  const userSelect = userCol
    ? `ps.\`${userCol}\` AS registrado_por`
    : 'NULL AS registrado_por';

  const whereClause = porcinoId ? 'WHERE calc.porcino_id = ?' : '';
  const params = porcinoId ? [granjaId, Number(porcinoId)] : [granjaId];

  const [rows] = await pool.execute(
    `SELECT
       calc.id,
       calc.porcino_id,
       calc.id_porcino,
       calc.porcino_codigo,
       calc.porcino_raza,
       calc.peso_actual_porcino,
       DATE_FORMAT(calc.fecha_pesaje, '%Y-%m-%d') AS fecha_pesaje,
       calc.peso_kg,
       calc.peso_anterior,
       DATE_FORMAT(calc.fecha_anterior, '%Y-%m-%d') AS fecha_anterior,
       calc.dias_transcurridos,
       CASE
         WHEN calc.peso_anterior IS NOT NULL
         THEN ROUND(calc.peso_kg - calc.peso_anterior, 2)
         ELSE NULL
       END AS ganancia_kg,
       CASE
         WHEN calc.peso_anterior IS NOT NULL AND calc.dias_transcurridos > 0
         THEN ROUND((calc.peso_kg - calc.peso_anterior) / calc.dias_transcurridos, 3)
         ELSE NULL
       END AS gdp_kg_dia,
       CASE
         WHEN calc.peso_anterior IS NOT NULL AND calc.dias_transcurridos > 0
         THEN ROUND(((calc.peso_kg - calc.peso_anterior) / calc.dias_transcurridos) * 1000, 1)
         ELSE NULL
       END AS gdp_gramos_dia,
       calc.notas,
       calc.observaciones,
       calc.registrado_por
     FROM (
       SELECT
         ps.id,
         ps.porcino_id,
         p.\`${porcinoPk}\` AS id_porcino,
         p.identificacion AS porcino_codigo,
         p.raza AS porcino_raza,
         p.peso AS peso_actual_porcino,
         ps.fecha_pesaje,
         ps.peso_kg,
         ${notesSelect}
         ${userSelect},
         LAG(ps.peso_kg) OVER (PARTITION BY ps.granja_id, ps.porcino_id ORDER BY ps.fecha_pesaje ASC, ps.id ASC) AS peso_anterior,
         LAG(ps.fecha_pesaje) OVER (PARTITION BY ps.granja_id, ps.porcino_id ORDER BY ps.fecha_pesaje ASC, ps.id ASC) AS fecha_anterior,
         DATEDIFF(
           ps.fecha_pesaje,
           LAG(ps.fecha_pesaje) OVER (PARTITION BY ps.granja_id, ps.porcino_id ORDER BY ps.fecha_pesaje ASC, ps.id ASC)
         ) AS dias_transcurridos
       FROM pesajes ps
       INNER JOIN porcinos p ON ps.porcino_id = p.\`${porcinoPk}\` AND p.granja_id = ps.granja_id
       WHERE ps.granja_id = ?
     ) calc
     ${whereClause}
     ORDER BY calc.fecha_pesaje DESC, calc.id DESC`,
    params
  );

  return rows;
}

async function getPesajeById(id) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const { notesCol, userCol } = await getPesajesSchema();
  const notesSelect = notesCol
    ? `ps.\`${notesCol}\` AS notas, ps.\`${notesCol}\` AS observaciones,`
    : 'NULL AS notas, NULL AS observaciones,';
  const userSelect = userCol
    ? `ps.\`${userCol}\` AS registrado_por`
    : 'NULL AS registrado_por';

  const [rows] = await pool.execute(
    `SELECT
       ps.id,
       ps.porcino_id,
       p.\`${porcinoPk}\` AS id_porcino,
       p.identificacion AS porcino_codigo,
       DATE_FORMAT(ps.fecha_pesaje, '%Y-%m-%d') AS fecha_pesaje,
       ps.peso_kg,
       ${notesSelect}
       ${userSelect}
     FROM pesajes ps
     INNER JOIN porcinos p ON ps.porcino_id = p.\`${porcinoPk}\` AND p.granja_id = ps.granja_id
     WHERE ps.id = ? AND ps.granja_id = ?
     LIMIT 1`,
    [Number(id), granjaId]
  );
  return rows[0] || null;
}

async function createPesaje(datos) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const { notesCol, userCol } = await getPesajesSchema();
  const { porcino_id, fecha_pesaje, peso_kg, notas, observaciones, registrado_por } = datos;
  const porcinoIdNum = Number(porcino_id);
  const pesoNum = Number(peso_kg);
  const textoNota = notas !== undefined ? notas : observaciones;
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [porcinos] = await connection.execute(
      `SELECT \`${porcinoPk}\` AS id_porcino FROM porcinos WHERE \`${porcinoPk}\` = ? AND granja_id = ? LIMIT 1`,
      [porcinoIdNum, granjaId]
    );
    if (porcinos.length === 0) {
      const err = new Error(`El porcino con ID ${porcinoIdNum} no existe en esta granja.`);
      err.statusCode = 404;
      throw err;
    }

    const cols = ['granja_id', 'porcino_id', 'fecha_pesaje', 'peso_kg'];
    const vals = [granjaId, porcinoIdNum, fecha_pesaje, pesoNum];
    if (notesCol) {
      cols.push(notesCol);
      vals.push(textoNota ? String(textoNota).trim() : null);
    }
    if (userCol) {
      cols.push(userCol);
      vals.push(registrado_por ? Number(registrado_por) : null);
    }

    const placeholders = cols.map(() => '?').join(', ');
    const colsSql = cols.map((c) => `\`${c}\``).join(', ');

    const [result] = await connection.execute(
      `INSERT INTO pesajes (${colsSql}) VALUES (${placeholders})`,
      vals
    );

    await syncPorcinoUltimoPeso(connection, porcinoIdNum, porcinoPk, granjaId);
    await connection.commit();

    const todos = await getPesajes(porcinoIdNum);
    return todos.find((r) => Number(r.id) === Number(result.insertId)) || (await getPesajeById(result.insertId));
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      const dupErr = new Error('Ya existe un pesaje registrado para este porcino en la fecha indicada.');
      dupErr.statusCode = 409;
      throw dupErr;
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function deletePesaje(id) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const pesajeId = Number(id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.execute(
      'SELECT id, porcino_id FROM pesajes WHERE id = ? AND granja_id = ? LIMIT 1',
      [pesajeId, granjaId]
    );
    if (existing.length === 0) {
      const err = new Error(`El pesaje #${pesajeId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const porcinoId = existing[0].porcino_id;
    await connection.execute('DELETE FROM pesajes WHERE id = ? AND granja_id = ?', [pesajeId, granjaId]);
    await syncPorcinoUltimoPeso(connection, porcinoId, porcinoPk, granjaId);
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  getPesajes,
  getPesajeById,
  createPesaje,
  deletePesaje
};
