const { pool, getSchemaKeys, getTableColumns } = require('../../config/mysql');

let cachedMovCols = null;
async function getMovimientosSchema() {
  if (cachedMovCols) return cachedMovCols;
  const cols = (await getTableColumns(pool, 'movimientos_insumos').catch(() => [])).map((c) => c.COLUMN_NAME);
  const dateCol = cols.length === 0
    ? 'fecha'
    : cols.includes('fecha')
      ? 'fecha'
      : cols.includes('fecha_movimiento')
        ? 'fecha_movimiento'
        : 'fecha';
  const userCol = cols.length === 0
    ? 'usuario_id'
    : cols.includes('usuario_id')
      ? 'usuario_id'
      : cols.includes('id_usuario')
        ? 'id_usuario'
        : null;
  const refCol = cols.length === 0
    ? 'referencia'
    : cols.includes('referencia')
      ? 'referencia'
      : cols.includes('notas')
        ? 'notas'
        : null;
  const hasCostoUnit = cols.length === 0 || cols.includes('costo_unitario');

  cachedMovCols = { dateCol, userCol, refCol, hasCostoUnit };
  return cachedMovCols;
}

async function insertMovimiento(connection, { insumoId, tipo, cantidad, costoUnitario, referencia, usuarioId }) {
  const { userCol, refCol, hasCostoUnit } = await getMovimientosSchema();
  const cols = ['insumo_id', 'tipo', 'cantidad'];
  const vals = [insumoId, tipo, cantidad];

  if (hasCostoUnit) {
    cols.push('costo_unitario');
    vals.push(Number(costoUnitario || 0));
  }
  if (refCol) {
    cols.push(refCol);
    vals.push(referencia || null);
  }
  if (userCol) {
    cols.push(userCol);
    vals.push(usuarioId ? Number(usuarioId) : null);
  }

  const colsSql = cols.map((c) => `\`${c}\``).join(', ');
  const placeholders = cols.map(() => '?').join(', ');
  await connection.execute(`INSERT INTO movimientos_insumos (${colsSql}) VALUES (${placeholders})`, vals);
}

async function getAllInsumos() {
  const [rows] = await pool.execute(
    `SELECT
       i.id,
       i.nombre,
       i.categoria,
       i.unidad_medida,
       i.stock_actual,
       i.stock_minimo,
       i.costo_unitario,
       i.proveedor_id,
       pr.nombre AS proveedor_nombre,
       i.activo,
       CASE WHEN i.stock_actual <= i.stock_minimo THEN 1 ELSE 0 END AS stock_bajo
     FROM insumos i
     LEFT JOIN proveedores pr ON i.proveedor_id = pr.id
     WHERE i.activo = 1
     ORDER BY i.nombre ASC`
  );
  return rows;
}

