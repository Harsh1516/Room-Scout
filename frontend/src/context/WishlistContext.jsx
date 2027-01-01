import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from './AuthContext';
import { wishlistAPI } from '../services/api';
import { toast } from './ToastContext';
import { haptic } from '../utils/haptics';

const WishlistContext = createContext();
const WISHLIST_CACHE_PREFIX = 'stayin_wishlist_';

function getWishlistCacheKey(userKey) {
  return userKey ? `${WISHLIST_CACHE_PREFIX}${userKey}` : '';
}

function readCachedWishlist(userKey) {
  if (!userKey || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getWishlistCacheKey(userKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isWishlistItemLive) : [];
  } catch {
    return [];
  }
}

function writeCachedWishlist(userKey, list) {
  if (!userKey || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(getWishlistCacheKey(userKey), JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

function isWishlistItemLive(item) {
  if (!item || !item._id) return false;
  if (item.isPublished === false) return false;
  const hostStatus =
    item.hostId && typeof item.hostId === 'object' ? item.hostId.status : null;
  if (hostStatus && hostStatus !== 'Approved' && !(hostStatus === 'Active' && item.isApproved === true)) {
    return false;
  }
  return true;
}

function applyStayPresence(list, stay, shouldInclude) {
  const stayId = String(stay?._id || '');
  if (!stayId) return list;
  const exists = list.some((item) => String(item._id) === stayId);
  if (shouldInclude) {
    return exists ? list : [stay, ...list];
  }
  return exists ? list.filter((item) => String(item._id) !== stayId) : list;
}

export function WishlistProvider({ children }) {
  const { user, isAuthenticated } = useAuth();
  const [isWishlistOpen, setIsWishlistOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [wishlist, setWishlist] = useState([]);

  // Stable key so AuthContext background token refreshes don't re-trigger fetches for the same user
  const userKey = isAuthenticated && user ? String(user._id || user.email || '') : '';

  const wishlistRef = useRef([]);
  const pendingOpsRef = useRef(new Map());
  const fetchSeqRef = useRef(0);
  const mutationSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const lastFetchAtRef = useRef(0);
  const lastMutationAtRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const commitWishlist = useCallback((updater) => {
    setWishlist((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      wishlistRef.current = next;
      if (userKey) {
        writeCachedWishlist(userKey, next);
      }
      return next;
    });
  }, [userKey]);

  const reconcileWithPending = useCallback((serverList) => {
    const pending = pendingOpsRef.current;
    if (pending.size === 0) return serverList;
    let merged = serverList;
    for (const [id, op] of pending.entries()) {
      if (op.desiredInWishlist && op.stay) {
        merged = applyStayPresence(merged, op.stay, true);
      } else {
        merged = merged.filter((item) => String(item._id) !== id);
      }
    }
    return merged;
  }, []);

  // Clear legacy localStorage keys to ensure data is strictly in the database
  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        Object.keys(localStorage).forEach((key) => {
          if (key.startsWith('mal_practice_wishlist')) {
            localStorage.removeItem(key);
          }
        });
      }
    } catch {
      // ignore
    }
  }, []);

  // Fetch wishlist directly from database whenever authenticated user identity changes
  const fetchWishlist = useCallback(async (force = false) => {
    if (!userKey) {
      lastFetchAtRef.current = 0;
      lastMutationAtRef.current = 0;
      pendingOpsRef.current.clear();
      fetchSeqRef.current += 1;
      mutationSeqRef.current += 1;
      commitWishlist([]);
      return;
    }

    // Never fire a competing GET while a local add/remove mutation is in flight
    if (pendingOpsRef.current.size > 0) {
      return;
    }

    const now = Date.now();
    if (!force && lastFetchAtRef.current > 0 && now - lastFetchAtRef.current < 30 * 1000) {
      return;
    }

    const startFetchSeq = ++fetchSeqRef.current;
    const startMutationSeq = mutationSeqRef.current;

    try {
      setLoading(true);
      const res = await wishlistAPI.getWishlist();
      if (!mountedRef.current) return;

      // Ignore responses overtaken by a newer fetch or a local toggle/removal mutation
      if (
        startFetchSeq !== fetchSeqRef.current ||
        startMutationSeq !== mutationSeqRef.current ||
        pendingOpsRef.current.size > 0
      ) {
        return;
      }

      const list = Array.isArray(res)
        ? res
        : (Array.isArray(res?.wishlist) ? res.wishlist : (Array.isArray(res?.data) ? res.data : []));

      const liveApprovedList = list.filter(isWishlistItemLive);
      lastFetchAtRef.current = Date.now();
      commitWishlist(reconcileWithPending(liveApprovedList));
    } catch (err) {
      console.warn('Failed to load wishlist from database:', err);
    } finally {
      if (mountedRef.current && startFetchSeq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, [userKey, commitWishlist, reconcileWithPending]);

  useEffect(() => {
    if (userKey) {
      const cached = readCachedWishlist(userKey);
      if (cached.length > 0) {
        commitWishlist(cached);
      }
    }
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) fetchWishlist(true);
    });
    return () => {
      cancelled = true;
    };
  }, [userKey, commitWishlist, fetchWishlist]);

  // Re-fetch whenever wishlist drawer is opened (skip if freshly loaded/mutated or mutation in flight)
  useEffect(() => {
    if (!isWishlistOpen || !userKey) return undefined;
    if (pendingOpsRef.current.size > 0) return undefined;
    const now = Date.now();
    if (now - lastFetchAtRef.current < 5 * 1000 || now - lastMutationAtRef.current < 10 * 1000) {
      return undefined;
    }
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) fetchWishlist(true);
    });
    return () => {
      cancelled = true;
    };
  }, [isWishlistOpen, userKey, fetchWishlist]);

  // Real-time synchronization across tabs and host/admin actions
  useEffect(() => {
    if (!userKey) return;

    const handleForceSync = () => fetchWishlist(true);
    const handlePassiveSync = () => {
      if (typeof window !== 'undefined' && window.location.pathname.startsWith('/host/upload')) return;
      fetchWishlist(false);
    };

    window.addEventListener('stayhub_admin_sync', handleForceSync);
    window.addEventListener('stayhub_rooms_updated', handleForceSync);
    window.addEventListener('stayin:server_awake', handleForceSync);
    window.addEventListener('focus', handlePassiveSync);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        if (typeof window !== 'undefined' && window.location.pathname.startsWith('/host/upload')) return;
        fetchWishlist(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('stayhub_live_channel');
        bc.onmessage = (event) => {
          if (
            event.data?.type === 'HOST_APPROVED' ||
            event.data?.type === 'STAY_UPDATED' ||
            event.data?.type === 'ROOMS_UPDATED'
          ) {
            fetchWishlist(true);
          }
        };
      }
    } catch {
      // ignore BroadcastChannel error
    }

    return () => {
      window.removeEventListener('stayhub_admin_sync', handleForceSync);
      window.removeEventListener('stayhub_rooms_updated', handleForceSync);
      window.removeEventListener('stayin:server_awake', handleForceSync);
      window.removeEventListener('focus', handlePassiveSync);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (bc) bc.close();
    };
  }, [userKey, fetchWishlist]);

  const toggleWishlist = async (stay) => {
    haptic.tap();
    if (!stay) return;
    const stayId = String(stay._id || '');
    if (!stayId) return;

    if (!userKey) {
      toast.info('Sign in to save to Wishlist');
      return;
    }

    // Prevent rapid double-taps / overlapping requests for the same stay
    if (pendingOpsRef.current.has(stayId)) {
      return;
    }

    const exists = wishlistRef.current.some((item) => String(item._id) === stayId);
    const desiredInWishlist = !exists;

    pendingOpsRef.current.set(stayId, { desiredInWishlist, stay });
    mutationSeqRef.current += 1;

    // Optimistic UI update
    commitWishlist((prev) => applyStayPresence(prev, stay, desiredInWishlist));

    // Persist idempotent target state to database
    try {
      const res = await wishlistAPI.toggleWishlist(stay, desiredInWishlist ? 'add' : 'remove');
      const now = Date.now();
      lastFetchAtRef.current = now;
      lastMutationAtRef.current = now;
      if (mountedRef.current && res && typeof res.inWishlist === 'boolean' && res.inWishlist !== desiredInWishlist) {
        commitWishlist((prev) => applyStayPresence(prev, stay, res.inWishlist));
      }
    } catch (err) {
      console.error('Database wishlist sync error:', err);
      toast.error(err.message || 'Failed to update wishlist.');
      if (mountedRef.current) {
        commitWishlist((prev) => applyStayPresence(prev, stay, exists));
      }
    } finally {
      pendingOpsRef.current.delete(stayId);
      mutationSeqRef.current += 1;
    }
  };

  const removeFromWishlist = async (stayId) => {
    if (!stayId) return;
    const targetId = String(stayId);

    if (pendingOpsRef.current.has(targetId)) {
      return;
    }

    const previousItem = wishlistRef.current.find((item) => String(item._id) === targetId) || null;
    pendingOpsRef.current.set(targetId, { desiredInWishlist: false, stay: previousItem });
    mutationSeqRef.current += 1;

    // Optimistic UI update
    commitWishlist((prev) => prev.filter((item) => String(item._id) !== targetId));

    // Persist removal in database
    try {
      await wishlistAPI.removeFromWishlist(targetId);
      const now = Date.now();
      lastFetchAtRef.current = now;
      lastMutationAtRef.current = now;
    } catch (err) {
      console.error('Database wishlist removal error:', err);
      toast.error(err.message || 'Failed to update wishlist.');
      if (mountedRef.current && previousItem) {
        commitWishlist((prev) => applyStayPresence(prev, previousItem, true));
      }
    } finally {
      pendingOpsRef.current.delete(targetId);
      mutationSeqRef.current += 1;
    }
  };

  const isInWishlist = (stayId) => {
    if (!stayId) return false;
    const targetId = String(stayId);
    return wishlist.some((item) => String(item._id) === targetId);
  };

  return (
    <WishlistContext.Provider
      value={{
        wishlist,
        loading,
        toggleWishlist,
        removeFromWishlist,
        isInWishlist,
        isWishlistOpen,
        setIsWishlistOpen,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
 const context = useContext(WishlistContext);
 if (!context) {
 throw new Error('useWishlist must be used within a WishlistProvider');
 }
 return context;
}

export default WishlistProvider;