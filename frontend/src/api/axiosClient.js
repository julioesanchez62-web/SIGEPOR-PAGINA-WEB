import axios from 'axios';

/**
 * Cliente HTTP centralizado con Axios para SIGEPOR
 * - En producción (Vercel) usa ruta relativa ('/api') para que vercel.json enrute /api/* hacia Serverless Functions
 * - En local usa VITE_API_URL o '/api' (con proxy de Vite en vite.config.js hacia http://localhost:3001)
 */

const rawBaseURL = import.meta.env.VITE_API_URL || '/api';
let formattedURL = String(rawBaseURL).trim();

// Solo anteponer https:// si se configuró un dominio externo sin protocolo (ignorar rutas relativas que inician con '/')
if (
  formattedURL &&
  !formattedURL.startsWith('/') &&
  !formattedURL.startsWith('http://') &&
  !formattedURL.startsWith('https://')
) {
  formattedURL = `https://${formattedURL}`;
}

const baseURL = formattedURL.endsWith('/') ? formattedURL.slice(0, -1) : formattedURL;

const axiosClient = axios.create({
  baseURL,
  withCredentials: false,
  headers: {
    'Content-Type': 'application/json'
  },
  timeout: 15000
});

// Callback global opcional para notificaciones de error en la UI
let globalErrorHandler = null;

export const setGlobalErrorHandler = (handler) => {
  globalErrorHandler = handler;
};

// Interceptor de Solicitudes: Adjuntar JWT automáticamente y evitar prefijos duplicados /api/api
axiosClient.interceptors.request.use(
  (config) => {
    if (config.url && config.url.startsWith('/api/') && baseURL.endsWith('/api')) {
      config.url = config.url.replace(/^\/api/, '');
    }
    const token = localStorage.getItem('sigepor_token') || sessionStorage.getItem('sigepor_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Interceptor de Respuestas: Procesamiento estricto de códigos HTTP
axiosClient.interceptors.response.use(
  (response) => {
    return response;
  },
  (error) => {
    const status = error.response ? error.response.status : null;
    let mensaje = 'Error de conexión con el servidor. Verifique su red.';

    if (error.response && error.response.data) {
      mensaje = error.response.data.message || error.response.data.error || error.response.data.mensaje || mensaje;
    } else if (error.message && error.message.includes('Network Error')) {
      mensaje = 'No se pudo establecer conexión con el servidor. Verifique su conexión a internet.';
    }

    if (status === 401) {
      console.warn('🔒 Error 401: No autenticado o credenciales incorrectas.');
      if (!window.location.pathname.includes('/login')) {
        localStorage.removeItem('sigepor_token');
        localStorage.removeItem('usuario_sigepor');
      }
    } else if (status === 403) {
      console.warn('⛔ Error 403: Permisos insuficientes (RBAC).');
    } else if (status === 404) {
      console.warn('🔍 Error 404: Recurso no encontrado.');
    } else if (status >= 500) {
      console.error('💥 Error 500: Fallo interno en el servidor backend o base de datos.');
      mensaje = `Error interno del servidor (HTTP ${status}): ${mensaje}`;
    }

    if (globalErrorHandler) {
      globalErrorHandler({
        status,
        message: mensaje
      });
    }

    return Promise.reject({
      status,
      message: mensaje,
      originalError: error
    });
  }
);

export default axiosClient;
