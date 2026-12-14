const granjasRepo = require('./granjas.repository');
const {
  getBogotaTodayStr,
  sumarDias,
  calcularDiasRestantes,
  calcularEstado,
  calcularNuevoPeriodo,
  toDateStr
} = require('../../utils/suscripcion.utils');
const { sendSubscriptionReminderEmail } = require('../../utils/mailer');

const MILESTONES_RECORDATORIO = [7, 3, 1, 0, -1];
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'sigeporsoporte@gmail.com';

function enrichGranjaRow(row, hoyBogota = getBogotaTodayStr()) {
  if (!row) return null;
  const suscripcionObj = row.suscripcion_id
    ? {
        id: row.suscripcion_id,
        estado: Number(row.activa) === 0 ? 'suspendida' : row.estado,
        fecha_inicio: row.fecha_inicio,
        fecha_fin: row.fecha_fin
      }
    : null;

  const estadoEfectivo = Number(row.activa) === 0
    ? 'suspendida'
    : calcularEstado(suscripcionObj, hoyBogota);
  const diasRestantes = row.fecha_fin ? calcularDiasRestantes(row.fecha_fin, hoyBogota) : null;

  return {
    ...row,
    estado_efectivo: estadoEfectivo,
    dias_restantes: diasRestantes,
    solo_lectura: estadoEfectivo === 'vencida' || estadoEfectivo === 'suspendida',
    sin_vencimiento: !row.fecha_fin && estadoEfectivo === 'activa'
  };
}

async function getResumen({ hoyBogota = getBogotaTodayStr() } = {}) {
  const rows = (await granjasRepo.getAllGranjasRaw()).map((r) => enrichGranjaRow(r, hoyBogota));
  const ingresos = await granjasRepo.getIngresosResumen();

  const porEstado = {
    demo: 0,
    activa: 0,
    vencida: 0,
    suspendida: 0
  };

  let porVencer7Dias = 0;

  for (const g of rows) {
    if (porEstado[g.estado_efectivo] !== undefined) {
      porEstado[g.estado_efectivo] += 1;
    }
    if (
      (g.estado_efectivo === 'demo' || g.estado_efectivo === 'activa') &&
      g.dias_restantes !== null &&
      g.dias_restantes >= 0 &&
      g.dias_restantes <= 7
    ) {
      porVencer7Dias += 1;
    }
  }

  return {
    hoy_bogota: hoyBogota,
    total_granjas: rows.length,
    por_estado: porEstado,
    por_vencer_7_dias: porVencer7Dias,
    total_ingresos: Number(ingresos.total_ingresos || 0),
    ingresos_mes_actual: Number(ingresos.ingresos_mes_actual || 0),
    total_pagos: Number(ingresos.total_pagos || 0)
  };
}

