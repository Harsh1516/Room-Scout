import { authenticateSocket, getSocket } from '../services/socket';
import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { authAPI, adminAPI } from '../services/api';
import { clearAllHostCaches } from '../hooks/host/useHostDashboardData';
import { clearImagesFromIndexedDB } from '../utils/draftStorage';

const AuthContext = createContext();

// Helper to safely decode JWT payload in browser without external dependencies
export function decodeJwt(jwtToken) {
 try {
 if (!jwtToken || typeof jwtToken !== 'string') return null;
 const parts = jwtToken.split('.');
 if (parts.length !== 3) return null;
 const base64Url = parts[1];
 const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
 const jsonPayload = decodeURIComponent(
 window
 .atob(base64)
 .split('')
 .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
 .join('')
 );
 const parsed = JSON.parse(jsonPayload);
 // Discard expired tokens
 if (parsed.exp && parsed.exp * 1000 < Date.now()) {
 return null;
 }
 return parsed;
 } catch {
 return null;
 }
}

/**
 * Standardized User Schema Sanitizer for LocalStorage & Session State:
 * Strictly retains the 10 mandatory session fields:
 * [id, _id, name, email, phone, avatar, role, status, isApproved, hasProperty]
 * Automatically purges redundant duplicates:
 * (hostDetails nested clone, hasBeenApproved flag, __v versioning, createdAt/updatedAt DB timestamps)
 */
export function sanitizeUserSession(rawUserData) {
 if (!rawUserData || typeof rawUserData !== 'object') return null;
 const data = rawUserData.user || rawUserData;

 const _id = String(data._id || data.id || '').trim();
 if (!_id && !data.email) return null;

 const role = String(data.role || 'user').trim().toLowerCase();
 const isHost = role === 'host';
 const isAdmin = Boolean(data.isAdmin || role === 'admin');

 // Verification status and approval only apply to Hosts.
 // Regular users (guests) and Admins are always Active with full platform access.
 let status = 'Active';
 let isApproved = true;
 let hasProperty = false;

 if (isHost) {
 status = data.status || 'Pending Approval';
 isApproved = status === 'Approved';
 hasProperty = Boolean(data.hasProperty);
 }

 const hasPassword =
 typeof data.hasPassword === 'boolean'
 ? data.hasPassword
 : Boolean(data.password) || (data.authProvider === 'google' ? false : true);

 const sessionUser = {
 _id,
 name: data.name ? String(data.name).trim() : '',
 email: data.email ? String(data.email).trim().toLowerCase() : '',
 phone: data.phone ? String(data.phone).trim() : '',
 avatar: data.avatar || (isHost ? 'HO' : 'US'),
 ...(!isHost && data.aadharPhoto ? { aadharPhoto: String(data.aadharPhoto).trim() } : {}),
 role,
 status,
 isApproved,
 hasProperty,
 authProvider: data.authProvider || (data.googleId ? 'google' : 'local'),
 hasPassword,
 ...(isAdmin ? { isAdmin: true } : {}),
 };

 // Virtual in-memory getter for backward compatibility (non-enumerable: never saved to localStorage)
 Object.defineProperty(sessionUser, 'id', {
 get() {
 return this._id;
 },
 enumerable: false,
 configurable: true,
 });

 return sessionUser;
}

function isSameSessionUser(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a._id === b._id &&
    a.name === b.name &&
    a.email === b.email &&
    a.phone === b.phone &&
    a.avatar === b.avatar &&
    a.role === b.role &&
    a.status === b.status &&
    Boolean(a.isApproved) === Boolean(b.isApproved) &&
    Boolean(a.hasProperty) === Boolean(b.hasProperty) &&
    a.authProvider === b.authProvider &&
    Boolean(a.hasPassword) === Boolean(b.hasPassword) &&
    Boolean(a.isAdmin) === Boolean(b.isAdmin)
  );
}

// Shared helper to derive host approval strictly from verified host.status (never from hasProperty alone)
function mergeHostApprovalFromCheck(prev, hCheck) {
  if (!prev || !hCheck) return prev;
  const hasHostRecord = Boolean(hCheck?.host);
  const hostStatus = hasHostRecord
    ? hCheck.host.status || 'Pending Approval'
    : prev.status || 'Pending Approval';
  const isApproved = hostStatus === 'Approved';
  const hasProperty = Boolean(hCheck?.hasProperty);

  if (!hasHostRecord && !hasProperty) {
    return prev;
  }

  const nextUser = {
    ...prev,
    role: hasHostRecord ? 'host' : prev.role,
    status: hasHostRecord ? hostStatus : prev.status,
    isApproved: hasHostRecord ? isApproved : prev.isApproved,
    hasProperty,
  };
  return isSameSessionUser(prev, nextUser) ? prev : nextUser;
}

