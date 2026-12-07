const { pool, getSchemaKeys, getTableColumns } = require('../../config/mysql');

let cachedPorcinoHasCorral = null;
async function porcinoHasIdCorral() {
  if (cachedPorcinoHasCorral !== null) return cachedPorcinoHasCorral;
  const cols = await getTableColumns(pool, 'porcinos').catch(() => []);
  cachedPorcinoHasCorral = cols.some((c) => c.COLUMN_NAME === 'id_corral');
  return cachedPorcinoHasCorral;
}

function addDaysISO(dateStr, days) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

async function getAllCiclos(estado = null) {
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const hasCorral = await porcinoHasIdCorral();
  const corralSelect = hasCorral
    ? 'p.id_corral, c.nombre AS corral_nombre,'
    : 'NULL AS id_corral, NULL AS corral_nombre,';
  const corralJoin = hasCorral
    ? `LEFT JOIN corrales c ON p.id_corral = c.\`${corralPk}\``
    : '';
  const whereClause = estado ? 'WHERE cr.estado = ?' : '';
  const params = estado ? [estado] : [];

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
       DATE_FORMAT(cr.fecha_parto_real, '%Y-%m-%d') AS fecha_parto_real,
       DATE_FORMAT(cr.fecha_destete, '%Y-%m-%d') AS fecha_destete,
       cr.nacidos_vivos,
       cr.nacidos_muertos,
       cr.destetados,
       cr.estado,
       cr.observaciones,
       DATEDIFF(CURDATE(), cr.fecha_servicio) AS dias_gestacion,
       DATEDIFF(cr.fecha_probable_parto, CURDATE()) AS dias_para_parto
     FROM ciclos_reproductivos cr
     INNER JOIN porcinos p ON cr.porcino_id = p.\`${porcinoPk}\`
     LEFT JOIN porcinos v ON cr.verraco_id = v.\`${porcinoPk}\`
     ${corralJoin}
     ${whereClause}
     ORDER BY cr.fecha_servicio DESC, cr.id DESC`,
    params
  );

  return rows;
}

async function getCicloById(id) {
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const hasCorral = await porcinoHasIdCorral();
  const corralSelect = hasCorral
    ? 'p.id_corral, c.nombre AS corral_nombre,'
    : 'NULL AS id_corral, NULL AS corral_nombre,';
  const corralJoin = hasCorral
    ? `LEFT JOIN corrales c ON p.id_corral = c.\`${corralPk}\``
    : '';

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
       DATE_FORMAT(cr.fecha_parto_real, '%Y-%m-%d') AS fecha_parto_real,
       DATE_FORMAT(cr.fecha_destete, '%Y-%m-%d') AS fecha_destete,
       cr.nacidos_vivos,
       cr.nacidos_muertos,
       cr.destetados,
       cr.estado,
       cr.observaciones,
       DATEDIFF(CURDATE(), cr.fecha_servicio) AS dias_gestacion,
       DATEDIFF(cr.fecha_probable_parto, CURDATE()) AS dias_para_parto
     FROM ciclos_reproductivos cr
     INNER JOIN porcinos p ON cr.porcino_id = p.\`${porcinoPk}\`
     LEFT JOIN porcinos v ON cr.verraco_id = v.\`${porcinoPk}\`
     ${corralJoin}
     WHERE cr.id = ?
     LIMIT 1`,
    [Number(id)]
  );
  return rows[0] || null;
}

async function getAlertasParto(diasVentana = 15) {
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const hasCorral = await porcinoHasIdCorral();
  const corralSelect = hasCorral
    ? 'p.id_corral, c.nombre AS corral_nombre,'
    : 'NULL AS id_corral, NULL AS corral_nombre,';
  const corralJoin = hasCorral
    ? `LEFT JOIN corrales c ON p.id_corral = c.\`${corralPk}\``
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
     INNER JOIN porcinos p ON cr.porcino_id = p.\`${porcinoPk}\`
     LEFT JOIN porcinos v ON cr.verraco_id = v.\`${porcinoPk}\`
     ${corralJoin}
     WHERE cr.estado = 'Gestante'
       AND DATEDIFF(cr.fecha_probable_parto, CURDATE()) <= ?
     ORDER BY cr.fecha_probable_parto ASC, cr.id ASC`,
    [dias]
  );

  return rows;
}

