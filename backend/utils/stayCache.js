/**
 * Short-lived in-memory cache for public stay listings and platform stats.
 * Eliminates repeated multi-second MongoDB Atlas round-trips across focus/304 checks,
 * while mutating controllers invalidate immediately on stay/host/booking changes.
 */
const DEFAULT_TTL_MS = 15 * 1000;
const MAX_CACHE_ENTRIES = 60;

const stayCacheStore = new Map();

export function getCachedStayResponse(key) {
  const entry = stayCacheStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    stayCacheStore.delete(key);
    return null;
  }
  return entry.value;
}

export function setCachedStayResponse(key, value, ttlMs = DEFAULT_TTL_MS) {
  if (!key) return;
  if (stayCacheStore.size >= MAX_CACHE_ENTRIES && !stayCacheStore.has(key)) {
    const oldestKey = stayCacheStore.keys().next().value;
    if (oldestKey !== undefined) stayCacheStore.delete(oldestKey);
  }
  stayCacheStore.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
}

export function invalidateStayCache() {
  stayCacheStore.clear();
}
