# Stay In — Free-Tier Resource Report

## 1. Hosting & Infrastructure Stack (Zero Paid Upgrades)
- **Frontend**: Vercel Free (static Vite SPA + `vercel.json` security headers).
- **Backend**: Render Free (`512 MB` RAM, shared CPU, `render.yaml`).
- **Database**: MongoDB Atlas Free M0 (`512 MB` storage, 500 shared connections).
- **Media**: Cloudinary Free tier (WebP transcoding + `quality: 'auto:good'` + `fetch_format: 'auto'`).
- **Email**: SMTP / Resend / Brevo free tiers.
- **CI/CD**: GitHub Actions Free (`.github/workflows/ci.yml` with npm caching & `cancel-in-progress: true`).

## 2. Resource Savings Implemented
- **Render RAM & Startup**: Lazy-loaded `ioredis` and `rate-limit-redis` only when `REDIS_URL` is present (`rateLimitMiddleware.js`), reducing idle module footprint on Render Free.
- **MongoDB Connections & RAM**: Reduced Mongoose pool (`maxPoolSize: 10, minPoolSize: 2`), added `.lean()` to auth lookups (`authMiddleware.js`), and added `getOrFetchCachedStay` deduplication (`stayCache.js`).
- **Render CPU & Log Volume**: Production HTTP logging restricted to `5xx` errors and requests `> 1500ms` (`server.js`); background sweeps guarded by `isAutoExpiring` / `isSendingRenewals`.
- **Atlas Storage**: Raw Base64 image persistence blocked in production (`imageSecurity.js`).

## 3. Known Free-Tier Ceilings
- Render Free sleeps after 15 min idle (cold start 15–50s); handled gracefully in `api.js` via `warmUpServer()` and exponential backoff retries on safe `GET` requests.
- MongoDB Atlas M0 storage ceiling is 512 MB; periodic archival of expired OTPs is handled by MongoDB TTL index (`EmailOtp`).
