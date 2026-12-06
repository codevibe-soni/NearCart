const PUBLIC_PREFIX = 'nearcart:pub:';
const PRIVATE_PREFIX = 'nearcart:priv:';

const safeStorage = () => {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
};

export const readPublicCache = (key, maxAgeMs = 24 * 60 * 60 * 1000) => {
  const storage = safeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${PUBLIC_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== 'number') return null;
    if (Date.now() - parsed.ts > maxAgeMs) {
      storage.removeItem(`${PUBLIC_PREFIX}${key}`);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
};

export const writePublicCache = (key, data) => {
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.setItem(`${PUBLIC_PREFIX}${key}`, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // Ignore QuotaExceededError or private mode errors
  }
};

export const readPrivateCache = (accountKey, key, maxAgeMs = 24 * 60 * 60 * 1000) => {
  const storage = safeStorage();
  if (!storage || !accountKey) return null;
  try {
    const raw = storage.getItem(`${PRIVATE_PREFIX}${accountKey}:${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== 'number') return null;
    if (Date.now() - parsed.ts > maxAgeMs) {
      storage.removeItem(`${PRIVATE_PREFIX}${accountKey}:${key}`);
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
};

export const writePrivateCache = (accountKey, key, data) => {
  const storage = safeStorage();
  if (!storage || !accountKey) return;
  try {
    storage.setItem(`${PRIVATE_PREFIX}${accountKey}:${key}`, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // Ignore QuotaExceededError or private mode errors
  }
};

export const clearPrivateCaches = (exceptAccountKey = null) => {
  const storage = safeStorage();
  if (!storage) return;
  try {
    const keepPrefix = exceptAccountKey ? `${PRIVATE_PREFIX}${exceptAccountKey}:` : null;
    const keysToRemove = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k && k.startsWith(PRIVATE_PREFIX)) {
        if (!keepPrefix || !k.startsWith(keepPrefix)) {
          keysToRemove.push(k);
        }
      }
    }
    keysToRemove.forEach((k) => storage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
};
