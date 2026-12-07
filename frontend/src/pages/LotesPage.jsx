import React, { useState, useEffect } from 'react';
import { lotesService } from '../api/produccion.service';
import { porcinosService } from '../api/porcinos.service';
import { inventarioService } from '../api/inventario.service';
import { useAuth, ROLES } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { Alert } from '../components/Alert';
import './produccion.css';

const getPorcinoId = (p) => p?.id ?? p?.id_porcino ?? '';
const getCorralId = (c) => c?.id ?? c?.id_corral ?? '';

const ETAPAS = ['Lactancia', 'Precebo', 'Levante', 'Ceba', 'Reproducción'];

export const LotesPage = () => {
  const { hasRole } = useAuth();
  const [lotes, setLotes] = useState([]);
  const [selectedLote, setSelectedLote] = useState(null);
  const [porcinos, setPorcinos] = useState([]);
  const [corrales, setCorrales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState(null);
  const [modalError, setModalError] = useState(null);

  const [isLoteModal, setIsLoteModal] = useState(false);
  const [editingLoteId, setEditingLoteId] = useState(null);
  const [isAssignModal, setIsAssignModal] = useState(false);

  const [loteForm, setLoteForm] = useState({
    codigo: '',
    nombre: '',
    etapa: 'Levante',
    corral_id: '',
    fecha_inicio: new Date().toISOString().slice(0, 10),
    estado: 'Activo',
    observaciones: ''
  });

  const [assignForm, setAssignForm] = useState({
    porcino_id: '',
    fecha_ingreso: new Date().toISOString().slice(0, 10),
    peso_ingreso: ''
  });

  const canManage = hasRole([ROLES.ADMIN, ROLES.VETERINARIO, ROLES.EMPLEADO]);
  const canDelete = hasRole([ROLES.ADMIN, ROLES.VETERINARIO]);

  const loadData = async (keepLoteId = selectedLote?.id) => {
    try {
      setLoading(true);
      const [lotesRes, porcinosRes, corralesRes] = await Promise.allSettled([
        lotesService.getAll(),
        porcinosService.getAll(),
        inventarioService.getCorrales()
      ]);

      if (porcinosRes.status === 'fulfilled') {
        setPorcinos(Array.isArray(porcinosRes.value) ? porcinosRes.value : porcinosRes.value?.data || []);
      }
      if (corralesRes.status === 'fulfilled') {
        setCorrales(Array.isArray(corralesRes.value) ? corralesRes.value : corralesRes.value?.data || []);
      }

      if (lotesRes.status === 'fulfilled') {
        const lotesList = Array.isArray(lotesRes.value) ? lotesRes.value : lotesRes.value?.data || [];
        setLotes(lotesList);
        if (keepLoteId) {
          const detailRes = await lotesService.getById(keepLoteId).catch(() => null);
          setSelectedLote(detailRes?.data || detailRes || null);
        }
      } else {
        setLotes([]);
        if (!lotesRes.reason?.originalError) {
          setAlert({ type: 'danger', message: lotesRes.reason?.message || 'Error al cargar lotes' });
        }
      }
    } catch (err) {
      if (!err?.originalError) {
        setAlert({ type: 'danger', message: err.message || 'Error al cargar lotes' });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSelectLote = async (loteId) => {
    try {
      setAlert(null);
      const res = await lotesService.getById(loteId);
      setSelectedLote(res?.data || res);
    } catch (err) {
      if (!err?.originalError) {
        setAlert({ type: 'danger', message: err.message || 'Error cargando detalle del lote' });
      }
    }
  };

  const handleCloseLoteModal = () => {
    setModalError(null);
    setAlert(null);
    setIsLoteModal(false);
  };

  const handleCloseAssignModal = () => {
    setModalError(null);
    setAlert(null);
    setIsAssignModal(false);
  };

  const handleOpenLoteModal = (lote = null) => {
    setModalError(null);
    setAlert(null);
    if (lote) {
      setEditingLoteId(lote.id);
      setLoteForm({
        codigo: lote.codigo || lote.codigo_lote || '',
        nombre: lote.nombre || '',
        etapa: lote.etapa || 'Levante',
        corral_id: lote.corral_id || lote.id_corral || '',
        fecha_inicio: lote.fecha_inicio || new Date().toISOString().slice(0, 10),
        estado: lote.estado || 'Activo',
        observaciones: lote.notas || lote.observaciones || ''
      });
    } else {
      setEditingLoteId(null);
      setLoteForm({
        codigo: '',
        nombre: '',
        etapa: 'Levante',
        corral_id: corrales[0] ? String(getCorralId(corrales[0])) : '',
        fecha_inicio: new Date().toISOString().slice(0, 10),
        estado: 'Activo',
        observaciones: ''
      });
    }
    setIsLoteModal(true);
  };

  const handleSubmitLote = async (e) => {
    e.preventDefault();
    setModalError(null);
    try {
      const payload = {
        ...loteForm,
        codigo_lote: loteForm.codigo,
        corral_id: loteForm.corral_id ? Number(loteForm.corral_id) : null
      };
      if (editingLoteId) {
        await lotesService.update(editingLoteId, payload);
        setAlert({ type: 'success', message: 'Lote actualizado exitosamente.' });
      } else {
        await lotesService.create(payload);
        setAlert({ type: 'success', message: 'Lote creado exitosamente.' });
      }
      setModalError(null);
      setIsLoteModal(false);
      await loadData(editingLoteId || selectedLote?.id);
    } catch (err) {
      setModalError(err.message || 'Error al guardar lote');
    }
  };

  const handleOpenAssignModal = () => {
    setModalError(null);
    setAlert(null);
    const firstP = porcinos[0];
    setAssignForm({
      porcino_id: firstP ? String(getPorcinoId(firstP)) : '',
      fecha_ingreso: new Date().toISOString().slice(0, 10),
      peso_ingreso: firstP?.peso || ''
    });
    setIsAssignModal(true);
  };

  const handleAssignPorcino = async (e) => {
    e.preventDefault();
    if (!selectedLote) return;
    setModalError(null);
    try {
      const res = await lotesService.assignPorcino(selectedLote.id, {
        porcino_id: Number(assignForm.porcino_id),
        fecha_ingreso: assignForm.fecha_ingreso,
        peso_ingreso: assignForm.peso_ingreso ? Number(assignForm.peso_ingreso) : undefined
      });
      setAlert({ type: 'success', message: res.message || 'Porcino asignado al lote correctamente.' });
      setModalError(null);
      setIsAssignModal(false);
      await loadData(selectedLote.id);
    } catch (err) {
      setModalError(err.message || 'Error al asignar porcino al lote');
    }
  };

  const handleRemovePorcino = async (porcinoId, identificacion) => {
    if (!selectedLote) return;
    if (!window.confirm(`¿Retirar a ${identificacion} del lote activo ${selectedLote.codigo}?`)) return;
    try {
      await lotesService.removePorcino(selectedLote.id, porcinoId);
      setAlert({ type: 'success', message: `${identificacion} retirado del lote activo.` });
      await loadData(selectedLote.id);
    } catch (err) {
      if (!err?.originalError) {
        setAlert({ type: 'danger', message: err.message || 'Error al retirar porcino' });
      }
    }
  };

  const handleDeleteLote = async (id, codigo) => {
    if (!window.confirm(`¿Confirma eliminar el lote ${codigo}?`)) return;
    try {
      await lotesService.delete(id);
      if (selectedLote?.id === id) setSelectedLote(null);
      setAlert({ type: 'success', message: `Lote ${codigo} eliminado correctamente.` });
      await loadData(null);
    } catch (err) {
      if (!err?.originalError) {
        setAlert({ type: 'danger', message: err.message || 'Error al eliminar lote' });
      }
    }
  };

  const lotesActivos = lotes.filter((l) => l.estado === 'Activo').length;
  const totalAnimalesEnLotes = lotes.reduce((acc, l) => acc + Number(l.total_porcinos_activos || 0), 0);
  const lotesConIca = lotes.filter((l) => l.ica !== null && l.ica !== undefined);
  const icaPromedio = lotesConIca.length > 0
    ? (lotesConIca.reduce((acc, l) => acc + Number(l.ica), 0) / lotesConIca.length).toFixed(2)
    : '—';
  const lotesConCosto = lotes.filter((l) => l.costo_por_kg_ganado !== null && l.costo_por_kg_ganado !== undefined);
  const costoPromedioKg = lotesConCosto.length > 0
    ? `$${(lotesConCosto.reduce((acc, l) => acc + Number(l.costo_por_kg_ganado), 0) / lotesConCosto.length).toLocaleString(undefined, { maximumFractionDigits: 0 })}`
    : '—';

  return (
    <div>
      <div className="prod-header">
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Gestión de Lotes y Rendimiento (ICA / GDP)</h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            Agrupación por etapas, traslado único entre lotes activos, conversión alimenticia (ICA) y costo por kg ganado
          </p>
        </div>

        <div className="prod-actions">
          <button className="btn btn-secondary" onClick={() => loadData()}>
            🔄 Recargar
          </button>
          {canManage && (
            <button className="btn btn-primary" onClick={() => handleOpenLoteModal()}>
              ➕ Crear Nuevo Lote
            </button>
          )}
        </div>
      </div>

      <Alert type={alert?.type} message={alert?.message} onClose={() => setAlert(null)} />

      {/* KPIs */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(16,185,129,0.16)', color: '#34d399' }}>
            🏷️
          </div>
          <div>
            <div className="stat-value">{lotesActivos}</div>
            <div className="stat-label">Lotes Activos</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(6,182,212,0.16)', color: '#22d3ee' }}>
            🐷
          </div>
          <div>
            <div className="stat-value">{totalAnimalesEnLotes}</div>
            <div className="stat-label">Porcinos Asignados</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(245,158,11,0.16)', color: '#fbbf24' }}>
            🌾
          </div>
          <div>
            <div className="stat-value">{icaPromedio}</div>
            <div className="stat-label">ICA Promedio (kg alim/kg peso)</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(139,92,246,0.16)', color: '#c4b5fd' }}>
            💲
          </div>
          <div>
            <div className="stat-value">{costoPromedioKg}</div>
            <div className="stat-label">Costo Promedio / kg Ganado</div>
          </div>
        </div>
      </div>

      {/* Tabla principal de lotes */}
      <div className="table-card" style={{ marginBottom: '1.5rem' }}>
        <div className="table-header">
          <h3 className="table-title">Lotes Productivos</h3>
        </div>
        <div className="table-wrapper">
          {loading ? (
            <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Cargando lotes...
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Código / Nombre</th>
                  <th>Etapa</th>
                  <th>Corral</th>
                  <th>Activos</th>
                  <th>Alimento</th>
                  <th>Ganancia</th>
                  <th>GDP</th>
                  <th>ICA</th>
                  <th>Costo / kg</th>
                  <th>Estado</th>
                  <th style={{ textAlign: 'right' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {lotes.length === 0 ? (
                  <tr>
                    <td colSpan="11" style={{ textAlign: 'center', padding: '2rem' }}>
                      No hay lotes registrados. Crea el primer lote para iniciar seguimiento.
                    </td>
                  </tr>
                ) : (
                  lotes.map((l) => (
                    <tr key={l.id}>
                      <td>
                        <strong>{l.codigo}</strong>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{l.nombre}</div>
                      </td>
                      <td>
                        <span className="prod-badge cyan">{l.etapa}</span>
                      </td>
                      <td>{l.corral_nombre || 'Sin corral'}</td>
                      <td style={{ fontWeight: 700 }}>{l.total_porcinos_activos}</td>
                      <td>{Number(l.alimento_consumido_kg || 0).toFixed(1)} kg</td>
                      <td>{Number(l.ganancia_total_kg || 0).toFixed(1)} kg</td>
                      <td>{Number(l.gdp_gramos_dia || 0).toFixed(1)} g/d</td>
                      <td>
                        {l.ica !== null && l.ica !== undefined ? (
                          <span className={`prod-badge ${Number(l.ica) <= 2.8 ? 'emerald' : Number(l.ica) <= 3.5 ? 'amber' : 'red'}`}>
                            {Number(l.ica).toFixed(2)}
                          </span>
                        ) : '—'}
                      </td>
                      <td>
                        {l.costo_por_kg_ganado !== null && l.costo_por_kg_ganado !== undefined
                          ? `$${Number(l.costo_por_kg_ganado).toLocaleString()}`
                          : '—'}
                      </td>
                      <td>
                        <span className={`status-pill ${l.estado === 'Activo' ? 'activo' : 'inactivo'}`}>
                          {l.estado}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          className="btn btn-secondary btn-sm"
                          style={{ marginRight: '0.4rem' }}
                          onClick={() => handleSelectLote(l.id)}
                        >
                          👁️ Ver / Miembros
                        </button>
                        {canManage && (
                          <button
                            className="btn btn-secondary btn-sm"
                            style={{ marginRight: '0.4rem' }}
                            onClick={() => handleOpenLoteModal(l)}
                          >
                            ✏️ Editar
                          </button>
                        )}
                        {canDelete && (
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => handleDeleteLote(l.id, l.codigo)}
                          >
                            🗑️
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Detalle del lote seleccionado */}
      {selectedLote && (
        <div className="prod-card">
          <div className="prod-card-title">
            <span>
              📋 Detalle del Lote: <strong>{selectedLote.codigo}</strong> — {selectedLote.nombre}
            </span>
            <div className="prod-actions">
              {canManage && selectedLote.estado === 'Activo' && (
                <button className="btn btn-primary btn-sm" onClick={handleOpenAssignModal}>
                  ➕ Asignar / Trasladar Porcino
                </button>
              )}
              <button className="btn btn-secondary btn-sm" onClick={() => setSelectedLote(null)}>
                Cerrar Detalle
              </button>
            </div>
          </div>

          <div className="prod-info-box">
            <strong>Resumen Zootécnico:</strong> Alimento suministrado:{' '}
            <strong>{Number(selectedLote.alimento_consumido_kg || 0).toFixed(2)} kg</strong> · Costo acumulado:{' '}
            <strong>${Number(selectedLote.costo_alimento_total || 0).toLocaleString()}</strong> · Ganancia acumulada:{' '}
            <strong>{Number(selectedLote.ganancia_total_kg || 0).toFixed(2)} kg</strong> · ICA:{' '}
            <strong>{selectedLote.ica ?? 'N/A'}</strong> · Costo/kg ganado:{' '}
            <strong>{selectedLote.costo_por_kg_ganado !== null ? `$${Number(selectedLote.costo_por_kg_ganado).toLocaleString()}` : 'N/A'}</strong>
          </div>

          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Arete / ID</th>
                  <th>Raza</th>
                  <th>Fecha Ingreso</th>
                  <th>Peso Ingreso</th>
                  <th>Peso Actual / Salida</th>
                  <th>Estado</th>
                  {canManage && <th style={{ textAlign: 'right' }}>Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {(!selectedLote.porcinos || selectedLote.porcinos.length === 0) ? (
                  <tr>
                    <td colSpan={canManage ? 7 : 6} style={{ textAlign: 'center', padding: '1.5rem' }}>
                      No hay porcinos asignados a este lote.
                    </td>
                  </tr>
                ) : (
                  selectedLote.porcinos.map((m) => {
                    const esActivo = !m.fecha_salida;
                    return (
                    <tr key={m.asignacion_id}>
                      <td><strong>{m.identificacion}</strong></td>
                      <td>{m.raza}</td>
                      <td>{m.fecha_ingreso}</td>
                      <td>{m.peso_ingreso !== null ? `${Number(m.peso_ingreso).toFixed(2)} kg` : '—'}</td>
                      <td>
                        {esActivo
                          ? `${Number(m.peso_actual || 0).toFixed(2)} kg`
                          : `${Number(m.peso_salida ?? m.peso_actual ?? 0).toFixed(2)} kg`}
                      </td>
                      <td>
                        <span className={`status-pill ${esActivo ? 'activo' : 'inactivo'}`}>
                          {esActivo ? 'Activo en lote' : `Salió (${m.fecha_salida || '-'})`}
                        </span>
                      </td>
                      {canManage && (
                        <td style={{ textAlign: 'right' }}>
                          {esActivo && (
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleRemovePorcino(m.id_porcino || m.porcino_id, m.identificacion)}
                            >
                              Retirar
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Crear / Editar Lote */}
      <Modal
        isOpen={isLoteModal}
        onClose={handleCloseLoteModal}
        title={editingLoteId ? 'Editar Lote' : 'Crear Nuevo Lote'}
      >
        <form onSubmit={handleSubmitLote}>
          <Alert type="danger" message={modalError} onClose={() => setModalError(null)} />
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Código del Lote {!editingLoteId && '(Opcional)'}</label>
              <input
                type="text"
                className="form-control"
                required={Boolean(editingLoteId)}
                placeholder="Auto: LOTE-0001"
                value={loteForm.codigo}
                onChange={(e) => setLoteForm({ ...loteForm, codigo: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Etapa Productiva</label>
              <select
                className="form-control"
                value={loteForm.etapa}
                onChange={(e) => setLoteForm({ ...loteForm, etapa: e.target.value })}
              >
                {ETAPAS.map((et) => (
                  <option key={et} value={et}>{et}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Nombre Descriptivo</label>
            <input
              type="text"
              className="form-control"
              required
              placeholder="Ej: Lote Levante Nave A - Marzo"
              value={loteForm.nombre}
              onChange={(e) => setLoteForm({ ...loteForm, nombre: e.target.value })}
            />
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Corral Asignado</label>
              <select
                className="form-control"
                value={loteForm.corral_id}
                onChange={(e) => setLoteForm({ ...loteForm, corral_id: e.target.value })}
              >
                <option value="">Sin corral específico</option>
                {corrales.map((c) => {
                  const cid = getCorralId(c);
                  return (
                    <option key={cid} value={cid}>
                      {c.nombre} (Cap: {c.capacidad})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Fecha de Inicio</label>
              <input
                type="date"
                className="form-control"
                required
                value={loteForm.fecha_inicio}
                onChange={(e) => setLoteForm({ ...loteForm, fecha_inicio: e.target.value })}
              />
            </div>
          </div>

          {editingLoteId && (
            <div className="form-group">
              <label className="form-label">Estado del Lote</label>
              <select
                className="form-control"
                value={loteForm.estado}
                onChange={(e) => setLoteForm({ ...loteForm, estado: e.target.value })}
              >
                <option value="Activo">Activo</option>
                <option value="Cerrado">Cerrado (cierra asignaciones activas)</option>
              </select>
            </div>
          )}

          <div className="form-group">
            <label className="form-label">Observaciones</label>
            <textarea
              className="form-control"
              value={loteForm.observaciones}
              onChange={(e) => setLoteForm({ ...loteForm, observaciones: e.target.value })}
            />
          </div>

          <div className="modal-footer" style={{ padding: '1rem 0 0' }}>
            <button type="button" className="btn btn-secondary" onClick={handleCloseLoteModal}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              💾 {editingLoteId ? 'Guardar Cambios' : 'Crear Lote'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Asignar / Trasladar Porcino */}
      <Modal
        isOpen={isAssignModal}
        onClose={handleCloseAssignModal}
        title={`Asignar Porcino a ${selectedLote?.codigo || 'Lote'}`}
      >
        <form onSubmit={handleAssignPorcino}>
          <Alert type="danger" message={modalError} onClose={() => setModalError(null)} />
          <div className="prod-info-box">
            ℹ️ Regla de traslado único: si el porcino ya pertenece a otro lote activo, se cerrará su registro anterior automáticamente y se moverá a este lote.
          </div>

          <div className="form-group">
            <label className="form-label">Porcino</label>
            <select
              className="form-control"
              required
              value={assignForm.porcino_id}
              onChange={(e) => {
                const chosen = porcinos.find((p) => String(getPorcinoId(p)) === e.target.value);
                setAssignForm({
                  ...assignForm,
                  porcino_id: e.target.value,
                  peso_ingreso: chosen?.peso || ''
                });
              }}
            >
              <option value="">Seleccione un porcino...</option>
              {porcinos.map((p) => {
                const pid = getPorcinoId(p);
                return (
                  <option key={pid} value={pid}>
                    {p.identificacion} · {p.raza} ({p.peso} kg)
                  </option>
                );
              })}
            </select>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Fecha de Ingreso</label>
              <input
                type="date"
                className="form-control"
                required
                value={assignForm.fecha_ingreso}
                onChange={(e) => setAssignForm({ ...assignForm, fecha_ingreso: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Peso de Ingreso (kg)</label>
              <input
                type="number"
                step="0.01"
                className="form-control"
                value={assignForm.peso_ingreso}
                onChange={(e) => setAssignForm({ ...assignForm, peso_ingreso: e.target.value })}
              />
            </div>
          </div>

          <div className="modal-footer" style={{ padding: '1rem 0 0' }}>
            <button type="button" className="btn btn-secondary" onClick={handleCloseAssignModal}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              ✅ Asignar al Lote
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
