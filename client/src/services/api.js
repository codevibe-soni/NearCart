import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const parsedTimeout = Number(import.meta.env.VITE_API_TIMEOUT_MS);
export const DEFAULT_API_TIMEOUT_MS =
  Number.isFinite(parsedTimeout) && parsedTimeout > 0 ? parsedTimeout : 60000;
export const UPLOAD_TIMEOUT_MS = 180000;

const RETRYABLE_GET_STATUSES = new Set([502, 503, 504]);
const MAX_GET_RETRIES = 1;
const GET_RETRY_DELAY_MS = 1500;

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
  timeout: DEFAULT_API_TIMEOUT_MS,
});

const AUTH_EXEMPT_WRITE_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/google', '/auth/logout'];

let sessionGuardState = {
  hasSessionHint: false,
  sessionVerified: false,
};

export const setApiSessionGuard = ({ hasSessionHint, sessionVerified }) => {
  sessionGuardState = {
    hasSessionHint: Boolean(hasSessionHint),
    sessionVerified: Boolean(sessionVerified),
  };
};

// Extend timeout for uploads/large payloads unless caller specified a custom timeout,
// and guard offline or unverified protected writes
api.interceptors.request.use((config) => {
  const method = (config.method || 'get').toLowerCase();
  const requestUrl = config.url || '';
  const isWrite = ['post', 'put', 'patch', 'delete'].includes(method);
  const isAuthExempt = AUTH_EXEMPT_WRITE_ENDPOINTS.some((ep) => requestUrl.startsWith(ep));

  if (isWrite && !isAuthExempt) {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const isUnverifiedReturningSession =
      sessionGuardState.hasSessionHint && !sessionGuardState.sessionVerified;

    if (isOffline || isUnverifiedReturningSession) {
      return Promise.reject({
        response: null,
        config,
        message: isOffline
          ? 'You are offline. Reconnect to perform this action.'
          : 'Session verification in progress. Please wait a moment and try again.',
        isOfflineBlocked: isOffline,
        isSessionUnverifiedBlocked: !isOffline,
      });
    }
  }

  const isFormData = typeof FormData !== 'undefined' && config.data instanceof FormData;
  const isLargeProfilePayload = requestUrl === '/auth/profile' && method === 'put';
  if ((isFormData || isLargeProfilePayload) && config.timeout === DEFAULT_API_TIMEOUT_MS) {
    config.timeout = UPLOAD_TIMEOUT_MS;
  }

  return config;
});

const AUTH_CREDENTIAL_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/google'];

const createCanceledError = (config) =>
  Object.assign(new axios.CanceledError('Request cancelled', config), {
    message: 'Request cancelled',
    status: 0,
    isNetworkError: false,
    isTimeout: false,
    isCanceled: true,
    isOfflineBlocked: false,
    success: false,
  });

const waitForRetry = (ms, signal, config) => {
  if (signal?.aborted) {
    return Promise.reject(createCanceledError(config));
  }

  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timerId);
      signal?.removeEventListener('abort', onAbort);
      reject(createCanceledError(config));
    };

    const timerId = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
};

// Response interceptor for safe GET retries, cancellation, and error normalization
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
  async (error) => {
    const config = error.config;
    const isCanceled = axios.isCancel(error) || error.code === 'ERR_CANCELED';
    const method = (config?.method || '').toLowerCase();
    const requestUrl = config?.url || '';
    const httpStatus = error.response?.status;
    const isNetworkError = !error.response && !isCanceled;
    const isTimeout =
      error.code === 'ECONNABORTED' ||
      Boolean(error.message?.toLowerCase().includes('timeout'));

    // Safe automatic retry ONLY for idempotent GET requests (never orders, payments, checkout, or mutations)
    const isMeEndpoint = requestUrl.includes('/auth/me');
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const retryCount = config?._retryCount || 0;
    const canRetryGet =
      Boolean(config) &&
      method === 'get' &&
      !isCanceled &&
      !isOffline &&
      !isMeEndpoint &&
      !config._noRetry &&
      !config.signal?.aborted &&
      retryCount < MAX_GET_RETRIES &&
      (isTimeout || isNetworkError || RETRYABLE_GET_STATUSES.has(httpStatus));

    if (canRetryGet) {
      config._retryCount = retryCount + 1;
      await waitForRetry(GET_RETRY_DELAY_MS, config.signal, config);
      if (config.signal?.aborted) {
        return Promise.reject(createCanceledError(config));
      }
      return api(config);
    }

    const status = httpStatus || 0;
    const isCredentialAttempt = AUTH_CREDENTIAL_ENDPOINTS.some((ep) => requestUrl.includes(ep));

    if (
      httpStatus === 401 &&
      !isCredentialAttempt &&
      !isMeEndpoint &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent('nearcart:unauthorized', { detail: { url: requestUrl } }));
    }

    let message = error.response?.data?.message || error.message || 'An unexpected error occurred';
    if (isCanceled) {
      message = 'Request cancelled';
    } else if (error.isOfflineBlocked || error.isSessionUnverifiedBlocked) {
      message = error.message;
    } else if (isTimeout) {
      message = 'Server is taking longer than expected to respond. Please try again.';
    } else if (isNetworkError) {
      message = 'Network error. Please check your internet connection.';
    }

    const formattedError = {
      message,
      status,
      isNetworkError,
      isTimeout,
      isCanceled,
      isOfflineBlocked: Boolean(error.isOfflineBlocked),
      isSessionUnverifiedBlocked: Boolean(error.isSessionUnverifiedBlocked),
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
