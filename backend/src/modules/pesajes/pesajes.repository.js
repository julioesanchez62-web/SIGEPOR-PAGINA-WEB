const { pool, getSchemaKeys } = require('../../config/mysql');

/**
 * Sincronizar el campo peso en la tabla porcinos con el pesaje más reciente
 */
async function syncPorcinoUltimoPeso(connection, porcinoId, porcinoPk) {
  const [latest] = await connection.execute(
    `SELECT peso_kg
     FROM pesajes
     WHERE porcino_id = ?
     ORDER BY fecha_pesaje DESC, id DESC
     LIMIT 1`,
    [porcinoId]
  );

  if (latest.length > 0) {
    await connection.execute(
      `UPDATE porcinos SET peso = ? WHERE \`${porcinoPk}\` = ?`,
      [Number(latest[0].peso_kg), porcinoId]
    );
  }
}

/**
 * Obtener pesajes con cálculo de GDP usando función de ventana LAG()
 */
async function getPesajes(porcinoId = null) {
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const whereClause = porcinoId ? 'WHERE calc.porcino_id = ?' : '';
  const params = porcinoId ? [Number(porcinoId)] : [];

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
         ps.observaciones,
         ps.registrado_por,
         LAG(ps.peso_kg) OVER (PARTITION BY ps.porcino_id ORDER BY ps.fecha_pesaje ASC, ps.id ASC) AS peso_anterior,
         LAG(ps.fecha_pesaje) OVER (PARTITION BY ps.porcino_id ORDER BY ps.fecha_pesaje ASC, ps.id ASC) AS fecha_anterior,
         DATEDIFF(
           ps.fecha_pesaje,
           LAG(ps.fecha_pesaje) OVER (PARTITION BY ps.porcino_id ORDER BY ps.fecha_pesaje ASC, ps.id ASC)
         ) AS dias_transcurridos
       FROM pesajes ps
       INNER JOIN porcinos p ON ps.porcino_id = p.\`${porcinoPk}\`
     ) calc
     ${whereClause}
     ORDER BY calc.fecha_pesaje DESC, calc.id DESC`,
    params
  );

  return rows;
}

async function getPesajeById(id) {
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const [rows] = await pool.execute(
    `SELECT
       ps.id,
       ps.porcino_id,
       p.\`${porcinoPk}\` AS id_porcino,
       p.identificacion AS porcino_codigo,
       DATE_FORMAT(ps.fecha_pesaje, '%Y-%m-%d') AS fecha_pesaje,
       ps.peso_kg,
       ps.observaciones,
       ps.registrado_por
     FROM pesajes ps
     INNER JOIN porcinos p ON ps.porcino_id = p.\`${porcinoPk}\`
     WHERE ps.id = ?
     LIMIT 1`,
    [Number(id)]
  );
  return rows[0] || null;
}

async function createPesaje(datos) {
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const { porcino_id, fecha_pesaje, peso_kg, observaciones, registrado_por } = datos;
  const porcinoIdNum = Number(porcino_id);
  const pesoNum = Number(peso_kg);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [porcinos] = await connection.execute(
      `SELECT \`${porcinoPk}\` AS id_porcino FROM porcinos WHERE \`${porcinoPk}\` = ? LIMIT 1`,
      [porcinoIdNum]
    );
    if (porcinos.length === 0) {
      const err = new Error(`El porcino con ID ${porcinoIdNum} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const [result] = await connection.execute(
      `INSERT INTO pesajes (porcino_id, fecha_pesaje, peso_kg, observaciones, registrado_por)
       VALUES (?, ?, ?, ?, ?)`,
      [
        porcinoIdNum,
        fecha_pesaje,
        pesoNum,
        observaciones ? String(observaciones).trim() : null,
        registrado_por ? Number(registrado_por) : null
      ]
    );

    await syncPorcinoUltimoPeso(connection, porcinoIdNum, porcinoPk);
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
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const pesajeId = Number(id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.execute(
      'SELECT id, porcino_id FROM pesajes WHERE id = ? LIMIT 1',
      [pesajeId]
    );
    if (existing.length === 0) {
      const err = new Error(`El pesaje #${pesajeId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const porcinoId = existing[0].porcino_id;
    await connection.execute('DELETE FROM pesajes WHERE id = ?', [pesajeId]);
    await syncPorcinoUltimoPeso(connection, porcinoId, porcinoPk);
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
