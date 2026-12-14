import React, { useEffect, useState } from 'react';
import { ROLES, useAuth } from '../context/AuthContext';
import { granjasService } from '../api/granjas.service';
import './suscripciones.css';

export function SuscripcionBanner() {
  const { user, hasRole, isAuthenticated } = useAuth();
  const [info, setInfo] = useState(null);
  const [dismissed, setDismissed] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [exportMsg, setExportMsg] = useState('');

  useEffect(() => {
    let active = true;
    if (!isAuthenticated) {
      setInfo(null);
      return;
    }

    granjasService
      .getMiSuscripcion()
      .then((data) => {
        if (active) {
          setInfo(data);
          setDismissed(false);
        }
      })
      .catch(() => {
        // No bloquear el layout si falla la consulta informativa
      });

    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.granja_id]);

  if (!isAuthenticated || !info?.suscripcion) return null;

  const { granja, suscripcion, contacto_soporte: contactoSoporte } = info;
  const supportEmail = contactoSoporte || 'sigeporsoporte@gmail.com';
  const estado = suscripcion.estado;
  const dias = suscripcion.dias_restantes;
  const isAdmin = hasRole([ROLES.ADMIN]);

  // Ocultar banner para planes internos sin vencimiento (ej. Granja Principal)
  if (estado === 'activa' && suscripcion.sin_vencimiento) {
    return null;
  }

  // Ocultar si está activa con más de 7 días de margen
  if (estado === 'activa' && (dias === null || dias > 7)) {
    return null;
  }

  const isBlocking = estado === 'vencida' || estado === 'suspendida';
  if (dismissed && !isBlocking) return null;

  let variant = 'susc-banner--info';
  let titulo = `Suscripción ${granja?.nombre || 'Granja'}`;
  let detalle = '';

  if (estado === 'suspendida') {
    variant = 'susc-banner--danger';
    titulo = `Granja suspendida (${granja?.nombre || 'Tu granja'}) — Modo solo lectura`;
    detalle = `Puedes consultar tu información y descargar un respaldo completo en JSON, pero no crear, editar ni eliminar registros hasta reactivar la cuenta. Soporte y pagos: ${supportEmail}.`;
  } else if (estado === 'vencida') {
    variant = 'susc-banner--danger';
    titulo = `Tu suscripción venció el ${suscripcion.fecha_fin || ''} — Modo solo lectura`;
    detalle = `Conservas el 100% de tus datos. Puedes consultar y exportar un respaldo mientras gestionas la renovación escribiendo a ${supportEmail}.`;
  } else if (estado === 'demo') {
    const porVencer = dias !== null && dias <= 7;
    variant = porVencer ? 'susc-banner--warning' : 'susc-banner--info';
    titulo = porVencer
      ? `Periodo Demo por vencer (${dias === 0 ? 'vence hoy' : `${dias} día(s) restantes`})`
      : `Periodo Demo activo — ${dias ?? 30} día(s) restantes`;
    detalle = `Tu prueba gratuita en ${granja?.nombre || 'esta granja'} es válida hasta el ${suscripcion.fecha_fin}. Para activar un plan escribe a ${supportEmail}.`;
  } else if (estado === 'activa' && dias !== null && dias <= 7) {
    variant = 'susc-banner--warning';
    titulo = `Tu suscripción vence ${dias === 0 ? 'hoy' : `en ${dias} día(s)`} (${suscripcion.fecha_fin})`;
    detalle = `Renueva a tiempo escribiendo a ${supportEmail} para mantener el acceso completo sin pasar a modo solo lectura.`;
  }

  const handleExport = async () => {
    try {
      setDownloading(true);
      setExportMsg('');
      const file = await granjasService.descargarRespaldoGranja();
      setExportMsg(`Respaldo descargado: ${file}`);
    } catch (err) {
      setExportMsg(err?.message || 'No se pudo descargar el respaldo.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className={`susc-banner ${variant}`} role="status" aria-live="polite">
      <div className="susc-banner__text">
        <div className="susc-banner__title">
          <span>{isBlocking ? '🔒' : variant === 'susc-banner--warning' ? '⚠️' : 'ℹ️'}</span>
          <span>{titulo}</span>
        </div>
        <div className="susc-banner__sub">
          {detalle}
          {exportMsg ? ` • ${exportMsg}` : ''}
        </div>
      </div>

      <div className="susc-banner__actions">
        {isAdmin && (
          <button
            type="button"
            className="susc-banner__btn"
            onClick={handleExport}
            disabled={downloading}
          >
            {downloading ? 'Exportando...' : 'Descargar respaldo JSON'}
          </button>
        )}
        {!isBlocking && (
          <button
            type="button"
            className="susc-banner__close"
            onClick={() => setDismissed(true)}
            title="Ocultar aviso"
            aria-label="Ocultar aviso de suscripción"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}

export default SuscripcionBanner;
