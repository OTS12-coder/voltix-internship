// backend/src/utils/rate-limit.js
// ---------------------------------------------------------------------------
// Simple in-memory rate limiter.
// Stores timestamps of requests per key and enforces a max number of
// requests within a sliding time window.
// ---------------------------------------------------------------------------

const stores = new Map();

function getStore(key, windowMs) {
  if (!stores.has(key)) {
    stores.set(key, { windowMs, timestamps: [] });
  }
  return stores.get(key);
}

export function checkRateLimit(key, maxRequests, windowMs) {
  const store = getStore(key, windowMs);
  const now = Date.now();
  store.timestamps = store.timestamps.filter((ts) => now - ts < windowMs);
  if (store.timestamps.length >= maxRequests) {
    return false;
  }
  store.timestamps.push(now);
  return true;
}

export function resetRateLimit(key) {
  stores.delete(key);
}
