# Stay In — Complete Project Audit Report

## 1. Problems Identified & Root Causes
1. **Query-String JWT Acceptance (`backend/middleware/authMiddleware.js`)**: `protect` and `optionalProtect` accepted `req.query.token`, risking token leakage into server/proxy access logs, browser history, and `Referer` headers.
2. **Mongoose Document Hydration on Every Auth Request (`backend/middleware/authMiddleware.js`)**: `protect` and `optionalProtect` queried `User` and `Host` without `.lean()`, hydrating full Mongoose documents on every authenticated request.
3. **Non-Constant-Time Legacy Admin Key Comparison (`backend/middleware/authMiddleware.js`)**: Fallback plaintext `ADMIN_KEY` comparison used `===` instead of `crypto.timingSafeEqual`.
4. **Duplicate Payment Verification Risk (`backend/controllers/paymentController.js`)**: `verifyHostPayment` lacked an explicit guard against concurrent or repeated `VERIFY` actions on an already-verified non-extension booking.
5. **Render Free Startup & Memory Overhead (`backend/middleware/rateLimitMiddleware.js`, `backend/config/db.js`, `backend/server.js`)**:
   - `ioredis` and `rate-limit-redis` were imported unconditionally at startup even without `REDIS_URL`.
   - MongoDB pool was sized at `maxPoolSize: 25, minPoolSize: 5`, oversized for Render Free (512 MB RAM) and Atlas Free (M0).
   - `/api/health` hardcoded `mongoStatus: 'Active'` instead of checking `mongoose.connection.readyState`.
   - Background `setInterval` sweeps lacked in-flight overlap guards, and `server.js` lacked `SIGTERM`/`SIGINT` graceful shutdown.
6. **Stale / Un-deduplicated Cache & Logout Session Cleanup (`backend/utils/stayCache.js`, `frontend/src/services/socket.js`, `frontend/src/context/AuthContext.jsx`)**:
   - `stayCache.js` lacked in-flight query deduplication and stale-while-revalidate support.
   - `authenticateSocket(null)` on logout did not disconnect/reset the shared Socket.IO instance or clear private `sessionStorage` keys.
7. **Baseline Dependency & Lint State**:
   - `npm audit --omit=dev`: Backend had 12 vulnerabilities (3 critical, 6 high, 3 moderate); Frontend had 9 vulnerabilities (1 critical, 7 high, 1 moderate).
   - Frontend `npm run lint` baseline reported 437 problems (405 errors, 32 warnings), while `npx eslint --rule 'no-undef: error'` passed cleanly on all modified modules.

## 2. Solutions Implemented
- Hardened `authMiddleware.js` (removed `req.query.token`, added `.lean()`, added `crypto.timingSafeEqual`).
- Added idempotent `409` duplicate-verification guard in `paymentController.js`.
- Added Cloudinary `strip_profile` flag for Aadhaar uploads in `imageSecurity.js`.
- Lazy-loaded Redis modules in `rateLimitMiddleware.js`, tuned `db.js` pool to `10 / 2`, upgraded `server.js` health readiness, timeouts, sweep guards, production slow/error-only logging, and graceful shutdown.
- Upgraded `stayCache.js` with LRU eviction, `getOrFetchCachedStay` deduplication, and `pruneExpiredStayCache`.
- Added `resetSocketAuth()` + `stayhub_socket_reconnected` event in `socket.js`, exponential backoff in `api.js`, and sessionStorage cleanup on logout in `AuthContext.jsx`.
- Added `backend/tests/securityAndCache.test.js` and `.github/workflows/ci.yml`.

## 3. Existing Functionality Preserved
- All booking, direct UPI, ₹500 advance, check-in balance settlement, Extend Validity, Aadhaar pre-upload, host subscription, and admin workflows remain intact (`102 / 102` backend tests passing).

## 4. Rollback Procedures
- All changes are isolated per module and reversible via `git revert <commit>` or `git checkout -- <file>`.
