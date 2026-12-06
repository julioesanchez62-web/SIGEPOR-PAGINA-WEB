import React, { useState, useEffect, useRef } from 'react';
import './WhatsappSupportButton.css';

const WHATSAPP_NUMBER = '573227112827';
const WHATSAPP_DISPLAY_NUMBER = '+57 322 711 2827';
const SUPPORT_EMAIL = 'soporte.sigepor@granja.com';
const SUPPORT_MESSAGE =
  'Hola bienvenido a Sigepor cuentanos tu inconveniente y trabajeremos lo mas pronto para solucionarlo.';

const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(SUPPORT_MESSAGE)}`;

const WhatsappIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.771-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.312.045-.634.053-.974-.055-.498-.158-1.14-.424-1.956-1.149-.974-.864-1.579-1.854-1.83-2.193-.251-.339-.548-.895-.548-1.545 0-.65.34-1.002.498-1.172.158-.17.34-.213.453-.213.113 0 .226.002.327.007.107.006.251-.041.391.295.144.346.49 1.196.533 1.282.043.086.071.187.014.3-.057.114-.085.185-.17.284-.085.1-.179.224-.256.3-.085.085-.174.177-.075.347.099.17.441.728.948 1.179.652.58 1.201.76 1.371.845.17.085.27.071.369-.043.099-.113.424-.495.538-.665.113-.17.227-.142.382-.085.156.057.99.467 1.16.552.17.085.283.128.326.199.043.071.043.411-.101.816z" />
    <path d="M12 2C6.477 2 2 6.477 2 12c0 1.89.525 3.66 1.438 5.168L2.054 22l4.98-1.305A9.957 9.957 0 0012 22c5.523 0 10-4.477 10-10S17.523 2 12 2zm0 18.182a8.14 8.14 0 01-4.364-1.258l-.313-.186-2.955.775.789-2.881-.204-.325A8.136 8.136 0 013.818 12c0-4.512 3.67-8.182 8.182-8.182 4.512 0 8.182 3.67 8.182 8.182 0 4.512-3.67 8.182-8.182 8.182z" />
  </svg>
);

/**
 * Botón flotante global de soporte SIGEPOR por WhatsApp.
 * Replica el diseño .whatsapp-fab original y despliega un menú informativo
 * con enlace directo a la API oficial de WhatsApp.
 */
export const WhatsappSupportButton = () => {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={wrapperRef} className="whatsapp-support-wrapper">
      {isOpen && (
        <div
          id="sigepor-whatsapp-support-menu"
          className="whatsapp-support-card"
          role="dialog"
          aria-label="Información de soporte técnico SIGEPOR"
        >
          <div className="whatsapp-support-header">
            <div className="whatsapp-support-brand">
              <span className="whatsapp-support-badge">
                <WhatsappIcon />
              </span>
              <div>
                <div className="whatsapp-support-title">Soporte Técnico SIGEPOR</div>
                <div className="whatsapp-support-status">● Disponible 24/7</div>
              </div>
            </div>
            <button
              type="button"
              className="whatsapp-support-close"
              onClick={() => setIsOpen(false)}
              aria-label="Cerrar menú de soporte"
            >
              ✕
            </button>
          </div>

          <div className="whatsapp-support-body">
            <p className="whatsapp-support-desc">
              ¿Necesitas ayuda con el sistema? Escríbenos por WhatsApp o envía un correo a nuestro equipo de soporte.
            </p>

            <div className="whatsapp-support-info">
              <div className="whatsapp-support-info-row">
                <span className="whatsapp-support-info-label">Correo de Soporte</span>
                <span className="whatsapp-support-info-value">
                  <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
                </span>
              </div>
              <div className="whatsapp-support-info-row">
                <span className="whatsapp-support-info-label">Línea WhatsApp</span>
                <span className="whatsapp-support-info-value">{WHATSAPP_DISPLAY_NUMBER}</span>
              </div>
            </div>

            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="whatsapp-support-cta"
              onClick={() => setIsOpen(false)}
            >
              <WhatsappIcon />
              <span>Contactar por WhatsApp</span>
            </a>
          </div>
        </div>
      )}

      <button
        id="sigepor-whatsapp-fab"
        type="button"
        className={`whatsapp-fab${isOpen ? ' is-open' : ''}`}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label="Contactar soporte por WhatsApp"
        aria-expanded={isOpen}
        aria-controls="sigepor-whatsapp-support-menu"
      >
        {!isOpen && <span className="fab-tooltip">💬 Soporte WhatsApp 24/7</span>}
        <WhatsappIcon />
      </button>
    </div>
  );
};
