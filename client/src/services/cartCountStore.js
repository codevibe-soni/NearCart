import api from './api';

let cachedCount = 0;
let hasFetched = false;
let inFlightPromise = null;
const listeners = new Set();

const notify = (count) => {
  listeners.forEach((cb) => cb(count));
};

export const setSharedCartCount = (count) => {
  const normalized = Number.isFinite(count) ? Math.max(0, count) : 0;
  cachedCount = normalized;
  hasFetched = true;
  notify(normalized);
};

export const resetSharedCartCount = () => {
  cachedCount = 0;
  hasFetched = false;
  inFlightPromise = null;
  notify(0);
};

export const fetchSharedCartCount = async (force = false) => {
  if (hasFetched && !force) {
    return cachedCount;
  }
  if (inFlightPromise) {
    return inFlightPromise;
  }

  inFlightPromise = api
    .get('/cart')
    .then((res) => {
      if (res?.success && res?.data && Array.isArray(res.data.items)) {
        const count = res.data.items.reduce((acc, item) => acc + (item.quantity || 1), 0);
        setSharedCartCount(count);
        return count;
      }
      setSharedCartCount(0);
      return 0;
    })
    .catch(() => {
      return cachedCount;
    })
    .finally(() => {
      inFlightPromise = null;
    });

  return inFlightPromise;
};

export const subscribeCartCount = (callback) => {
  listeners.add(callback);
  return () => listeners.delete(callback);
};

if (typeof window !== 'undefined') {
  window.addEventListener('nearcart:cart-mutated', (event) => {
    const items = event?.detail?.items;
    if (Array.isArray(items)) {
      const count = items.reduce((acc, item) => acc + (item.quantity || 1), 0);
      setSharedCartCount(count);
    } else {
      fetchSharedCartCount(true);
    }
  });
}
