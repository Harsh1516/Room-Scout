# Stay In — Production Readiness Checklist

## Security (P0)
- [x] JWT accepted only via `Authorization: Bearer` header or `stayin_token` cookie (`authMiddleware.js`).
- [x] Constant-time comparison on fallback `ADMIN_KEY` (`authMiddleware.js`).
- [x] Aadhaar uploads validated via magic bytes, MIME spoofing check, 5 MB cap, and `strip_profile` (`imageSecurity.js`).
- [x] Public stay booking feed omits `aadharPhoto` and PII while returning `paymentStatus` & `paymentDeadline` (`bookingController.js`).
- [x] Socket rooms cleared and private `sessionStorage` wiped on logout (`socket.js`, `AuthContext.jsx`).
- [ ] **Manual Action**: Ensure `ADMIN_KEY` in Render env vars is stored as a bcrypt hash (`npm run hash-admin`).
- [ ] **Manual Action**: Triage `npm audit --omit=dev` advisories (12 backend, 9 frontend) in a dedicated dependency update pass.

## Booking, Payment & Concurrency (P0)
- [x] `createBooking` uses room lock (`acquireRoomLock`) + MongoDB transaction (`executeWithTransaction`) + capacity-aware overlap check.
- [x] `verifyHostPayment` rejects duplicate verification with HTTP `409`.
- [x] Duplicate 12-digit UTR checks enforced on payment submission and check-in settlement.

## Render Free, MongoDB Atlas Free & Vercel Free (P1)
- [x] MongoDB pool tuned (`maxPoolSize: 10, minPoolSize: 2`).
- [x] `/api/health` checks `mongoose.connection.readyState === 1` (`503` if disconnected).
- [x] `SIGTERM`/`SIGINT` graceful shutdown and non-overlapping sweep locks configured in `server.js`.
- [x] Bounded LRU cache with in-flight deduplication (`stayCache.js`).
- [x] Frontend `vite build` succeeds cleanly (`2.38s`) and `102/102` backend tests pass.
- [x] GitHub Actions CI workflow created (`.github/workflows/ci.yml`).
- [ ] **Awaiting User Approval**: Review diff and approve before committing/pushing to GitHub or deploying.