async function listarGranjas({ filtro = 'todos', search = '', hoyBogota = getBogotaTodayStr() } = {}) {
  const rows = (await granjasRepo.getAllGranjasRaw()).map((r) => enrichGranjaRow(r, hoyBogota));
  const q = String(search || '').trim().toLowerCase();

  return rows.filter((g) => {
    if (q) {
      const hay = [g.nombre, g.nit, g.ciudad, g.email_contacto, g.propietario_nombre, g.plan_nombre]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    switch (String(filtro || 'todos').toLowerCase()) {
      case 'demo':
        return g.estado_efectivo === 'demo';
      case 'activas':
      case 'activa':
        return g.estado_efectivo === 'activa';
      case 'vencidas':
      case 'vencida':
        return g.estado_efectivo === 'vencida';
      case 'suspendidas':
      case 'suspendida':
        return g.estado_efectivo === 'suspendida';
      case 'por_vencer':
        return (
          (g.estado_efectivo === 'demo' || g.estado_efectivo === 'activa') &&
          g.dias_restantes !== null &&
          g.dias_restantes >= 0 &&
          g.dias_restantes <= 7
        );
      default:
        return true;
    }
  });
}

async function obtenerGranja(id) {
  const row = await granjasRepo.getGranjaByIdRaw(id);
  if (!row) {
    const err = new Error(`La granja #${id} no existe.`);
    err.statusCode = 404;
    throw err;
  }
  return enrichGranjaRow(row);
}

async function crearGranjaConDemo(datos) {
  const nombre = String(datos.nombre || datos.nombre_granja || '').trim();
  const adminEmail = String(datos.admin_email || datos.email_admin || datos.email_contacto || '').trim();

  if (!nombre) {
    const err = new Error('El nombre de la granja es obligatorio.');
    err.statusCode = 400;
    throw err;
  }
  if (!adminEmail) {
    const err = new Error('El correo del administrador inicial es obligatorio.');
    err.statusCode = 400;
    throw err;
  }

  const planCodigo = String(datos.plan_codigo || 'demo').trim();
  const plan = (await granjasRepo.getPlanByCodigo(planCodigo)) || (await granjasRepo.getPlanByCodigo('demo'));
  if (!plan) {
    const err = new Error('No se encontró el plan inicial en la base de datos.');
    err.statusCode = 500;
    throw err;
  }

  const hoyBogota = getBogotaTodayStr();
  const periodoInicial = calcularNuevoPeriodo({ suscripcionActual: null, plan, hoyBogota });

  const result = await granjasRepo.createGranjaConAdmin({
    granja: {
      nombre,
      nit: datos.nit,
      ciudad: datos.ciudad,
      telefono: datos.telefono,
      email_contacto: datos.email_contacto || adminEmail,
      propietario_nombre: datos.propietario_nombre || datos.admin_nombre
    },
    admin: {
      nombre: datos.admin_nombre || datos.propietario_nombre || `Administrador ${nombre}`,
      email: adminEmail,
      usuario: datos.admin_usuario,
      telefono: datos.admin_telefono || datos.telefono,
      password: datos.admin_password
    },
    plan,
    periodoInicial
  });

  return {
    ...result,
    granja: enrichGranjaRow(result.granja, hoyBogota)
  };
}

async function actualizarGranja(id, datos) {
  const updated = await granjasRepo.updateGranja(id, datos);
  return enrichGranjaRow(updated);
}

async function activarORenovarPlan(granjaId, datos, registradoPor = null) {
  let plan = null;
  if (datos.plan_id) {
    plan = await granjasRepo.getPlanById(datos.plan_id);
  } else if (datos.plan_codigo) {
    plan = await granjasRepo.getPlanByCodigo(datos.plan_codigo);
  }

  if (!plan) {
    const err = new Error('Debe indicar un plan válido (plan_id o plan_codigo).');
    err.statusCode = 400;
    throw err;
  }

  const hoyBogota = getBogotaTodayStr();
  const updated = await granjasRepo.activarORenovarPlanTx({
    granjaId,
    plan,
    computePeriodo: (suscripcionActual) => calcularNuevoPeriodo({ suscripcionActual, plan, hoyBogota }),
    monto: datos.monto,
    metodoPago: datos.metodo_pago,
    referencia: datos.referencia,
    notas: datos.notas,
    registradoPor
  });

  return enrichGranjaRow(updated, hoyBogota);
}

async function extenderSuscripcion(granjaId, { dias, notas }) {
  const diasNum = Number(dias);
  if (!Number.isInteger(diasNum) || diasNum <= 0 || diasNum > 3650) {
    const err = new Error('El número de días a extender debe ser un entero positivo (entre 1 y 3650).');
    err.statusCode = 400;
    throw err;
  }

  const hoyBogota = getBogotaTodayStr();
  const updated = await granjasRepo.extenderSuscripcionTx({
    granjaId,
    notas,
    computeExtension: (curr) => {
      const finActual = toDateStr(curr.fecha_fin);
      const baseDate = finActual && finActual >= hoyBogota ? finActual : hoyBogota;
      const nuevaFechaFin = sumarDias(baseDate, diasNum);
      const nuevoEstado = curr.estado === 'demo' ? 'demo' : 'activa';
      return { nuevoEstado, nuevaFechaFin };
    }
  });

  return enrichGranjaRow(updated, hoyBogota);
}

async function suspenderGranja(granjaId, { notas } = {}) {
  const updated = await granjasRepo.suspenderGranjaTx(granjaId, notas);
  return enrichGranjaRow(updated);
}

async function reanudarGranja(granjaId) {
  const hoyBogota = getBogotaTodayStr();
  const updated = await granjasRepo.reanudarGranjaTx(granjaId, (curr) => {
    const fin = toDateStr(curr.fecha_fin);
    if (!fin) return 'activa';
    if (hoyBogota > fin) return 'vencida';
    return curr.plan_codigo === 'demo' ? 'demo' : 'activa';
  });
  return enrichGranjaRow(updated, hoyBogota);
}

async function getMiSuscripcion(granjaId) {
  const hoyBogota = getBogotaTodayStr();
  const row = await granjasRepo.getGranjaByIdRaw(granjaId);
  if (!row) {
    const err = new Error('La granja asignada a tu sesión no fue encontrada.');
    err.statusCode = 404;
    throw err;
  }

  const enriquecida = enrichGranjaRow(row, hoyBogota);
  const pagos = await granjasRepo.getPagos({ granjaId, limit: 20 });

  return {
    hoy_bogota: hoyBogota,
    contacto_soporte: SUPPORT_EMAIL,
    granja: {
      id: enriquecida.id,
      nombre: enriquecida.nombre,
      nit: enriquecida.nit,
      ciudad: enriquecida.ciudad,
      telefono: enriquecida.telefono,
      email_contacto: enriquecida.email_contacto,
      propietario_nombre: enriquecida.propietario_nombre,
      activa: Boolean(enriquecida.activa)
    },
    suscripcion: {
      id: enriquecida.suscripcion_id,
      plan_id: enriquecida.plan_id,
      plan_codigo: enriquecida.plan_codigo,
      plan_nombre: enriquecida.plan_nombre,
      estado: enriquecida.estado_efectivo,
      fecha_inicio: enriquecida.fecha_inicio,
      fecha_fin: enriquecida.fecha_fin,
      dias_restantes: enriquecida.dias_restantes,
      solo_lectura: enriquecida.solo_lectura,
      sin_vencimiento: enriquecida.sin_vencimiento
    },
    pagos_recientes: pagos
  };
}

async function ejecutarRecordatorios({ hoyBogota = getBogotaTodayStr() } = {}) {
  const granjas = await granjasRepo.getAllGranjasRaw();
  const enviados = [];
  const omitidos = [];
  const expiradasActualizadas = [];

  for (const g of granjas) {
    if (!g.suscripcion_id || !g.fecha_fin || Number(g.activa) === 0 || g.estado === 'suspendida') {
      continue;
    }

    const fechaFin = toDateStr(g.fecha_fin);
    if (!fechaFin) continue;

    const diasRestantes = calcularDiasRestantes(fechaFin, hoyBogota);
    if (diasRestantes === null) continue;

    if (diasRestantes < 0 && g.estado !== 'vencida') {
      await granjasRepo.markSuscripcionVencidaIfNeeded(g.suscripcion_id);
      expiradasActualizadas.push(g.id);
    }

    let diasAviso = null;
    if (MILESTONES_RECORDATORIO.includes(diasRestantes)) {
      diasAviso = diasRestantes;
    } else if (diasRestantes < -1 && diasRestantes >= -7) {
      diasAviso = -1;
    }

    if (diasAviso === null) continue;

    const yaEnviado = await granjasRepo.avisoYaEnviado({
      suscripcionId: g.suscripcion_id,
      diasAviso,
      fechaObjetivo: fechaFin
    });
    if (yaEnviado) {
      omitidos.push({ granja_id: g.id, nombre: g.nombre, dias_aviso: diasAviso, motivo: 'Ya enviado' });
      continue;
    }

    const adminEmails = await granjasRepo.getAdminEmailsGranja(g.id);
    const destinos = Array.from(new Set([g.email_contacto, ...adminEmails].filter(Boolean)));
    if (destinos.length === 0) {
      omitidos.push({ granja_id: g.id, nombre: g.nombre, dias_aviso: diasAviso, motivo: 'Sin email de contacto' });
      continue;
    }

    const emailDestino = destinos.join(', ');
    const mailResult = await sendSubscriptionReminderEmail({
      email: destinos[0],
      nombreGranja: g.nombre,
      diasRestantes,
      fechaFin,
      estado: diasRestantes < 0 ? 'vencida' : g.estado
    });

    await granjasRepo.registrarAvisoEnviado({
      granjaId: g.id,
      suscripcionId: g.suscripcion_id,
      diasAviso,
      fechaObjetivo: fechaFin,
      emailDestino,
      simulado: Boolean(mailResult?.simulated)
    });

    enviados.push({
      granja_id: g.id,
      nombre: g.nombre,
      dias_aviso: diasAviso,
      dias_restantes: diasRestantes,
      fecha_fin: fechaFin,
      email: destinos[0],
      simulado: Boolean(mailResult?.simulated)
    });
  }

  return {
    hoy_bogota: hoyBogota,
    expiradas_marcadas: expiradasActualizadas,
    total_enviados: enviados.length,
    total_omitidos: omitidos.length,
    enviados,
    omitidos
  };
}

module.exports = {
  getResumen,
  listarGranjas,
  obtenerGranja,
  crearGranjaConDemo,
  actualizarGranja,
  activarORenovarPlan,
  extenderSuscripcion,
  suspenderGranja,
  reanudarGranja,
  getMiSuscripcion,
  ejecutarRecordatorios,
  getPlanes: granjasRepo.getPlanes,
  updatePlan: granjasRepo.updatePlan,
  getPagos: granjasRepo.getPagos,
  exportarDatosGranja: granjasRepo.exportarDatosGranja
};
