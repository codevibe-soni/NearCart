import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
  timeout: 25000, // 25s default; FormData uploads & custom callers can use longer timeouts
});

// Extend timeout automatically for FormData uploads unless caller specified one
api.interceptors.request.use((config) => {
  if (typeof FormData !== 'undefined' && config.data instanceof FormData && config.timeout === 25000) {
    config.timeout = 120000;
  }
  return config;
});

const AUTH_CREDENTIAL_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/google'];

// Response interceptor for error handling without crashing application
api.interceptors.response.use(
  (response) => {
    const method = (response.config?.method || 'get').toLowerCase();
    const requestUrl = response.config?.url || '';
    if (
      typeof window !== 'undefined' &&
      response.data?.success &&
      (requestUrl.startsWith('/cart') || (method === 'post' && requestUrl === '/orders'))
    ) {
      const items = response.data?.data?.items;
      if (Array.isArray(items) || method !== 'get') {
        window.dispatchEvent(new CustomEvent('nearcart:cart-mutated', { detail: { items } }));
      }
    }
    return response.data;
  },
  (error) => {
    const status = error.response?.status || 500;
    const isNetworkError = !error.response;
    const isTimeout = error.code === 'ECONNABORTED' || error.message?.toLowerCase().includes('timeout');
    const requestUrl = error.config?.url || '';

    const isCredentialAttempt = AUTH_CREDENTIAL_ENDPOINTS.some((ep) => requestUrl.includes(ep));
    const isMeEndpoint = requestUrl.includes('/auth/me');

    if (
      error.response?.status === 401 &&
      !isCredentialAttempt &&
      !isMeEndpoint &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent('nearcart:unauthorized', { detail: { url: requestUrl } }));
    }

    const formattedError = {
      message: error.response?.data?.message || error.message || 'An unexpected error occurred',
      status,
      isNetworkError,
      isTimeout,
      success: false,
    };
    return Promise.reject(formattedError);
  }
);

export const checkHealth = async () => {
  try {
    const data = await api.get('/health');
    return data;
  } catch (error) {
    console.error('Health check failed:', error);
    return { success: false, message: error.message || 'API Server unreachable' };
  }
};

export default api;
