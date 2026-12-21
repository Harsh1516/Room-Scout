/**
 * Short-lived bounded in-memory LRU cache + in-flight request deduplication
 * for public stay listings and platform stats.
 * Eliminates repeated multi-second MongoDB Atlas round-trips and thundering herds,
 * while mutating controllers invalidate immediately on stay/host/booking changes.
 */
const DEFAULT_TTL_MS = 15 * 1000;
const DEFAULT_STALE_MS = 45 * 1000;
const MAX_CACHE_ENTRIES = 60;

const stayCacheStore = new Map();
const inFlightStayQueries = new Map();

export function getCachedStayResponse(key) {
  const entry = stayCacheStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    stayCacheStore.delete(key);
    return null;
  }
  // Refresh LRU recency
  stayCacheStore.delete(key);
  stayCacheStore.set(key, entry);
  return entry.value;
}

export function setCachedStayResponse(key, value, ttlMs = DEFAULT_TTL_MS, staleMs = DEFAULT_STALE_MS) {
  if (!key) return;
  if (stayCacheStore.has(key)) {
    stayCacheStore.delete(key);
  } else if (stayCacheStore.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = stayCacheStore.keys().next().value;
    if (oldestKey !== undefined) stayCacheStore.delete(oldestKey);
  }
  const now = Date.now();
  stayCacheStore.set(key, {
    value,
    expiresAt: now + ttlMs,
    staleUntil: now + ttlMs + staleMs,
  });
}

/**
 * Deduplicates concurrent cache misses for the same key and optionally serves
 * stale data while revalidating in the background.
 */
export async function getOrFetchCachedStay(
  key,
  fetcher,
  { ttlMs = DEFAULT_TTL_MS, staleMs = DEFAULT_STALE_MS, allowStaleWhileRevalidate = false } = {}
) {
  const now = Date.now();
  const entry = stayCacheStore.get(key);

  if (entry && now <= entry.expiresAt) {
    stayCacheStore.delete(key);
    stayCacheStore.set(key, entry);
    return entry.value;
  }

  const triggerRefresh = () => {
    if (inFlightStayQueries.has(key)) return inFlightStayQueries.get(key);
    const p = Promise.resolve()
      .then(() => fetcher())
      .then((fresh) => {
        setCachedStayResponse(key, fresh, ttlMs, staleMs);
        return fresh;
      })
      .finally(() => {
        inFlightStayQueries.delete(key);
      });
    inFlightStayQueries.set(key, p);
    return p;
  };

  if (allowStaleWhileRevalidate && entry && now <= entry.staleUntil) {
    triggerRefresh().catch(() => {});
    return entry.value;
  }

  if (entry && now > entry.staleUntil) {
    stayCacheStore.delete(key);
  }

  return await triggerRefresh();
}

export function pruneExpiredStayCache() {
  const now = Date.now();
  let removed = 0;
  for (const [key, entry] of stayCacheStore.entries()) {
    if (now > entry.staleUntil) {
      stayCacheStore.delete(key);
      removed += 1;
    }
  }
  return removed;
}

export function invalidateStayCache() {
  stayCacheStore.clear();
  inFlightStayQueries.clear();
}
