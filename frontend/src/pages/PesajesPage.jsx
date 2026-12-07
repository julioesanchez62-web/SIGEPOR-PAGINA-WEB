import React, { useState, useEffect, useMemo } from 'react';
import { pesajesService } from '../api/produccion.service';
import { porcinosService } from '../api/porcinos.service';
import { useAuth, ROLES } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { Alert } from '../components/Alert';
import './produccion.css';

const getPorcinoId = (p) => p?.id_porcino ?? p?.id ?? '';

export const PesajesPage = () => {
  const { hasRole } = useAuth();
  const [pesajes, setPesajes] = useState([]);
  const [porcinos, setPorcinos] = useState([]);
  const [selectedPorcinoId, setSelectedPorcinoId] = useState('');
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [formData, setFormData] = useState({
    porcino_id: '',
    fecha_pesaje: new Date().toISOString().slice(0, 10),
    peso_kg: '',
    observaciones: ''
  });

  const canManage = hasRole([ROLES.ADMIN, ROLES.VETERINARIO, ROLES.EMPLEADO]);
  const canDelete = hasRole([ROLES.ADMIN, ROLES.VETERINARIO]);

  const loadData = async (filtroPorcinoId = selectedPorcinoId) => {
    try {
      setLoading(true);
      const [pesajesRes, porcinosRes] = await Promise.allSettled([
        pesajesService.getAll(filtroPorcinoId || null),
        porcinosService.getAll()
      ]);

      if (porcinosRes.status === 'fulfilled') {
        const listPorcinos = Array.isArray(porcinosRes.value) ? porcinosRes.value : porcinosRes.value?.data || [];
        setPorcinos(listPorcinos);
        if (!formData.porcino_id && listPorcinos.length > 0) {
          setFormData((prev) => ({ ...prev, porcino_id: String(getPorcinoId(listPorcinos[0])) }));
        }
      }

      if (pesajesRes.status === 'fulfilled') {
        const listPesajes = Array.isArray(pesajesRes.value) ? pesajesRes.value : pesajesRes.value?.data || [];
        setPesajes(listPesajes);
      } else {
        setPesajes([]);
        setAlert({ type: 'danger', message: pesajesRes.reason?.message || 'Error al cargar los pesajes y GDP' });
      }
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al cargar los pesajes y GDP' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData('');
  }, []);

  const handleFilterChange = (val) => {
    setSelectedPorcinoId(val);
    loadData(val);
  };

  const handleOpenModal = () => {
    const defaultId = selectedPorcinoId || (porcinos[0] ? String(getPorcinoId(porcinos[0])) : '');
    setFormData({
      porcino_id: defaultId,
      fecha_pesaje: new Date().toISOString().slice(0, 10),
      peso_kg: '',
      observaciones: ''
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await pesajesService.create({
        porcino_id: Number(formData.porcino_id),
        fecha_pesaje: formData.fecha_pesaje,
        peso_kg: Number(formData.peso_kg),
        observaciones: formData.observaciones
      });
      setAlert({ type: 'success', message: 'Pesaje registrado y peso actual del porcino sincronizado.' });
      setIsModalOpen(false);
      await loadData(selectedPorcinoId);
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al registrar pesaje' });
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('¿Confirma eliminar este registro de pesaje? El peso del porcino se recalculará al último pesaje disponible.')) {
      return;
    }
    try {
      await pesajesService.delete(id);
      setAlert({ type: 'success', message: 'Pesaje eliminado correctamente.' });
      await loadData(selectedPorcinoId);
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al eliminar pesaje' });
    }
  };

  // Datos ordenados cronológicamente para gráfica SVG (si hay filtro usa ese porcino, si no usa el primero disponible con datos)
  const chartTargetId = useMemo(() => {
    if (selectedPorcinoId) return Number(selectedPorcinoId);
    if (pesajes.length > 0) return Number(pesajes[0].porcino_id);
    return null;
  }, [selectedPorcinoId, pesajes]);

  const chartSeries = useMemo(() => {
    if (!chartTargetId) return [];
    return [...pesajes]
      .filter((r) => Number(r.porcino_id) === chartTargetId)
      .sort((a, b) => a.fecha_pesaje.localeCompare(b.fecha_pesaje) || a.id - b.id);
  }, [pesajes, chartTargetId]);

  const chartGeometry = useMemo(() => {
    if (chartSeries.length === 0) return null;
    const width = 760;
    const height = 240;
    const padLeft = 52;
    const padRight = 24;
    const padTop = 20;
    const padBottom = 38;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    const pesos = chartSeries.map((d) => Number(d.peso_kg));
    const minP = Math.max(0, Math.floor(Math.min(...pesos) * 0.9));
    const maxP = Math.ceil(Math.max(...pesos) * 1.1) || 100;
    const rangeP = maxP - minP || 10;

    const points = chartSeries.map((d, idx) => {
      const x = chartSeries.length === 1
        ? padLeft + innerW / 2
        : padLeft + (idx / (chartSeries.length - 1)) * innerW;
      const y = padTop + innerH - ((Number(d.peso_kg) - minP) / rangeP) * innerH;
      return { ...d, x, y };
    });

    const linePath = points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
    const areaPath = points.length > 1
      ? `${linePath} L ${points[points.length - 1].x} ${padTop + innerH} L ${points[0].x} ${padTop + innerH} Z`
      : '';

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      y: padTop + innerH - t * innerH,
      label: (minP + t * rangeP).toFixed(1)
    }));

    return { width, height, padLeft, padBottom, innerH, padTop, points, linePath, areaPath, yTicks };
  }, [chartSeries]);

  const conGdp = pesajes.filter((p) => p.gdp_gramos_dia !== null && p.gdp_gramos_dia !== undefined);
  const promedioGdpGramos = conGdp.length > 0
    ? (conGdp.reduce((acc, r) => acc + Number(r.gdp_gramos_dia), 0) / conGdp.length).toFixed(1)
    : '0.0';
  const ultimoPeso = pesajes.length > 0 ? Number(pesajes[0].peso_kg).toFixed(1) : '0.0';
  const mejorGdp = conGdp.length > 0
    ? Math.max(...conGdp.map((r) => Number(r.gdp_gramos_dia))).toFixed(1)
    : '0.0';

  const chartPorcinoLabel = chartSeries[0]?.porcino_codigo || 'Porcino';

  return (
    <div>
      <div className="prod-header">
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Pesajes y Ganancia Diaria de Peso (GDP)</h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            Control cronológico de pesos, cálculo automático de GDP con función LAG y curva de crecimiento
          </p>
        </div>

        <div className="prod-actions">
          <select
            className="form-control"
            style={{ width: '240px' }}
            value={selectedPorcinoId}
            onChange={(e) => handleFilterChange(e.target.value)}
          >
            <option value="">Todos los porcinos ({porcinos.length})</option>
            {porcinos.map((p) => {
              const pid = getPorcinoId(p);
              return (
                <option key={pid} value={pid}>
                  {p.identificacion} · {p.raza} ({p.peso} kg)
                </option>
              );
            })}
          </select>

          {canManage && (
            <button className="btn btn-primary" onClick={handleOpenModal}>
              ⚖️ Registrar Pesaje
            </button>
          )}
        </div>
      </div>

      <Alert type={alert?.type} message={alert?.message} onClose={() => setAlert(null)} />

      {/* KPIs */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(16,185,129,0.16)', color: '#34d399' }}>
            ⚖️
          </div>
          <div>
            <div className="stat-value">{pesajes.length}</div>
            <div className="stat-label">Pesajes Registrados</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(6,182,212,0.16)', color: '#22d3ee' }}>
            📈
          </div>
          <div>
            <div className="stat-value">{promedioGdpGramos} g/d</div>
            <div className="stat-label">GDP Promedio</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(245,158,11,0.16)', color: '#fbbf24' }}>
            🏆
          </div>
          <div>
            <div className="stat-value">{mejorGdp} g/d</div>
            <div className="stat-label">Máxima GDP Alcanzada</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: 'rgba(139,92,246,0.16)', color: '#c4b5fd' }}>
            🐷
          </div>
          <div>
            <div className="stat-value">{ultimoPeso} kg</div>
            <div className="stat-label">Último Peso Registrado</div>
          </div>
        </div>
      </div>

      {/* Gráfica SVG de Curva de Crecimiento */}
      <div className="prod-card">
        <div className="prod-card-title">
          <span>📈 Curva de Crecimiento — {chartPorcinoLabel}</span>
          <span className="prod-badge emerald">
            {chartSeries.length} punto{chartSeries.length === 1 ? '' : 's'} de pesaje
          </span>
        </div>

        {!chartGeometry ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', textAlign: 'center', padding: '1.5rem 0' }}>
            No hay pesajes suficientes para graficar. Registra el primer pesaje del porcino.
          </p>
        ) : (
          <div className="prod-chart-box">
            <svg
              className="prod-svg-chart"
              viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
              role="img"
              aria-label={`Curva de crecimiento de ${chartPorcinoLabel}`}
            >
              {chartGeometry.yTicks.map((tick, idx) => (
                <g key={idx}>
                  <line
                    x1={chartGeometry.padLeft}
                    y1={tick.y}
                    x2={chartGeometry.width - 24}
                    y2={tick.y}
                    className="prod-chart-grid-line"
                  />
                  <text
                    x={chartGeometry.padLeft - 8}
                    y={tick.y + 4}
                    textAnchor="end"
                    className="prod-chart-axis-text"
                  >
                    {tick.label} kg
                  </text>
                </g>
              ))}

              {chartGeometry.areaPath && (
                <path d={chartGeometry.areaPath} className="prod-chart-area" />
              )}

              {chartGeometry.points.length > 1 && (
                <path d={chartGeometry.linePath} className="prod-chart-line" />
              )}

              {chartGeometry.points.map((pt) => (
                <g key={pt.id}>
                  <circle cx={pt.x} cy={pt.y} r="5" className="prod-chart-dot">
                    <title>
                      {`${pt.fecha_pesaje}: ${Number(pt.peso_kg).toFixed(2)} kg${pt.gdp_gramos_dia ? ` | GDP: ${pt.gdp_gramos_dia} g/día` : ''}`}
                    </title>
                  </circle>
                  <text
                    x={pt.x}
                    y={pt.y - 10}
                    textAnchor="middle"
                    className="prod-chart-axis-text"
                    style={{ fill: '#f8fafc', fontWeight: 700 }}
                  >
                    {Number(pt.peso_kg).toFixed(1)}
                  </text>
                  <text
                    x={pt.x}
                    y={chartGeometry.height - 10}
                    textAnchor="middle"
                    className="prod-chart-axis-text"
                  >
                    {pt.fecha_pesaje.slice(5)}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        )}
      </div>

      {/* Tabla de Historial de Pesajes */}
      <div className="table-card">
        <div className="table-header">
          <h3 className="table-title">Historial de Pesajes y Cálculo de GDP</h3>
          <button className="btn btn-secondary btn-sm" onClick={() => loadData(selectedPorcinoId)}>
            🔄 Actualizar
          </button>
        </div>

        <div className="table-wrapper">
          {loading ? (
            <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              Cargando historial de pesajes...
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Porcino</th>
                  <th>Peso (kg)</th>
                  <th>Peso Anterior</th>
                  <th>Días</th>
                  <th>Ganancia</th>
                  <th>GDP (g/día)</th>
                  <th>Observaciones</th>
                  {canDelete && <th style={{ textAlign: 'right' }}>Acciones</th>}
                </tr>
              </thead>
              <tbody>
                {pesajes.length === 0 ? (
                  <tr>
                    <td colSpan={canDelete ? 9 : 8} style={{ textAlign: 'center', padding: '2rem' }}>
                      No hay pesajes registrados.
                    </td>
                  </tr>
                ) : (
                  pesajes.map((r) => {
                    const gdpGramos = r.gdp_gramos_dia !== null && r.gdp_gramos_dia !== undefined
                      ? Number(r.gdp_gramos_dia)
                      : null;
                    return (
                      <tr key={r.id}>
                        <td>{r.fecha_pesaje}</td>
                        <td>
                          <strong>{r.porcino_codigo}</strong>{' '}
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                            ({r.porcino_raza})
                          </span>
                        </td>
                        <td style={{ fontWeight: 700 }}>{Number(r.peso_kg).toFixed(2)} kg</td>
                        <td>{r.peso_anterior !== null ? `${Number(r.peso_anterior).toFixed(2)} kg` : '—'}</td>
                        <td>{r.dias_transcurridos !== null ? `${r.dias_transcurridos} d` : '—'}</td>
                        <td>
                          {r.ganancia_kg !== null ? (
                            <span className={`prod-badge ${Number(r.ganancia_kg) >= 0 ? 'emerald' : 'red'}`}>
                              {Number(r.ganancia_kg) >= 0 ? '+' : ''}{Number(r.ganancia_kg).toFixed(2)} kg
                            </span>
                          ) : '—'}
                        </td>
                        <td>
                          {gdpGramos !== null ? (
                            <span className={`prod-badge ${gdpGramos >= 600 ? 'emerald' : gdpGramos >= 350 ? 'cyan' : 'amber'}`}>
                              {gdpGramos} g/d
                            </span>
                          ) : (
                            <span className="prod-badge muted">Inicial</span>
                          )}
                        </td>
                        <td style={{ maxWidth: '220px', color: 'var(--text-muted)' }}>
                          {r.notas || r.observaciones || '—'}
                        </td>
                        {canDelete && (
                          <td style={{ textAlign: 'right' }}>
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDelete(r.id)}
                            >
                              🗑️ Eliminar
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Modal Registrar Pesaje */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Registrar Nuevo Pesaje"
      >
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Porcino</label>
            <select
              className="form-control"
              required
              value={formData.porcino_id}
              onChange={(e) => setFormData({ ...formData, porcino_id: e.target.value })}
            >
              <option value="">Seleccione un porcino...</option>
              {porcinos.map((p) => {
                const pid = getPorcinoId(p);
                return (
                  <option key={pid} value={pid}>
                    {p.identificacion} · {p.raza} (Peso actual: {p.peso} kg)
                  </option>
                );
              })}
            </select>
          </div>

          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Fecha de Pesaje</label>
              <input
                type="date"
                className="form-control"
                required
                value={formData.fecha_pesaje}
                onChange={(e) => setFormData({ ...formData, fecha_pesaje: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Peso Registrado (kg)</label>
              <input
                type="number"
                step="0.01"
                min="0.1"
                className="form-control"
                required
                placeholder="Ej: 64.5"
                value={formData.peso_kg}
                onChange={(e) => setFormData({ ...formData, peso_kg: e.target.value })}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Observaciones</label>
            <textarea
              className="form-control"
              placeholder="Ej: Control quincenal etapa levante"
              value={formData.observaciones}
              onChange={(e) => setFormData({ ...formData, observaciones: e.target.value })}
            />
          </div>

          <div className="modal-footer" style={{ padding: '1rem 0 0' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsModalOpen(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              💾 Guardar Pesaje
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
