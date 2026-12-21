# Changelog — Performance, Security & Reliability Optimization

## Security & Concurrency (P0)
- **Removed Query-String JWT Auth**: `backend/middleware/authMiddleware.js` (`protect`, `optionalProtect`) no longer reads `req.query.token`.
- **Constant-Time Legacy Admin Key Check**: `backend/middleware/authMiddleware.js` uses `crypto.timingSafeEqual` for non-bcrypt `ADMIN_KEY` fallback.
- **Lean Auth Queries**: `backend/middleware/authMiddleware.js` uses `.select('-password').lean()` for `User` and `Host` lookups.
- **Duplicate Payment Verification Guard**: `backend/controllers/paymentController.js` (`verifyHostPayment`) returns HTTP `409` if a non-extension booking is already `VERIFIED`.
- **Aadhaar EXIF/Profile Stripping**: `backend/utils/imageSecurity.js` passes `flags: 'strip_profile'` for `stayin/aadhar` Cloudinary uploads.
- **Logout Socket & Session Isolation**: `frontend/src/services/socket.js` (`resetSocketAuth`) and `frontend/src/context/AuthContext.jsx` disconnect/reset Socket.IO rooms and clear private `sessionStorage` keys on logout.

## Render Free, MongoDB & Caching (P1)
- **MongoDB Pool Tuning**: `backend/config/db.js` tuned to `maxPoolSize: 10, minPoolSize: 2`.
- **Lazy Redis Loading**: `backend/middleware/rateLimitMiddleware.js` only imports `ioredis` and `rate-limit-redis` when `REDIS_URL` is configured.
- **Server Readiness, Timeouts & Graceful Shutdown**: `backend/server.js` checks `mongoose.connection.readyState === 1` in `/api/health`, sets HTTP timeouts (`30s`/`65s`/`66s`), guards `setInterval` sweeps against overlap, restricts prod logs to errors/slow requests, and handles `SIGTERM`/`SIGINT`.
- **Bounded LRU Cache + Deduplication**: `backend/utils/stayCache.js` adds LRU refresh, `getOrFetchCachedStay` concurrency deduplication, stale-while-revalidate, and `pruneExpiredStayCache`.
- **Cold-Start Exponential Backoff**: `frontend/src/services/api.js` adds exponential backoff on `502/503/504` wake responses and `clearInFlightApiRequests()`.

## Testing & CI (P2)
- Added `backend/tests/securityAndCache.test.js` (5 new tests; total `102/102` passing).
- Added `.github/workflows/ci.yml` for free-tier GitHub Actions CI.
