const { pool, getSchemaKeys, getTableColumns } = require('../../config/mysql');
const { getGranjaId } = require('../../config/tenant');

let cachedInsumosCols = null;
async function getInsumosSchema() {
  if (cachedInsumosCols) return cachedInsumosCols;
  const cols = (await getTableColumns(pool, 'insumos').catch(() => [])).map((c) => c.COLUMN_NAME);
  cachedInsumosCols = {
    hasCategoria: cols.includes('categoria'),
    unitCol: cols.includes('unidad_medida') ? 'unidad_medida' : cols.includes('unidad') ? 'unidad' : null,
    hasStockMin: cols.length === 0 || cols.includes('stock_minimo'),
    hasCostoUnit: cols.length === 0 || cols.includes('costo_unitario'),
    hasProveedorId: cols.length === 0 || cols.includes('proveedor_id'),
    hasActivo: cols.includes('activo')
  };
  return cachedInsumosCols;
}

let cachedAlimCols = null;
async function getAlimentacionSchema() {
  if (cachedAlimCols) return cachedAlimCols;
  const cols = (await getTableColumns(pool, 'alimentacion').catch(() => [])).map((c) => c.COLUMN_NAME);
  cachedAlimCols = {
    hasIdInsumo: cols.length === 0 || cols.includes('id_insumo'),
    hasIdLote: cols.length === 0 || cols.includes('id_lote'),
    hasIdPorcino: cols.length === 0 || cols.includes('id_porcino'),
    hasIdUsuario: cols.length === 0 || cols.includes('id_usuario'),
    hasCostoTotal: cols.length === 0 || cols.includes('costo_total'),
    hasProveedor: cols.length === 0 || cols.includes('proveedor'),
    hasCorral: cols.length === 0 || cols.includes('corral')
  };
  return cachedAlimCols;
}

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
  const hasCostoUnit = cols.includes('costo_unitario');

  cachedMovCols = { dateCol, userCol, refCol, hasCostoUnit };
  return cachedMovCols;
}

async function insertMovimiento(connection, { granjaId, insumoId, tipo, cantidad, costoUnitario, referencia, usuarioId }) {
  const { userCol, refCol, hasCostoUnit } = await getMovimientosSchema();
  const resolvedGranjaId = granjaId || getGranjaId();
  const cols = ['granja_id', 'insumo_id', 'tipo', 'cantidad'];
  const vals = [resolvedGranjaId, insumoId, tipo, cantidad];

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
  const granjaId = getGranjaId();
  const { hasCategoria, unitCol, hasStockMin, hasCostoUnit, hasProveedorId, hasActivo } = await getInsumosSchema();

  const selectCols = [
    'i.id',
    'i.nombre',
    hasCategoria ? 'i.categoria' : "'Alimento' AS categoria",
    unitCol ? `i.\`${unitCol}\` AS unidad_medida` : "'kg' AS unidad_medida",
    'i.stock_actual',
    hasStockMin ? 'i.stock_minimo' : '0 AS stock_minimo',
    hasCostoUnit ? 'i.costo_unitario' : '0 AS costo_unitario',
    hasProveedorId ? 'i.proveedor_id, pr.nombre AS proveedor_nombre' : 'NULL AS proveedor_id, NULL AS proveedor_nombre',
    hasActivo ? 'i.activo' : '1 AS activo',
    hasStockMin ? 'CASE WHEN i.stock_actual <= i.stock_minimo THEN 1 ELSE 0 END AS stock_bajo' : '0 AS stock_bajo'
  ];

  const provJoin = hasProveedorId ? 'LEFT JOIN proveedores pr ON i.proveedor_id = pr.id AND pr.granja_id = i.granja_id' : '';
  const whereClause = hasActivo ? 'WHERE i.granja_id = ? AND i.activo = 1' : 'WHERE i.granja_id = ?';

  const [rows] = await pool.execute(
    `SELECT ${selectCols.join(', ')}
     FROM insumos i
     ${provJoin}
     ${whereClause}
     ORDER BY i.nombre ASC`,
    [granjaId]
  );
  return rows;
}

