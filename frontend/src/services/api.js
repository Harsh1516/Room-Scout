const getApiBaseUrl = () => {
 if (typeof window !== 'undefined') {
 const { hostname } = window.location;
 const isLocalNetwork =
 hostname === 'localhost' ||
 hostname === '127.0.0.1' ||
 hostname.startsWith('192.168.') ||
 hostname.startsWith('10.') ||
 /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname) ||
 hostname.endsWith('.local');

 if (isLocalNetwork) {
 // When accessed on mobile or another device on the same local network (e.g. 192.168.x.x:5173),
 // target the backend running on the same host machine at port 5000
 return `http://${hostname}:5000/api`;
 }

 if (import.meta.env.VITE_API_URL && !import.meta.env.VITE_API_URL.includes('localhost')) {
 return import.meta.env.VITE_API_URL;
 }

 return 'https://stayin-backend.onrender.com/api';
 }

 return import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
};

export const API_BASE_URL = getApiBaseUrl();

const IS_REMOTE_BACKEND =
  typeof API_BASE_URL === 'string' &&
  !/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/i.test(API_BASE_URL);

// Background warm-up tracker so Render free-tier wakes before form submission
let lastWarmUpAt = 0;
let inFlightWarmUp = null;
let wakeMonitorTimer = null;
let inFlightWakePing = false;
let isServerSleeping = false;
let wakeSecondsLeft = 10;

const WAKE_INTERVAL_SECONDS = 10;

function emitWakeState(active, secondsLeft) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('stayin:wake_state', {
      detail: { active, secondsLeft },
    })
  );
}

export function markServerAwake() {
  const wasSleeping = isServerSleeping;
  isServerSleeping = false;
  wakeSecondsLeft = WAKE_INTERVAL_SECONDS;
  if (wakeMonitorTimer !== null) {
    clearInterval(wakeMonitorTimer);
    wakeMonitorTimer = null;
  }
  if (wasSleeping && typeof window !== 'undefined') {
    emitWakeState(false, 0);
    window.dispatchEvent(new CustomEvent('stayin:server_awake'));
    window.dispatchEvent(new CustomEvent('stayhub_rooms_updated', { detail: { sender: 'ServerWakeMonitor' } }));
  }
}

export function startServerWakeMonitor() {
  if (typeof window === 'undefined' || typeof fetch === 'undefined' || !IS_REMOTE_BACKEND) return;
  const isHostUploadPage = window.location.pathname.startsWith('/host/upload');
  isServerSleeping = true;
  if (wakeMonitorTimer !== null) return;

  wakeSecondsLeft = WAKE_INTERVAL_SECONDS;
  if (!isHostUploadPage) {
    emitWakeState(true, wakeSecondsLeft);
  }

  const pingHealth = async () => {
    if (inFlightWakePing) return;
    inFlightWakePing = true;
    try {
      const response = await fetch(`${API_BASE_URL}/health`, {
        method: 'GET',
        credentials: 'include',
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined,
      });
      if (response.ok) {
        markServerAwake();
      }
    } catch {
      // Backend still waking up; keep retrying without reloading on host upload form
    } finally {
      inFlightWakePing = false;
    }
  };

  pingHealth();

  wakeMonitorTimer = setInterval(() => {
    if (!isServerSleeping) return;
    const onHostUpload = typeof window !== 'undefined' && window.location.pathname.startsWith('/host/upload');
    wakeSecondsLeft -= 1;
    if (wakeSecondsLeft <= 0) {
      if (onHostUpload) {
        // Never force-reload the host property form while switching apps or editing
        wakeSecondsLeft = WAKE_INTERVAL_SECONDS;
        pingHealth();
        return;
      }
      emitWakeState(true, 0);
      clearInterval(wakeMonitorTimer);
      wakeMonitorTimer = null;
      window.location.reload();
      return;
    }
    if (!onHostUpload) {
      emitWakeState(true, wakeSecondsLeft);
    }
  }, 1000);
}