async function createInsumo(datos) {
  const { nombre, categoria, unidad_medida, stock_actual, stock_minimo, costo_unitario, proveedor_id, usuario_id } = datos;
  const stockIni = Number(stock_actual || 0);
  const costoIni = Number(costo_unitario || 0);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [res] = await connection.execute(
      `INSERT INTO insumos (nombre, categoria, unidad_medida, stock_actual, stock_minimo, costo_unitario, proveedor_id, activo)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        String(nombre).trim(),
        categoria || 'Alimento',
        unidad_medida || 'kg',
        stockIni,
        Number(stock_minimo ?? 50),
        costoIni,
        proveedor_id ? Number(proveedor_id) : null
      ]
    );

    if (stockIni > 0) {
      await insertMovimiento(connection, {
        insumoId: res.insertId,
        tipo: 'Entrada',
        cantidad: stockIni,
        costoUnitario: costoIni,
        referencia: 'Stock inicial de insumo',
        usuarioId: usuario_id
      });
    }

    await connection.commit();
    const insumos = await getAllInsumos();
    return insumos.find((i) => Number(i.id) === Number(res.insertId)) || { id: res.insertId, nombre };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function registrarEntradaStock(insumoId, datos) {
  const idNum = Number(insumoId);
  const cantidadNum = Number(datos.cantidad);
  const costoUnit = datos.costo_unitario !== undefined && datos.costo_unitario !== null && datos.costo_unitario !== ''
    ? Number(datos.costo_unitario)
    : null;
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      'SELECT id, nombre, stock_actual, costo_unitario FROM insumos WHERE id = ? LIMIT 1 FOR UPDATE',
      [idNum]
    );
    if (rows.length === 0) {
      const err = new Error(`El insumo #${idNum} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const costoFinal = costoUnit !== null ? costoUnit : Number(rows[0].costo_unitario || 0);

    await connection.execute(
      `UPDATE insumos
       SET stock_actual = stock_actual + ?,
           costo_unitario = ?
       WHERE id = ?`,
      [cantidadNum, costoFinal, idNum]
    );

    await insertMovimiento(connection, {
      insumoId: idNum,
      tipo: 'Entrada',
      cantidad: cantidadNum,
      costoUnitario: costoFinal,
      referencia: datos.referencia ? String(datos.referencia).trim() : 'Entrada / compra de inventario',
      usuarioId: datos.usuario_id
    });

    await connection.commit();
    const insumos = await getAllInsumos();
    return insumos.find((i) => Number(i.id) === idNum);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function getMovimientos(insumoId = null) {
  const { usuarios: userPk } = await getSchemaKeys();
  const { dateCol, userCol, refCol, hasCostoUnit } = await getMovimientosSchema();

  const whereClause = insumoId ? 'WHERE m.insumo_id = ?' : '';
  const params = insumoId ? [Number(insumoId)] : [];

  const userJoin = userCol ? `LEFT JOIN usuarios u ON m.\`${userCol}\` = u.\`${userPk}\`` : '';
  const userSelect = userCol
    ? `m.\`${userCol}\` AS usuario_id, u.nombre AS usuario_nombre`
    : 'NULL AS usuario_id, NULL AS usuario_nombre';
  const refSelect = refCol ? `m.\`${refCol}\` AS referencia,` : 'NULL AS referencia,';
  const costoSelect = hasCostoUnit ? 'm.costo_unitario,' : '0 AS costo_unitario,';

  const [rows] = await pool.execute(
    `SELECT
       m.id,
       m.insumo_id,
       i.nombre AS insumo_nombre,
       i.unidad_medida,
       m.tipo,
       m.cantidad,
       ${costoSelect}
       DATE_FORMAT(m.\`${dateCol}\`, '%Y-%m-%d %H:%i:%s') AS fecha,
       DATE_FORMAT(m.\`${dateCol}\`, '%Y-%m-%d %H:%i:%s') AS fecha_movimiento,
       ${refSelect}
       ${userSelect}
     FROM movimientos_insumos m
     INNER JOIN insumos i ON m.insumo_id = i.id
     ${userJoin}
     ${whereClause}
     ORDER BY m.\`${dateCol}\` DESC, m.id DESC
     LIMIT 200`,
    params
  );
  return rows;
}

async function getAllSuministros() {
  const { porcinos: porcinoPk, usuarios: userPk } = await getSchemaKeys();
  const [rows] = await pool.execute(
    `SELECT
       a.id,
       a.id_insumo,
       i.nombre AS insumo_nombre,
       i.unidad_medida,
       a.id_lote,
       l.codigo AS lote_codigo,
       l.nombre AS lote_nombre,
       a.id_porcino,
       p.identificacion AS porcino_codigo,
       a.id_usuario,
       u.nombre AS usuario_nombre,
       a.tipo_alimento,
       a.cantidad,
       a.costo_total,
       DATE_FORMAT(a.fecha_suministro, '%Y-%m-%d') AS fecha_suministro,
       a.proveedor,
       a.corral
     FROM alimentacion a
     LEFT JOIN insumos i ON a.id_insumo = i.id
     LEFT JOIN lotes l ON a.id_lote = l.id
     LEFT JOIN porcinos p ON a.id_porcino = p.\`${porcinoPk}\`
     LEFT JOIN usuarios u ON a.id_usuario = u.\`${userPk}\`
     ORDER BY a.fecha_suministro DESC, a.id DESC`
  );
  return rows;
}

/**
 * Registrar suministro de alimentación con descuento atómico FOR UPDATE en insumos
 */
async function createSuministro(datos) {
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const insumoId = datos.id_insumo ? Number(datos.id_insumo) : null;
  const loteId = datos.id_lote ? Number(datos.id_lote) : null;
  const porcinoId = datos.id_porcino ? Number(datos.id_porcino) : null;
  const usuarioId = datos.id_usuario ? Number(datos.id_usuario) : null;
  const cantidad = Number(datos.cantidad);
  const fechaSuministro = datos.fecha_suministro || new Date().toISOString().slice(0, 10);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (!insumoId) {
      const err = new Error('Debe seleccionar un insumo válido del inventario.');
      err.statusCode = 400;
      throw err;
    }

    // Bloqueo pesimista FOR UPDATE para evitar condiciones de carrera sobre el stock
    const [insumos] = await connection.execute(
      `SELECT i.id, i.nombre, i.stock_actual, i.costo_unitario, pr.nombre AS proveedor_nombre
       FROM insumos i
       LEFT JOIN proveedores pr ON i.proveedor_id = pr.id
       WHERE i.id = ?
       LIMIT 1
       FOR UPDATE`,
      [insumoId]
    );

    if (insumos.length === 0) {
      const err = new Error(`El insumo #${insumoId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const insumo = insumos[0];
    const stockDisponible = Number(insumo.stock_actual || 0);

    if (stockDisponible < cantidad) {
      const err = new Error(
        `Stock insuficiente de '${insumo.nombre}'. Disponible: ${stockDisponible.toFixed(2)}, solicitado: ${cantidad.toFixed(2)}.`
      );
      err.statusCode = 409;
      throw err;
    }

    let corralNombre = datos.corral ? String(datos.corral).trim() : '';
    if (loteId && !corralNombre) {
      const [lotes] = await connection.execute(
        `SELECT c.nombre AS corral_nombre
         FROM lotes l
         LEFT JOIN corrales c ON l.corral_id = c.\`${corralPk}\`
         WHERE l.id = ?
         LIMIT 1`,
        [loteId]
      );
      if (lotes.length > 0 && lotes[0].corral_nombre) {
        corralNombre = lotes[0].corral_nombre;
      }
    }

    if (porcinoId) {
      const [porcs] = await connection.execute(
        `SELECT \`${porcinoPk}\` AS id_porcino FROM porcinos WHERE \`${porcinoPk}\` = ? LIMIT 1`,
        [porcinoId]
      );
      if (porcs.length === 0) {
        const err = new Error(`El porcino con ID ${porcinoId} no existe.`);
        err.statusCode = 404;
        throw err;
      }
    }

    const costoUnitario = Number(insumo.costo_unitario || 0);
    const costoTotal = datos.costo_total !== undefined && datos.costo_total !== null && datos.costo_total !== '' && Number(datos.costo_total) > 0
      ? Number(datos.costo_total)
      : Number((cantidad * costoUnitario).toFixed(2));
    const proveedorNombre = datos.proveedor
      ? String(datos.proveedor).trim()
      : (insumo.proveedor_nombre || '');

    // Descontar stock
    await connection.execute(
      'UPDATE insumos SET stock_actual = stock_actual - ? WHERE id = ?',
      [cantidad, insumoId]
    );

    // Insertar suministro
    const [res] = await connection.execute(
      `INSERT INTO alimentacion
       (id_insumo, id_lote, id_porcino, id_usuario, tipo_alimento, cantidad, costo_total, fecha_suministro, proveedor, corral)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        insumoId,
        loteId,
        porcinoId,
        usuarioId,
        insumo.nombre,
        cantidad,
        costoTotal,
        fechaSuministro,
        proveedorNombre,
        corralNombre
      ]
    );

    // Registrar movimiento de salida
    await insertMovimiento(connection, {
      insumoId,
      tipo: 'Salida',
      cantidad,
      costoUnitario,
      referencia: `Suministro alimentación #${res.insertId}${loteId ? ` (Lote #${loteId})` : ''}`,
      usuarioId
    });

    await connection.commit();
    const suministros = await getAllSuministros();
    return suministros.find((s) => Number(s.id) === Number(res.insertId)) || { id: res.insertId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Eliminar suministro devolviendo el stock descontado de forma atómica
 */
async function deleteSuministro(id, usuarioId = null) {
  const suministroId = Number(id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      'SELECT * FROM alimentacion WHERE id = ? LIMIT 1 FOR UPDATE',
      [suministroId]
    );
    if (rows.length === 0) {
      const err = new Error(`El suministro #${suministroId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const registro = rows[0];
    const cantidad = Number(registro.cantidad || 0);

    if (registro.id_insumo && cantidad > 0) {
      const [insumos] = await connection.execute(
        'SELECT id, costo_unitario FROM insumos WHERE id = ? LIMIT 1 FOR UPDATE',
        [registro.id_insumo]
      );

      if (insumos.length > 0) {
        await connection.execute(
          'UPDATE insumos SET stock_actual = stock_actual + ? WHERE id = ?',
          [cantidad, registro.id_insumo]
        );

        await insertMovimiento(connection, {
          insumoId: registro.id_insumo,
          tipo: 'Entrada',
          cantidad,
          costoUnitario: Number(insumos[0].costo_unitario || 0),
          referencia: `Devolución por eliminación de suministro #${suministroId}`,
          usuarioId
        });
      }
    }

    await connection.execute('DELETE FROM alimentacion WHERE id = ?', [suministroId]);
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
  getAllInsumos,
  createInsumo,
  registrarEntradaStock,
  getMovimientos,
  getAllSuministros,
  createSuministro,
  deleteSuministro
};
