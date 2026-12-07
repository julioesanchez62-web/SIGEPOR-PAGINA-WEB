import React, { useState, useEffect } from 'react';
import { ciclosService } from '../api/produccion.service';
import { porcinosService } from '../api/porcinos.service';
import { useAuth, ROLES } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { Alert } from '../components/Alert';
import './produccion.css';

const getPorcinoId = (p) => p?.id_porcino ?? p?.id ?? '';

function addDays(dateStr, days) {
  if (!dateStr) return '';
  const dt = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return '';
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

const ESTADO_BADGE = {
  Gestante: 'cyan',
  Lactancia: 'emerald',
  Destetada: 'violet',
  Fallida: 'red',
  Cerrado: 'muted'
};

export const CiclosPage = () => {
  const { hasRole } = useAuth();
  const [ciclos, setCiclos] = useState([]);
  const [alertas, setAlertas] = useState([]);
  const [hembras, setHembras] = useState([]);
  const [machos, setMachos] = useState([]);
  const [filtroEstado, setFiltroEstado] = useState('');
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState(null);

  const [isCreateModal, setIsCreateModal] = useState(false);
  const [isUpdateModal, setIsUpdateModal] = useState(false);
  const [editingCiclo, setEditingCiclo] = useState(null);

  const hoy = new Date().toISOString().slice(0, 10);
  const [createForm, setCreateForm] = useState({
    porcino_id: '',
    verraco_id: '',
    tipo_servicio: 'Inseminación Artificial',
    fecha_servicio: hoy,
    observaciones: ''
  });

  const [updateForm, setUpdateForm] = useState({
    estado: 'Lactancia',
    fecha_parto_real: '',
    fecha_destete: '',
    nacidos_vivos: 0,
    nacidos_muertos: 0,
    destetados: 0,
    observaciones: ''
  });

  const canManage = hasRole([ROLES.ADMIN, ROLES.VETERINARIO, ROLES.EMPLEADO]);
  const canDelete = hasRole([ROLES.ADMIN, ROLES.VETERINARIO]);

  const loadData = async (estadoFiltro = filtroEstado) => {
    try {
      setLoading(true);
      const [ciclosRes, alertasRes, porcinosRes] = await Promise.allSettled([
        ciclosService.getAll(estadoFiltro || null),
        ciclosService.getAlertas(15),
        porcinosService.getAll()
      ]);

      if (porcinosRes.status === 'fulfilled') {
        const allPorcinos = Array.isArray(porcinosRes.value) ? porcinosRes.value : porcinosRes.value?.data || [];
        const fList = allPorcinos.filter((p) => String(p.genero || '').trim().toLowerCase() === 'hembra');
        const mList = allPorcinos.filter((p) => String(p.genero || '').trim().toLowerCase() === 'macho');
        setHembras(fList);
        setMachos(mList);

        if (!createForm.porcino_id && fList.length > 0) {
          setCreateForm((prev) => ({ ...prev, porcino_id: String(getPorcinoId(fList[0])) }));
        }
      }

      if (alertasRes.status === 'fulfilled') {
        setAlertas(Array.isArray(alertasRes.value) ? alertasRes.value : alertasRes.value?.data || []);
      } else {
        setAlertas([]);
      }

      if (ciclosRes.status === 'fulfilled') {
        setCiclos(Array.isArray(ciclosRes.value) ? ciclosRes.value : ciclosRes.value?.data || []);
      } else {
        setCiclos([]);
        setAlert({ type: 'danger', message: ciclosRes.reason?.message || 'Error al cargar ciclos reproductivos' });
      }
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al cargar ciclos reproductivos' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData('');
  }, []);

  const handleFilterEstado = (val) => {
    setFiltroEstado(val);
    loadData(val);
  };

  const handleOpenCreateModal = () => {
    const firstH = hembras[0];
    setCreateForm({
      porcino_id: firstH ? String(getPorcinoId(firstH)) : '',
      verraco_id: '',
      tipo_servicio: 'Inseminación Artificial',
      fecha_servicio: new Date().toISOString().slice(0, 10),
      observaciones: ''
    });
    setIsCreateModal(true);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    try {
      await ciclosService.create({
        porcino_id: Number(createForm.porcino_id),
        verraco_id: createForm.verraco_id ? Number(createForm.verraco_id) : null,
        tipo_servicio: createForm.tipo_servicio,
        fecha_servicio: createForm.fecha_servicio,
        observaciones: createForm.observaciones
      });
      setAlert({
        type: 'success',
        message: 'Ciclo reproductivo registrado (+114 días al parto) y reflejado en eventos reproductivos.'
      });
      setIsCreateModal(false);
      await loadData(filtroEstado);
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al registrar ciclo reproductivo' });
    }
  };

  const handleOpenUpdateModal = (ciclo) => {
    setEditingCiclo(ciclo);
    setUpdateForm({
      estado: ciclo.estado === 'Gestante' ? 'Lactancia' : ciclo.estado,
      fecha_parto_real: ciclo.fecha_parto || ciclo.fecha_parto_real || (ciclo.estado === 'Gestante' ? hoy : ''),
      fecha_destete: ciclo.fecha_destete || '',
      nacidos_vivos: ciclo.nacidos_vivos || 0,
      nacidos_muertos: ciclo.nacidos_muertos || 0,
      destetados: ciclo.destetados || 0,
      observaciones: ciclo.notas || ciclo.observaciones || ''
    });
    setIsUpdateModal(true);
  };

  const handleUpdateSubmit = async (e) => {
    e.preventDefault();
    if (!editingCiclo) return;
    try {
      await ciclosService.update(editingCiclo.id, {
        ...updateForm,
        nacidos_vivos: Number(updateForm.nacidos_vivos || 0),
        nacidos_muertos: Number(updateForm.nacidos_muertos || 0),
        destetados: Number(updateForm.destetados || 0)
      });
      setAlert({ type: 'success', message: 'Etapa del ciclo reproductivo actualizada correctamente.' });
      setIsUpdateModal(false);
      await loadData(filtroEstado);
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al actualizar ciclo' });
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('¿Confirma eliminar este ciclo reproductivo?')) return;
    try {
      await ciclosService.delete(id);
      setAlert({ type: 'success', message: 'Ciclo reproductivo eliminado.' });
      await loadData(filtroEstado);
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al eliminar ciclo' });
    }
  };

  const gestantes = ciclos.filter((c) => c.estado === 'Gestante').length;
  const conParto = ciclos.filter((c) => Number(c.nacidos_vivos || 0) > 0);
  const promedioNacidos = conParto.length > 0
    ? (conParto.reduce((acc, c) => acc + Number(c.nacidos_vivos || 0), 0) / conParto.length).toFixed(1)
    : '0.0';
  const totalDestetados = ciclos.reduce((acc, c) => acc + Number(c.destetados || 0), 0);

  return (
    <div>
      <div className="prod-header">
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Ciclo Reproductivo y Alertas de Parto</h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            Seguimiento de gestación (+114 días), alertas de partos próximos, nacimientos y destetes sincronizados
          </p>
        </div>

        <div className="prod-actions">
          <select
            className="form-control"
            style={{ width: '185px' }}
            value={filtroEstado}
            onChange={(e) => handleFilterEstado(e.target.value)}
          >
            <option value="">Todos los estados</option>
            <option value="Gestante">Gestante</option>
            <option value="Lactancia">Lactancia</option>
            <option value="Destetada">Destetada</option>
            <option value="Fallida">Fallida</option>
            <option value="Cerrado">Cerrado</option>
          </select>

          {canManage && (
            <button className="btn btn-primary" onClick={handleOpenCreateModal}>
              🧬 Nuevo Ciclo / Servicio
            </button>
          )}
        </div>
      </div>

      <Alert type={alert?.type} message={alert?.message} onClose={() => setAlert(null)} />

      {/* Alertas de Partos Próximos */}
      {alertas.length > 0 && (
        <div className="prod-card" style={{ borderColor: 'rgba(245, 158, 11, 0.35)' }}>
          <div className="prod-card-title">
            <span>🔔 Alertas de Partos Próximos y Vencidos (Ventana 15 días)</span>
            <span className="prod-badge amber">{alertas.length} alerta{alertas.length === 1 ? '' : 's'}</span>
          </div>
          <div className="prod-alert-grid" style={{ marginBottom: 0 }}>
            {alertas.map((a) => {
              const cls = a.nivel_alerta === 'Vencido'
                ? 'vencido'
                : a.nivel_alerta === 'Inminente'
                  ? 'inminente'
                  : 'proximo';
              return (
                <div key={a.id} className={`prod-alert-card ${cls}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>🐷 {a.madre_codigo} ({a.madre_raza})</strong>
                    <span className={`prod-badge ${cls === 'vencido' || cls === 'inminente' ? 'red' : 'amber'}`}>
                      {a.nivel_alerta}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.83rem', color: 'var(--text-muted)' }}>
                    Parto probable: <strong style={{ color: '#f8fafc' }}>{a.fecha_probable_parto}</strong> (
                    {Number(a.dias_restantes) < 0
                      ? `${Math.abs(Number(a.dias_restantes))} días de atraso`
                      : Number(a.dias_restantes) === 0
                        ? 'Hoy'
                        : `en ${a.dias_restantes} días`}
                    )
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                    Corral: {a.corral_nombre || 'Sin asignar'} · Días gestación: {a.dias_gestacion}/114
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(6,182,212,0.16)', color: '#22d3ee' }}>
            🤰
          </div>
          <div>
            <div className="stat-value">{gestantes}</div>
            <div className="stat-label">Cerdas Gestantes</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(245,158,11,0.16)', color: '#fbbf24' }}>
            🔔
          </div>
          <div>
            <div className="stat-value">{alertas.length}</div>
            <div className="stat-label">Alertas Parto (&le; 15 días)</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(16,185,129,0.16)', color: '#34d399' }}>
            🐖
          </div>
          <div>
            <div className="stat-value">{promedioNacidos}</div>
            <div className="stat-label">Promedio Nacidos Vivos</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(139,92,246,0.16)', color: '#c4b5fd' }}>
            🍼
          </div>
          <div>
            <div className="stat-value">{totalDestetados}</div>
            <div className="stat-label">Total Lechones Destetados</div>
          </div>
        </div>
      </div>

      {/* Tabla de Ciclos */}
      <div className="table-card">
        <div className="table-header">
          <h3 className="table-title">Historial de Ciclos Reproductivos</h3>
          <button className="btn btn-secondary btn-sm" onClick={() => loadData(filtroEstado)}>
            🔄 Recargar
          </button>
        </div>

        <div className="table-wrapper">
          {loading ? (
            <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Cargando ciclos reproductivos...
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Madre</th>
                  <th>Verraco / Servicio</th>
                  <th>Fecha Servicio</th>
                  <th>Parto Probable (+114d)</th>
                  <th>Progreso Gestación</th>
                  <th>Nacidos (V/M) / Dest.</th>
                  <th>Estado</th>
                  <th style={{ textAlign: 'right' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {ciclos.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '2rem' }}>
                      No hay ciclos reproductivos registrados.
                    </td>
                  </tr>
                ) : (
                  ciclos.map((c) => {
                    const diasGest = Math.max(0, Number(c.dias_gestacion || 0));
                    const pct = Math.min(100, Math.round((diasGest / 114) * 100));
                    const progressCls = c.estado === 'Gestante' && Number(c.dias_para_parto) <= 3
                      ? 'danger'
                      : c.estado === 'Gestante' && Number(c.dias_para_parto) <= 15
                        ? 'warn'
                        : '';

                    return (
                      <tr key={c.id}>
                        <td>
                          <strong>{c.madre_codigo}</strong>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            {c.madre_raza} {c.corral_nombre ? `· ${c.corral_nombre}` : ''}
                          </div>
                        </td>
                        <td>
                          <div>{c.tipo_servicio}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            Verraco: {c.verraco_codigo || 'No especificado'}
                          </div>
                        </td>
                        <td>{c.fecha_servicio}</td>
                        <td>
                          <strong>{c.fecha_probable_parto}</strong>
                          {(c.fecha_parto || c.fecha_parto_real) && (
                            <div style={{ fontSize: '0.76rem', color: '#34d399' }}>
                              Real: {c.fecha_parto || c.fecha_parto_real}
                            </div>
                          )}
                        </td>
                        <td>
                          {c.estado === 'Gestante' ? (
                            <div className="prod-progress-wrap">
                              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                                {diasGest} / 114 días ({pct}%)
                              </div>
                              <div className="prod-progress-bar">
                                <div className={`prod-progress-fill ${progressCls}`} style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                              {c.fecha_destete ? `Destete: ${c.fecha_destete}` : 'Finalizado'}
                            </span>
                          )}
                        </td>
                        <td>
                          <span>{c.nacidos_vivos} V / {c.nacidos_muertos} M</span>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            Destetados: {c.destetados}
                          </div>
                        </td>
                        <td>
                          <span className={`prod-badge ${ESTADO_BADGE[c.estado] || 'muted'}`}>
                            {c.estado}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {canManage && (
                            <button
                              className="btn btn-secondary btn-sm"
                              style={{ marginRight: '0.4rem' }}
                              onClick={() => handleOpenUpdateModal(c)}
                            >
                              ✏️ Parto / Etapa
                            </button>
                          )}
                          {canDelete && (
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDelete(c.id)}
                            >
                              🗑️
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal Nuevo Ciclo */}
      <Modal
        isOpen={isCreateModal}
        onClose={() => setIsCreateModal(false)}
        title="Registrar Nuevo Ciclo Reproductivo"
      >
        <form onSubmit={handleCreateSubmit}>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Cerda (Madre)</label>
              <select
                className="form-control"
                required
                value={createForm.porcino_id}
                onChange={(e) => setCreateForm({ ...createForm, porcino_id: e.target.value })}
              >
                <option value="">
                  {hembras.length === 0 ? 'No hay cerdas (Hembra) registradas...' : 'Seleccione cerda (Hembra)...'}
                </option>
                {hembras.map((p) => {
                  const pid = getPorcinoId(p);
                  return (
                    <option key={pid} value={pid}>
                      {p.identificacion} · {p.raza} ({p.genero})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Verraco (Opcional)</label>
              <select
                className="form-control"
                value={createForm.verraco_id}
                onChange={(e) => setCreateForm({ ...createForm, verraco_id: e.target.value })}
              >
                <option value="">No especificado / Semen externo</option>
                {machos.map((m) => {
                  const mid = getPorcinoId(m);
                  return (
                    <option key={mid} value={mid}>
                      {m.identificacion} · {m.raza}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Tipo de Servicio</label>
              <select
                className="form-control"
                value={createForm.tipo_servicio}
                onChange={(e) => setCreateForm({ ...createForm, tipo_servicio: e.target.value })}
              >
                <option value="Inseminación Artificial">Inseminación Artificial</option>
                <option value="Monta Natural">Monta Natural</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Fecha de Servicio</label>
              <input
                type="date"
                className="form-control"
                required
                value={createForm.fecha_servicio}
                onChange={(e) => setCreateForm({ ...createForm, fecha_servicio: e.target.value })}
              />
            </div>
          </div>

          <div className="prod-info-box">
            📅 Fecha probable de parto calculada (+114 días):{' '}
            <strong>{addDays(createForm.fecha_servicio, 114) || '—'}</strong> (se sincronizará automáticamente con Eventos Reproductivos).
          </div>

          <div className="form-group">
            <label className="form-label">Observaciones</label>
            <textarea
              className="form-control"
              placeholder="Ej: Dosis genética Duroc, celo confirmado"
              value={createForm.observaciones}
              onChange={(e) => setCreateForm({ ...createForm, observaciones: e.target.value })}
            />
          </div>

          <div className="modal-footer" style={{ padding: '1rem 0 0' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsCreateModal(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              💾 Guardar Ciclo
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Actualizar Etapa / Parto / Destete */}
      <Modal
        isOpen={isUpdateModal}
        onClose={() => setIsUpdateModal(false)}
        title={`Actualizar Ciclo — ${editingCiclo?.madre_codigo || ''}`}
      >
        <form onSubmit={handleUpdateSubmit}>
          <div className="form-group">
            <label className="form-label">Estado del Ciclo</label>
            <select
              className="form-control"
              value={updateForm.estado}
              onChange={(e) => setUpdateForm({ ...updateForm, estado: e.target.value })}
            >
              <option value="Gestante">Gestante</option>
              <option value="Lactancia">Lactancia (Parto registrado)</option>
              <option value="Destetada">Destetada</option>
              <option value="Fallida">Fallida (Repetición de celo / Pérdida)</option>
              <option value="Cerrado">Cerrado</option>
            </select>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Fecha Real de Parto</label>
              <input
                type="date"
                className="form-control"
                value={updateForm.fecha_parto_real}
                onChange={(e) => setUpdateForm({ ...updateForm, fecha_parto_real: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Fecha de Destete</label>
              <input
                type="date"
                className="form-control"
                value={updateForm.fecha_destete}
                onChange={(e) => setUpdateForm({ ...updateForm, fecha_destete: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Lechones Nacidos Vivos</label>
              <input
                type="number"
                min="0"
                className="form-control"
                value={updateForm.nacidos_vivos}
                onChange={(e) => setUpdateForm({ ...updateForm, nacidos_vivos: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Nacidos Muertos</label>
              <input
                type="number"
                min="0"
                className="form-control"
                value={updateForm.nacidos_muertos}
                onChange={(e) => setUpdateForm({ ...updateForm, nacidos_muertos: e.target.value })}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Lechones Destetados</label>
            <input
              type="number"
              min="0"
              className="form-control"
              value={updateForm.destetados}
              onChange={(e) => setUpdateForm({ ...updateForm, destetados: e.target.value })}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Observaciones</label>
            <textarea
              className="form-control"
              value={updateForm.observaciones}
              onChange={(e) => setUpdateForm({ ...updateForm, observaciones: e.target.value })}
            />
          </div>

          <div className="modal-footer" style={{ padding: '1rem 0 0' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsUpdateModal(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              💾 Guardar Etapa
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
