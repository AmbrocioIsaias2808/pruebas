import axios from 'axios';

const TOKEN_KEY = 'cpp-judge-token';

export const api = axios.create({ baseURL: '/api' });

api.interceptors.request.use((cfg) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  return cfg;
});

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function apiErrorMessage(err, fallback = 'Algo salió mal. Intenta de nuevo.') {
  return err?.response?.data?.error || fallback;
}
