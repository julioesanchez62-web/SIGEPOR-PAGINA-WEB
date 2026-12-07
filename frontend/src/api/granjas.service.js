import axiosClient from './axiosClient';

export const granjasService = {
  async getMiSuscripcion() {
    const res = await axiosClient.get('/api/suscripcion/mi');
    return res.data?.data;
  },

  async descargarRespaldoGranja() {
    const res = await axiosClient.get('/api/suscripcion/exportar', {
      responseType: 'blob'
    });
    const disposition = res.headers?.['content-disposition'] || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : `sigepor-respaldo-${new Date().toISOString().slice(0, 10)}.json`;

    const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
    return filename;
  },

  async getResumen() {
    const res = await axiosClient.get('/api/granjas/resumen');
    return res.data?.data;
  },

  async listarGranjas({ filtro = 'todos', search = '' } = {}) {
    const res = await axiosClient.get('/api/granjas', {
      params: { filtro, search }
    });
    return res.data?.data || [];
  },

  async crearGranja(payload) {
    const res = await axiosClient.post('/api/granjas', payload);
    return res.data?.data;
  },

  async actualizarGranja(id, payload) {
    const res = await axiosClient.patch(`/api/granjas/${id}`, payload);
    return res.data?.data;
  },

  async getPlanes() {
    const res = await axiosClient.get('/api/granjas/planes');
    return res.data?.data || [];
  },

  async actualizarPlan(id, payload) {
    const res = await axiosClient.patch(`/api/granjas/planes/${id}`, payload);
    return res.data?.data;
  },

  async getPagos(granjaId = null) {
    const res = await axiosClient.get('/api/granjas/pagos', {
      params: granjaId ? { granja_id: granjaId } : {}
    });
    return res.data?.data || [];
  },

  async activarPlan(id, payload) {
    const res = await axiosClient.post(`/api/granjas/${id}/activar`, payload);
    return res.data?.data;
  },

  async extenderSuscripcion(id, payload) {
    const res = await axiosClient.post(`/api/granjas/${id}/extender`, payload);
    return res.data?.data;
  },

  async suspenderGranja(id, payload = {}) {
    const res = await axiosClient.post(`/api/granjas/${id}/suspender`, payload);
    return res.data?.data;
  },

  async reanudarGranja(id) {
    const res = await axiosClient.post(`/api/granjas/${id}/reanudar`);
    return res.data?.data;
  },

  async ejecutarRecordatorios() {
    const res = await axiosClient.post('/api/granjas/recordatorios/ejecutar');
    return res.data?.data;
  }
};

export default granjasService;
