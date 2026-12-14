import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth, ROLES } from '../context/AuthContext';
import './LoginPage.css';

const TICKER_ITEMS = [
  { tag: 'MERCADO:', text: 'El precio del cerdo en pie registra alza del 3.8% en el mercado nacional.' },
  { tag: 'BIOSEGURIDAD:', text: 'Nuevas pautas ICA 2026 para el control de peste porcina africana.' },
  { tag: 'TECNOLOGÍA:', text: 'Sensores de monitoreo térmico reducen mortalidad neonatal un 15%.' },
  { tag: 'NUTRICIÓN:', text: 'Alimentos balanceados de precisión bajan costos operativos.' }
];

const NEWS_CARDS = [
  {
    tag: 'Sanidad & Vacunas',
    tagClass: '',
    title: 'Avances en Vacunación Multivalente para Lechones',
    body: 'Nuevos esquemas de inmunización combinada reducen en un 40% la incidencia de problemas respiratorios en fase de destete.',
    date: '⏱️ Hace 2 horas • Sector Sanitario'
  },
  {
    tag: 'Nutrición Inteligente',
    tagClass: 'emerald',
    title: 'Estrategias de Alimentación de Precisión en Cerdas Lactantes',
    body: 'Uso de dosificadores automáticos con microchips incrementa la producción lechera y mantiene la condición corporal materna.',
    date: '⏱️ Hace 5 horas • Nutrición Porcina'
  },
  {
    tag: 'Trazabilidad QR',
    tagClass: 'violet',
    title: 'Normativa de Identificación Digital Obligatoria en Granjas',
    body: 'Entra en vigencia el estándar unificado de código QR y RFID para la movilización y exportación de carne porcina.',
    date: '⏱️ Ayer • Regulaciones Agro'
  },
  {
    tag: 'Biotecnología',
    tagClass: '',
    title: 'Selección Genómica Automatizada para Mayor Prolificidad',
    body: 'Algoritmos de IA integrados a bases de datos genealógicas optimizan el cruce de hembras hiperprolíficas.',
    date: '⏱️ Hace 2 días • Genética Porcina'
  }
];

