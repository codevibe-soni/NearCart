const PRODUCTION_ORIGINS = ['https://nearcart.pages.dev', 'http://localhost:4173'];

const DEFAULT_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:4173',
  'http://localhost:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:5174',
  'http://127.0.0.1:4173',
  'http://127.0.0.1:3000',
];

export const normalizeOrigin = (value) => {
  if (!value || typeof value !== 'string') return '';
  return value.trim().replace(/\/+$/, '');
};

export const parseEnvOrigins = (...values) =>
  values
    .filter(Boolean)
    .flatMap((raw) => String(raw).split(','))
    .map(normalizeOrigin)
    .filter(Boolean);

export const isLoopbackOrigin = (origin) => {
  if (!origin || typeof origin !== 'string') return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (parsed.username || parsed.password || parsed.origin !== origin) {
      return false;
    }
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]'
    );
  } catch {
    return false;
  }
};

export const buildAllowedOrigins = (env = process.env) => {
  const isProduction = env.NODE_ENV === 'production' || env.RENDER === 'true';

  const origins = new Set([
    ...PRODUCTION_ORIGINS.map(normalizeOrigin),
    ...parseEnvOrigins(env.CLIENT_URL, env.FRONTEND_URL, env.ALLOWED_ORIGINS),
    ...(!isProduction ? DEFAULT_DEV_ORIGINS.map(normalizeOrigin) : []),
  ]);

  // Wildcard origin cannot be combined securely with credentials: true
  origins.delete('*');
  return origins;
};

export const createCorsOptions = (env = process.env) => {
  const isProduction = env.NODE_ENV === 'production' || env.RENDER === 'true';
  const allowedOrigins = buildAllowedOrigins(env);

  return {
    origin: (origin, callback) => {
      // Allow requests without an Origin header (same-origin, curl, server-to-server, native clients)
      if (!origin) {
        return callback(null, true);
      }

      if (
        allowedOrigins.has(origin) ||
        (!isProduction && isLoopbackOrigin(origin))
      ) {
        return callback(null, true);
      }

      console.warn(`[CORS] Rejected origin: ${origin}`);
      const error = new Error('Not allowed by CORS');
      error.statusCode = 403;
      return callback(error);
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    optionsSuccessStatus: 200,
  };
};