async function createInsumo(datos) {
  const granjaId = getGranjaId();
  const { hasCategoria, unitCol, hasStockMin, hasCostoUnit, hasProveedorId, hasActivo } = await getInsumosSchema();
  const { nombre, categoria, unidad_medida, stock_actual, stock_minimo, costo_unitario, proveedor_id, usuario_id } = datos;
  const stockIni = Number(stock_actual || 0);
  const costoIni = Number(costo_unitario || 0);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    if (hasProveedorId && proveedor_id) {
      const [provs] = await connection.execute(
        'SELECT id FROM proveedores WHERE id = ? AND granja_id = ? LIMIT 1',
        [Number(proveedor_id), granjaId]
      );
      if (provs.length === 0) {
        const err = new Error(`El proveedor #${proveedor_id} no existe en esta granja.`);
        err.statusCode = 404;
        throw err;
      }
    }

    const cols = ['granja_id', 'nombre', 'stock_actual'];
    const vals = [granjaId, String(nombre).trim(), stockIni];

    if (hasCategoria) {
      cols.push('categoria');
      vals.push(categoria || 'Alimento');
    }
    if (unitCol) {
      cols.push(unitCol);
      vals.push(unidad_medida || 'kg');
    }
    if (hasStockMin) {
      cols.push('stock_minimo');
      vals.push(Number(stock_minimo ?? 50));
    }
    if (hasCostoUnit) {
      cols.push('costo_unitario');
      vals.push(costoIni);
    }
    if (hasProveedorId) {
      cols.push('proveedor_id');
      vals.push(proveedor_id ? Number(proveedor_id) : null);
    }
    if (hasActivo) {
      cols.push('activo');
      vals.push(1);
    }

    const colsSql = cols.map((c) => `\`${c}\``).join(', ');
    const placeholders = cols.map(() => '?').join(', ');

    const [res] = await connection.execute(
      `INSERT INTO insumos (${colsSql}) VALUES (${placeholders})`,
      vals
    );

    if (stockIni > 0) {
      await insertMovimiento(connection, {
        granjaId,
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
    if (error.code === 'ER_DUP_ENTRY') {
      const dupErr = new Error('Ya existe un insumo con ese nombre en esta granja.');
      dupErr.statusCode = 409;
      throw dupErr;
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function registrarEntradaStock(insumoId, datos) {
  const granjaId = getGranjaId();
  const { hasCostoUnit } = await getInsumosSchema();
  const idNum = Number(insumoId);
  const cantidadNum = Number(datos.cantidad);
  const costoUnit = datos.costo_unitario !== undefined && datos.costo_unitario !== null && datos.costo_unitario !== ''
    ? Number(datos.costo_unitario)
    : null;
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const costoSelect = hasCostoUnit ? ', costo_unitario' : '';
    const [rows] = await connection.execute(
      `SELECT id, nombre, stock_actual${costoSelect} FROM insumos WHERE id = ? AND granja_id = ? LIMIT 1 FOR UPDATE`,
      [idNum, granjaId]
    );
    if (rows.length === 0) {
      const err = new Error(`El insumo #${idNum} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const costoFinal = costoUnit !== null ? costoUnit : Number(rows[0].costo_unitario || 0);

    if (hasCostoUnit) {
      await connection.execute(
        `UPDATE insumos
         SET stock_actual = stock_actual + ?,
             costo_unitario = ?
         WHERE id = ? AND granja_id = ?`,
        [cantidadNum, costoFinal, idNum, granjaId]
      );
    } else {
      await connection.execute(
        'UPDATE insumos SET stock_actual = stock_actual + ? WHERE id = ? AND granja_id = ?',
        [cantidadNum, idNum, granjaId]
      );
    }

    await insertMovimiento(connection, {
      granjaId,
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
  const granjaId = getGranjaId();
  const { usuarios: userPk } = await getSchemaKeys();
  const { unitCol } = await getInsumosSchema();
  const { dateCol, userCol, refCol, hasCostoUnit } = await getMovimientosSchema();

  const whereClause = insumoId ? 'WHERE m.granja_id = ? AND m.insumo_id = ?' : 'WHERE m.granja_id = ?';
  const params = insumoId ? [granjaId, Number(insumoId)] : [granjaId];

  const unitSelect = unitCol ? `i.\`${unitCol}\` AS unidad_medida,` : "'kg' AS unidad_medida,";
  const userJoin = userCol ? `LEFT JOIN usuarios u ON m.\`${userCol}\` = u.\`${userPk}\` AND u.granja_id = m.granja_id` : '';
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
       ${unitSelect}
       m.tipo,
       m.cantidad,
       ${costoSelect}
       DATE_FORMAT(m.\`${dateCol}\`, '%Y-%m-%d %H:%i:%s') AS fecha,
       DATE_FORMAT(m.\`${dateCol}\`, '%Y-%m-%d %H:%i:%s') AS fecha_movimiento,
       ${refSelect}
       ${userSelect}
     FROM movimientos_insumos m
     INNER JOIN insumos i ON m.insumo_id = i.id AND i.granja_id = m.granja_id
     ${userJoin}
     ${whereClause}
     ORDER BY m.\`${dateCol}\` DESC, m.id DESC
     LIMIT 200`,
    params
  );
  return rows;
}

async function getAllSuministros() {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk, usuarios: userPk } = await getSchemaKeys();
  const { unitCol } = await getInsumosSchema();
  const alimSchema = await getAlimentacionSchema();

  const unitSelect = unitCol ? `i.\`${unitCol}\` AS unidad_medida` : "'kg' AS unidad_medida";
  const selectParts = [
    'a.id',
    alimSchema.hasIdInsumo ? `a.id_insumo, i.nombre AS insumo_nombre, ${unitSelect}` : "NULL AS id_insumo, a.tipo_alimento AS insumo_nombre, 'kg' AS unidad_medida",
    alimSchema.hasIdLote ? 'a.id_lote, l.codigo AS lote_codigo, l.nombre AS lote_nombre' : 'NULL AS id_lote, NULL AS lote_codigo, NULL AS lote_nombre',
    alimSchema.hasIdPorcino ? 'a.id_porcino, p.identificacion AS porcino_codigo' : 'NULL AS id_porcino, NULL AS porcino_codigo',
    alimSchema.hasIdUsuario ? 'a.id_usuario, u.nombre AS usuario_nombre' : 'NULL AS id_usuario, NULL AS usuario_nombre',
    'a.tipo_alimento',
    'a.cantidad',
    alimSchema.hasCostoTotal ? 'a.costo_total' : '0 AS costo_total',
    "DATE_FORMAT(a.fecha_suministro, '%Y-%m-%d') AS fecha_suministro",
    alimSchema.hasProveedor ? 'a.proveedor' : 'NULL AS proveedor',
    alimSchema.hasCorral ? 'a.corral' : 'NULL AS corral'
  ];

  const joins = [
    alimSchema.hasIdInsumo ? 'LEFT JOIN insumos i ON a.id_insumo = i.id AND i.granja_id = a.granja_id' : '',
    alimSchema.hasIdLote ? 'LEFT JOIN lotes l ON a.id_lote = l.id AND l.granja_id = a.granja_id' : '',
    alimSchema.hasIdPorcino ? `LEFT JOIN porcinos p ON a.id_porcino = p.\`${porcinoPk}\` AND p.granja_id = a.granja_id` : '',
    alimSchema.hasIdUsuario ? `LEFT JOIN usuarios u ON a.id_usuario = u.\`${userPk}\` AND u.granja_id = a.granja_id` : ''
  ].filter(Boolean).join('\n     ');

  const [rows] = await pool.execute(
    `SELECT
       ${selectParts.join(',\n       ')}
     FROM alimentacion a
     ${joins}
     WHERE a.granja_id = ?
     ORDER BY a.fecha_suministro DESC, a.id DESC`,
    [granjaId]
  );
  return rows;
}

/**
 * Registrar suministro de alimentación con descuento atómico FOR UPDATE en insumos
 */
async function createSuministro(datos) {
  const granjaId = getGranjaId();
  const { porcinos: porcinoPk, corrales: corralPk } = await getSchemaKeys();
  const { hasCostoUnit, hasProveedorId } = await getInsumosSchema();
  const alimSchema = await getAlimentacionSchema();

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

    const costoSelect = hasCostoUnit ? 'i.costo_unitario' : '0 AS costo_unitario';
    const provSelect = hasProveedorId ? 'pr.nombre AS proveedor_nombre' : 'NULL AS proveedor_nombre';
    const provJoin = hasProveedorId ? 'LEFT JOIN proveedores pr ON i.proveedor_id = pr.id AND pr.granja_id = i.granja_id' : '';

    // Bloqueo pesimista FOR UPDATE para evitar condiciones de carrera sobre el stock
    const [insumos] = await connection.execute(
      `SELECT i.id, i.nombre, i.stock_actual, ${costoSelect}, ${provSelect}
       FROM insumos i
       ${provJoin}
       WHERE i.id = ? AND i.granja_id = ?
       LIMIT 1
       FOR UPDATE`,
      [insumoId, granjaId]
    );

    if (insumos.length === 0) {
      const err = new Error(`El insumo #${insumoId} no existe en esta granja.`);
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
    if (loteId) {
      const [lotes] = await connection.execute(
        `SELECT l.id, c.nombre AS corral_nombre
         FROM lotes l
         LEFT JOIN corrales c ON l.corral_id = c.\`${corralPk}\` AND c.granja_id = l.granja_id
         WHERE l.id = ? AND l.granja_id = ?
         LIMIT 1`,
        [loteId, granjaId]
      );
      if (lotes.length === 0) {
        const err = new Error(`El lote #${loteId} no existe en esta granja.`);
        err.statusCode = 404;
        throw err;
      }
      if (!corralNombre && lotes[0].corral_nombre) {
        corralNombre = lotes[0].corral_nombre;
      }
    }

    if (porcinoId) {
      const [porcs] = await connection.execute(
        `SELECT \`${porcinoPk}\` AS id_porcino FROM porcinos WHERE \`${porcinoPk}\` = ? AND granja_id = ? LIMIT 1`,
        [porcinoId, granjaId]
      );
      if (porcs.length === 0) {
        const err = new Error(`El porcino con ID ${porcinoId} no existe en esta granja.`);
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
      'UPDATE insumos SET stock_actual = stock_actual - ? WHERE id = ? AND granja_id = ?',
      [cantidad, insumoId, granjaId]
    );

    // Insertar suministro respetando columnas existentes
    const insertCols = ['granja_id', 'tipo_alimento', 'cantidad', 'fecha_suministro'];
    const insertVals = [granjaId, insumo.nombre, cantidad, fechaSuministro];

    if (alimSchema.hasIdInsumo) { insertCols.push('id_insumo'); insertVals.push(insumoId); }
    if (alimSchema.hasIdLote) { insertCols.push('id_lote'); insertVals.push(loteId); }
    if (alimSchema.hasIdPorcino) { insertCols.push('id_porcino'); insertVals.push(porcinoId); }
    if (alimSchema.hasIdUsuario) { insertCols.push('id_usuario'); insertVals.push(usuarioId); }
    if (alimSchema.hasCostoTotal) { insertCols.push('costo_total'); insertVals.push(costoTotal); }
    if (alimSchema.hasProveedor) { insertCols.push('proveedor'); insertVals.push(proveedorNombre); }
    if (alimSchema.hasCorral) { insertCols.push('corral'); insertVals.push(corralNombre); }

    const colsSql = insertCols.map((c) => `\`${c}\``).join(', ');
    const placeholders = insertCols.map(() => '?').join(', ');

    const [res] = await connection.execute(
      `INSERT INTO alimentacion (${colsSql}) VALUES (${placeholders})`,
      insertVals
    );

    // Registrar movimiento de salida
    await insertMovimiento(connection, {
      granjaId,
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
  const granjaId = getGranjaId();
  const { hasCostoUnit } = await getInsumosSchema();
  const suministroId = Number(id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      'SELECT * FROM alimentacion WHERE id = ? AND granja_id = ? LIMIT 1 FOR UPDATE',
      [suministroId, granjaId]
    );
    if (rows.length === 0) {
      const err = new Error(`El suministro #${suministroId} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    const registro = rows[0];
    const cantidad = Number(registro.cantidad || 0);

    if (registro.id_insumo && cantidad > 0) {
      const costoSelect = hasCostoUnit ? ', costo_unitario' : '';
      const [insumos] = await connection.execute(
        `SELECT id${costoSelect} FROM insumos WHERE id = ? AND granja_id = ? LIMIT 1 FOR UPDATE`,
        [registro.id_insumo, granjaId]
      );

      if (insumos.length > 0) {
        await connection.execute(
          'UPDATE insumos SET stock_actual = stock_actual + ? WHERE id = ? AND granja_id = ?',
          [cantidad, registro.id_insumo, granjaId]
        );

        await insertMovimiento(connection, {
          granjaId,
          insumoId: registro.id_insumo,
          tipo: 'Entrada',
          cantidad,
          costoUnitario: Number(insumos[0].costo_unitario || 0),
          referencia: `Devolución por eliminación de suministro #${suministroId}`,
          usuarioId
        });
      }
    }

    await connection.execute('DELETE FROM alimentacion WHERE id = ? AND granja_id = ?', [suministroId, granjaId]);
    await connection.commit();
    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Editar insumo y ajustar stock disponible registrando movimiento 'Ajuste' en Kardex
 */
async function updateInsumo(id, datos) {
  const granjaId = getGranjaId();
  const { unitCol, hasStockMin, hasCostoUnit, hasProveedorId } = await getInsumosSchema();
  const idNum = Number(id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      'SELECT * FROM insumos WHERE id = ? AND granja_id = ? LIMIT 1 FOR UPDATE',
      [idNum, granjaId]
    );
    if (rows.length === 0) {
      const err = new Error(`El insumo #${idNum} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    if (hasProveedorId && datos.proveedor_id) {
      const [provs] = await connection.execute(
        'SELECT id FROM proveedores WHERE id = ? AND granja_id = ? LIMIT 1',
        [Number(datos.proveedor_id), granjaId]
      );
      if (provs.length === 0) {
        const err = new Error(`El proveedor #${datos.proveedor_id} no existe en esta granja.`);
        err.statusCode = 404;
        throw err;
      }
    }

    const curr = rows[0];
    const stockAnterior = Number(curr.stock_actual || 0);
    const nuevoStock = datos.stock_actual !== undefined && datos.stock_actual !== null && datos.stock_actual !== ''
      ? Number(datos.stock_actual)
      : stockAnterior;

    if (Number.isNaN(nuevoStock) || nuevoStock < 0) {
      const err = new Error('El stock disponible no puede ser negativo.');
      err.statusCode = 400;
      throw err;
    }

    const nuevoNombre = datos.nombre !== undefined ? String(datos.nombre).trim() : curr.nombre;
    const setClauses = ['nombre = ?', 'stock_actual = ?'];
    const params = [nuevoNombre, nuevoStock];

    const unidadInput = datos.unidad_medida !== undefined ? datos.unidad_medida : datos.unidad;
    if (unitCol && unidadInput !== undefined) {
      setClauses.push(`\`${unitCol}\` = ?`);
      params.push(String(unidadInput || 'kg').trim());
    }
    if (hasStockMin && datos.stock_minimo !== undefined) {
      setClauses.push('stock_minimo = ?');
      params.push(Number(datos.stock_minimo || 0));
    }
    const costoFinal = hasCostoUnit && datos.costo_unitario !== undefined
      ? Number(datos.costo_unitario || 0)
      : Number(curr.costo_unitario || 0);
    if (hasCostoUnit && datos.costo_unitario !== undefined) {
      setClauses.push('costo_unitario = ?');
      params.push(costoFinal);
    }
    if (hasProveedorId && datos.proveedor_id !== undefined) {
      setClauses.push('proveedor_id = ?');
      params.push(datos.proveedor_id ? Number(datos.proveedor_id) : null);
    }

    params.push(idNum, granjaId);
    await connection.execute(
      `UPDATE insumos SET ${setClauses.join(', ')} WHERE id = ? AND granja_id = ?`,
      params
    );

    const delta = Number((nuevoStock - stockAnterior).toFixed(2));
    if (Math.abs(delta) > 0.0001) {
      const signo = delta > 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2);
      const motivo = datos.motivo_ajuste ? ` (${String(datos.motivo_ajuste).trim()})` : '';
      await insertMovimiento(connection, {
        granjaId,
        insumoId: idNum,
        tipo: 'Ajuste',
        cantidad: Math.abs(delta),
        costoUnitario: costoFinal,
        referencia: `Ajuste de stock (${signo}): ${stockAnterior.toFixed(2)} → ${nuevoStock.toFixed(2)}${motivo}`,
        usuarioId: datos.usuario_id
      });
    }

    await connection.commit();
    const insumos = await getAllInsumos();
    return insumos.find((i) => Number(i.id) === idNum) || { id: idNum, nombre: nuevoNombre, stock_actual: nuevoStock };
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') {
      const dupErr = new Error('Ya existe otro insumo con ese nombre.');
      dupErr.statusCode = 409;
      throw dupErr;
    }
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Eliminar insumo (definitivo si no tiene suministros asociados; desactivar o informar si tiene historial)
 */
async function deleteInsumo(id) {
  const granjaId = getGranjaId();
  const { hasActivo } = await getInsumosSchema();
  const alimSchema = await getAlimentacionSchema();
  const idNum = Number(id);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      'SELECT id, nombre FROM insumos WHERE id = ? AND granja_id = ? LIMIT 1 FOR UPDATE',
      [idNum, granjaId]
    );
    if (rows.length === 0) {
      const err = new Error(`El insumo #${idNum} no existe.`);
      err.statusCode = 404;
      throw err;
    }

    let countSuministros = 0;
    if (alimSchema.hasIdInsumo) {
      const [cntRows] = await connection.execute(
        'SELECT COUNT(*) AS cnt FROM alimentacion WHERE id_insumo = ? AND granja_id = ?',
        [idNum, granjaId]
      );
      countSuministros = Number(cntRows[0]?.cnt || 0);
    }

    if (countSuministros > 0) {
      if (hasActivo) {
        await connection.execute('UPDATE insumos SET activo = 0 WHERE id = ? AND granja_id = ?', [idNum, granjaId]);
        await connection.commit();
        return {
          softDeleted: true,
          message: `Insumo '${rows[0].nombre}' desactivado (tiene ${countSuministros} suministro(s) en historial).`
        };
      }
      const err = new Error(
        `No se puede eliminar '${rows[0].nombre}' porque tiene ${countSuministros} suministro(s) asociado(s) en el historial.`
      );
      err.statusCode = 409;
      throw err;
    }

    await connection.execute('DELETE FROM movimientos_insumos WHERE insumo_id = ? AND granja_id = ?', [idNum, granjaId]);
    await connection.execute('DELETE FROM insumos WHERE id = ? AND granja_id = ?', [idNum, granjaId]);
    await connection.commit();
    return {
      softDeleted: false,
      message: `Insumo '${rows[0].nombre}' eliminado definitivamente del inventario.`
    };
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
  updateInsumo,
  deleteInsumo,
  registrarEntradaStock,
  getMovimientos,
  getAllSuministros,
  createSuministro,
  deleteSuministro
};
