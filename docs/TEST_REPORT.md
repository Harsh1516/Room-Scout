# Stay In — Automated Test Report

## 1. Backend Automated Test Suite (`npm test` via `node --test`)
Executed after final backend edits (`cd backend && npm test`):
- **Total Tests**: `102`
- **Total Suites**: `45`
- **Passed**: `102`
- **Failed**: `0`
- **Cancelled / Skipped**: `0`
- **Duration**: `8055.81ms`

### Suites Covered
1. `tests/aadharPreUpload.test.js` — Aadhaar Zod validation, SVG/MIME-spoofing rejection, Cloudinary URL upload fast-path.
2. `tests/checkInBalanceSettlement.test.js` — Check-in auto-settlement & duplicate 12-digit UTR `409` rejection.
3. `tests/dynamicRating.test.js` — Backend & frontend dynamic rating aggregation.
4. `tests/emailOtpAuth.test.js` — OTP format, 10-min expiry, 5-attempt limit, purpose isolation, SMTP/Resend/Brevo routing.
5. `tests/extendValidity.test.js` — Extend Validity window, pricing, and email reminders.
6. `tests/guestSearchFilter.test.js` — Guest roster filtering & search.
7. `tests/mapsResolution.test.js` — Google Maps link & coordinate resolution.
8. `tests/revenueReset.test.js` — Revenue reset baseline logic.
9. `tests/stayPerformance.test.js` — Stay projection & performance helpers.
10. `tests/subscription.test.js` — Host subscription pricing, UTR extraction, expiry calculations.
11. `tests/upiPayment.test.js` — Direct UPI URI, VPA validation, UTR normalization, IDOR guard, ₹500 advance & balance settlement.
12. `tests/securityAndCache.test.js` *(New)* — JWT query-string rejection (`protect` & `optionalProtect`), constant-time `ADMIN_KEY` validation, `stayCache` 60-entry LRU eviction, `getOrFetchCachedStay` 10-way concurrent deduplication, and `pruneExpiredStayCache`.

## 2. Frontend Verification
- **Production Build (`npm run build` / `vite build`)**: Passed (`✓ built in 2.38s`, 2767 modules transformed).
- **ESLint `no-undef` on modified files** (`api.js`, `socket.js`, `AuthContext.jsx`, `useStayShowcase.js`, `StayCinematicShowcase.jsx`): `0` errors.
- **Full Repo `npm run lint` Baseline**: `437` pre-existing problems (`405` errors, `32` warnings) in untouched files (`no-unused-vars`, `no-empty`, `react-hooks/set-state-in-effect`).

## 3. Rollback
- Delete `backend/tests/securityAndCache.test.js` to revert the newly added test file.
