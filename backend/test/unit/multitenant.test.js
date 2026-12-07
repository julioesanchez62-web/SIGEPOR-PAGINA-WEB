const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  sumarDias,
  sumarMeses,
  calcularDiasRestantes,
  calcularEstado,
  calcularNuevoPeriodo
} = require('../../src/utils/suscripcion.utils');
const { createTenantGuard } = require('../../src/middlewares/tenantGuard');
const { getGranjaId } = require('../../src/config/tenant');

function runMiddleware(middleware, req) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        resolve({ calledNext: false, statusCode: this.statusCode, body: payload });
      }
    };

    middleware(req, res, (err) => {
      resolve({ calledNext: true, err: err || null, statusCode: 200, contextGranjaId: (() => {
        try {
          return getGranjaId();
        } catch {
          return null;
        }
      })() });
    });
  });
}

describe('Utilidades de suscripción (America/Bogota)', () => {
  it('sumarMeses ajusta correctamente días al final de mes (31 ene + 1 mes = 28 feb en año no bisiesto)', () => {
    assert.equal(sumarMeses('2026-01-31', 1), '2026-02-28');
    assert.equal(sumarMeses('2024-01-31', 1), '2024-02-29');
    assert.equal(sumarMeses('2026-01-15', 3), '2026-04-15');
    assert.equal(sumarMeses('2026-10-10', 6), '2027-04-10');
    assert.equal(sumarMeses('2026-04-06', 12), '2027-04-06');
  });

  it('sumarDias y calcularDiasRestantes calculan fechas exactas', () => {
    assert.equal(sumarDias('2026-04-01', 30), '2026-05-01');
    assert.equal(calcularDiasRestantes('2026-04-10', '2026-04-10'), 0);
    assert.equal(calcularDiasRestantes('2026-04-17', '2026-04-10'), 7);
    assert.equal(calcularDiasRestantes('2026-04-09', '2026-04-10'), -1);
  });

  it('calcularEstado considera válida la fecha_fin inclusive y marca vencida al día siguiente', () => {
    assert.equal(
      calcularEstado({ estado: 'demo', fecha_fin: '2026-04-10' }, '2026-04-10'),
      'demo'
    );
    assert.equal(
      calcularEstado({ estado: 'demo', fecha_fin: '2026-04-10' }, '2026-04-11'),
      'vencida'
    );
    assert.equal(
      calcularEstado({ estado: 'activa', fecha_fin: null }, '2026-12-31'),
      'activa'
    );
    assert.equal(
      calcularEstado({ estado: 'suspendida', fecha_fin: '2027-01-01' }, '2026-04-10'),
      'suspendida'
    );
  });

  it('calcularNuevoPeriodo suma desde fecha_fin cuando renueva antes de vencer y desde hoy cuando estaba vencida o en demo', () => {
    const planTrimestral = { id: 2, codigo: 'trimestral', duracion_meses: 3, duracion_dias: null };
    const planInterno = { id: 5, codigo: 'interno', duracion_meses: null, duracion_dias: null };

    // Activa vigente: suma desde fecha_fin (2026-05-20 + 3 meses = 2026-08-20)
    const renovacionAnticipada = calcularNuevoPeriodo({
      suscripcionActual: { estado: 'activa', fecha_inicio: '2026-02-20', fecha_fin: '2026-05-20' },
      plan: planTrimestral,
      hoyBogota: '2026-05-01'
    });
    assert.equal(renovacionAnticipada.estado, 'activa');
    assert.equal(renovacionAnticipada.fecha_inicio, '2026-02-20');
    assert.equal(renovacionAnticipada.fecha_fin, '2026-08-20');

    // Demo o vencida: inicia desde hoyBogota (2026-05-01 + 3 meses = 2026-08-01)
    const desdeDemo = calcularNuevoPeriodo({
      suscripcionActual: { estado: 'demo', fecha_inicio: '2026-04-15', fecha_fin: '2026-05-15' },
      plan: planTrimestral,
      hoyBogota: '2026-05-01'
    });
    assert.equal(desdeDemo.estado, 'activa');
    assert.equal(desdeDemo.fecha_inicio, '2026-05-01');
    assert.equal(desdeDemo.fecha_fin, '2026-08-01');

    // Plan interno: sin vencimiento
    const interno = calcularNuevoPeriodo({
      suscripcionActual: null,
      plan: planInterno,
      hoyBogota: '2026-05-01'
    });
    assert.equal(interno.estado, 'activa');
    assert.equal(interno.fecha_fin, null);
  });
});

describe('Middleware tenantGuard', () => {
  it('rechaza con 401 si req.user no tiene granja_id', async () => {
    const guard = createTenantGuard({ getSuscripcionPorGranja: async () => null });
    const result = await runMiddleware(guard, { method: 'GET', originalUrl: '/api/porcinos', user: { id: 1 } });
    assert.equal(result.calledNext, false);
    assert.equal(result.statusCode, 401);
  });

  it('permite GET en granja vencida o suspendida y fija el contexto de granja', async () => {
    const guard = createTenantGuard({
      getSuscripcionPorGranja: async () => ({
        estado: 'vencida',
        fecha_fin: '2026-01-01',
        granja_activa: 1
      }),
      getHoyBogota: () => '2026-04-10'
    });

    const result = await runMiddleware(guard, {
      method: 'GET',
      originalUrl: '/api/porcinos',
      user: { id: 10, granja_id: 2, es_superadmin: false }
    });
    assert.equal(result.calledNext, true);
    assert.equal(result.contextGranjaId, 2);
  });

  it('bloquea POST/PUT/PATCH/DELETE con HTTP 402 cuando la suscripción está vencida', async () => {
    const guard = createTenantGuard({
      getSuscripcionPorGranja: async () => ({
        estado: 'activa',
        fecha_fin: '2026-04-09',
        granja_activa: 1
      }),
      getHoyBogota: () => '2026-04-10'
    });

    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const result = await runMiddleware(guard, {
        method,
        originalUrl: '/api/porcinos',
        user: { id: 10, granja_id: 3, es_superadmin: false }
      });
      assert.equal(result.calledNext, false);
      assert.equal(result.statusCode, 402);
      assert.equal(result.body.estado_suscripcion, 'vencida');
    }
  });

  it('permite rutas /api/suscripcion/* incluso si la granja está vencida y nunca bloquea al superadmin', async () => {
    const guard = createTenantGuard({
      getSuscripcionPorGranja: async () => ({
        estado: 'suspendida',
        fecha_fin: '2026-01-01',
        granja_activa: 0
      }),
      getHoyBogota: () => '2026-04-10'
    });

    const resSusc = await runMiddleware(guard, {
      method: 'GET',
      originalUrl: '/api/suscripcion/exportar',
      user: { id: 10, granja_id: 3, es_superadmin: false }
    });
    assert.equal(resSusc.calledNext, true);

    const resSuperAdmin = await runMiddleware(guard, {
      method: 'POST',
      originalUrl: '/api/porcinos',
      user: { id: 1, granja_id: 3, es_superadmin: true }
    });
    assert.equal(resSuperAdmin.calledNext, true);
  });

  it('getGranjaId lanza 401 fail-closed fuera de contexto tenant', () => {
    assert.throws(() => getGranjaId(), (err) => err.statusCode === 401);
  });
});
