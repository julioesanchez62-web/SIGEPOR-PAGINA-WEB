import React, { useState, useEffect } from 'react';
import { alimentacionService, lotesService } from '../api/produccion.service';
import { porcinosService } from '../api/porcinos.service';
import { inventarioService } from '../api/inventario.service';
import { useAuth, ROLES } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { Alert } from '../components/Alert';
import './produccion.css';

const getPorcinoId = (p) => p?.id_porcino ?? p?.id ?? '';

export const AlimentacionPage = () => {
  const { hasRole } = useAuth();
  const [activeTab, setActiveTab] = useState('suministros');
  const [suministros, setSuministros] = useState([]);
  const [insumos, setInsumos] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [lotes, setLotes] = useState([]);
  const [porcinos, setPorcinos] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState(null);

  const [isSuministroModal, setIsSuministroModal] = useState(false);
  const [isInsumoModal, setIsInsumoModal] = useState(false);
  const [isEntradaModal, setIsEntradaModal] = useState(false);
  const [selectedInsumoEntrada, setSelectedInsumoEntrada] = useState(null);

  const [suministroForm, setSuministroForm] = useState({
    id_insumo: '',
    cantidad: '',
    fecha_suministro: new Date().toISOString().slice(0, 10),
    id_lote: '',
    id_porcino: '',
    corral: ''
  });

  const [insumoForm, setInsumoForm] = useState({
    nombre: '',
    categoria: 'Alimento',
    unidad_medida: 'kg',
    stock_actual: 0,
    stock_minimo: 50,
    costo_unitario: 0,
    proveedor_id: ''
  });

  const [entradaForm, setEntradaForm] = useState({
    cantidad: '',
    costo_unitario: '',
    referencia: 'Compra de reposición'
  });

  const canManage = hasRole([ROLES.ADMIN, ROLES.EMPLEADO, ROLES.VETERINARIO]);
  const canDelete = hasRole([ROLES.ADMIN, ROLES.VETERINARIO]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [sumRes, insRes, movRes, lotRes, porRes, provRes] = await Promise.all([
        alimentacionService.getAll().catch(() => []),
        alimentacionService.getInsumos().catch(() => []),
        alimentacionService.getMovimientos().catch(() => []),
        lotesService.getAll().catch(() => []),
        porcinosService.getAll().catch(() => []),
        inventarioService.getProveedores().catch(() => [])
      ]);

      const insList = Array.isArray(insRes) ? insRes : insRes.data || [];
      setSuministros(Array.isArray(sumRes) ? sumRes : sumRes.data || []);
      setInsumos(insList);
      setMovimientos(Array.isArray(movRes) ? movRes : movRes.data || []);
      setLotes(Array.isArray(lotRes) ? lotRes : lotRes.data || []);
      setPorcinos(Array.isArray(porRes) ? porRes : porRes.data || []);
      setProveedores(Array.isArray(provRes) ? provRes : provRes.data || []);

      if (!suministroForm.id_insumo && insList.length > 0) {
        setSuministroForm((prev) => ({ ...prev, id_insumo: String(insList[0].id) }));
      }
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al cargar alimentación e insumos' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenSuministroModal = () => {
    setSuministroForm({
      id_insumo: insumos[0] ? String(insumos[0].id) : '',
      cantidad: '',
      fecha_suministro: new Date().toISOString().slice(0, 10),
      id_lote: '',
      id_porcino: '',
      corral: ''
    });
    setIsSuministroModal(true);
  };

  const handleSubmitSuministro = async (e) => {
    e.preventDefault();
    try {
      await alimentacionService.create({
        id_insumo: Number(suministroForm.id_insumo),
        cantidad: Number(suministroForm.cantidad),
        fecha_suministro: suministroForm.fecha_suministro,
        id_lote: suministroForm.id_lote ? Number(suministroForm.id_lote) : null,
        id_porcino: suministroForm.id_porcino ? Number(suministroForm.id_porcino) : null,
        corral: suministroForm.corral
      });
      setAlert({ type: 'success', message: 'Suministro registrado y stock descontado automáticamente.' });
      setIsSuministroModal(false);
      await loadData();
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'No se pudo registrar el suministro' });
    }
  };

  const handleDeleteSuministro = async (id) => {
    if (!window.confirm('¿Eliminar este suministro? La cantidad consumida será devuelta automáticamente al stock del insumo.')) {
      return;
    }
    try {
      await alimentacionService.delete(id);
      setAlert({ type: 'success', message: 'Suministro eliminado y stock devuelto al inventario.' });
      await loadData();
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al eliminar suministro' });
    }
  };

  const handleSubmitInsumo = async (e) => {
    e.preventDefault();
    try {
      await alimentacionService.createInsumo({
        ...insumoForm,
        stock_actual: Number(insumoForm.stock_actual || 0),
        stock_minimo: Number(insumoForm.stock_minimo || 0),
        costo_unitario: Number(insumoForm.costo_unitario || 0),
        proveedor_id: insumoForm.proveedor_id ? Number(insumoForm.proveedor_id) : null
      });
      setAlert({ type: 'success', message: 'Insumo creado exitosamente.' });
      setIsInsumoModal(false);
      setInsumoForm({
        nombre: '',
        categoria: 'Alimento',
        unidad_medida: 'kg',
        stock_actual: 0,
        stock_minimo: 50,
        costo_unitario: 0,
        proveedor_id: ''
      });
      await loadData();
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al crear insumo' });
    }
  };

  const handleOpenEntrada = (insumo) => {
    setSelectedInsumoEntrada(insumo);
    setEntradaForm({
      cantidad: '',
      costo_unitario: insumo.costo_unitario || 0,
      referencia: 'Compra / ingreso a bodega'
    });
    setIsEntradaModal(true);
  };

  const handleSubmitEntrada = async (e) => {
    e.preventDefault();
    if (!selectedInsumoEntrada) return;
    try {
      await alimentacionService.registrarEntrada(selectedInsumoEntrada.id, {
        cantidad: Number(entradaForm.cantidad),
        costo_unitario: entradaForm.costo_unitario !== '' ? Number(entradaForm.costo_unitario) : undefined,
        referencia: entradaForm.referencia
      });
      setAlert({
        type: 'success',
        message: `Entrada de stock registrada para ${selectedInsumoEntrada.nombre}.`
      });
      setIsEntradaModal(false);
      await loadData();
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al registrar entrada de stock' });
    }
  };

  const selectedInsumoObj = insumos.find((i) => String(i.id) === String(suministroForm.id_insumo));
  const totalSuministradoKg = suministros.reduce((acc, s) => acc + Number(s.cantidad || 0), 0);
  const costoTotalAlimentacion = suministros.reduce((acc, s) => acc + Number(s.costo_total || 0), 0);
  const stockTotalDisponible = insumos.reduce((acc, i) => acc + Number(i.stock_actual || 0), 0);
  const insumosStockBajo = insumos.filter((i) => Number(i.stock_actual) <= Number(i.stock_minimo)).length;

  return (
    <div>
      <div className="prod-header">
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Alimentación con Control de Stock</h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            Descuento atómico de insumos, kardex de movimientos, asignación a lotes/porcinos y cálculo de costos
          </p>
        </div>

        {canManage && (
          <div className="prod-actions">
            <button className="btn btn-primary" onClick={handleOpenSuministroModal}>
              🌾 Registrar Suministro
            </button>
            <button className="btn btn-secondary" onClick={() => setIsInsumoModal(true)}>
              📦 Nuevo Insumo
            </button>
          </div>
        )}
      </div>

      <Alert type={alert?.type} message={alert?.message} onClose={() => setAlert(null)} />

      {/* KPIs */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(16,185,129,0.16)', color: '#34d399' }}>
            🌾
          </div>
          <div>
            <div className="stat-value">{totalSuministradoKg.toLocaleString()} kg</div>
            <div className="stat-label">Total Suministrado</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(6,182,212,0.16)', color: '#22d3ee' }}>
            📦
          </div>
          <div>
            <div className="stat-value">{stockTotalDisponible.toLocaleString()} kg</div>
            <div className="stat-label">Stock Disponible en Bodega</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(139,92,246,0.16)', color: '#c4b5fd' }}>
            💲
          </div>
          <div>
            <div className="stat-value">${costoTotalAlimentacion.toLocaleString()}</div>
            <div className="stat-label">Costo Total Suministros</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(239,68,68,0.16)', color: '#fca5a5' }}>
            ⚠️
          </div>
          <div>
            <div className="stat-value">{insumosStockBajo}</div>
            <div className="stat-label">Insumos con Stock Bajo</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-container">
        <button
          className={`tab-btn ${activeTab === 'suministros' ? 'active' : ''}`}
          onClick={() => setActiveTab('suministros')}
        >
          🍽️ Suministros ({suministros.length})
        </button>
        <button
          className={`tab-btn ${activeTab === 'insumos' ? 'active' : ''}`}
          onClick={() => setActiveTab('insumos')}
        >
          📦 Stock de Insumos ({insumos.length})
        </button>
        <button
          className={`tab-btn ${activeTab === 'kardex' ? 'active' : ''}`}
          onClick={() => setActiveTab('kardex')}
        >
          📋 Kardex / Movimientos ({movimientos.length})
        </button>
      </div>

      {/* Tab 1: Suministros */}
      {activeTab === 'suministros' && (
        <div className="table-card">
          <div className="table-header">
            <h3 className="table-title">Historial de Suministros de Alimentación</h3>
            <button className="btn btn-secondary btn-sm" onClick={loadData}>🔄 Recargar</button>
          </div>
          <div className="table-wrapper">
            {loading ? (
              <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Cargando...</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Insumo / Alimento</th>
                    <th>Cantidad</th>
                    <th>Costo Total</th>
                    <th>Destino (Lote / Porcino / Corral)</th>
                    <th>Responsable</th>
                    {canDelete && <th style={{ textAlign: 'right' }}>Acciones</th>}
                  </tr>
                </thead>
                <tbody>
                  {suministros.length === 0 ? (
                    <tr>
                      <td colSpan={canDelete ? 7 : 6} style={{ textAlign: 'center', padding: '2rem' }}>
                        No hay suministros registrados.
                      </td>
                    </tr>
                  ) : (
                    suministros.map((s) => (
                      <tr key={s.id}>
                        <td>{s.fecha_suministro}</td>
                        <td>
                          <strong>{s.insumo_nombre || s.tipo_alimento}</strong>
                          {s.proveedor && (
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                              Prov: {s.proveedor}
                            </div>
                          )}
                        </td>
                        <td style={{ fontWeight: 700 }}>{Number(s.cantidad).toFixed(2)} {s.unidad_medida || 'kg'}</td>
                        <td>${Number(s.costo_total || 0).toLocaleString()}</td>
                        <td>
                          {s.lote_codigo && <span className="prod-badge cyan" style={{ marginRight: '0.35rem' }}>Lote {s.lote_codigo}</span>}
                          {s.porcino_codigo && <span className="prod-badge emerald" style={{ marginRight: '0.35rem' }}>{s.porcino_codigo}</span>}
                          {s.corral && <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>{s.corral}</span>}
                          {!s.lote_codigo && !s.porcino_codigo && !s.corral && '—'}
                        </td>
                        <td>{s.usuario_nombre || 'Sistema'}</td>
                        {canDelete && (
                          <td style={{ textAlign: 'right' }}>
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteSuministro(s.id)}
                            >
                              🗑️ Revertir
                            </button>
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Stock de Insumos */}
      {activeTab === 'insumos' && (
        <div className="table-card">
          <div className="table-header">
            <h3 className="table-title">Inventario de Insumos y Stock Mínimo</h3>
          </div>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Insumo</th>
                  <th>Categoría</th>
                  <th>Stock Actual</th>
                  <th>Stock Mínimo</th>
                  <th>Costo Unitario</th>
                  <th>Proveedor</th>
                  <th>Estado</th>
                  {canManage && <th style={{ textAlign: 'right' }}>Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {insumos.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 8 : 7} style={{ textAlign: 'center', padding: '2rem' }}>
                      No hay insumos configurados.
                    </td>
                  </tr>
                ) : (
                  insumos.map((i) => {
                    const bajo = Number(i.stock_actual) <= Number(i.stock_minimo);
                    return (
                      <tr key={i.id}>
                        <td><strong>{i.nombre}</strong></td>
                        <td><span className="prod-badge cyan">{i.categoria}</span></td>
                        <td style={{ fontWeight: 700 }}>
                          {Number(i.stock_actual).toFixed(2)} {i.unidad_medida}
                        </td>
                        <td>{Number(i.stock_minimo).toFixed(2)} {i.unidad_medida}</td>
                        <td>${Number(i.costo_unitario || 0).toLocaleString()}</td>
                        <td>{i.proveedor_nombre || '—'}</td>
                        <td>
                          <span className={`prod-badge ${bajo ? 'red' : 'emerald'}`}>
                            {bajo ? '⚠️ Stock Bajo' : 'Disponible'}
                          </span>
                        </td>
                        {canManage && (
                          <td style={{ textAlign: 'right' }}>
                            <button
                              className="btn btn-primary btn-sm"
                              onClick={() => handleOpenEntrada(i)}
                            >
                              ➕ Entrada Stock
                            </button>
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

      {/* Tab 3: Kardex */}
      {activeTab === 'kardex' && (
        <div className="table-card">
          <div className="table-header">
            <h3 className="table-title">Kardex de Movimientos de Inventario</h3>
          </div>
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Insumo</th>
                  <th>Tipo</th>
                  <th>Cantidad</th>
                  <th>Costo Unitario</th>
                  <th>Referencia</th>
                  <th>Usuario</th>
                </tr>
              </thead>
              <tbody>
                {movimientos.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: '2rem' }}>
                      Aún no hay movimientos registrados.
                    </td>
                  </tr>
                ) : (
                  movimientos.map((m) => (
                    <tr key={m.id}>
                      <td>{m.fecha || m.fecha_movimiento}</td>
                      <td><strong>{m.insumo_nombre}</strong></td>
                      <td>
                        <span className={`prod-badge ${m.tipo === 'Entrada' ? 'emerald' : m.tipo === 'Salida' ? 'amber' : 'cyan'}`}>
                          {m.tipo}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700 }}>
                        {m.tipo === 'Salida' ? '-' : '+'}{Number(m.cantidad).toFixed(2)} {m.unidad_medida}
                      </td>
                      <td>${Number(m.costo_unitario || 0).toLocaleString()}</td>
                      <td style={{ color: 'var(--text-muted)' }}>{m.referencia || '—'}</td>
                      <td>{m.usuario_nombre || 'Sistema'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Registrar Suministro */}
      <Modal
        isOpen={isSuministroModal}
        onClose={() => setIsSuministroModal(false)}
        title="Registrar Suministro de Alimento"
      >
        <form onSubmit={handleSubmitSuministro}>
          <div className="form-group">
            <label className="form-label">Insumo del Inventario</label>
            <select
              className="form-control"
              required
              value={suministroForm.id_insumo}
              onChange={(e) => setSuministroForm({ ...suministroForm, id_insumo: e.target.value })}
            >
              <option value="">Seleccione un insumo...</option>
              {insumos.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.nombre} (Stock: {Number(i.stock_actual).toFixed(2)} {i.unidad_medida})
                </option>
              ))}
            </select>
          </div>

          {selectedInsumoObj && (
            <div className="prod-info-box">
              Stock disponible: <strong>{Number(selectedInsumoObj.stock_actual).toFixed(2)} {selectedInsumoObj.unidad_medida}</strong> · Costo unitario: <strong>${Number(selectedInsumoObj.costo_unitario || 0).toLocaleString()}</strong>
              {suministroForm.cantidad && (
                <> · Costo estimado: <strong>${(Number(suministroForm.cantidad) * Number(selectedInsumoObj.costo_unitario || 0)).toLocaleString()}</strong></>
              )}
            </div>
          )}

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Cantidad ({selectedInsumoObj?.unidad_medida || 'kg'})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="form-control"
                required
                value={suministroForm.cantidad}
                onChange={(e) => setSuministroForm({ ...suministroForm, cantidad: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Fecha de Suministro</label>
              <input
                type="date"
                className="form-control"
                required
                value={suministroForm.fecha_suministro}
                onChange={(e) => setSuministroForm({ ...suministroForm, fecha_suministro: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Lote Destino (para ICA/Costo)</label>
              <select
                className="form-control"
                value={suministroForm.id_lote}
                onChange={(e) => setSuministroForm({ ...suministroForm, id_lote: e.target.value })}
              >
                <option value="">Ninguno / General</option>
                {lotes.filter((l) => l.estado === 'Activo').map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.codigo} · {l.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Porcino Individual (Opcional)</label>
              <select
                className="form-control"
                value={suministroForm.id_porcino}
                onChange={(e) => setSuministroForm({ ...suministroForm, id_porcino: e.target.value })}
              >
                <option value="">Suministro grupal / Sin porcino específico</option>
                {porcinos.map((p) => {
                  const pid = getPorcinoId(p);
                  return (
                    <option key={pid} value={pid}>
                      {p.identificacion} · {p.raza}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Corral (Opcional)</label>
            <input
              type="text"
              className="form-control"
              placeholder="Se completa automáticamente si el lote tiene corral"
              value={suministroForm.corral}
              onChange={(e) => setSuministroForm({ ...suministroForm, corral: e.target.value })}
            />
          </div>

          <div className="modal-footer" style={{ padding: '1rem 0 0' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsSuministroModal(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              💾 Descontar y Registrar
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Nuevo Insumo */}
      <Modal
        isOpen={isInsumoModal}
        onClose={() => setIsInsumoModal(false)}
        title="Registrar Nuevo Insumo"
      >
        <form onSubmit={handleSubmitInsumo}>
          <div className="form-group">
            <label className="form-label">Nombre del Insumo</label>
            <input
              type="text"
              className="form-control"
              required
              placeholder="Ej: Concentrado Preiniciador"
              value={insumoForm.nombre}
              onChange={(e) => setInsumoForm({ ...insumoForm, nombre: e.target.value })}
            />
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Categoría</label>
              <select
                className="form-control"
                value={insumoForm.categoria}
                onChange={(e) => setInsumoForm({ ...insumoForm, categoria: e.target.value })}
              >
                <option value="Alimento">Alimento</option>
                <option value="Suplemento">Suplemento</option>
                <option value="Medicamento">Medicamento</option>
                <option value="Vacuna">Vacuna</option>
                <option value="Otro">Otro</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Unidad de Medida</label>
              <input
                type="text"
                className="form-control"
                value={insumoForm.unidad_medida}
                onChange={(e) => setInsumoForm({ ...insumoForm, unidad_medida: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Stock Inicial</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="form-control"
                value={insumoForm.stock_actual}
                onChange={(e) => setInsumoForm({ ...insumoForm, stock_actual: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Stock Mínimo (Alerta)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="form-control"
                value={insumoForm.stock_minimo}
                onChange={(e) => setInsumoForm({ ...insumoForm, stock_minimo: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Costo Unitario ($)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="form-control"
                value={insumoForm.costo_unitario}
                onChange={(e) => setInsumoForm({ ...insumoForm, costo_unitario: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Proveedor</label>
              <select
                className="form-control"
                value={insumoForm.proveedor_id}
                onChange={(e) => setInsumoForm({ ...insumoForm, proveedor_id: e.target.value })}
              >
                <option value="">Sin proveedor específico</option>
                {proveedores.map((pr) => (
                  <option key={pr.id} value={pr.id}>{pr.nombre}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="modal-footer" style={{ padding: '1rem 0 0' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsInsumoModal(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              💾 Crear Insumo
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Entrada de Stock */}
      <Modal
        isOpen={isEntradaModal}
        onClose={() => setIsEntradaModal(false)}
        title={`Registrar Entrada — ${selectedInsumoEntrada?.nombre || ''}`}
      >
        <form onSubmit={handleSubmitEntrada}>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Cantidad Ingresada ({selectedInsumoEntrada?.unidad_medida || 'kg'})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                className="form-control"
                required
                value={entradaForm.cantidad}
                onChange={(e) => setEntradaForm({ ...entradaForm, cantidad: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Costo Unitario ($)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="form-control"
                value={entradaForm.costo_unitario}
                onChange={(e) => setEntradaForm({ ...entradaForm, costo_unitario: e.target.value })}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Referencia / Factura</label>
            <input
              type="text"
              className="form-control"
              value={entradaForm.referencia}
              onChange={(e) => setEntradaForm({ ...entradaForm, referencia: e.target.value })}
            />
          </div>

          <div className="modal-footer" style={{ padding: '1rem 0 0' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsEntradaModal(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              ➕ Sumar al Stock
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
