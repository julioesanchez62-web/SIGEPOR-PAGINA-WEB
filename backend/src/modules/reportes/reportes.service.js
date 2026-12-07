const repo = require('./reportes.repository');
const porcinosRepo = require('../porcinos/porcinos.repository');
const usersRepo = require('../users/users.repository');
const sanidadRepo = require('../sanidad/sanidad.repository');
const inventarioRepo = require('../inventario/inventario.repository');
const pesajesRepo = require('../pesajes/pesajes.repository');
const lotesRepo = require('../lotes/lotes.repository');
const ciclosRepo = require('../ciclos/ciclos.repository');
const alimentacionRepo = require('../alimentacion/alimentacion.repository');

async function getAlertas() {
  return await repo.getAlertasSistema();
}

async function getTrazabilidad(id) {
  const result = await repo.getTrazabilidadPorcino(id);
  if (!result) {
    const error = new Error(`No se encontró el porcino con identificador '${id}'.`);
    error.statusCode = 404;
    throw error;
  }
  return result;
}

async function exportarDatos(tipo) {
  switch (tipo) {
    case 'porcinos':
      return await porcinosRepo.getAllPorcinos();
    case 'usuarios':
      return await usersRepo.getAllUsers();
    case 'vacunas':
      return await sanidadRepo.getAllVacunas();
    case 'inventario':
      return await inventarioRepo.getAlimentos();
    case 'pesajes':
      return await pesajesRepo.getPesajes();
    case 'lotes':
      return await lotesRepo.getAllLotes();
    case 'ciclos':
      return await ciclosRepo.getAllCiclos();
    case 'insumos':
      return await alimentacionRepo.getAllInsumos();
    case 'alimentacion':
      return await alimentacionRepo.getAllSuministros();
    case 'alertas':
      return await repo.getAlertasSistema();
    default:
      return await porcinosRepo.getAllPorcinos();
  }
}

async function getConsolidado() {
  const [alertas, porcinos, ciclos, lotes, insumos, alimentacion, vacunas] = await Promise.all([
    repo.getAlertasSistema().catch(() => ({ salud: [], enfermedades: [], vacunacion: [], reproduccion: [], inventario: [] })),
    porcinosRepo.getAllPorcinos().catch(() => []),
    ciclosRepo.getAllCiclos().catch(() => []),
    lotesRepo.getAllLotes().catch(() => []),
    alimentacionRepo.getAllInsumos().catch(() => []),
    alimentacionRepo.getAllSuministros().catch(() => []),
    sanidadRepo.getAllVacunas().catch(() => [])
  ]);

  const totalAlertas =
    (alertas.salud?.length || 0) +
    (alertas.enfermedades?.length || 0) +
    (alertas.vacunacion?.length || 0) +
    (alertas.reproduccion?.length || 0) +
    (alertas.inventario?.length || 0);

  const pesoPromedio = porcinos.length > 0
    ? Number((porcinos.reduce((acc, p) => acc + Number(p.peso || 0), 0) / porcinos.length).toFixed(2))
    : 0;

  const resumen = {
    fecha_generacion: new Date().toISOString().slice(0, 19).replace('T', ' '),
    total_alertas: totalAlertas,
    total_porcinos: porcinos.length,
    porcinos_saludables: porcinos.filter((p) => String(p.estado_salud || '').toLowerCase().includes('salud')).length,
    peso_promedio_kg: pesoPromedio,
    total_lotes: lotes.length,
    lotes_activos: lotes.filter((l) => l.estado === 'Activo').length,
    total_ciclos: ciclos.length,
    ciclos_gestantes: ciclos.filter((c) => ['Gestante', 'Servida'].includes(c.estado)).length,
    total_insumos: insumos.length,
    insumos_stock_bajo: insumos.filter((i) => Number(i.stock_actual || 0) <= Number(i.stock_minimo || 0)).length,
    total_suministros_kg: Number(alimentacion.reduce((acc, a) => acc + Number(a.cantidad || 0), 0).toFixed(2)),
    costo_total_alimentacion: Number(alimentacion.reduce((acc, a) => acc + Number(a.costo_total || 0), 0).toFixed(2)),
    total_vacunas: vacunas.length
  };

  return {
    resumen,
    alertas,
    porcinos,
    ciclos,
    lotes,
    insumos,
    alimentacion
  };
}

module.exports = {
  getAlertas,
  getTrazabilidad,
  exportarDatos,
  getConsolidado
};