export const LoginPage = () => {
  // ✅ TODA LA LÓGICA DE ESTADO INTACTA
  const [selectedRole, setSelectedRole] = useState(ROLES.ADMIN);
  const [identificador, setIdentificador] = useState('admin@sigepor.com');
  const [contraseña, setContraseña] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showLoginModal, setShowLoginModal] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const roleConfigs = [
    { id: ROLES.ADMIN,       label: 'Admin',       icon: '👑', defaultUser: 'admin@sigepor.com'    },
    { id: ROLES.VETERINARIO, label: 'Veterinario', icon: '🩺', defaultUser: 'vet@sigepor.com'      },
    { id: ROLES.EMPLEADO,    label: 'Empleado',    icon: '👷', defaultUser: 'operario@sigepor.com' },
    { id: ROLES.CLIENTE,     label: 'Cliente',     icon: '👤', defaultUser: 'cliente@sigepor.com'  }
  ];

  const activeRoleConfig = roleConfigs.find((r) => r.id === selectedRole) || roleConfigs[0];

  useEffect(() => {
    if (!showLoginModal) return;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setShowLoginModal(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const input = document.getElementById('loginIdentificador');
    if (input) {
      input.focus();
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showLoginModal]);

  // ✅ LÓGICA INTACTA: handleRoleSelect, handleSubmit, login(), navigate()
  const handleRoleSelect = (roleId, defaultEmail) => {
    setSelectedRole(roleId);
    setIdentificador(defaultEmail);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!identificador.trim() || !contraseña.trim()) {
      setError('Por favor complete usuario/correo y contraseña');
      return;
    }

    try {
      setLoading(true);
      const loggedUser = await login(identificador, contraseña);

      let defaultDestination = '/porcinos';
      if (Number(loggedUser?.idRol) === 3) {
        defaultDestination = '/vacunas';
      } else if (Number(loggedUser?.idRol) === 4) {
        defaultDestination = '/reportes';
      }

      const destination = location.state?.from?.pathname || defaultDestination;
      navigate(destination, { replace: true });
    } catch (err) {
      console.error('Error en login:', err);
      setError(err.message || 'Credenciales incorrectas. Verifique correo y contraseña.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="sigepor-login-page">
      {/* Navegación Superior Unificada */}
      <nav className="top-navbar">
        <div className="nav-left-group">
          <div className="logo-container-top">
            <div className="logo-frame-top">
              <img src="/images/logo.jpg" alt="SIGEPOR Logo" />
            </div>
            <span className="brand-title">
              SIGEPOR <span className="brand-year">2026</span>
            </span>
          </div>

          <div className="status-badge">
            <div className="pulse-dot" />
            <span>Sistema Activo • MySQL</span>
          </div>
        </div>

        <div className="nav-right-actions">
          <button
            type="button"
            className="btn-nav btn-login-modal"
            onClick={() => setShowLoginModal(true)}
          >
            Iniciar Sesión
          </button>
        </div>
      </nav>

      {/* Ticker de Noticias Rápidas en Movimiento Continuo */}
      <div className="news-ticker-bar">
        <div className="ticker-label">📡 LIVE FEED</div>
        <div className="ticker-track">
          {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
            <div key={idx} className="ticker-item">
              <span>{item.tag}</span>
              {item.text}
            </div>
          ))}
        </div>
      </div>

      {/* Pantalla de Bienvenida Centrada */}
      <section className="hero-section">
        <span className="hero-badge">🐖 SIGEPOR 2026 · GESTIÓN PORCÍCOLA</span>
        <h1>
          Control Integral de tu <span>Granja Porcina</span>
        </h1>
        <p className="hero-lead">
          Administra trazabilidad individual, sanidad y vacunas, reproducción, inventarios de alimento y reportes en tiempo real con sincronización inteligente.
        </p>

        <div className="hero-features">
          <div className="feature-card">
            <span className="feature-icon">🐷</span>
            <h3>Trazabilidad & Hato</h3>
            <p>Control de peso, raza, corrales y estado sanitario en un solo lugar.</p>
          </div>
          <div className="feature-card">
            <span className="feature-icon">💉</span>
            <h3>Sanidad & Vacunas</h3>
            <p>Calendarios de vacunación, diagnósticos médicos y alertas tempranas.</p>
          </div>
          <div className="feature-card">
            <span className="feature-icon">📡</span>
            <h3>Modo Offline PWA</h3>
            <p>Trabaja sin conexión con respaldo en IndexedDB y sincronización automática.</p>
          </div>
        </div>
      </section>

      {/* Sección de Noticias y Tendencias Porcinas (Carrusel Slider) */}
      <section className="news-slider-section">
        <div className="news-section-header">
          <h2>📰 Noticias & Actualidad Porcina 2026</h2>
          <p>Desplaza el cursor o presiona para pausar la lectura</p>
        </div>

        <div className="news-slider-container">
          {[...NEWS_CARDS, ...NEWS_CARDS].map((card, idx) => (
            <article key={idx} className="news-card">
              <div>
                <span className={`news-tag${card.tagClass ? ` ${card.tagClass}` : ''}`}>
                  {card.tag}
                </span>
                <h3>{card.title}</h3>
                <p>{card.body}</p>
              </div>
              <div className="news-date">{card.date}</div>
            </article>
          ))}
        </div>
      </section>

      {/* Sección de Información Beneficios */}
      <section className="info-section">
        <div className="info-container">
          <h2>¿Por qué elegir SIGEPOR?</h2>

          <div className="benefits-grid">
            <div className="benefit">
              <h4>✓ Fácil de Usar</h4>
              <p>Interfaz intuitiva diseñada para el porcicultor colombiano</p>
            </div>
            <div className="benefit">
              <h4>✓ Eficiente</h4>
              <p>Optimiza tu tiempo y recursos en la gestión diaria</p>
            </div>
            <div className="benefit">
              <h4>✓ Completo</h4>
              <p>Todas las herramientas que necesitas en un solo lugar</p>
            </div>
            <div className="benefit">
              <h4>✓ Confiable</h4>
              <p>Sistema robusto respaldado por tecnología moderna</p>
            </div>
          </div>
        </div>
      </section>

      {/* Pie de página */}
      <footer className="footer">
        <p>
          &copy; 2026 SIGEPOR - Todos los derechos reservados · Soporte oficial:{' '}
          <a href="mailto:sigeporsoporte@gmail.com" style={{ color: 'inherit', textDecoration: 'underline' }}>
            sigeporsoporte@gmail.com
          </a>
        </p>
      </footer>

      {/* Modal Emergente de Inicio de Sesión */}
      {showLoginModal && (
        <div
          className="login-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="loginModalTitle"
          onClick={() => setShowLoginModal(false)}
        >
          <div
            id="login-section"
            className="login-container-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="close-modal-btn"
              onClick={() => setShowLoginModal(false)}
              aria-label="Cerrar modal de inicio de sesión"
            >
              &times;
            </button>

            <div className="logo-login-container">
              <div className="logo-frame-login">
                <img src="/images/logo.jpg" alt="SIGEPOR Logo" />
              </div>
            </div>

            <h2 id="loginModalTitle" className="login-title">
              {activeRoleConfig.icon} INGRESO DE {activeRoleConfig.label.toUpperCase()}
            </h2>
            <p className="login-subtitle">
              Sistema de Gestión Integral Porcícola · Acceso RBAC
            </p>

            <p className="role-selector-label">Selecciona tu perfil de acceso:</p>
            <div className="role-selector-tabs">
              {roleConfigs.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`role-tab${selectedRole === r.id ? ' active' : ''}`}
                  onClick={() => handleRoleSelect(r.id, r.defaultUser)}
                >
                  <span style={{ fontSize: '1.1rem' }}>{r.icon}</span>
                  <span>{r.label}</span>
                </button>
              ))}
            </div>

            {/* Formulario de autenticación */}
            <form className="login-form" onSubmit={handleSubmit}>
              <div className="login-field">
                <label htmlFor="loginIdentificador">Correo electrónico o Usuario</label>
                <input
                  id="loginIdentificador"
                  type="text"
                  placeholder="ejemplo@sigepor.com"
                  autoComplete="username"
                  value={identificador}
                  onChange={(e) => setIdentificador(e.target.value)}
                  required
                />
              </div>

              <div className="login-field">
                <label htmlFor="loginPassword">Contraseña</label>
                <input
                  id="loginPassword"
                  type="password"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  value={contraseña}
                  onChange={(e) => setContraseña(e.target.value)}
                  required
                />
              </div>

              {/* Alerta de error justo encima del botón de envío */}
              {error && (
                <div className="alert alert-danger" style={{ marginBottom: '0.25rem' }}>
                  <span>⚠️ {error}</span>
                </div>
              )}

              <button
                type="submit"
                className="login-submit-btn"
                disabled={loading}
              >
                {loading ? '⏳ Verificando credenciales...' : '🔐 Iniciar Sesión'}
              </button>
            </form>

            <div className="login-card-footer">
              Control de Acceso RBAC · SIGEPOR 2026
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
