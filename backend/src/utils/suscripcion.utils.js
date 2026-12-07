/**
 * Utilidades puras para cálculo de fechas, estados y renovaciones de suscripciones
 * Zona horaria oficial: America/Bogota
 */

function toDateStr(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  const s = String(val).trim();
  const match = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

/**
 * Retorna la fecha actual 'YYYY-MM-DD' en zona horaria America/Bogota
 */
function getBogotaTodayStr(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

/**
 * Suma días calendario a una fecha 'YYYY-MM-DD'
 */
function sumarDias(fechaStr, dias) {
  const base = toDateStr(fechaStr);
  if (!base) return null;
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + Number(dias || 0));
  return dt.toISOString().slice(0, 10);
}

/**
 * Suma meses calendario a una fecha 'YYYY-MM-DD', ajustando el fin de mes si el día no existe
 * Ej: 2026-01-31 + 1 mes -> 2026-02-28
 */
function sumarMeses(fechaStr, meses) {
  const base = toDateStr(fechaStr);
  if (!base) return null;
  const [y, m, d] = base.split('-').map(Number);
  const totalMeses = (m - 1) + Number(meses || 0);
  const targetYear = y + Math.floor(totalMeses / 12);
  const targetMonthIndex = ((totalMeses % 12) + 12) % 12;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, lastDayOfTargetMonth);
  const dt = new Date(Date.UTC(targetYear, targetMonthIndex, clampedDay));
  return dt.toISOString().slice(0, 10);
}

/**
 * Calcula días restantes desde hoyBogota hasta fecha_fin (0 en el mismo día, <0 si ya venció)
 */
function calcularDiasRestantes(fechaFin, hoyBogota = getBogotaTodayStr()) {
  const finStr = toDateStr(fechaFin);
  const hoyStr = toDateStr(hoyBogota);
  if (!finStr || !hoyStr) return null;

  const [fy, fm, fd] = finStr.split('-').map(Number);
  const [hy, hm, hd] = hoyStr.split('-').map(Number);
  const finUtc = Date.UTC(fy, fm - 1, fd);
  const hoyUtc = Date.UTC(hy, hm - 1, hd);
  return Math.round((finUtc - hoyUtc) / (1000 * 60 * 60 * 24));
}

/**
 * Calcula el estado efectivo de una suscripción considerando zona horaria America/Bogota.
 * La suscripción es válida hasta el final del día fecha_fin (inclusive).
 */
function calcularEstado(suscripcion, hoyBogota = getBogotaTodayStr()) {
  if (!suscripcion) return 'vencida';
  const estadoDb = String(suscripcion.estado || '').toLowerCase();
  if (estadoDb === 'suspendida') return 'suspendida';

  const finStr = toDateStr(suscripcion.fecha_fin);
  if (!finStr) {
    return estadoDb === 'demo' ? 'demo' : 'activa';
  }

  const hoyStr = toDateStr(hoyBogota) || getBogotaTodayStr();
  if (hoyStr > finStr) {
    return 'vencida';
  }

  return estadoDb === 'demo' ? 'demo' : 'activa';
}

/**
 * Calcula el nuevo periodo al activar o renovar un plan:
 * - Plan interno (sin duracion_dias ni duracion_meses): fecha_fin = null
 * - Si ya está activa (no demo) y aún no vence (fecha_fin >= hoy): suma desde fecha_fin
 * - Si está en demo, vencida o suspendida: inicia desde hoyBogota
 */
function calcularNuevoPeriodo({ suscripcionActual, plan, hoyBogota = getBogotaTodayStr() }) {
  const hoyStr = toDateStr(hoyBogota) || getBogotaTodayStr();
  const isInterno = !plan.duracion_dias && !plan.duracion_meses;
  const nuevoEstado = plan.codigo === 'demo' ? 'demo' : 'activa';

  if (isInterno) {
    return {
      estado: nuevoEstado,
      fecha_inicio: hoyStr,
      fecha_fin: null,
      periodo_inicio: hoyStr,
      periodo_fin: null
    };
  }

  const estadoActual = suscripcionActual ? calcularEstado(suscripcionActual, hoyStr) : 'vencida';
  const finActual = suscripcionActual ? toDateStr(suscripcionActual.fecha_fin) : null;

  // Renovar antes de vencer suma desde la fecha de fin
  const sumaDesdeFin = estadoActual === 'activa' && finActual && finActual >= hoyStr;
  const baseDate = sumaDesdeFin ? finActual : hoyStr;

  const nuevoFin = plan.duracion_meses
    ? sumarMeses(baseDate, Number(plan.duracion_meses))
    : sumarDias(baseDate, Number(plan.duracion_dias || 30));

  const fechaInicio = sumaDesdeFin
    ? (toDateStr(suscripcionActual.fecha_inicio) || hoyStr)
    : hoyStr;

  return {
    estado: nuevoEstado,
    fecha_inicio: fechaInicio,
    fecha_fin: nuevoFin,
    periodo_inicio: baseDate,
    periodo_fin: nuevoFin
  };
}

module.exports = {
  toDateStr,
  getBogotaTodayStr,
  sumarDias,
  sumarMeses,
  calcularDiasRestantes,
  calcularEstado,
  calcularNuevoPeriodo
};
