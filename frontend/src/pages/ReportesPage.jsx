import React, { useState, useEffect } from 'react';
import { reportesService } from '../api/reportes.service';
import { Alert } from '../components/Alert';

const fmtStr = (val, fallback = '—') => {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'object') return fallback;
  return String(val);
};

const fmtDate = (val) => {
  if (!val || typeof val === 'object') return '—';
  return String(val).slice(0, 10);
};

const fmtNum = (val, decimals = 2, suffix = '') => {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '—';
  return `${Number(val).toFixed(decimals)}${suffix}`;
};

const fmtMoney = (val) => {
  if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '$0';
  return `$${Number(val).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
};

const csvEscape = (val) => {
  const s = val === null || val === undefined ? '' : typeof val === 'object' ? '' : String(val);
  const clean = s.replace(/\r?\n/g, ' ').trim();
  if (clean.includes(',') || clean.includes('"') || clean.includes(';')) {
    return `"${clean.replace(/"/g, '""')}"`;
  }
  return clean;
};

const buildCsvLine = (cols) => cols.map(csvEscape).join(',');

const downloadTextFile = (filename, content, mimeType) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const ReportesPage = () => {
  const [alertas, setAlertas] = useState([]);
  const [loadingAlertas, setLoadingAlertas] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [alert, setAlert] = useState(null);
  const [selectedCategoria, setSelectedCategoria] = useState('ALL');

  // Estado para la consulta de trazabilidad
  const [trazabilidadId, setTrazabilidadId] = useState('');
  const [trazabilidadData, setTrazabilidadData] = useState(null);
  const [loadingTrazabilidad, setLoadingTrazabilidad] = useState(false);

  useEffect(() => {
    loadAlertas();
  }, []);

  // Función para normalizar la estructura dinámica de alertas devuelta por el backend
  const normalizarAlertas = (raw) => {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;

    const dataObj = raw.data || raw;
    if (Array.isArray(dataObj)) return dataObj;

    const listaCombinada = [];

    if (Array.isArray(dataObj.salud)) {
      dataObj.salud.forEach((p) => {
        listaCombinada.push({
          id: `salud-${p.id_porcino || p.id}`,
          tipo: 'Crítica',
          categoria: 'Sanidad Animal',
          mensaje: `Porcino #${p.identificacion || p.id} (${p.raza || 'Porcino'}) reporta estado: '${p.estado_salud}'. Requiere atención veterinaria.`,
          fecha: p.fecha || new Date().toISOString().slice(0, 10),
          estado: p.estado_salud
        });
      });
    }

    if (Array.isArray(dataObj.enfermedades)) {
      dataObj.enfermedades.forEach((e) => {
        listaCombinada.push({
          id: `enf-${e.id}`,
          tipo: 'Crítica',
          categoria: 'Sanidad Animal',
          mensaje: `Tratamiento Activo: Porcino #${e.identificacion} diagnosticado con '${e.tipo_enfermedad}'. Tratamiento: ${e.tratamiento} (Estado: ${e.estado}).`,
          fecha: e.fecha_diagnostico || new Date().toISOString().slice(0, 10),
          estado: e.estado
        });
      });
    }

    if (Array.isArray(dataObj.vacunacion)) {
      dataObj.vacunacion.forEach((v) => {
        const esCritica = v.estado?.toLowerCase() === 'retrasada';
        listaCombinada.push({
          id: `vac-${v.id}`,
          tipo: esCritica ? 'Crítica' : 'Urgente',
          categoria: 'Vacunación',
          mensaje: `Dosis ${v.dosis ? `${v.dosis}ml de ` : ''}${v.nombre_vacuna} (${v.estado}) para porcino #${v.identificacion}${v.proxima_vacuna_dias ? ` • Próximo refuerzo en ${v.proxima_vacuna_dias} días` : ''}.`,
          fecha: v.fecha_aplicacion || new Date().toISOString().slice(0, 10),
          estado: v.estado
        });
      });
    }

    if (Array.isArray(dataObj.reproduccion)) {
      dataObj.reproduccion.forEach((r) => {
        listaCombinada.push({
          id: `rep-${r.id}`,
          tipo: 'Informativa',
          categoria: 'Reproducción',
          mensaje: `Parto próximo para hembra #${r.identificacion} (${r.tipo_evento}). Fecha estimada: ${r.fecha_probable_parto}${r.observaciones ? ` • ${r.observaciones}` : ''}.`,
          fecha: r.fecha_probable_parto || new Date().toISOString().slice(0, 10),
          estado: 'Gestación'
        });
      });
    }

    if (Array.isArray(dataObj.inventario)) {
      dataObj.inventario.forEach((a) => {
        listaCombinada.push({
          id: `inv-${a.id}`,
          tipo: 'Crítica',
          categoria: 'Inventario',
          mensaje: `Alimento/Insumo crítico: '${a.tipo_alimento}' tiene solo ${Number(a.cantidad || 0).toFixed(2)} kg disponibles en ${a.corral || 'granja'}. Proveedor: ${a.proveedor || 'No especificado'}.`,
          fecha: a.fecha_suministro || new Date().toISOString().slice(0, 10),
          estado: 'Stock Bajo'
        });
      });
    }

    return listaCombinada;
  };

  const loadAlertas = async () => {
    try {
      setLoadingAlertas(true);
      const data = await reportesService.getAlertas();
      const lista = normalizarAlertas(data);
      setAlertas(lista);
    } catch (err) {
      console.error('Error al cargar alertas en Reportes:', err);
      setAlert({
        type: 'danger',
        message: err.message || 'No fue posible conectar con el servicio de alertas sanitarias y operativas.'
      });
      setAlertas([]);
    } finally {
      setLoadingAlertas(false);
    }
  };

  const fetchConsolidado = async () => {
    const res = await reportesService.getConsolidado();
    return res?.data || res;
  };

  const handleDescargarConsolidadoCSV = async () => {
    try {
      setExporting(true);
      const data = await fetchConsolidado();
      const hoy = new Date().toISOString().slice(0, 10);
      const r = data.resumen || {};
      const alertasLista = normalizarAlertas(data.alertas);
      const lines = [];

      // 1. Resumen General
      lines.push(buildCsvLine(['SIGEPOR - REPORTE CONSOLIDADO DE PRODUCCION', `Generado: ${fmtStr(r.fecha_generacion, hoy)}`]));
      lines.push('');
      lines.push(buildCsvLine(['1. RESUMEN GENERAL']));
      lines.push(buildCsvLine(['Indicador', 'Valor']));
      lines.push(buildCsvLine(['Total Alertas Activas', r.total_alertas ?? alertasLista.length]));
      lines.push(buildCsvLine(['Total Porcinos', r.total_porcinos ?? 0]));
      lines.push(buildCsvLine(['Porcinos Saludables', r.porcinos_saludables ?? 0]));
      lines.push(buildCsvLine(['Peso Promedio Hato (kg)', fmtNum(r.peso_promedio_kg, 2)]));
      lines.push(buildCsvLine(['Lotes Activos / Totales', `${r.lotes_activos ?? 0} / ${r.total_lotes ?? 0}`]));
      lines.push(buildCsvLine(['Cerdas Gestantes / Ciclos Totales', `${r.ciclos_gestantes ?? 0} / ${r.total_ciclos ?? 0}`]));
      lines.push(buildCsvLine(['Insumos Registrados / Stock Bajo', `${r.total_insumos ?? 0} / ${r.insumos_stock_bajo ?? 0}`]));
      lines.push(buildCsvLine(['Alimento Suministrado Total (kg)', fmtNum(r.total_suministros_kg, 2)]));
      lines.push(buildCsvLine(['Costo Total Alimentacion', fmtMoney(r.costo_total_alimentacion)]));
      lines.push('');

      // 2. Alertas Activas
      lines.push(buildCsvLine(['2. ALERTAS ACTIVAS']));
      lines.push(buildCsvLine(['Severidad', 'Categoria', 'Fecha', 'Estado', 'Detalle']));
      if (alertasLista.length === 0) {
        lines.push(buildCsvLine(['Sin alertas activas']));
      } else {
        alertasLista.forEach((a) => {
          lines.push(buildCsvLine([fmtStr(a.tipo), fmtStr(a.categoria), fmtDate(a.fecha), fmtStr(a.estado), fmtStr(a.mensaje)]));
        });
      }
      lines.push('');

      // 3. Porcinos
      lines.push(buildCsvLine(['3. INVENTARIO DE PORCINOS']));
      lines.push(buildCsvLine(['Identificacion', 'Raza', 'Genero', 'Peso (kg)', 'Estado Salud', 'Fecha Nacimiento', 'Corral', 'Veterinario']));
      (data.porcinos || []).forEach((p) => {
        lines.push(buildCsvLine([
          fmtStr(p.identificacion),
          fmtStr(p.raza),
          fmtStr(p.genero),
          fmtNum(p.peso, 2),
          fmtStr(p.estado_salud),
          fmtDate(p.fecha_nacimiento),
          fmtStr(p.corral_nombre, 'Sin asignar'),
          fmtStr(p.veterinario_nombre, 'Sin asignar')
        ]));
      });
      lines.push('');

      // 4. Ciclos Reproductivos
      lines.push(buildCsvLine(['4. CICLOS REPRODUCTIVOS']));
      lines.push(buildCsvLine(['Madre', 'Verraco', 'Tipo Servicio', 'Fecha Servicio', 'Parto Probable', 'Fecha Parto Real', 'Estado', 'Nacidos Vivos', 'Nacidos Muertos', 'Destetados']));
      (data.ciclos || []).forEach((c) => {
        lines.push(buildCsvLine([
          fmtStr(c.madre_codigo),
          fmtStr(c.verraco_codigo, 'No especificado'),
          fmtStr(c.tipo_servicio),
          fmtDate(c.fecha_servicio),
          fmtDate(c.fecha_probable_parto),
          fmtDate(c.fecha_parto || c.fecha_parto_real),
          fmtStr(c.estado),
          c.nacidos_vivos ?? 0,
          c.nacidos_muertos ?? 0,
          c.destetados ?? 0
        ]));
      });
      lines.push('');

      // 5. Lotes
      lines.push(buildCsvLine(['5. LOTES Y RENDIMIENTO']));
      lines.push(buildCsvLine(['Codigo', 'Nombre', 'Etapa', 'Corral', 'Estado', 'Animales Activos', 'Alimento (kg)', 'Ganancia (kg)', 'GDP (g/dia)', 'ICA', 'Costo/kg Ganado']));
      (data.lotes || []).forEach((l) => {
        lines.push(buildCsvLine([
          fmtStr(l.codigo),
          fmtStr(l.nombre),
          fmtStr(l.etapa),
          fmtStr(l.corral_nombre, 'Sin corral'),
          fmtStr(l.estado),
          l.total_porcinos_activos ?? 0,
          fmtNum(l.alimento_consumido_kg, 2),
          fmtNum(l.ganancia_total_kg, 2),
          fmtNum(l.gdp_gramos_dia, 1),
          l.ica !== null && l.ica !== undefined ? fmtNum(l.ica, 2) : 'N/A',
          l.costo_por_kg_ganado !== null && l.costo_por_kg_ganado !== undefined ? fmtMoney(l.costo_por_kg_ganado) : 'N/A'
        ]));
      });
      lines.push('');

      // 6. Stock de Insumos y Alimentación
      lines.push(buildCsvLine(['6. STOCK DE INSUMOS']));
      lines.push(buildCsvLine(['Insumo', 'Unidad', 'Stock Actual', 'Stock Minimo', 'Costo Unitario', 'Proveedor', 'Estado Stock']));
      (data.insumos || []).forEach((i) => {
        const bajo = Number(i.stock_actual || 0) <= Number(i.stock_minimo || 0);
        lines.push(buildCsvLine([
          fmtStr(i.nombre),
          fmtStr(i.unidad_medida, 'kg'),
          fmtNum(i.stock_actual, 2),
          fmtNum(i.stock_minimo, 2),
          fmtMoney(i.costo_unitario),
          fmtStr(i.proveedor_nombre, 'Sin proveedor'),
          bajo ? 'Stock Bajo' : 'Disponible'
        ]));
      });
      lines.push('');

      lines.push(buildCsvLine(['7. SUMINISTROS DE ALIMENTACION']));
      lines.push(buildCsvLine(['Fecha', 'Insumo / Alimento', 'Cantidad', 'Unidad', 'Costo Total', 'Lote', 'Porcino', 'Corral', 'Responsable']));
      (data.alimentacion || []).forEach((a) => {
        lines.push(buildCsvLine([
          fmtDate(a.fecha_suministro),
          fmtStr(a.insumo_nombre || a.tipo_alimento),
          fmtNum(a.cantidad, 2),
          fmtStr(a.unidad_medida, 'kg'),
          fmtMoney(a.costo_total),
          fmtStr(a.lote_codigo, '—'),
          fmtStr(a.porcino_codigo, '—'),
          fmtStr(a.corral, '—'),
          fmtStr(a.usuario_nombre, 'Sistema')
        ]));
      });

      downloadTextFile(`SIGEPOR_Reporte_General_${hoy}.csv`, `\uFEFF${lines.join('\r\n')}`, 'text/csv;charset=utf-8;');
      setAlert({ type: 'success', message: `Reporte consolidado SIGEPOR_Reporte_General_${hoy}.csv descargado correctamente.` });
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al generar el reporte CSV.' });
    } finally {
      setExporting(false);
    }
  };

  const handleDescargarSeccionCSV = async (seccion) => {
    try {
      setExporting(true);
      const data = await fetchConsolidado();
      const hoy = new Date().toISOString().slice(0, 10);
      const lines = [];

      if (seccion === 'alertas') {
        const lista = normalizarAlertas(data.alertas);
        lines.push(buildCsvLine(['Severidad', 'Categoria', 'Fecha', 'Estado', 'Detalle']));
        lista.forEach((a) => lines.push(buildCsvLine([fmtStr(a.tipo), fmtStr(a.categoria), fmtDate(a.fecha), fmtStr(a.estado), fmtStr(a.mensaje)])));
      } else if (seccion === 'porcinos') {
        lines.push(buildCsvLine(['Identificacion', 'Raza', 'Genero', 'Peso (kg)', 'Estado Salud', 'Fecha Nacimiento', 'Corral', 'Veterinario']));
        (data.porcinos || []).forEach((p) => lines.push(buildCsvLine([
          fmtStr(p.identificacion), fmtStr(p.raza), fmtStr(p.genero), fmtNum(p.peso, 2),
          fmtStr(p.estado_salud), fmtDate(p.fecha_nacimiento), fmtStr(p.corral_nombre, 'Sin asignar'), fmtStr(p.veterinario_nombre, 'Sin asignar')
        ])));
      } else if (seccion === 'ciclos') {
        lines.push(buildCsvLine(['Madre', 'Verraco', 'Tipo Servicio', 'Fecha Servicio', 'Parto Probable', 'Fecha Parto', 'Estado', 'Nacidos Vivos', 'Nacidos Muertos', 'Destetados']));
        (data.ciclos || []).forEach((c) => lines.push(buildCsvLine([
          fmtStr(c.madre_codigo), fmtStr(c.verraco_codigo, 'No especificado'), fmtStr(c.tipo_servicio),
          fmtDate(c.fecha_servicio), fmtDate(c.fecha_probable_parto), fmtDate(c.fecha_parto || c.fecha_parto_real),
          fmtStr(c.estado), c.nacidos_vivos ?? 0, c.nacidos_muertos ?? 0, c.destetados ?? 0
        ])));
      } else if (seccion === 'lotes') {
        lines.push(buildCsvLine(['Codigo', 'Nombre', 'Etapa', 'Corral', 'Estado', 'Activos', 'Alimento (kg)', 'Ganancia (kg)', 'GDP (g/dia)', 'ICA', 'Costo/kg']));
        (data.lotes || []).forEach((l) => lines.push(buildCsvLine([
          fmtStr(l.codigo), fmtStr(l.nombre), fmtStr(l.etapa), fmtStr(l.corral_nombre, 'Sin corral'),
          fmtStr(l.estado), l.total_porcinos_activos ?? 0, fmtNum(l.alimento_consumido_kg, 2),
          fmtNum(l.ganancia_total_kg, 2), fmtNum(l.gdp_gramos_dia, 1),
          l.ica !== null && l.ica !== undefined ? fmtNum(l.ica, 2) : 'N/A',
          l.costo_por_kg_ganado !== null && l.costo_por_kg_ganado !== undefined ? fmtMoney(l.costo_por_kg_ganado) : 'N/A'
        ])));
      } else if (seccion === 'alimentacion') {
        lines.push(buildCsvLine(['Fecha', 'Insumo', 'Cantidad', 'Unidad', 'Costo Total', 'Lote', 'Porcino', 'Corral', 'Responsable']));
        (data.alimentacion || []).forEach((a) => lines.push(buildCsvLine([
          fmtDate(a.fecha_suministro), fmtStr(a.insumo_nombre || a.tipo_alimento), fmtNum(a.cantidad, 2),
          fmtStr(a.unidad_medida, 'kg'), fmtMoney(a.costo_total), fmtStr(a.lote_codigo, '—'),
          fmtStr(a.porcino_codigo, '—'), fmtStr(a.corral, '—'), fmtStr(a.usuario_nombre, 'Sistema')
        ])));
      }

      downloadTextFile(`SIGEPOR_${seccion}_${hoy}.csv`, `\uFEFF${lines.join('\r\n')}`, 'text/csv;charset=utf-8;');
      setAlert({ type: 'success', message: `Archivo SIGEPOR_${seccion}_${hoy}.csv descargado.` });
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al exportar sección.' });
    } finally {
      setExporting(false);
    }
  };

  const handleImprimirPDF = async () => {
    try {
      setExporting(true);
      const data = await fetchConsolidado();
      const r = data.resumen || {};
      const alertasLista = normalizarAlertas(data.alertas);

      const escHtml = (v) => String(v ?? '—')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

      const tableRows = (items, mapper, emptyCols) => {
        if (!items || items.length === 0) {
          return `<tr><td colspan="${emptyCols}" style="text-align:center;color:#64748b;">Sin registros disponibles</td></tr>`;
        }
        return items.map((it) => `<tr>${mapper(it).map((c) => `<td>${escHtml(c)}</td>`).join('')}</tr>`).join('');
      };

      const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Reporte General SIGEPOR</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
    h1 { color: #065f46; margin-bottom: 4px; font-size: 20px; }
    .meta { color: #475569; margin-bottom: 18px; font-size: 11px; }
    h2 { color: #0f172a; border-bottom: 2px solid #10b981; padding-bottom: 4px; margin-top: 22px; font-size: 14px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 12px 0; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; background: #f8fafc; }
    .kpi strong { display: block; font-size: 15px; color: #065f46; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; page-break-inside: auto; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #ecfdf5; color: #065f46; font-size: 11px; }
    tr:nth-child(even) td { background: #f8fafc; }
    @media print { body { margin: 12px; } h2 { page-break-after: avoid; } }
  </style>
</head>
<body>
  <h1>SIGEPOR — Reporte Operativo y Productivo</h1>
  <div class="meta">Fecha de generación: ${escHtml(fmtStr(r.fecha_generacion))}</div>

  <h2>1. Resumen General</h2>
  <div class="kpi-grid">
    <div class="kpi"><span>Alertas Activas</span><strong>${escHtml(r.total_alertas ?? alertasLista.length)}</strong></div>
    <div class="kpi"><span>Total Porcinos</span><strong>${escHtml(r.total_porcinos ?? 0)} (${escHtml(fmtNum(r.peso_promedio_kg, 1, ' kg prom.'))})</strong></div>
    <div class="kpi"><span>Lotes Activos / Cerdas Gestantes</span><strong>${escHtml(r.lotes_activos ?? 0)} lotes · ${escHtml(r.ciclos_gestantes ?? 0)} gest.</strong></div>
    <div class="kpi"><span>Alimentación Total / Costo</span><strong>${escHtml(fmtNum(r.total_suministros_kg, 1, ' kg'))} · ${escHtml(fmtMoney(r.costo_total_alimentacion))}</strong></div>
  </div>

  <h2>2. Alertas Activas (${alertasLista.length})</h2>
  <table>
    <thead><tr><th>Severidad</th><th>Categoría</th><th>Fecha</th><th>Estado</th><th>Detalle</th></tr></thead>
    <tbody>${tableRows(alertasLista, (a) => [fmtStr(a.tipo), fmtStr(a.categoria), fmtDate(a.fecha), fmtStr(a.estado), fmtStr(a.mensaje)], 5)}</tbody>
  </table>

  <h2>3. Porcinos (${(data.porcinos || []).length})</h2>
  <table>
    <thead><tr><th>Identificación</th><th>Raza</th><th>Género</th><th>Peso</th><th>Salud</th><th>Nacimiento</th><th>Corral</th></tr></thead>
    <tbody>${tableRows(data.porcinos, (p) => [fmtStr(p.identificacion), fmtStr(p.raza), fmtStr(p.genero), fmtNum(p.peso, 2, ' kg'), fmtStr(p.estado_salud), fmtDate(p.fecha_nacimiento), fmtStr(p.corral_nombre, 'Sin asignar')], 7)}</tbody>
  </table>

  <h2>4. Ciclos Reproductivos (${(data.ciclos || []).length})</h2>
  <table>
    <thead><tr><th>Madre</th><th>Verraco</th><th>Servicio</th><th>F. Servicio</th><th>F. Parto Probable</th><th>Estado</th><th>Nacidos (V/M) / Dest.</th></tr></thead>
    <tbody>${tableRows(data.ciclos, (c) => [fmtStr(c.madre_codigo), fmtStr(c.verraco_codigo, 'N/E'), fmtStr(c.tipo_servicio), fmtDate(c.fecha_servicio), fmtDate(c.fecha_probable_parto), fmtStr(c.estado), `${c.nacidos_vivos ?? 0} / ${c.nacidos_muertos ?? 0} / ${c.destetados ?? 0}`], 7)}</tbody>
  </table>

  <h2>5. Lotes (${(data.lotes || []).length})</h2>
  <table>
    <thead><tr><th>Código</th><th>Nombre</th><th>Etapa</th><th>Corral</th><th>Activos</th><th>Alimento</th><th>Ganancia</th><th>GDP</th><th>ICA</th><th>Costo/kg</th></tr></thead>
    <tbody>${tableRows(data.lotes, (l) => [fmtStr(l.codigo), fmtStr(l.nombre), fmtStr(l.etapa), fmtStr(l.corral_nombre, 'Sin corral'), l.total_porcinos_activos ?? 0, fmtNum(l.alimento_consumido_kg, 1, ' kg'), fmtNum(l.ganancia_total_kg, 1, ' kg'), fmtNum(l.gdp_gramos_dia, 1, ' g/d'), l.ica !== null && l.ica !== undefined ? fmtNum(l.ica, 2) : 'N/A', l.costo_por_kg_ganado !== null && l.costo_por_kg_ganado !== undefined ? fmtMoney(l.costo_por_kg_ganado) : 'N/A'], 10)}</tbody>
  </table>

  <h2>6. Alimentación y Stock de Insumos</h2>
  <table>
    <thead><tr><th>Insumo</th><th>Stock Actual</th><th>Stock Mínimo</th><th>Costo Unit.</th><th>Proveedor</th><th>Estado</th></tr></thead>
    <tbody>${tableRows(data.insumos, (i) => [fmtStr(i.nombre), fmtNum(i.stock_actual, 2, ` ${fmtStr(i.unidad_medida, 'kg')}`), fmtNum(i.stock_minimo, 2, ` ${fmtStr(i.unidad_medida, 'kg')}`), fmtMoney(i.costo_unitario), fmtStr(i.proveedor_nombre, '—'), Number(i.stock_actual || 0) <= Number(i.stock_minimo || 0) ? 'Stock Bajo' : 'Disponible'], 6)}</tbody>
  </table>

  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

      const win = window.open('', '_blank', 'width=1024,height=768');
      if (!win) {
        setAlert({ type: 'warning', message: 'Permite ventanas emergentes en tu navegador para imprimir o guardar el PDF.' });
        return;
      }
      win.document.open();
      win.document.write(html);
      win.document.close();
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al generar la vista imprimible en PDF.' });
    } finally {
      setExporting(false);
    }
  };

  const handleBuscarTrazabilidad = async (e) => {
    e.preventDefault();
    if (!trazabilidadId.trim()) return;

    try {
      setLoadingTrazabilidad(true);
      const data = await reportesService.getTrazabilidad(trazabilidadId);
      setTrazabilidadData(data.data || data);
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || `No se encontró trazabilidad para el ID ${trazabilidadId}` });
      setTrazabilidadData(null);
    } finally {
      setLoadingTrazabilidad(false);
    }
  };

  const filteredAlertas = alertas.filter((a) => {
    if (selectedCategoria === 'ALL') return true;
    return a.categoria?.toLowerCase().includes(selectedCategoria.toLowerCase());
  });

  const countByCat = (cat) => alertas.filter((a) => a.categoria?.toLowerCase().includes(cat.toLowerCase())).length;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Reportes Operativos y Alertas Sanitarias</h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            Monitorización en tiempo real de sanidad animal, vacunas pendientes, partos próximos, inventario y descarga de informes.
          </p>
        </div>

        <button className="btn btn-secondary" onClick={loadAlertas}>
          🔄 Actualizar Alertas
        </button>
      </div>

      <Alert type={alert?.type} message={alert?.message} onClose={() => setAlert(null)} />

      {/* Centro de Descarga de Reportes */}
      <div className="table-card" style={{ marginBottom: '1.5rem', padding: '1.25rem 1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '0.9rem' }}>
          <div>
            <h3 className="table-title" style={{ marginBottom: '0.25rem' }}>📥 Descarga de Reportes Organizados</h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Exporta en Excel/CSV o imprime en PDF organizado por secciones: Resumen General, Alertas, Porcinos, Ciclos, Lotes y Alimentación/Stock.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button className="btn btn-primary" disabled={exporting} onClick={handleDescargarConsolidadoCSV}>
              {exporting ? 'Generando...' : '📊 Reporte Completo (CSV / Excel)'}
            </button>
            <button className="btn btn-secondary" disabled={exporting} onClick={handleImprimirPDF}>
              🖨️ Imprimir / Guardar PDF
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', paddingTop: '0.65rem', borderTop: '1px solid var(--border)' }}>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', alignSelf: 'center', marginRight: '0.25rem' }}>
            Descarga rápida por sección:
          </span>
          <button className="btn btn-secondary btn-sm" disabled={exporting} onClick={() => handleDescargarSeccionCSV('alertas')}>
            🚨 Alertas CSV
          </button>
          <button className="btn btn-secondary btn-sm" disabled={exporting} onClick={() => handleDescargarSeccionCSV('porcinos')}>
            🐷 Porcinos CSV
          </button>
          <button className="btn btn-secondary btn-sm" disabled={exporting} onClick={() => handleDescargarSeccionCSV('ciclos')}>
            🧬 Ciclos CSV
          </button>
          <button className="btn btn-secondary btn-sm" disabled={exporting} onClick={() => handleDescargarSeccionCSV('lotes')}>
            🏷️ Lotes CSV
          </button>
          <button className="btn btn-secondary btn-sm" disabled={exporting} onClick={() => handleDescargarSeccionCSV('alimentacion')}>
            🌾 Alimentación CSV
          </button>
        </div>
      </div>

      {/* Tarjetas de Métricas Rápidas */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
        <div
          onClick={() => setSelectedCategoria('ALL')}
          style={{
            background: 'var(--card-bg, #ffffff)',
            padding: '1rem',
            borderRadius: 'var(--radius-md, 8px)',
            border: selectedCategoria === 'ALL' ? '2px solid var(--primary, #15803d)' : '1px solid var(--border, #e2e8f0)',
            cursor: 'pointer'
          }}
        >
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>🚨 Total Alertas Activas</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{alertas.length}</div>
        </div>

        <div
          onClick={() => setSelectedCategoria('Sanidad')}
          style={{
            background: 'var(--card-bg, #ffffff)',
            padding: '1rem',
            borderRadius: 'var(--radius-md, 8px)',
            border: selectedCategoria === 'Sanidad' ? '2px solid #ef4444' : '1px solid var(--border, #e2e8f0)',
            cursor: 'pointer'
          }}
        >
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>🩺 Sanidad y Enfermedades</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#ef4444' }}>{countByCat('Sanidad')}</div>
        </div>

        <div
          onClick={() => setSelectedCategoria('Vacunación')}
          style={{
            background: 'var(--card-bg, #ffffff)',
            padding: '1rem',
            borderRadius: 'var(--radius-md, 8px)',
            border: selectedCategoria === 'Vacunación' ? '2px solid #f59e0b' : '1px solid var(--border, #e2e8f0)',
            cursor: 'pointer'
          }}
        >
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>💉 Vacunas por Aplicar</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#f59e0b' }}>{countByCat('Vacunación')}</div>
        </div>

        <div
          onClick={() => setSelectedCategoria('Reproducción')}
          style={{
            background: 'var(--card-bg, #ffffff)',
            padding: '1rem',
            borderRadius: 'var(--radius-md, 8px)',
            border: selectedCategoria === 'Reproducción' ? '2px solid #8b5cf6' : '1px solid var(--border, #e2e8f0)',
            cursor: 'pointer'
          }}
        >
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>🧬 Partos Próximos</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#8b5cf6' }}>{countByCat('Reproducción')}</div>
        </div>

        <div
          onClick={() => setSelectedCategoria('Inventario')}
          style={{
            background: 'var(--card-bg, #ffffff)',
            padding: '1rem',
            borderRadius: 'var(--radius-md, 8px)',
            border: selectedCategoria === 'Inventario' ? '2px solid #dc2626' : '1px solid var(--border, #e2e8f0)',
            cursor: 'pointer'
          }}
        >
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>🌾 Inventario Crítico</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#dc2626' }}>{countByCat('Inventario')}</div>
        </div>
      </div>

      {/* Tabla de Alertas del Sistema */}
      <div className="table-card" style={{ marginBottom: '2rem' }}>
        <div className="table-header">
          <h3 className="table-title">
            {selectedCategoria === 'ALL' ? 'Alertas Sanitarias y Operativas del Sistema' : `Alertas de: ${selectedCategoria}`}
          </h3>
        </div>

        <div className="table-wrapper">
          {loadingAlertas ? (
            <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Comprobando alertas sanitarias y operativas desde MySQL...
            </p>
          ) : filteredAlertas.length === 0 ? (
            <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              ✅ No hay alertas críticas registradas en esta categoría. Operación en condiciones óptimas.
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Severidad</th>
                  <th>Módulo / Categoría</th>
                  <th>Mensaje / Notificación de Alerta</th>
                  <th>Fecha Registro</th>
                </tr>
              </thead>
              <tbody>
                {filteredAlertas.map((a, idx) => (
                  <tr key={a.id || idx}>
                    <td>
                      <span className={`status-pill ${a.tipo?.toLowerCase() === 'crítica' || a.tipo?.toLowerCase() === 'urgente' ? 'enfermo' : 'observacion'}`}>
                        {a.tipo || 'Informativa'}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{a.categoria || 'General'}</td>
                    <td style={{ fontWeight: 500 }}>{a.mensaje || a.titulo}</td>
                    <td>{a.fecha ? String(a.fecha).slice(0, 10) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Consulta de Trazabilidad */}
      <div className="table-card">
        <div className="table-header">
          <h3 className="table-title">🔍 Hoja de Vida y Trazabilidad por Animal</h3>
        </div>

        <div style={{ padding: '1.5rem' }}>
          <form onSubmit={handleBuscarTrazabilidad} style={{ display: 'flex', gap: '0.75rem', maxWidth: '500px', marginBottom: '1.5rem' }}>
            <input
              type="text"
              className="form-control"
              placeholder="Ingrese código o ID del porcino (ej. POR-1001)..."
              value={trazabilidadId}
              onChange={(e) => setTrazabilidadId(e.target.value)}
              required
            />
            <button type="submit" className="btn btn-primary" disabled={loadingTrazabilidad}>
              {loadingTrazabilidad ? 'Buscando...' : 'Consultar'}
            </button>
          </form>

          {trazabilidadData && (
            <div style={{ background: 'var(--card-bg, #f8fafc)', padding: '1.25rem', borderRadius: 'var(--radius-md, 8px)', border: '1px solid var(--border, #e2e8f0)' }}>
              <h4 style={{ fontWeight: 600, marginBottom: '0.75rem', color: 'var(--primary-dark, #15803d)' }}>
                Ficha Técnica: {trazabilidadData.porcino?.identificacion || `Porcino #${trazabilidadId}`}
              </h4>

              <div className="form-grid-2" style={{ marginBottom: '1rem' }}>
                <div><strong>Raza:</strong> {trazabilidadData.porcino?.raza || 'N/A'}</div>
                <div><strong>Peso:</strong> {trazabilidadData.porcino?.peso ? `${trazabilidadData.porcino.peso} kg` : 'N/A'}</div>
                <div><strong>Estado de Salud:</strong> {trazabilidadData.porcino?.estado_salud || 'N/A'}</div>
                <div><strong>Género:</strong> {trazabilidadData.porcino?.genero || 'N/A'}</div>
              </div>

              {((trazabilidadData.vacunas && trazabilidadData.vacunas.length > 0) ||
                (trazabilidadData.historial?.vacunas && trazabilidadData.historial.vacunas.length > 0)) && (
                <div style={{ marginTop: '1rem' }}>
                  <h5 style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.5rem' }}>💉 Vacunas Registradas:</h5>
                  <ul style={{ paddingLeft: '1.25rem', fontSize: '0.85rem' }}>
                    {(trazabilidadData.vacunas || trazabilidadData.historial?.vacunas || []).map((v, i) => (
                      <li key={i}>{v.nombre_vacuna} ({v.fecha_aplicacion ? String(v.fecha_aplicacion).slice(0, 10) : ''}) - Dosis: {v.dosis}ml - Estado: {v.estado}</li>
                    ))}
                  </ul>
                </div>
              )}

              {((trazabilidadData.enfermedades && trazabilidadData.enfermedades.length > 0) ||
                (trazabilidadData.historial?.enfermedades && trazabilidadData.historial.enfermedades.length > 0)) && (
                <div style={{ marginTop: '1rem' }}>
                  <h5 style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.5rem' }}>🩺 Diagnósticos y Tratamientos:</h5>
                  <ul style={{ paddingLeft: '1.25rem', fontSize: '0.85rem' }}>
                    {(trazabilidadData.enfermedades || trazabilidadData.historial?.enfermedades || []).map((e, i) => (
                      <li key={i}>{e.tipo_enfermedad} ({e.fecha_diagnostico ? String(e.fecha_diagnostico).slice(0, 10) : ''}) - Tratamiento: {e.tratamiento} ({e.estado})</li>
                    ))}
                  </ul>
                </div>
              )}

              {((trazabilidadData.eventos && trazabilidadData.eventos.length > 0) ||
                (trazabilidadData.historial?.reproduccion && trazabilidadData.historial.reproduccion.length > 0)) && (
                <div style={{ marginTop: '1rem' }}>
                  <h5 style={{ fontWeight: 600, fontSize: '0.9rem', marginBottom: '0.5rem' }}>🧬 Eventos Reproductivos:</h5>
                  <ul style={{ paddingLeft: '1.25rem', fontSize: '0.85rem' }}>
                    {(trazabilidadData.eventos || trazabilidadData.historial?.reproduccion || []).map((ev, i) => (
                      <li key={i}>{ev.tipo_evento} ({ev.fecha_evento ? String(ev.fecha_evento).slice(0, 10) : ''}) - Parto estimado: {ev.fecha_probable_parto ? String(ev.fecha_probable_parto).slice(0, 10) : 'N/A'}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ReportesPage;
