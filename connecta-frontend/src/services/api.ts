// src/services/api.ts
import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 10000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('@connecta:token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const isAuthRoute = error.config?.url?.includes('/auth/login') || error.config?.url?.includes('/auth/register');
      if (!isAuthRoute) {
        localStorage.removeItem('@connecta:token');
        localStorage.removeItem('@connecta:user');
        window.dispatchEvent(new Event('connecta:unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);

export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3001';

export function getErrorMessage(err: unknown, fallback = 'Algo deu errado. Tente novamente.'): string {
  const anyErr = err as { response?: { data?: { error?: string; details?: { message: string }[] } } };
  return anyErr?.response?.data?.details?.[0]?.message || anyErr?.response?.data?.error || fallback;
}