export function warmUpServer() {
  if (typeof fetch === 'undefined' || !IS_REMOTE_BACKEND) return Promise.resolve();
  const now = Date.now();
  if (inFlightWarmUp) return inFlightWarmUp;
  if (now - lastWarmUpAt < 30000) return Promise.resolve();

  lastWarmUpAt = now;
  inFlightWarmUp = fetch(`${API_BASE_URL}/health`, {
    method: 'GET',
    credentials: 'include',
    signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(65000) : undefined,
  })
    .catch(() => {})
    .finally(() => {
      inFlightWarmUp = null;
    });

  return inFlightWarmUp;
}

// In-flight request deduplication registry for simultaneous GET calls
const inFlightRequests = new Map();

export function clearInFlightApiRequests() {
  inFlightRequests.clear();
}

async function request(endpoint, options = {}) {
 const method = (options.method || 'GET').toUpperCase();
 const isGet = method === 'GET';
 const dedupeKey = isGet && !options.skipDedupe ? `${method}:${endpoint}` : null;

 if (dedupeKey && inFlightRequests.has(dedupeKey)) {
 return inFlightRequests.get(dedupeKey);
 }

 const maxAttempts = options.retryOnWake === false ? 1 : 2;
 const timeoutMs = options.timeoutMs || 25000;

 const executeRequest = async (attempt = 0) => {
 const token = localStorage.getItem('stayin_token') || localStorage.getItem('stayhub_jwt_token');
 const adminKey = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('stayin_admin_key') : null;

 const headers = {
 'Content-Type': 'application/json',
 ...(token ? { Authorization: `Bearer ${token}` } : {}),
 ...(adminKey ? { 'x-admin-key': adminKey } : {}),
 ...options.headers,
 };

 const timeoutSignal =
 typeof AbortSignal !== 'undefined' && AbortSignal.timeout
 ? AbortSignal.timeout(timeoutMs)
 : undefined;

 const config = {
 credentials: 'include',
 ...options,
 headers,
 signal: options.signal || timeoutSignal,
 };

 const slowWakeTimer =
 IS_REMOTE_BACKEND && options.wakePrompt !== false && typeof window !== 'undefined'
 ? window.setTimeout(() => {
 startServerWakeMonitor();
 }, 5500)
 : null;

 try {
 const response = await fetch(`${API_BASE_URL}${endpoint}`, config);

 let data = {};
 const contentType = response.headers.get('content-type') || '';
 const isJson = contentType.includes('application/json');
 if (isJson) {
 try {
 data = await response.json();
 } catch {
 data = {};
 }
 } else {
 const text = await response.text();
 data = { message: text };
 }

 if (!response.ok) {
 const isGatewayWakeResponse =
 !isJson &&
 ([502, 503, 504].includes(response.status) || /<html|<!doctype|<body/i.test(data.message || ''));

 if (isGatewayWakeResponse) {
 if (attempt + 1 < maxAttempts) {
 await new Promise((resolve) => setTimeout(resolve, 2000 * Math.pow(2, attempt)));
 return executeRequest(attempt + 1);
 }
 startServerWakeMonitor();
 const wakeError = new Error('Server is waking up from sleep (cold start). Please try again in a few seconds.');
 wakeError.status = 504;
 throw wakeError;
 }

 if (response.status === 429) {
 const rateLimitMessage = data.message || 'Too many requests from this IP. Please slow down.';
 const error = new Error(rateLimitMessage);
 error.status = 429;
 error.data = data;
 throw error;
 }

 if (data.status === 'ACCOUNT_DELETED' || response.status === 401) {
 if (data.status === 'ACCOUNT_DELETED' || (data.message && data.message.includes('Account not found'))) {
 localStorage.removeItem('stayin_token');
 localStorage.removeItem('stayhub_jwt_token');
 localStorage.removeItem('mal_practice_user');
 localStorage.removeItem('stayin_user');
 if (typeof window !== 'undefined') {
 window.dispatchEvent(
 new CustomEvent('auth:account_deleted', {
 detail: {
 message: data.message || 'Account not found in database. Please log in.',
 },
 })
 );
 }
 }
 }

 let errorMessage = data.extraDetails || data.message || 'API request failed';
 if (data.errors && Array.isArray(data.errors) && data.errors.length > 0) {
 errorMessage = data.errors.map((err) => err.message || `${err.field}: invalid`).join(', ');
 }
 const error = new Error(errorMessage);
 error.status = response.status;
 error.data = data;
 throw error;
 }

 if (isServerSleeping) {
 markServerAwake();
 }
 return data;
 } catch (error) {
 if (options.signal?.aborted) {
 throw error;
 }
 const isTimeout =
 error.name === 'TimeoutError' ||
 error.name === 'AbortError' ||
 error.message?.includes('timed out') ||
 error.message?.includes('timeout');

 if (isTimeout) {
 startServerWakeMonitor();
 const timeoutError = new Error('Server is waking up from sleep (cold start). Please try again in a few seconds.');
 timeoutError.status = 504;
 throw timeoutError;
 }
 if (
 (error.name === 'TypeError' && error.message && error.message.toLowerCase().includes('fetch')) ||
 error.message?.includes('NetworkError') ||
 error.message?.includes('Failed to fetch')
 ) {
 startServerWakeMonitor();
 const friendlyError = new Error(
 IS_REMOTE_BACKEND
 ? 'Server is waking up or unreachable right now. Please try again in a few seconds.'
 : 'Cannot connect to server. Please verify the backend is running on port 5000.'
 );
 friendlyError.status = 503;
 throw friendlyError;
 }
 console.error(`API Error [${endpoint}]:`, error.message);
 throw error;
 } finally {
 if (slowWakeTimer !== null) {
 window.clearTimeout(slowWakeTimer);
 }
 }
 };

 const reqPromise = executeRequest();

 if (dedupeKey) {
 inFlightRequests.set(dedupeKey, reqPromise);
 reqPromise.finally(() => {
 inFlightRequests.delete(dedupeKey);
 });
 }

 return reqPromise;
}

