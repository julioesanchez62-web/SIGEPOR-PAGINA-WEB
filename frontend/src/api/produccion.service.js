import axiosClient from './axiosClient';

export const pesajesService = {
  getAll: async (porcinoId = null) => {
    const query = porcinoId ? `?porcino_id=${encodeURIComponent(porcinoId)}` : '';
    const response = await axiosClient.get(`/pesajes${query}`);
    return response.data;
  },

  getByPorcino: async (porcinoId) => {
    const response = await axiosClient.get(`/pesajes/porcino/${porcinoId}`);
    return response.data;
  },

  create: async (data) => {
    const response = await axiosClient.post('/pesajes', data);
    return response.data;
  },

  delete: async (id) => {
    const response = await axiosClient.delete(`/pesajes/${id}`);
    return response.data;
  }
};

export const lotesService = {
  getAll: async () => {
    const response = await axiosClient.get('/lotes');
    return response.data;
  },

  getById: async (id) => {
    const response = await axiosClient.get(`/lotes/${id}`);
    return response.data;
  },

  create: async (data) => {
    const response = await axiosClient.post('/lotes', data);
    return response.data;
  },

  update: async (id, data) => {
    const response = await axiosClient.put(`/lotes/${id}`, data);
    return response.data;
  },

  delete: async (id) => {
    const response = await axiosClient.delete(`/lotes/${id}`);
    return response.data;
  },

  assignPorcino: async (loteId, data) => {
    const response = await axiosClient.post(`/lotes/${loteId}/porcinos`, data);
    return response.data;
  },

  removePorcino: async (loteId, porcinoId) => {
    const response = await axiosClient.delete(`/lotes/${loteId}/porcinos/${porcinoId}`);
    return response.data;
  }
};

export const ciclosService = {
  getAll: async (estado = null) => {
    const query = estado ? `?estado=${encodeURIComponent(estado)}` : '';
    const response = await axiosClient.get(`/ciclos${query}`);
    return response.data;
  },

  getAlertas: async (dias = 15) => {
    const response = await axiosClient.get(`/ciclos/alertas?dias=${dias}`);
    return response.data;
  },

  create: async (data) => {
    const response = await axiosClient.post('/ciclos', data);
    return response.data;
  },

  update: async (id, data) => {
    const response = await axiosClient.put(`/ciclos/${id}`, data);
    return response.data;
  },

  delete: async (id) => {
    const response = await axiosClient.delete(`/ciclos/${id}`);
    return response.data;
  }
};

export const alimentacionService = {
  getAll: async () => {
    const response = await axiosClient.get('/alimentacion');
    return response.data;
  },

  create: async (data) => {
    const response = await axiosClient.post('/alimentacion', data);
    return response.data;
  },

  delete: async (id) => {
    const response = await axiosClient.delete(`/alimentacion/${id}`);
    return response.data;
  },

  getInsumos: async () => {
    const response = await axiosClient.get('/alimentacion/insumos');
    return response.data;
  },

  createInsumo: async (data) => {
    const response = await axiosClient.post('/alimentacion/insumos', data);
    return response.data;
  },

  updateInsumo: async (id, data) => {
    const response = await axiosClient.put(`/alimentacion/insumos/${id}`, data);
    return response.data;
  },

  deleteInsumo: async (id) => {
    const response = await axiosClient.delete(`/alimentacion/insumos/${id}`);
    return response.data;
  },

  registrarEntrada: async (insumoId, data) => {
    const response = await axiosClient.post(`/alimentacion/insumos/${insumoId}/entrada`, data);
    return response.data;
  },

  getMovimientos: async (insumoId = null) => {
    const query = insumoId ? `?insumo_id=${encodeURIComponent(insumoId)}` : '';
    const response = await axiosClient.get(`/alimentacion/movimientos${query}`);
    return response.data;
  }
};
