# Stay In — Render Free Backend Optimization

## 1. Resource Constraints
- **RAM**: 512 MB hard limit (OOM kills process on spike).
- **CPU**: Shared 0.1–0.5 vCPU; cold starts occur after 15 minutes of idle time.

## 2. Optimizations Implemented
1. **Lazy-Loaded Redis Dependencies (`backend/middleware/rateLimitMiddleware.js`)**: `ioredis` and `rate-limit-redis` are no longer imported at startup unless `process.env.REDIS_URL` is set, saving startup time and memory on Render Free.
2. **MongoDB Pool Sizing (`backend/config/db.js`)**: Tuned `maxPoolSize: 10, minPoolSize: 2, maxIdleTimeMS: 30000` to reduce socket memory footprint.
3. **Mongoose `.lean()` in Auth (`backend/middleware/authMiddleware.js`)**: Avoids full Mongoose document hydration on every authenticated request.
4. **Readiness Health Endpoint (`backend/server.js`)**: `GET /api/health` now checks `mongoose.connection.readyState === 1`, returning `200` when ready or `503 DEGRADED` when disconnected, plus `uptimeSeconds`.
5. **HTTP Timeouts & Graceful Shutdown (`backend/server.js`)**: Configured `requestTimeout = 30000`, `keepAliveTimeout = 65000`, `headersTimeout = 66000`, and `SIGTERM`/`SIGINT` handlers to close intervals, Socket.IO, HTTP server, and Mongoose cleanly on Render deploys.
6. **Non-Overlapping Background Sweeps (`backend/server.js`)**: Added `isAutoExpiring` and `isSendingRenewals` locks around `setInterval` sweeps so slow Atlas queries never stack.
7. **Quiet Production Request Logging (`backend/server.js`)**: In `production`, logs only `5xx` errors or slow requests (`> 1500ms`) instead of every `GET` request.
8. **Frontend Cold-Start Handling (`frontend/src/services/api.js`)**: `warmUpServer()`, GET request deduplication, and exponential backoff (`2000 * 2^attempt` ms) on `502/503/504` gateway wake responses.

## 3. Hosting Limitations
- Render Free cold starts (15–50s after 15 min idle) cannot be eliminated on the free plan.
- No artificial keep-alive pings were added, per platform policy and user constraints.

## 4. Rollback
- Revert `backend/server.js`, `backend/config/db.js`, `backend/middleware/rateLimitMiddleware.js`, and `frontend/src/services/api.js`.