export const authAPI = {
 login: (credentials) =>
 request('/auth/login', {
 method: 'POST',
 body: JSON.stringify(credentials),
 }),

 googleAuth: ({ credential, accessToken, role }) =>
 request('/auth/google', {
 method: 'POST',
 body: JSON.stringify({ credential, accessToken, role }),
 }),

 register: (userData) =>
 request('/auth/register', {
 method: 'POST',
 body: JSON.stringify(userData),
 }),

  sendRegisterOtp: (userData) =>
    request('/auth/send-register-otp', {
      method: 'POST',
      body: JSON.stringify(userData),
    }),

  verifyRegisterOtp: ({ email, otp }) =>
    request('/auth/verify-register-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
    }),

  verifyLoginOtp: ({ email, otp, requiredRole, role }) =>
    request('/auth/verify-login-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp, requiredRole, role }),
    }),

  resendOtp: ({ email, purpose, role }) =>
    request('/auth/resend-otp', {
      method: 'POST',
      body: JSON.stringify({ email, purpose, role }),
    }),

 forgotPassword: ({ email, role }) =>
 request('/auth/forgot-password', {
 method: 'POST',
 body: JSON.stringify({ email, role }),
 }),

 updateProfile: (profileData) =>
 request('/auth/profile', {
 method: 'PUT',
 body: JSON.stringify(profileData),
 }),

 changePassword: ({ oldPassword, newPassword }) =>
 request('/auth/change-password', {
 method: 'PUT',
 body: JSON.stringify({ oldPassword, newPassword }),
 }),

 setPassword: ({ newPassword }) =>
 request('/auth/set-password', {
 method: 'POST',
 body: JSON.stringify({ newPassword }),
 }),

 deleteAccount: () =>
 request('/auth/delete-account', {
 method: 'DELETE',
 }),

 getProfile: () => request('/auth/me'),
 logout: () => request('/auth/logout', { method: 'POST' }).catch(() => {}),
};