export function AuthProvider({ children }) {
 const [token, setToken] = useState(() => {
 try {
 return localStorage.getItem('stayin_token') || localStorage.getItem('stayhub_jwt_token') || null;
 } catch {
 return null;
 }
 });

 // Synchronously initialize user from local storage or decode from valid JWT token for 0ms hydration
 const [user, setUser] = useState(() => {
 try {
 const cached = localStorage.getItem('stayin_user');
 if (cached) {
 const parsed = JSON.parse(cached);
 const clean = sanitizeUserSession(parsed);
 if (clean) {
 // If cached data contains redundant legacy keys or stored id duplicate, auto-purge immediately
 if (
 parsed.id ||
 parsed.hostDetails ||
 parsed.__v !== undefined ||
 parsed.hasBeenApproved !== undefined ||
 (parsed.role !== 'host' && parsed.status === 'Pending Approval')
 ) {
 try {
 localStorage.setItem('stayin_user', JSON.stringify(clean));
 } catch {}
 }
 return clean;
 }
 }
 const rawToken = localStorage.getItem('stayin_token') || localStorage.getItem('stayhub_jwt_token');
 const decoded = decodeJwt(rawToken);
 if (decoded) {
 return sanitizeUserSession({
 _id: decoded.userId || decoded._id,
 name: decoded.name || '',
 email: decoded.email || '',
 role: decoded.role || 'user',
 isAdmin: Boolean(decoded.isAdmin),
 });
 }
 return null;
 } catch {
 return null;
 }
 });

 // Loading starts true only if a token is present and needs verification
 const [loading, setLoading] = useState(() => {
 try {
 const storedToken = localStorage.getItem('stayin_token') || localStorage.getItem('stayhub_jwt_token');
 return Boolean(storedToken);
 } catch {
 return false;
 }
 });

 // Sync token and user to localStorage and manage state
 const authEpochRef = useRef(0);

 const syncAuthState = useCallback((userData, jwtToken) => {
 try {
 authEpochRef.current += 1;
 // Auto-purge any legacy keys from storage
 localStorage.removeItem('mal_practice_user');
 localStorage.removeItem('stayhub_jwt_token');
 localStorage.removeItem('stayhub_auth_user');

 if (jwtToken) {
 localStorage.setItem('stayin_token', jwtToken);
 setToken(jwtToken);
 } else {
 localStorage.removeItem('stayin_token');
 setToken(null);
 }

 const cleanUser = sanitizeUserSession(userData);
      if (cleanUser) {
        try {
          const prevUserRaw = localStorage.getItem('stayin_user');
          if (prevUserRaw) {
            const prevUser = JSON.parse(prevUserRaw);
            const prevEmail = (prevUser?.email || '').trim().toLowerCase();
            const nextEmail = (cleanUser.email || '').trim().toLowerCase();
            if (prevEmail && nextEmail && prevEmail !== nextEmail) {
              clearAllHostCaches();
              try {
                sessionStorage.removeItem('stayhub_recent_bookings');
              } catch { /* ignore */ }
              localStorage.removeItem('stayin_host_upload_draft');
              localStorage.removeItem('stayin_upload_draft_guest');
              const keysToRemove = [];
              for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith('stayin_upload_draft_')) {
                  keysToRemove.push(k);
                }
              }
              keysToRemove.forEach((k) => localStorage.removeItem(k));
              clearImagesFromIndexedDB();
            }
          }
        } catch {}

        try {
          localStorage.setItem('stayin_user', JSON.stringify(cleanUser));
        } catch {}
        setUser(cleanUser);
      } else {
        localStorage.removeItem('stayin_user');
        localStorage.removeItem('stayhub_host_subscription_cache');
        try {
          sessionStorage.removeItem('stayhub_recent_bookings');
        } catch {}
        setUser(null);
        clearAllHostCaches();
        try {
          localStorage.removeItem('stayin_host_upload_draft');
          localStorage.removeItem('stayin_upload_draft_guest');
          const keysToRemove = [];
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith('stayin_upload_draft_')) {
              keysToRemove.push(k);
            }
          }
          keysToRemove.forEach((k) => localStorage.removeItem(k));
          clearImagesFromIndexedDB();
        } catch {}
      }
    } catch (e) {
 console.error('Failed to sync auth state:', e);
 }
 }, []);

  // Real-time WebSocket connection sync
  useEffect(() => {
    authenticateSocket(user);
    if (!user?.email) return;

    const socket = getSocket();
    const handleHostApproved = (payload) => {
      setUser((prev) => {
        if (!prev) return prev;
        const updated = {
          ...prev,
          role: 'host',
          status: 'Approved',
          isApproved: true,
          hasProperty: true,
        };
        try {
          localStorage.setItem('stayin_user', JSON.stringify(updated));
        } catch {}
        return updated;
      });
    };

    socket.on('host:approved', handleHostApproved);
    return () => {
      socket.off('host:approved', handleHostApproved);
    };
  }, [user?.email, user?._id, user?.status]);

 // Verify JWT token on initial load, on focus, and listen to session invalidation
 useEffect(() => {
 async function verifyToken() {
 // Auto-purge all legacy mal_practice and stayhub keys from localStorage
 try {
 [
 'mal_practice_user',
 'stayhub_hosts_updated',
 'stayhub_users_updated',
 'stayhub_slots_updated_at',
 'stayhub_rooms_updated',
 'stayhub_last_stay_id',
 'user_email',
 ].forEach((k) => localStorage.removeItem(k));

 Object.keys(localStorage).forEach((key) => {
 if (key.startsWith('stayhub_') && key !== 'stayhub_jwt_token' && key !== 'stayhub_host_subscription_cache') {
 // Migrate old approval notification flag to stayin_ prefix
 if (key.startsWith('stayhub_approved_notified_')) {
 const newKey = key.replace('stayhub_', 'stayin_');
 localStorage.setItem(newKey, 'true');
 }
 localStorage.removeItem(key);
 }
 });
 } catch {}

 if (localStorage.getItem('stayhub_jwt_token')) {
 if (!localStorage.getItem('stayin_token')) {
 localStorage.setItem('stayin_token', localStorage.getItem('stayhub_jwt_token'));
 }
 localStorage.removeItem('stayhub_jwt_token');
 }

 const storedToken = localStorage.getItem('stayin_token');
 if (!storedToken) {
 setUser(null);
 clearAllHostCaches();
 setLoading(false);
 return;
 }

 const verifyEpoch = authEpochRef.current;
 try {
 const profile = await authAPI.getProfile();
 if (authEpochRef.current !== verifyEpoch || !localStorage.getItem('stayin_token')) {
 return;
 }
 const resolvedProfile = profile?.user || profile;

 if (resolvedProfile && (resolvedProfile._id || resolvedProfile.email)) {
         const cleanProfile = sanitizeUserSession(resolvedProfile);
        setUser((prev) => {
          if (authEpochRef.current !== verifyEpoch) return prev;
          const updated = sanitizeUserSession({ ...(prev || {}), ...cleanProfile });
          if (isSameSessionUser(prev, updated)) return prev;
          try {
            localStorage.setItem('stayin_user', JSON.stringify(updated));
          } catch {}
          return updated;
        });

        // /api/auth/me already resolves status & hasProperty for role==='host'; only query summary when non-host
        if (cleanProfile?.email && cleanProfile.role !== 'host') {
          adminAPI.getHostByEmail(cleanProfile.email, { summary: 'true' }).then((hCheck) => {
            if (authEpochRef.current !== verifyEpoch || !localStorage.getItem('stayin_token')) return;
            if (hCheck?.hasProperty || hCheck?.host) {
              setUser((prev) => {
                if (!prev || authEpochRef.current !== verifyEpoch) return prev;
                const nextUser = mergeHostApprovalFromCheck(prev, hCheck);
                if (nextUser === prev) return prev;
                try {
                  localStorage.setItem('stayin_user', JSON.stringify(nextUser));
                } catch {}
                return nextUser;
              });
            }
          }).catch(() => {});
        }
 } else {
 syncAuthState(null, null);
 window.dispatchEvent(
 new CustomEvent('auth:account_deleted', {
 detail: { message: 'Account not found in database. Please log in.' },
 })
 );
 }
 } catch (err) {
 console.warn('Stored JWT token verification notice:', err.message);
 // Only wipe auth and show account deleted notice if server explicitly returned 401 or ACCOUNT_DELETED
 if (err.status === 401 || err?.data?.status === 'ACCOUNT_DELETED') {
 syncAuthState(null, null);
 window.dispatchEvent(
 new CustomEvent('auth:account_deleted', {
 detail: { message: err?.data?.message || 'Session expired or account not found. Please log in.' },
 })
 );
 }
 } finally {
 setLoading(false);
 }
 }

 verifyToken();

 const handleAccountDeleted = () => {
 syncAuthState(null, null);
 };

 const handleFocus = () => {
 if (typeof window !== 'undefined' && window.location.pathname.startsWith('/host/upload')) {
 return;
 }
 if (localStorage.getItem('stayin_token') || localStorage.getItem('stayhub_jwt_token')) {
 verifyToken();
 }
 };

 window.addEventListener('auth:account_deleted', handleAccountDeleted);
 window.addEventListener('focus', handleFocus);
 window.addEventListener('stayin:server_awake', handleFocus);

 return () => {
 window.removeEventListener('auth:account_deleted', handleAccountDeleted);
 window.removeEventListener('focus', handleFocus);
 window.removeEventListener('stayin:server_awake', handleFocus);
 };
 }, [syncAuthState]);

   const login = async ({ email, password, requiredRole, role, otp }) => {
    setLoading(true);
    try {
      const targetRole = requiredRole || role;
      const data = await authAPI.login({ email, password, requiredRole: targetRole, otp });
      if (data?.requiresOtp) {
        setLoading(false);
        return { success: true, requiresOtp: true, email: data.email, role: data.role, name: data.name, message: data.message };
      }
      const authToken = data.token || (data.user && data.user.token);
      if (authToken) {
        syncAuthState(data, authToken);
      }
      setLoading(false);
      return { success: true, data };
    } catch (error) {
      setLoading(false);
      return { success: false, message: error.message || 'Invalid Credentials' };
    }
  };

  const register = async ({ name, email, password, phone, role = 'user', otp }) => {
    setLoading(true);
    try {
      if (otp) {
        const data = await authAPI.verifyRegisterOtp({ email, otp });
        const authToken = data.token || (data.user && data.user.token);
        if (authToken) {
          syncAuthState(data, authToken);
        }
        setLoading(false);
        return { success: true, data };
      }
      const data = await authAPI.sendRegisterOtp({ name, email, password, phone, role });
      setLoading(false);
      return { success: true, requiresOtp: true, email: data.email, message: data.message };
    } catch (error) {
      setLoading(false);
      return { success: false, message: error.message || 'Registration failed. Please try again.' };
    }
  };

  const verifyLoginOtp = async ({ email, otp, requiredRole, role }) => {
    setLoading(true);
    try {
      const targetRole = requiredRole || role;
      const data = await authAPI.verifyLoginOtp({ email, otp, requiredRole: targetRole, role: targetRole });
      const authToken = data.token || (data.user && data.user.token);
      if (authToken) {
        syncAuthState(data, authToken);
      }
      setLoading(false);
      return { success: true, data };
    } catch (error) {
      setLoading(false);
      return { success: false, message: error.message || 'Verification failed. Please try again.' };
    }
  };

  const verifyRegisterOtp = async ({ email, otp }) => {
    setLoading(true);
    try {
      const data = await authAPI.verifyRegisterOtp({ email, otp });
      const authToken = data.token || (data.user && data.user.token);
      if (authToken) {
        syncAuthState(data, authToken);
      }
      setLoading(false);
      return { success: true, data };
    } catch (error) {
      setLoading(false);
      return { success: false, message: error.message || 'Verification failed. Please try again.' };
    }
  };

  const resendOtp = async ({ email, purpose, role }) => {
    try {
      const res = await authAPI.resendOtp({ email, purpose, role });
      return { success: true, message: res.message };
    } catch (error) {
      return { success: false, message: error.message || 'Failed to resend code.' };
    }
  };

  const loginWithGoogle = async ({ credential, accessToken, role = 'user' }) => {
 setLoading(true);
 try {
      const data = await authAPI.googleAuth({ credential, accessToken, role });
      const authToken = data.token || (data.user && data.user.token);
      if (authToken) {
        syncAuthState(data, authToken);
        const loginEpoch = authEpochRef.current;
        const googleEmail = data?.email || data?.user?.email;
        if (googleEmail) {
          adminAPI.getHostByEmail(googleEmail, { summary: 'true' }).then((hCheck) => {
            if (authEpochRef.current !== loginEpoch || !localStorage.getItem('stayin_token')) return;
            if (hCheck?.hasProperty || hCheck?.host) {
              setUser((prev) => {
                if (!prev || authEpochRef.current !== loginEpoch) return prev;
                const nextUser = mergeHostApprovalFromCheck(prev, hCheck);
                if (nextUser === prev) return prev;
                try {
                  localStorage.setItem('stayin_user', JSON.stringify(nextUser));
                } catch {}
                return nextUser;
              });
            }
          }).catch(() => {});
        }
      }
 setLoading(false);
 return { success: true, data };
 } catch (error) {
 setLoading(false);
 return { success: false, message: error.message || 'Google sign-in failed. Please try again.' };
 }
 };

 // Derive effective user with fallback to localStorage or decoded token
 const effectiveUser = useMemo(() => {
 if (user && (user._id || user.email)) return user;
 if (!token) return null;
 try {
 const cached = localStorage.getItem('stayin_user');
 if (cached) {
 const clean = sanitizeUserSession(JSON.parse(cached));
 if (clean) return clean;
 }
 const decoded = decodeJwt(token);
 if (decoded) {
 return sanitizeUserSession({
 _id: decoded.userId || decoded._id,
 name: decoded.name || '',
 email: decoded.email || '',
 role: decoded.role || 'user',
 isAdmin: Boolean(decoded.isAdmin),
 });
 }
 } catch {}
 return null;
 }, [user, token]);

 // Keep state synced if effectiveUser was recovered from token
 useEffect(() => {
 if (!user && effectiveUser) {
 setUser(effectiveUser);
 }
 }, [user, effectiveUser]);

 const logout = useCallback(async () => {
   syncAuthState(null, null);
   try {
     document.cookie = 'stayin_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
     document.cookie = 'stayhub_jwt_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
   } catch {}
   authenticateSocket(null);
   try {
     if (typeof sessionStorage !== 'undefined') {
       sessionStorage.removeItem('stayin_admin_key');
       Object.keys(sessionStorage)
         .filter((k) => k.startsWith('stayin_') || k.startsWith('stayhub_'))
         .forEach((k) => sessionStorage.removeItem(k));
     }
   } catch {}
   window.dispatchEvent(new Event('auth:logout'));
   window.dispatchEvent(new Event('stayhub_auth_changed'));
   try {
     await authAPI.logout();
   } catch {}
 }, [syncAuthState]);

 const updateUserSession = useCallback((updatedUser, newToken) => {
 try {
 const finalToken =
 newToken ||
 token ||
 (typeof localStorage !== 'undefined'
 ? localStorage.getItem('stayin_token') || localStorage.getItem('stayhub_jwt_token')
 : null);

 setUser((prevUser) => {
 const patch = typeof updatedUser === 'function' ? updatedUser(prevUser) : updatedUser;

 // Explicit null means logout
 if (patch === null) {
 syncAuthState(null, null);
 return null;
 }

 // Base user to merge: prevUser -> effectiveUser -> localStorage -> decoded token
 let baseUser = prevUser || effectiveUser;
 if (!baseUser && typeof localStorage !== 'undefined') {
 try {
 const cached = localStorage.getItem('stayin_user');
 if (cached) baseUser = JSON.parse(cached);
 } catch {}
 }
 if (!baseUser && finalToken) {
 const decoded = decodeJwt(finalToken);
 if (decoded) {
 baseUser = {
 _id: decoded.userId || decoded._id,
 name: decoded.name || '',
 email: decoded.email || '',
 role: decoded.role || 'user',
 isAdmin: Boolean(decoded.isAdmin),
 };
 }
 }

 const merged = {
 ...(baseUser || {}),
 ...(patch || {}),
 };

 const cleanUser = sanitizeUserSession(merged);
 if (cleanUser) {
 try {
 localStorage.setItem('stayin_user', JSON.stringify(cleanUser));
 } catch {}
 if (finalToken) {
 try {
 localStorage.setItem('stayin_token', finalToken);
 } catch {}
 setToken(finalToken);
 }
 return cleanUser;
 }

 return baseUser || null;
 });
 } catch (e) {
 console.error('Failed to update user session:', e);
 }
 }, [token, effectiveUser, syncAuthState]);

 const currentUser = user || effectiveUser;

 return (
 <AuthContext.Provider
 value={{
 user: currentUser,
 token,
 isAuthenticated: Boolean(currentUser && token),
 isHost: currentUser?.role === 'host' || Boolean(currentUser?.hasProperty),
 isGuest: currentUser?.role === 'user',
 isAdmin: currentUser?.role === 'admin',
 loading,
 login,
 loginWithGoogle,
 register,
 signup: register,
 verifyLoginOtp,
 verifyRegisterOtp,
 resendOtp,
 updateUserSession,
 logout,
 }}
 >
 {children}
 </AuthContext.Provider>
 );
}

export function useAuth() {
 const context = useContext(AuthContext);
 if (!context) {
 throw new Error('useAuth must be used within an AuthProvider');
 }
 return context;
}