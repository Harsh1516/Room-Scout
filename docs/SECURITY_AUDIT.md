# Stay In — Security Audit Report

## 1. Security Findings & Fixes Implemented
| Severity | Finding | Root Cause | Fix Implemented | File |
| --- | --- | --- | --- | --- |
| High | JWT accepted via URL query string (`?token=`) | `protect` and `optionalProtect` checked `req.query.token` | Removed `req.query.token`; only `Authorization: Bearer` and `stayin_token` cookie accepted | `backend/middleware/authMiddleware.js` |
| Medium | Non-constant-time plaintext admin key fallback | Used `===` when `ADMIN_KEY` is non-bcrypt | Replaced with `crypto.timingSafeEqual` after equal-length check | `backend/middleware/authMiddleware.js` |
| High | Duplicate payment verification race | `verifyHostPayment` did not guard against already-`VERIFIED` non-extension bookings | Added `409 Conflict` guard if `upiPayment.verificationStatus === 'VERIFIED'` | `backend/controllers/paymentController.js` |
| Medium | Socket rooms & session cache retained after logout | `authenticateSocket(null)` did not disconnect socket; `sessionStorage` keys persisted | Added `resetSocketAuth()` on logout and cleared `stayin_*` / `stayhub_*` `sessionStorage` keys | `frontend/src/services/socket.js`, `frontend/src/context/AuthContext.jsx` |
| Medium | Aadhaar metadata retention risk | Cloudinary upload did not explicitly pass `strip_profile` | Added `flags: 'strip_profile'` for `stayin/aadhar` uploads alongside magic-byte + MIME spoofing checks | `backend/utils/imageSecurity.js` |

## 2. Dependency Vulnerability Audit (`npm audit --omit=dev`)
- **Backend**: 12 vulnerabilities (`critical: 3, high: 6, moderate: 3`).
- **Frontend**: 9 vulnerabilities (`critical: 1, high: 7, moderate: 1`).
- **Action Required**: Review `npm audit` details manually before upgrading major versions (avoiding breaking changes to Express 4 / Vite / Mongoose without regression testing).

## 3. Existing Protections Verified
- Helmet security headers (`X-Content-Type-Options`, `X-Frame-Options: SAMEORIGIN`, HSTS, CSP).
- Global NoSQL injection sanitization (`sanitizeMiddleware.js`).
- Two-tier campus-friendly rate limiting (`rateLimitMiddleware.js`).
- Aadhaar magic-byte & MIME spoofing verification (`imageSecurity.js`) and authenticated upload route (`POST /api/bookings/aadhar-photo`).
- Public `GET /api/bookings/stay/:stayId` omits `aadharPhoto` and PII fields.

## 4. Security Risks Requiring Manual Attention
1. **`ADMIN_KEY` Storage**: Ensure `ADMIN_KEY` in Render environment variables is a bcrypt hash (`npm run hash-admin`) rather than plaintext.
2. **CSP `'unsafe-inline'` / `'unsafe-eval'`**: Present in `server.js` Helmet CSP for compatibility; tighten when inline scripts are eliminated.
3. **Cloudinary Access Control**: Aadhaar images currently use `secure_url` with random unguessable IDs; authenticated/signed delivery requires Cloudinary plan & signed-URL proxy review.
4. **Dependency CVEs**: Triage `npm audit` advisories in a dedicated dependency PR.

## 5. Rollback
- Revert `authMiddleware.js`, `paymentController.js`, `imageSecurity.js`, `socket.js`, and `AuthContext.jsx` via `git checkout -- <file>`.