export const staysAPI = {
 getStays: (queryParams = {}) => {
 const params = new URLSearchParams(queryParams).toString();
 return request(`/stays${params ? `?${params}` : ''}`);
 },

 getStayById: (id) => request(`/stays/${id}`),

 getUniversities: () => request('/stays/universities'),

 checkAvailability: (stayId, checkIn, checkOut) =>
 request(
 `/stays/${encodeURIComponent(stayId)}/availability?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}`
 ),

 createStay: (stayData) =>
 request('/stays', {
 method: 'POST',
 body: JSON.stringify(stayData),
 }),

 addReview: (stayId, reviewData) =>
 request(`/stays/${stayId}/reviews`, {
 method: 'POST',
 body: JSON.stringify(reviewData),
 }),

 updateReview: (stayId, reviewId, reviewData) =>
 request(`/stays/${stayId}/reviews/${reviewId}`, {
 method: 'PUT',
 body: JSON.stringify(reviewData),
 }),

 deleteReview: (stayId, reviewId) =>
 request(`/stays/${stayId}/reviews/${reviewId}`, {
 method: 'DELETE',
 }),

 updateRooms: (stayId, data) =>
 request(`/stays/${stayId}/rooms`, {
 method: 'PUT',
 body: JSON.stringify(data),
 }),

 resolveMapLink: (url) =>
 request('/stays/resolve-map-link', {
 method: 'POST',
 body: JSON.stringify({ url }),
 }),

 // Add this new method:
 getHostProperties: () => request('/stays/host/my-properties'),

 getPublicStats: () => request('/stays/public-stats'),

  resetRevenue: (stayId, data = {}) =>
    request(`/stays/${stayId}/reset-revenue`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getPropertyManager: (stayId) =>
    request(`/stays/${stayId}/manager`),

  updatePropertyManager: (stayId, data = {}) =>
    request(`/stays/${stayId}/manager`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
};

export const managersAPI = {
  getInviteInfo: (token) =>
    request(`/managers/invite-info?token=${encodeURIComponent(token || '')}`),

  acceptInvite: (payload = {}) =>
    request('/managers/accept-invite', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMyRequests: () => request('/managers/my-requests'),

  acceptRequest: (assignmentId) =>
    request(`/managers/requests/${assignmentId}/accept`, {
      method: 'POST',
    }),

  declineRequest: (assignmentId) =>
    request(`/managers/requests/${assignmentId}/decline`, {
      method: 'POST',
    }),

  openDashboard: (assignmentId) =>
    request(`/managers/requests/${assignmentId}/open-dashboard`, {
      method: 'POST',
    }),
};


export const bookingsAPI = {
 uploadAadharPhoto: (image, requestOptions = {}) =>
 request('/bookings/aadhar-photo', {
 method: 'POST',
 body: JSON.stringify({ image }),
 ...requestOptions,
 }),

 createBooking: (bookingData) =>
 request('/bookings', {
 method: 'POST',
 body: JSON.stringify(bookingData),
 }),

 getQuote: (quoteData) =>
 request('/bookings/quote', {
 method: 'POST',
 body: JSON.stringify(quoteData),
 }),

 createOfflineBooking: (bookingData) =>
 request('/bookings/offline', {
 method: 'POST',
 body: JSON.stringify(bookingData),
 }),

 checkAvailability: (stayId, checkIn, checkOut) =>
 request(
 `/bookings/check-availability?stayId=${encodeURIComponent(stayId)}&checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}`
 ),

 getBookingsByStay: (stayId) =>
 request(`/bookings/stay/${encodeURIComponent(stayId)}`),

 getMyBookings: () => request('/bookings/my-bookings'),

 getBookingById: (id) => request(`/bookings/${encodeURIComponent(id)}`),

 getHostBookings: (email) => {
 if (email) {
 return request(`/bookings/host/${encodeURIComponent(email)}`);
 }
 return request('/bookings/host-bookings');
 },

 updateBookingStatus: (id, statusData) =>
 request(`/bookings/${id}/status`, {
 method: 'PATCH',
 body: JSON.stringify(statusData),
 }),

 getExtendInfo: (id, roomNumber = '') =>
 request(
 `/bookings/${encodeURIComponent(id)}/extend-info${
 roomNumber ? `?roomNumber=${encodeURIComponent(roomNumber)}` : ''
 }`
 ),

 submitExtendValidity: (id, payload) =>
 request(`/bookings/${encodeURIComponent(id)}/extend-submit`, {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 markTimedOut: (id) =>
 request(`/bookings/${encodeURIComponent(id)}/timeout`, {
 method: 'POST',
 }),

 deleteBooking: (id) =>
 request(`/bookings/${encodeURIComponent(id)}`, {
 method: 'DELETE',
 }),

 removeOccupantBooking: (payload) =>
 request('/bookings/occupant/remove', {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 checkoutOccupant: (payload) =>
 request('/bookings/occupant/checkout', {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 checkoutBooking: (id) =>
 request(`/bookings/${encodeURIComponent(id)}/checkout`, {
 method: 'POST',
 }),

 cascadeDeleteRoomBookings: (payload) =>
 request('/bookings/room/cascade-delete', {
 method: 'POST',
 body: JSON.stringify(payload),
 }),
};

export const paymentsAPI = {
  getBookingUpiDetails: (bookingId, paymentMode = '') =>
    request(
      `/payments/booking-upi-details/${encodeURIComponent(bookingId)}${
        paymentMode ? `?paymentMode=${encodeURIComponent(paymentMode)}` : ''
      }`
    ),

  submitUpiReference: (payload) =>
    request('/payments/submit-upi-reference', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyReference: (payload) =>
    request('/payments/verify-reference', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  settleBalance: (payload) =>
    request('/payments/settle-balance', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

 recordRefund: (payload) =>
 request('/payments/record-refund', {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 getHostPaymentSettings: () =>
 request('/payments/host-payment-settings'),

 updateHostPaymentSettings: (payload) =>
 request('/payments/host-payment-settings', {
 method: 'PUT',
 body: JSON.stringify(payload),
 }),

 getHostPayments: (hostId) =>
 request(`/payments/host/${encodeURIComponent(hostId)}`),

 getMyPayments: () => request('/payments/my-payments'),
};

export const wishlistAPI = {
 getWishlist: () => request('/wishlist'),

 toggleWishlist: (stayOrId, action) => {
 const targetStayId = typeof stayOrId === 'string' ? stayOrId : stayOrId?._id;
 return request('/wishlist/toggle', {
 method: 'POST',
 body: JSON.stringify({
 stayId: targetStayId,
 ...(action ? { action } : {}),
 }),
 });
 },

 removeFromWishlist: (stayId) =>
 request(`/wishlist/${encodeURIComponent(stayId)}`, {
 method: 'DELETE',
 }),
};

export const subscriptionsAPI = {
 getPlans: (params = {}) => {
 const q = new URLSearchParams(params).toString();
 return request(`/subscriptions/plans${q ? `?${q}` : ''}`);
 },

 getMySubscription: () => request('/subscriptions/my-subscription'),

 lockPlan: (payload) =>
 request('/subscriptions/lock-plan', {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 submitPayment: (payload) =>
 request('/subscriptions/submit-payment', {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 submitNightlyBill: (payload) =>
 request('/subscriptions/nightly-bill/submit', {
 method: 'POST',
 body: JSON.stringify(payload),
 }),
};

export const adminAPI = {
 getUsers: () => request('/enter/users'),

 deleteUser: (id) =>
 request(`/enter/users/${encodeURIComponent(id)}`, {
 method: 'DELETE',
 }),

 bulkDeleteUsers: (ids) =>
 request('/enter/users/bulk-delete', {
 method: 'POST',
 body: JSON.stringify({ ids }),
 }),

 getHosts: () => request('/enter/hosts'),

  getHostByEmail: (email, params) => {
    const query = params && Object.keys(params).length > 0
      ? `?${new URLSearchParams(params).toString()}`
      : '';
    return request(`/enter/hosts/by-email/${encodeURIComponent(email)}${query}`);
  },

 createHost: (hostData) =>
 request('/enter/hosts', {
 method: 'POST',
 body: JSON.stringify(hostData),
 }),

 bulkApproveHosts: (hostIds) =>
 request('/enter/hosts/bulk-approve', {
 method: 'PUT',
 body: JSON.stringify({ hostIds }),
 }),

 approveHost: (id) =>
 request(`/enter/hosts/${id}/approve`, {
 method: 'PUT',
 }),

 disapproveHost: (id) =>
 request(`/enter/hosts/${id}/disapprove`, {
 method: 'PUT',
 }),

 rejectHost: (id) =>
 request(`/enter/hosts/${id}/reject`, {
 method: 'PUT',
 }),

 getHostGuests: (email) =>
 request(`/enter/hosts/my-guests/${encodeURIComponent(email)}`),

 deleteHost: (id) =>
 request(`/enter/hosts/${id}`, {
 method: 'DELETE',
 }),

 getStats: () => request('/enter/stats'),

 createUniversity: (data) =>
 request('/enter/universities', {
 method: 'POST',
 body: JSON.stringify(data),
 }),

 deleteUniversity: (id) =>
 request(`/enter/universities/${encodeURIComponent(id)}`, {
 method: 'DELETE',
 }),

 impersonate: ({ email, role, id }) =>
 request('/enter/impersonate', {
 method: 'POST',
 body: JSON.stringify({ email, role, id }),
 }),

 getPlatformPaymentSettings: () => request('/enter/payment-settings'),

 updatePlatformPaymentSettings: (payload) =>
 request('/enter/payment-settings', {
 method: 'PUT',
 body: JSON.stringify(payload),
 }),

 getAdminNightlyBills: (params = {}) => {
 const q = new URLSearchParams(params).toString();
 return request(`/enter/nightly-bills${q ? `?${q}` : ''}`);
 },

 verifyAdminNightlyBill: (id, payload) =>
 request(`/enter/nightly-bills/${encodeURIComponent(id)}/verify`, {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 getSubscriptionRequests: (status) =>
 request('/enter/subscriptions' + (status && status !== 'ALL' ? `?status=${encodeURIComponent(status)}` : '')),

 verifySubscriptionRequest: (id, payload) =>
 request(`/enter/subscriptions/${encodeURIComponent(id)}/verify`, {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 manualActivateHostSubscription: (hostId, payload) =>
 request(`/enter/hosts/${encodeURIComponent(hostId)}/subscription/manual-activate`, {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 deleteAllSubscriptionRequests: () =>
 request('/enter/subscriptions', {
 method: 'DELETE',
 }),

 deleteSubscriptionRequest: (id) =>
 request(`/enter/subscriptions/${encodeURIComponent(id)}`, {
 method: 'DELETE',
 }),

 bulkRejectSubscriptions: (payload) =>
 request('/enter/subscriptions/bulk-reject', {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 bulkVerifySubscriptions: (payload) =>
 request('/enter/subscriptions/bulk-verify', {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 extractStatementUtrs: (payload) =>
 request('/enter/subscriptions/extract-statement', {
 method: 'POST',
 body: JSON.stringify(payload),
 }),

 setAdminKey: (key) => {
 if (typeof sessionStorage !== 'undefined') {
 if (key) sessionStorage.setItem('stayin_admin_key', key.trim());
 else sessionStorage.removeItem('stayin_admin_key');
 }
 },

 getAdminKey: () => (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('stayin_admin_key') : null),
};