import React, { useCallback, useEffect, useState } from 'react';
import { granjasService } from '../api/granjas.service';
import '../components/suscripciones.css';

const FILTROS = [
  { id: 'todos', label: 'Todas' },
  { id: 'demo', label: 'Demo' },
  { id: 'activas', label: 'Activas' },
  { id: 'por_vencer', label: 'Por vencer (≤7d)' },
  { id: 'vencidas', label: 'Vencidas' },
  { id: 'suspendidas', label: 'Suspendidas' }
];

const formatCurrency = (val) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(Number(val || 0));

export function SuperAdminPage() {
  const [tab, setTab] = useState('granjas');
  const [resumen, setResumen] = useState(null);
  const [granjas, setGranjas] = useState([]);
  const [planes, setPlanes] = useState([]);
  const [pagos, setPagos] = useState([]);
  const [filtro, setFiltro] = useState('todos');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState(null);

  // Modales
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createdCreds, setCreatedCreds] = useState(null);
  const [createForm, setCreateForm] = useState({
    nombre: '',
    nit: '',
    ciudad: '',
    telefono: '',
    email_contacto: '',
    propietario_nombre: '',
    admin_nombre: '',
    admin_email: '',
    admin_usuario: '',
    admin_password: ''
  });

  const [editGranja, setEditGranja] = useState(null);
  const [activarModal, setActivarModal] = useState(null);
  const [activarForm, setActivarForm] = useState({
    plan_id: '',
    monto: '',
    metodo_pago: 'Transferencia',
    referencia: '',
    notas: ''
  });

  const [extenderModal, setExtenderModal] = useState(null);
  const [extenderForm, setExtenderForm] = useState({ dias: 15, notas: '' });

  const [editPlan, setEditPlan] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [resData, granjasData, planesData, pagosData] = await Promise.all([
        granjasService.getResumen(),
        granjasService.listarGranjas({ filtro, search }),
        granjasService.getPlanes(),
        granjasService.getPagos()
      ]);
      setResumen(resData);
      setGranjas(granjasData);
      setPlanes(planesData);
      setPagos(pagosData);
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Error al cargar datos de plataforma.' });
    } finally {
      setLoading(false);
    }
  }, [filtro, search]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCrearGranja = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const result = await granjasService.crearGranja(createForm);
      setCreatedCreds(result?.admin_creado || null);
      setFeedback({
        type: 'success',
        text: `Granja "${result?.granja?.nombre}" creada con Demo de 30 días.`
      });
      setCreateForm({
        nombre: '',
        nit: '',
        ciudad: '',
        telefono: '',
        email_contacto: '',
        propietario_nombre: '',
        admin_nombre: '',
        admin_email: '',
        admin_usuario: '',
        admin_password: ''
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo crear la granja.' });
    } finally {
      setSubmitting(false);
    }
  };

  const openActivarModal = (g) => {
    const defaultPlan = planes.find((p) => p.codigo === 'trimestral') || planes[0];
    setActivarModal(g);
    setActivarForm({
      plan_id: defaultPlan ? String(defaultPlan.id) : '',
      monto: defaultPlan ? String(defaultPlan.precio || 0) : '0',
      metodo_pago: 'Transferencia',
      referencia: '',
      notas: ''
    });
  };

  const handlePlanSelectChange = (planId) => {
    const plan = planes.find((p) => String(p.id) === String(planId));
    setActivarForm((prev) => ({
      ...prev,
      plan_id: planId,
      monto: plan ? String(plan.precio || 0) : prev.monto
    }));
  };

  const handleActivarPlan = async (e) => {
    e.preventDefault();
    if (!activarModal) return;
    try {
      setSubmitting(true);
      await granjasService.activarPlan(activarModal.id, activarForm);
      setFeedback({
        type: 'success',
        text: `Suscripción actualizada y pago registrado para "${activarModal.nombre}".`
      });
      setActivarModal(null);
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo activar el plan.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleExtender = async (e) => {
    e.preventDefault();
    if (!extenderModal) return;
    try {
      setSubmitting(true);
      await granjasService.extenderSuscripcion(extenderModal.id, {
        dias: Number(extenderForm.dias),
        notas: extenderForm.notas
      });
      setFeedback({
        type: 'success',
        text: `Se extendieron +${extenderForm.dias} días a "${extenderModal.nombre}".`
      });
      setExtenderModal(null);
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo extender la suscripción.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditarGranja = async (e) => {
    e.preventDefault();
    if (!editGranja) return;
    try {
      setSubmitting(true);
      await granjasService.actualizarGranja(editGranja.id, editGranja);
      setFeedback({ type: 'success', text: `Datos de "${editGranja.nombre}" actualizados.` });
      setEditGranja(null);
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo actualizar la granja.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSuspender = async (g) => {
    if (!window.confirm(`¿Suspender la granja "${g.nombre}"? Pasará a modo solo lectura.`)) return;
    try {
      await granjasService.suspenderGranja(g.id, { notas: 'Suspendida desde panel Super Admin' });
      setFeedback({ type: 'success', text: `Granja "${g.nombre}" suspendida.` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo suspender la granja.' });
    }
  };

  const handleReanudar = async (g) => {
    try {
      await granjasService.reanudarGranja(g.id);
      setFeedback({ type: 'success', text: `Granja "${g.nombre}" reanudada.` });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo reanudar la granja.' });
    }
  };

  const handleGuardarPlan = async (e) => {
    e.preventDefault();
    if (!editPlan) return;
    try {
      setSubmitting(true);
      await granjasService.actualizarPlan(editPlan.id, editPlan);
      setFeedback({ type: 'success', text: `Plan "${editPlan.nombre}" actualizado.` });
      setEditPlan(null);
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'No se pudo actualizar el plan.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEjecutarRecordatorios = async () => {
    try {
      setSubmitting(true);
      const data = await granjasService.ejecutarRecordatorios();
      setFeedback({
        type: 'info',
        text: `Recordatorios ejecutados (${data?.hoy_bogota || ''}): ${data?.total_enviados || 0} enviado(s), ${data?.total_omitidos || 0} omitido(s), ${(data?.expiradas_marcadas || []).length} marcada(s) como vencida.`
      });
      await loadAll();
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Error al ejecutar recordatorios.' });
    } finally {
      setSubmitting(false);
    }
  };

  const renderBadge = (estado) => (
    <span className={`sa-badge sa-badge--${estado || 'suspendida'}`}>{estado || 'sin estado'}</span>
  );

  const renderVigencia = (g) => {
    if (g.sin_vencimiento) return 'Sin vencimiento';
    if (!g.fecha_fin) return '—';
    const d = g.dias_restantes;
    const label = d === null ? '' : d < 0 ? `Hace ${Math.abs(d)}d` : d === 0 ? 'Vence hoy' : `${d}d rest.`;
    return (
      <div>
        <div>{g.fecha_fin}</div>
        {label && (
          <small style={{ color: d < 0 ? '#dc2626' : d <= 7 ? '#d97706' : '#64748b', fontWeight: 600 }}>
            {label}
          </small>
        )}
      </div>
    );
  };

  return (
    <div className="superadmin-page">
      <div className="sa-header">
        <div>
          <h1>Granjas y Suscripciones</h1>
          <p>Panel multi-tenant del Super Administrador — control de demos, planes, cobros y avisos.</p>
        </div>
        <div className="sa-header-actions">
          <button
            type="button"
            className="sa-btn sa-btn--outline"
            onClick={handleEjecutarRecordatorios}
            disabled={submitting}
          >
            Enviar recordatorios ahora
          </button>
          <button
            type="button"
            className="sa-btn sa-btn--primary"
            onClick={() => {
              setCreatedCreds(null);
              setShowCreateModal(true);
            }}
          >
            + Nueva Granja (Demo 30d)
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`sa-alert sa-alert--${feedback.type}`}>
          <span>{feedback.text}</span>
          <button
            type="button"
            className="susc-banner__close"
            onClick={() => setFeedback(null)}
            aria-label="Cerrar mensaje"
          >
            ✕
          </button>
        </div>
      )}

      {resumen && (
        <div className="sa-kpi-grid">
          <div className="sa-kpi-card">
            <div className="sa-kpi-label">Total Granjas</div>
            <div className="sa-kpi-value">{resumen.total_granjas}</div>
            <div className="sa-kpi-sub">Hoy Bogotá: {resumen.hoy_bogota}</div>
          </div>
          <div className="sa-kpi-card">
            <div className="sa-kpi-label">Activas / Demo</div>
            <div className="sa-kpi-value">
              {(resumen.por_estado?.activa || 0)} / {(resumen.por_estado?.demo || 0)}
            </div>
            <div className="sa-kpi-sub">Por vencer ≤7d: {resumen.por_vencer_7_dias || 0}</div>
          </div>
          <div className="sa-kpi-card">
            <div className="sa-kpi-label">Vencidas / Susp.</div>
            <div className="sa-kpi-value">
              {(resumen.por_estado?.vencida || 0)} / {(resumen.por_estado?.suspendida || 0)}
            </div>
            <div className="sa-kpi-sub">En modo solo lectura</div>
          </div>
          <div className="sa-kpi-card">
            <div className="sa-kpi-label">Ingresos Mes</div>
            <div className="sa-kpi-value">{formatCurrency(resumen.ingresos_mes_actual)}</div>
            <div className="sa-kpi-sub">Total hist.: {formatCurrency(resumen.total_ingresos)}</div>
          </div>
        </div>
      )}

      <div className="sa-tabs">
        <button type="button" className={`sa-tab ${tab === 'granjas' ? 'active' : ''}`} onClick={() => setTab('granjas')}>
          Granjas ({granjas.length})
        </button>
        <button type="button" className={`sa-tab ${tab === 'planes' ? 'active' : ''}`} onClick={() => setTab('planes')}>
          Planes y Precios ({planes.length})
        </button>
        <button type="button" className={`sa-tab ${tab === 'pagos' ? 'active' : ''}`} onClick={() => setTab('pagos')}>
          Historial de Pagos ({pagos.length})
        </button>
      </div>

      {tab === 'granjas' && (
        <div className="sa-card">
          <div className="sa-toolbar">
            <div className="sa-filter-pills">
              {FILTROS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`sa-pill ${filtro === f.id ? 'active' : ''}`}
                  onClick={() => setFiltro(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              className="sa-search"
              placeholder="Buscar granja, ciudad, NIT o correo..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <p>Cargando granjas...</p>
          ) : granjas.length === 0 ? (
            <p>No hay granjas que coincidan con el filtro seleccionado.</p>
          ) : (
            <>
              <div className="sa-table-wrap sa-table-wrap--cards">
                <table className="sa-table">
                  <thead>
                    <tr>
                      <th>Granja</th>
                      <th>Contacto</th>
                      <th>Plan</th>
                      <th>Estado</th>
                      <th>Vigencia</th>
                      <th>Uso</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {granjas.map((g) => (
                      <tr key={g.id}>
                        <td>
                          <strong>#{g.id} {g.nombre}</strong>
                          <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                            {[g.ciudad, g.nit ? `NIT ${g.nit}` : null].filter(Boolean).join(' • ') || 'Sin ciudad'}
                          </div>
                        </td>
                        <td>
                          <div>{g.propietario_nombre || '—'}</div>
                          <small style={{ color: '#64748b' }}>{g.email_contacto || g.telefono || '—'}</small>
                        </td>
                        <td>{g.plan_nombre || '—'}</td>
                        <td>{renderBadge(g.estado_efectivo)}</td>
                        <td>{renderVigencia(g)}</td>
                        <td>
                          <div>{g.total_usuarios} usr.</div>
                          <small style={{ color: '#64748b' }}>{g.total_porcinos} porc.</small>
                        </td>
                        <td>
                          <div className="sa-actions-row">
                            <button type="button" className="sa-btn sa-btn--sm sa-btn--primary" onClick={() => openActivarModal(g)}>
                              Activar/Renovar
                            </button>
                            <button
                              type="button"
                              className="sa-btn sa-btn--sm sa-btn--amber"
                              onClick={() => {
                                setExtenderModal(g);
                                setExtenderForm({ dias: 15, notas: '' });
                              }}
                            >
                              +Días
                            </button>
                            <button type="button" className="sa-btn sa-btn--sm sa-btn--outline" onClick={() => setEditGranja({ ...g })}>
                              Editar
                            </button>
                            {g.id !== 1 && (
                              g.estado_efectivo === 'suspendida' ? (
                                <button type="button" className="sa-btn sa-btn--sm sa-btn--secondary" onClick={() => handleReanudar(g)}>
                                  Reanudar
                                </button>
                              ) : (
                                <button type="button" className="sa-btn sa-btn--sm sa-btn--danger" onClick={() => handleSuspender(g)}>
                                  Suspender
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="sa-mobile-list">
                {granjas.map((g) => (
                  <div key={g.id} className="sa-mobile-item">
                    <div className="sa-mobile-top">
                      <div>
                        <strong>#{g.id} {g.nombre}</strong>
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                          {g.plan_nombre || 'Sin plan'} • {g.total_usuarios} usr / {g.total_porcinos} porc
                        </div>
                      </div>
                      {renderBadge(g.estado_efectivo)}
                    </div>
                    <div style={{ fontSize: '0.82rem' }}>
                      <div><strong>Contacto:</strong> {g.email_contacto || g.telefono || '—'}</div>
                      <div><strong>Vigencia:</strong> {g.sin_vencimiento ? 'Sin vencimiento' : (g.fecha_fin || '—')}</div>
                    </div>
                    <div className="sa-actions-row">
                      <button type="button" className="sa-btn sa-btn--sm sa-btn--primary" onClick={() => openActivarModal(g)}>
                        Plan
                      </button>
                      <button
                        type="button"
                        className="sa-btn sa-btn--sm sa-btn--amber"
                        onClick={() => {
                          setExtenderModal(g);
                          setExtenderForm({ dias: 15, notas: '' });
                        }}
                      >
                        +Días
                      </button>
                      <button type="button" className="sa-btn sa-btn--sm sa-btn--outline" onClick={() => setEditGranja({ ...g })}>
                        Editar
                      </button>
                      {g.id !== 1 && (
                        g.estado_efectivo === 'suspendida' ? (
                          <button type="button" className="sa-btn sa-btn--sm sa-btn--secondary" onClick={() => handleReanudar(g)}>
                            Reanudar
                          </button>
                        ) : (
                          <button type="button" className="sa-btn sa-btn--sm sa-btn--danger" onClick={() => handleSuspender(g)}>
                            Suspender
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'planes' && (
        <div className="sa-card">
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Nombre</th>
                  <th>Duración</th>
                  <th>Precio</th>
                  <th>Estado</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {planes.map((p) => (
                  <tr key={p.id}>
                    <td><code>{p.codigo}</code></td>
                    <td><strong>{p.nombre}</strong></td>
                    <td>
                      {p.duracion_meses
                        ? `${p.duracion_meses} mes(es)`
                        : p.duracion_dias
                          ? `${p.duracion_dias} día(s)`
                          : 'Sin vencimiento'}
                    </td>
                    <td>{formatCurrency(p.precio)}</td>
                    <td>{p.activo ? 'Activo' : 'Inactivo'}</td>
                    <td>
                      <button type="button" className="sa-btn sa-btn--sm sa-btn--outline" onClick={() => setEditPlan({ ...p })}>
                        Editar precio/plan
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'pagos' && (
        <div className="sa-card">
          {pagos.length === 0 ? (
            <p>Aún no se han registrado pagos de suscripción.</p>
          ) : (
            <div className="sa-table-wrap">
              <table className="sa-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Granja</th>
                    <th>Plan</th>
                    <th>Monto</th>
                    <th>Método / Ref.</th>
                    <th>Periodo</th>
                  </tr>
                </thead>
                <tbody>
                  {pagos.map((pg) => (
                    <tr key={pg.id}>
                      <td>{pg.fecha_pago}</td>
                      <td><strong>#{pg.granja_id} {pg.granja_nombre}</strong></td>
                      <td>{pg.plan_nombre}</td>
                      <td><strong>{formatCurrency(pg.monto)}</strong></td>
                      <td>
                        {pg.metodo_pago}
                        {pg.referencia ? ` (${pg.referencia})` : ''}
                      </td>
                      <td>{pg.periodo_inicio} → {pg.periodo_fin || 'Sin vencimiento'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal: Crear Granja + Demo 30d */}
      {showCreateModal && (
        <div className="sa-modal-backdrop" role="dialog" aria-modal="true">
          <div className="sa-modal">
            <div className="sa-modal-header">
              <h3>Nueva Granja + Demo 30 días</h3>
              <button type="button" className="susc-banner__close" onClick={() => setShowCreateModal(false)}>✕</button>
            </div>

            {createdCreds ? (
              <div>
                <div className="sa-alert sa-alert--success">
                  <span>Granja y administrador creados correctamente. Guarda estas credenciales temporales:</span>
                </div>
                <div className="sa-creds-box">
                  <div><strong>Usuario:</strong> {createdCreds.usuario}</div>
                  <div><strong>Correo:</strong> {createdCreds.email}</div>
                  <div><strong>Contraseña temporal:</strong> <code>{createdCreds.password_temporal}</code></div>
                </div>
                <div className="sa-modal-footer">
                  <button type="button" className="sa-btn sa-btn--primary" onClick={() => setShowCreateModal(false)}>
                    Listo
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCrearGranja}>
                <div className="sa-form-grid">
                  <div className="sa-field sa-field--full">
                    <label>Nombre de la granja *</label>
                    <input
                      required
                      value={createForm.nombre}
                      onChange={(e) => setCreateForm({ ...createForm, nombre: e.target.value })}
                      placeholder="Ej. Porcícola La Esperanza"
                    />
                  </div>
                  <div className="sa-field">
                    <label>NIT / Documento</label>
                    <input
                      value={createForm.nit}
                      onChange={(e) => setCreateForm({ ...createForm, nit: e.target.value })}
                    />
                  </div>
                  <div className="sa-field">
                    <label>Ciudad</label>
                    <input
                      value={createForm.ciudad}
                      onChange={(e) => setCreateForm({ ...createForm, ciudad: e.target.value })}
                    />
                  </div>
                  <div className="sa-field">
                    <label>Propietario</label>
                    <input
                      value={createForm.propietario_nombre}
                      onChange={(e) => setCreateForm({ ...createForm, propietario_nombre: e.target.value })}
                    />
                  </div>
                  <div className="sa-field">
                    <label>Teléfono</label>
                    <input
                      value={createForm.telefono}
                      onChange={(e) => setCreateForm({ ...createForm, telefono: e.target.value })}
                    />
                  </div>
                  <div className="sa-field sa-field--full">
                    <label>Nombre del Administrador inicial</label>
                    <input
                      value={createForm.admin_nombre}
                      onChange={(e) => setCreateForm({ ...createForm, admin_nombre: e.target.value })}
                      placeholder="Nombre completo del administrador"
                    />
                  </div>
                  <div className="sa-field">
                    <label>Correo del Administrador *</label>
                    <input
                      type="email"
                      required
                      value={createForm.admin_email}
                      onChange={(e) => setCreateForm({ ...createForm, admin_email: e.target.value, email_contacto: e.target.value })}
                      placeholder="admin@granja.com"
                    />
                  </div>
                  <div className="sa-field">
                    <label>Usuario (opcional)</label>
                    <input
                      value={createForm.admin_usuario}
                      onChange={(e) => setCreateForm({ ...createForm, admin_usuario: e.target.value })}
                      placeholder="Auto desde el correo"
                    />
                  </div>
                  <div className="sa-field sa-field--full">
                    <label>Contraseña temporal (mín. 6 caracteres, opcional para autogenerar)</label>
                    <input
                      type="text"
                      value={createForm.admin_password}
                      onChange={(e) => setCreateForm({ ...createForm, admin_password: e.target.value })}
                      placeholder="Dejar vacío para generar automáticamente"
                    />
                  </div>
                </div>
                <div className="sa-modal-footer">
                  <button type="button" className="sa-btn sa-btn--outline" onClick={() => setShowCreateModal(false)}>
                    Cancelar
                  </button>
                  <button type="submit" className="sa-btn sa-btn--primary" disabled={submitting}>
                    {submitting ? 'Creando...' : 'Crear Granja con Demo'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal: Activar / Renovar Plan */}
      {activarModal && (
        <div className="sa-modal-backdrop" role="dialog" aria-modal="true">
          <div className="sa-modal">
            <div className="sa-modal-header">
              <h3>Activar / Renovar — {activarModal.nombre}</h3>
              <button type="button" className="susc-banner__close" onClick={() => setActivarModal(null)}>✕</button>
            </div>
            <form onSubmit={handleActivarPlan}>
              <div className="sa-form-grid">
                <div className="sa-field sa-field--full">
                  <label>Plan *</label>
                  <select
                    required
                    value={activarForm.plan_id}
                    onChange={(e) => handlePlanSelectChange(e.target.value)}
                  >
                    {planes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} — {formatCurrency(p.precio)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sa-field">
                  <label>Monto pagado (COP)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={activarForm.monto}
                    onChange={(e) => setActivarForm({ ...activarForm, monto: e.target.value })}
                  />
                </div>
                <div className="sa-field">
                  <label>Método de pago</label>
                  <select
                    value={activarForm.metodo_pago}
                    onChange={(e) => setActivarForm({ ...activarForm, metodo_pago: e.target.value })}
                  >
                    <option value="Transferencia">Transferencia</option>
                    <option value="Nequi / Daviplata">Nequi / Daviplata</option>
                    <option value="Efectivo">Efectivo</option>
                    <option value="Tarjeta">Tarjeta</option>
                    <option value="Cortesía / Interno">Cortesía / Interno</option>
                  </select>
                </div>
                <div className="sa-field sa-field--full">
                  <label>Referencia / Comprobante</label>
                  <input
                    value={activarForm.referencia}
                    onChange={(e) => setActivarForm({ ...activarForm, referencia: e.target.value })}
                    placeholder="Ej. TRF-90421"
                  />
                </div>
                <div className="sa-field sa-field--full">
                  <label>Notas</label>
                  <input
                    value={activarForm.notas}
                    onChange={(e) => setActivarForm({ ...activarForm, notas: e.target.value })}
                  />
                </div>
              </div>
              <div className="sa-modal-footer">
                <button type="button" className="sa-btn sa-btn--outline" onClick={() => setActivarModal(null)}>
                  Cancelar
                </button>
                <button type="submit" className="sa-btn sa-btn--primary" disabled={submitting}>
                  {submitting ? 'Guardando...' : 'Confirmar Activación'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Extender +N días */}
      {extenderModal && (
        <div className="sa-modal-backdrop" role="dialog" aria-modal="true">
          <div className="sa-modal">
            <div className="sa-modal-header">
              <h3>Extender vigencia — {extenderModal.nombre}</h3>
              <button type="button" className="susc-banner__close" onClick={() => setExtenderModal(null)}>✕</button>
            </div>
            <form onSubmit={handleExtender}>
              <div className="sa-actions-row" style={{ marginBottom: '0.75rem' }}>
                {[7, 15, 30].map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`sa-pill ${Number(extenderForm.dias) === d ? 'active' : ''}`}
                    onClick={() => setExtenderForm({ ...extenderForm, dias: d })}
                  >
                    +{d} días
                  </button>
                ))}
              </div>
              <div className="sa-form-grid">
                <div className="sa-field">
                  <label>Días a sumar *</label>
                  <input
                    type="number"
                    min="1"
                    max="3650"
                    required
                    value={extenderForm.dias}
                    onChange={(e) => setExtenderForm({ ...extenderForm, dias: e.target.value })}
                  />
                </div>
                <div className="sa-field">
                  <label>Motivo / Notas</label>
                  <input
                    value={extenderForm.notas}
                    onChange={(e) => setExtenderForm({ ...extenderForm, notas: e.target.value })}
                    placeholder="Ej. Extensión por soporte"
                  />
                </div>
              </div>
              <div className="sa-modal-footer">
                <button type="button" className="sa-btn sa-btn--outline" onClick={() => setExtenderModal(null)}>
                  Cancelar
                </button>
                <button type="submit" className="sa-btn sa-btn--amber" disabled={submitting}>
                  {submitting ? 'Aplicando...' : 'Aplicar Extensión'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Editar Granja */}
      {editGranja && (
        <div className="sa-modal-backdrop" role="dialog" aria-modal="true">
          <div className="sa-modal">
            <div className="sa-modal-header">
              <h3>Editar Granja #{editGranja.id}</h3>
              <button type="button" className="susc-banner__close" onClick={() => setEditGranja(null)}>✕</button>
            </div>
            <form onSubmit={handleEditarGranja}>
              <div className="sa-form-grid">
                <div className="sa-field sa-field--full">
                  <label>Nombre *</label>
                  <input
                    required
                    value={editGranja.nombre || ''}
                    onChange={(e) => setEditGranja({ ...editGranja, nombre: e.target.value })}
                  />
                </div>
                <div className="sa-field">
                  <label>NIT</label>
                  <input
                    value={editGranja.nit || ''}
                    onChange={(e) => setEditGranja({ ...editGranja, nit: e.target.value })}
                  />
                </div>
                <div className="sa-field">
                  <label>Ciudad</label>
                  <input
                    value={editGranja.ciudad || ''}
                    onChange={(e) => setEditGranja({ ...editGranja, ciudad: e.target.value })}
                  />
                </div>
                <div className="sa-field">
                  <label>Propietario</label>
                  <input
                    value={editGranja.propietario_nombre || ''}
                    onChange={(e) => setEditGranja({ ...editGranja, propietario_nombre: e.target.value })}
                  />
                </div>
                <div className="sa-field">
                  <label>Teléfono</label>
                  <input
                    value={editGranja.telefono || ''}
                    onChange={(e) => setEditGranja({ ...editGranja, telefono: e.target.value })}
                  />
                </div>
                <div className="sa-field sa-field--full">
                  <label>Correo de contacto</label>
                  <input
                    type="email"
                    value={editGranja.email_contacto || ''}
                    onChange={(e) => setEditGranja({ ...editGranja, email_contacto: e.target.value })}
                  />
                </div>
              </div>
              <div className="sa-modal-footer">
                <button type="button" className="sa-btn sa-btn--outline" onClick={() => setEditGranja(null)}>
                  Cancelar
                </button>
                <button type="submit" className="sa-btn sa-btn--primary" disabled={submitting}>
                  Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Editar Plan */}
      {editPlan && (
        <div className="sa-modal-backdrop" role="dialog" aria-modal="true">
          <div className="sa-modal">
            <div className="sa-modal-header">
              <h3>Editar Plan ({editPlan.codigo})</h3>
              <button type="button" className="susc-banner__close" onClick={() => setEditPlan(null)}>✕</button>
            </div>
            <form onSubmit={handleGuardarPlan}>
              <div className="sa-form-grid">
                <div className="sa-field sa-field--full">
                  <label>Nombre del Plan *</label>
                  <input
                    required
                    value={editPlan.nombre || ''}
                    onChange={(e) => setEditPlan({ ...editPlan, nombre: e.target.value })}
                  />
                </div>
                <div className="sa-field">
                  <label>Precio (COP)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editPlan.precio ?? 0}
                    onChange={(e) => setEditPlan({ ...editPlan, precio: e.target.value })}
                  />
                </div>
                <div className="sa-field">
                  <label>Duración (meses)</label>
                  <input
                    type="number"
                    min="0"
                    value={editPlan.duracion_meses ?? ''}
                    onChange={(e) => setEditPlan({ ...editPlan, duracion_meses: e.target.value })}
                    placeholder="Vacío si usa días"
                  />
                </div>
                <div className="sa-field">
                  <label>Duración (días)</label>
                  <input
                    type="number"
                    min="0"
                    value={editPlan.duracion_dias ?? ''}
                    onChange={(e) => setEditPlan({ ...editPlan, duracion_dias: e.target.value })}
                    placeholder="Vacío si usa meses"
                  />
                </div>
              </div>
              <div className="sa-modal-footer">
                <button type="button" className="sa-btn sa-btn--outline" onClick={() => setEditPlan(null)}>
                  Cancelar
                </button>
                <button type="submit" className="sa-btn sa-btn--primary" disabled={submitting}>
                  Guardar Plan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default SuperAdminPage;
