import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { inventarioService } from '../api/inventario.service';
import { useAuth, ROLES } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { Alert } from '../components/Alert';

export const InventarioPage = () => {
  const { hasRole } = useAuth();
  const [activeTab, setActiveTab] = useState('corrales');
  const [corrales, setCorrales] = useState([]);
  const [proveedores, setProveedores] = useState([]);
  const [loading, setLoading] = useState(true);
  const [alert, setAlert] = useState(null);

  // Modales
  const [isCorralModal, setIsCorralModal] = useState(false);
  const [isProveedorModal, setIsProveedorModal] = useState(false);

  const [corralForm, setCorralForm] = useState({
    nombre: 'Corral 1',
    capacidad: 15,
    tipo_alimentacion: 'Concentrado Especial',
    estado_limpieza: 'Limpio',
    ubicacion: 'Nave Principal A'
  });

  const [proveedorForm, setProveedorForm] = useState({
    nombre: '',
    telefono: '',
    email: '',
    direccion: ''
  });

  const canManage = hasRole([ROLES.ADMIN, ROLES.EMPLEADO]);
  const isAdmin = hasRole([ROLES.ADMIN]);

  const loadData = async () => {
    try {
      setLoading(true);
      const [crData, prData] = await Promise.all([
        inventarioService.getCorrales().catch(() => []),
        inventarioService.getProveedores().catch(() => [])
      ]);
      setCorrales(Array.isArray(crData) ? crData : crData.data || []);
      setProveedores(Array.isArray(prData) ? prData : prData.data || []);
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error cargando corrales y proveedores' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateCorral = async (e) => {
    e.preventDefault();
    try {
      await inventarioService.createCorral(corralForm);
      setAlert({ type: 'success', message: 'Nuevo corral configurado correctamente' });
      setIsCorralModal(false);
      loadData();
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al registrar corral' });
    }
  };

  const handleCreateProveedor = async (e) => {
    e.preventDefault();
    try {
      await inventarioService.createProveedor(proveedorForm);
      setAlert({ type: 'success', message: 'Proveedor registrado exitosamente' });
      setIsProveedorModal(false);
      loadData();
    } catch (err) {
      setAlert({ type: 'danger', message: err.message || 'Error al registrar proveedor' });
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 700 }}>Corrales y Proveedores</h1>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            Infraestructura de corrales y catálogo de proveedores. La gestión de raciones e insumos se realiza en{' '}
            <Link to="/alimentacion" style={{ color: 'var(--primary-emerald)', fontWeight: 600 }}>
              Alimentación y Stock
            </Link>.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <Link to="/alimentacion" className="btn btn-secondary">
            🌾 Ir a Alimentación y Stock
          </Link>
          {canManage && (
            <>
              <button className="btn btn-primary" onClick={() => setIsCorralModal(true)}>
                🏠 Nuevo Corral
              </button>
              {isAdmin && (
                <button className="btn btn-secondary" onClick={() => setIsProveedorModal(true)}>
                  🚚 Nuevo Proveedor
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <Alert type={alert?.type} message={alert?.message} onClose={() => setAlert(null)} />

      {/* Indicadores */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: '#dcfce7', color: '#16a34a' }}>
            🏠
          </div>
          <div>
            <div className="stat-value">{corrales.length}</div>
            <div className="stat-label">Corrales Disponibles</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon-wrapper" style={{ background: '#e0f2fe', color: '#0284c7' }}>
            🚚
          </div>
          <div>
            <div className="stat-value">{proveedores.length}</div>
            <div className="stat-label">Proveedores Aliados</div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
        <button
          className={`btn ${activeTab === 'corrales' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setActiveTab('corrales')}
        >
          🏠 Corrales ({corrales.length})
        </button>
        <button
          className={`btn ${activeTab === 'proveedores' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setActiveTab('proveedores')}
        >
          🚚 Proveedores ({proveedores.length})
        </button>
      </div>

      {activeTab === 'corrales' && (
        <div className="table-card">
          <div className="table-wrapper">
            {loading ? (
              <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Cargando corrales...</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Nombre Corral</th>
                    <th>Capacidad Animales</th>
                    <th>Tipo Alimentación</th>
                    <th>Estado Limpieza</th>
                    <th>Ubicación</th>
                  </tr>
                </thead>
                <tbody>
                  {corrales.length === 0 ? (
                    <tr>
                      <td colSpan="5" style={{ textAlign: 'center', padding: '2rem' }}>
                        No hay corrales registrados.
                      </td>
                    </tr>
                  ) : (
                    corrales.map((cr) => {
                      const cId = cr.id_corral || cr.id;
                      return (
                        <tr key={cId}>
                          <td style={{ fontWeight: 600 }}>{cr.nombre}</td>
                          <td>{cr.capacidad} cerdos</td>
                          <td>{cr.tipo_alimentacion}</td>
                          <td>
                            <span className={`status-pill ${cr.estado_limpieza?.toLowerCase() === 'limpio' ? 'limpio' : 'regular'}`}>
                              {cr.estado_limpieza || 'Limpio'}
                            </span>
                          </td>
                          <td>{cr.ubicacion || 'Principal'}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {activeTab === 'proveedores' && (
        <div className="table-card">
          <div className="table-wrapper">
            {loading ? (
              <p style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Cargando proveedores...</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Nombre Proveedor</th>
                    <th>Teléfono</th>
                    <th>Correo</th>
                    <th>Dirección</th>
                  </tr>
                </thead>
                <tbody>
                  {proveedores.length === 0 ? (
                    <tr>
                      <td colSpan="4" style={{ textAlign: 'center', padding: '2rem' }}>
                        No hay proveedores registrados.
                      </td>
                    </tr>
                  ) : (
                    proveedores.map((pr) => (
                      <tr key={pr.id}>
                        <td style={{ fontWeight: 600 }}>{pr.nombre}</td>
                        <td>{pr.telefono || '-'}</td>
                        <td>{pr.email || '-'}</td>
                        <td>{pr.direccion || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Modal Corral */}
      <Modal isOpen={isCorralModal} onClose={() => setIsCorralModal(false)} title="Registrar Corral">
        <form onSubmit={handleCreateCorral}>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Nombre del Corral</label>
              <input
                type="text"
                className="form-control"
                required
                value={corralForm.nombre}
                onChange={(e) => setCorralForm({ ...corralForm, nombre: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Capacidad (Animales)</label>
              <input
                type="number"
                className="form-control"
                required
                value={corralForm.capacidad}
                onChange={(e) => setCorralForm({ ...corralForm, capacidad: e.target.value })}
              />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Tipo de Alimentación</label>
            <input
              type="text"
              className="form-control"
              value={corralForm.tipo_alimentacion}
              onChange={(e) => setCorralForm({ ...corralForm, tipo_alimentacion: e.target.value })}
            />
          </div>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Estado de Limpieza</label>
              <select
                className="form-control"
                value={corralForm.estado_limpieza}
                onChange={(e) => setCorralForm({ ...corralForm, estado_limpieza: e.target.value })}
              >
                <option value="Limpio">Limpio</option>
                <option value="Regular">Regular</option>
                <option value="Requiere Aseo">Requiere Aseo</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Ubicación</label>
              <input
                type="text"
                className="form-control"
                value={corralForm.ubicacion}
                onChange={(e) => setCorralForm({ ...corralForm, ubicacion: e.target.value })}
              />
            </div>
          </div>
          <div className="modal-footer" style={{ padding: '1rem 0 0' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsCorralModal(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Guardar Corral
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Proveedor */}
      <Modal isOpen={isProveedorModal} onClose={() => setIsProveedorModal(false)} title="Registrar Proveedor">
        <form onSubmit={handleCreateProveedor}>
          <div className="form-group">
            <label className="form-label">Nombre del Proveedor / Empresa</label>
            <input
              type="text"
              className="form-control"
              required
              value={proveedorForm.nombre}
              onChange={(e) => setProveedorForm({ ...proveedorForm, nombre: e.target.value })}
            />
          </div>
          <div className="form-grid-2">
            <div className="form-group">
              <label className="form-label">Teléfono de Contacto</label>
              <input
                type="text"
                className="form-control"
                value={proveedorForm.telefono}
                onChange={(e) => setProveedorForm({ ...proveedorForm, telefono: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Correo Electrónico</label>
              <input
                type="email"
                className="form-control"
                value={proveedorForm.email}
                onChange={(e) => setProveedorForm({ ...proveedorForm, email: e.target.value })}
              />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Dirección</label>
            <input
              type="text"
              className="form-control"
              value={proveedorForm.direccion}
              onChange={(e) => setProveedorForm({ ...proveedorForm, direccion: e.target.value })}
            />
          </div>
          <div className="modal-footer" style={{ padding: '1rem 0 0' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsProveedorModal(false)}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary">
              Guardar Proveedor
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