async function createCiclo(datos) {
  const { porcinos: porcinoPk } = await getSchemaKeys();
  const porcinoId = Number(datos.porcino_id || datos.id_porcino);
  const verracoId = datos.verraco_id ? Number(datos.verraco_id) : null;
  const tipoServicio = datos.tipo_servicio || 'Inseminación Artificial';
  const fechaServicio = datos.fecha_servicio || new Date().toISOString().slice(0, 10);
  const fechaProbableParto = addDaysISO(fechaServicio, 114);
  const observaciones = datos.observaciones ? String(datos.observaciones).trim() : null;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [madres] = await connection.execute(
      `SELECT \`${porcinoPk}\` AS id_porcino FROM porcinos WHERE \`${porcinoPk}\` = ? LIMIT 1`,
      [porcinoId]
    );
    if (madres.length === 0) {
      const err = new Error(`La cerda con ID ${porcinoId} no existe.`);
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
        `SELECT \`${porcinoPk}\` AS id_porcino FROM porcinos WHERE \`${porcinoPk}\` = ? LIMIT 1`,
        [verracoId]
      );
      if (verracos.length === 0) {
        const err = new Error(`El verraco con ID ${verracoId} no existe.`);
        err.statusCode = 404;
        throw err;
      }
    }

    const [result] = await connection.execute(
      `INSERT INTO ciclos_reproductivos
       (porcino_id, verraco_id, tipo_servicio, fecha_servicio, fecha_probable_parto, estado, observaciones)
       VALUES (?, ?, ?, ?, ?, 'Gestante', ?)`,
      [porcinoId, verracoId, tipoServicio, fechaServicio, fechaProbableParto, observaciones]
    );

    // Espejo en tabla histórica eventos_reproductivos
    await connection.execute(
      `INSERT INTO eventos_reproductivos
       (porcino_id, tipo_evento, fecha_evento, fecha_probable_parto, lechones_nacidos, observaciones)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [
        porcinoId,
        tipoServicio,
        fechaServicio,
        fechaProbableParto,
        observaciones || `Ciclo reproductivo #${result.insertId} (${tipoServicio})`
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
  const cicloId = Number(id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existing] = await connection.execute(
      'SELECT * FROM ciclos_reproductivos WHERE id = ? LIMIT 1 FOR UPDATE',
      [cicloId]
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

    let fechaPartoReal = datos.fecha_parto_real !== undefined ? (datos.fecha_parto_real || null) : curr.fecha_parto_real;
    if (nuevoEstado === 'Lactancia' && !fechaPartoReal) {
      fechaPartoReal = hoy;
    }

    let fechaDestete = datos.fecha_destete !== undefined ? (datos.fecha_destete || null) : curr.fecha_destete;
    if (nuevoEstado === 'Destetada' && !fechaDestete) {
      fechaDestete = hoy;
    }

    const nacidosVivos = datos.nacidos_vivos !== undefined ? Number(datos.nacidos_vivos || 0) : curr.nacidos_vivos;
    const nacidosMuertos = datos.nacidos_muertos !== undefined ? Number(datos.nacidos_muertos || 0) : curr.nacidos_muertos;
    const destetados = datos.destetados !== undefined ? Number(datos.destetados || 0) : curr.destetados;
    const observaciones = datos.observaciones !== undefined ? datos.observaciones : curr.observaciones;

    await connection.execute(
      `UPDATE ciclos_reproductivos
       SET tipo_servicio = ?,
           fecha_servicio = ?,
           fecha_probable_parto = ?,
           fecha_parto_real = ?,
           fecha_destete = ?,
           nacidos_vivos = ?,
           nacidos_muertos = ?,
           destetados = ?,
           estado = ?,
           observaciones = ?
       WHERE id = ?`,
      [
        datos.tipo_servicio || curr.tipo_servicio,
        fechaServicio,
        fechaProbable,
        fechaPartoReal,
        fechaDestete,
        nacidosVivos,
        nacidosMuertos,
        destetados,
        nuevoEstado,
        observaciones,
        cicloId
      ]
    );

    // Espejo de evento de Parto si acaba de registrarse fecha_parto_real
    if (!curr.fecha_parto_real && fechaPartoReal) {
      await connection.execute(
        `INSERT INTO eventos_reproductivos
         (porcino_id, tipo_evento, fecha_evento, fecha_probable_parto, lechones_nacidos, observaciones)
         VALUES (?, 'Parto', ?, ?, ?, ?)`,
        [
          curr.porcino_id,
          fechaPartoReal,
          fechaProbable,
          nacidosVivos,
          observaciones || `Parto registrado desde ciclo #${cicloId}. Vivos: ${nacidosVivos}, Muertos: ${nacidosMuertos}`
        ]
      );
    }

    // Espejo de evento de Destete si acaba de registrarse fecha_destete
    if (!curr.fecha_destete && fechaDestete) {
      await connection.execute(
        `INSERT INTO eventos_reproductivos
         (porcino_id, tipo_evento, fecha_evento, fecha_probable_parto, lechones_nacidos, observaciones)
         VALUES (?, 'Destete', ?, NULL, ?, ?)`,
        [
          curr.porcino_id,
          fechaDestete,
          destetados,
          observaciones || `Destete registrado desde ciclo #${cicloId}. Destetados: ${destetados}`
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
  const [res] = await pool.execute('DELETE FROM ciclos_reproductivos WHERE id = ?', [Number(id)]);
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
