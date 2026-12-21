# Stay In — Performance Report

## 1. Observed Baseline vs Post-Optimization Measurements
| Metric / Check | Baseline | Post-Optimization | Notes |
| --- | --- | --- | --- |
| Backend Automated Test Suite (`npm test`) | 97 / 97 passing (`4.73s`) | 102 / 102 passing (`3.17s` prior to adding new suite, `8.06s` with 102 tests) | 45 suites, 0 failures |
| Frontend Production Build (`vite build`) | `2.67s` (2767 modules) | `2.38s` (2767 modules) | Zero build errors |
| ESLint `no-undef` on modified frontend modules | 0 errors | 0 errors | Verified on `api.js`, `socket.js`, `AuthContext.jsx` |

> **Measurement Note:** End-to-end production p95/cold-start timings against live Render Free and MongoDB Atlas M0 were not benchmarked from this local offline environment; local build and test timings are reported verbatim above.

## 2. Performance Optimizations Implemented
- **Auth Middleware (`.lean()`)**: Eliminates Mongoose document hydration on every authenticated request (`backend/middleware/authMiddleware.js`).
- **Lazy Redis Loading (`backend/middleware/rateLimitMiddleware.js`)**: Avoids importing `ioredis` and `rate-limit-redis` when `REDIS_URL` is unset (Render Free).
- **MongoDB Pool Tuning (`backend/config/db.js`)**: Reduced pool from `max: 25 / min: 5` to `max: 10 / min: 2` to fit Render Free 512 MB RAM and Atlas M0 limits.
- **In-Flight Deduplication & Stale-While-Revalidate (`backend/utils/stayCache.js`)**: Prevents thundering-herd MongoDB queries on concurrent cache misses (`getOrFetchCachedStay` verified with 10 concurrent calls -> 1 fetch).
- **Frontend Cold-Start Backoff (`frontend/src/services/api.js`)**: Controlled exponential backoff (`2000 * 2^attempt` ms) on gateway wake responses (`502/503/504`) plus GET request deduplication.
- **Refactored Large Host & User Modules**: Prior refactoring split 10 oversized (`980–1659` line) components/pages into focused hooks and lazy-friendly subcomponents.

## 3. Hosting Limitations (Free Tier)
- **Render Free**: Spins down after 15 minutes of inactivity; cold starts (15–50s) cannot be eliminated without upgrading or external keep-alive traffic (prohibited).
- **MongoDB Atlas Free (M0)**: Shared CPU/RAM and 512 MB storage ceiling.

## 4. Remaining Issues & Rollback
- Frontend `npm run lint` still reports pre-existing `no-unused-vars` and `react-hooks/set-state-in-effect` errors in untouched files (437 baseline problems).
- Rollback: revert specific commits or restore modified files via Git.
