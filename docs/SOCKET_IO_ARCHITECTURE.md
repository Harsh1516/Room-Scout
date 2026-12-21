# Stay In — Socket.IO Real-Time Architecture

## 1. Architecture Overview
- **Backend (`backend/services/socketService.js`)**: Single Socket.IO server attached to the Express HTTP server; `pingTimeout: 30000`, `pingInterval: 25000`, `transports: ['websocket', 'polling']`.
- **Frontend (`frontend/src/services/socket.js`)**: Single shared Socket.IO client singleton per browser tab (`reconnection: true`, `reconnectionAttempts: 15`, `reconnectionDelay: 1000`, `reconnectionDelayMax: 5000`).

## 2. Room & Security Model
- `room:global`: Public stay updates (`stay:updated`, `stay:availability_changed`, `stay:approved`, `host:approved`) — automatically invalidates `stayCache`.
- `user:<id>` & `user:<email>`: Private user booking/payment events.
- `host:<id>` & `host:<email>`: Private host booking, payment verification, and subscription events (plus mirrored to `room:admin`).
- `room:admin`: Admin-only operational notifications, guarded by `adminKeyIsValid` or verified admin JWT.
- **No Private Global Broadcasts**: Personal booking, Aadhaar, and payment details are emitted strictly via `emitToUser`, `emitToHost`, and `emitToAdmin`.

## 3. Improvements Implemented
- **Logout Room & Session Cleanup (`frontend/src/services/socket.js`, `AuthContext.jsx`)**: `authenticateSocket(null)` now invokes `resetSocketAuth()`, disconnecting the socket and clearing `currentAuthPayload` so a subsequent login never inherits prior user/host/admin rooms.
- **Reconnect Resynchronization (`frontend/src/services/socket.js`)**: On `connect` / `reconnect`, automatically re-authenticates via stored credentials and dispatches `stayhub_socket_reconnected` on `window` so active views can resync missed updates.
- **Live Availability Sync (`frontend/src/hooks/useStayShowcase.js`)**: Subscribes to `availability:updated`, `booking:updated`, `booking:created`, `booking:cancelled`, `stayhub_slots_updated`, `focus`, and `visibilitychange`.

## 4. Free-Tier Limitations & Rollback
- Single-instance Socket.IO (no Redis adapter on Render Free). Sticky/single-container deployment on Render Free preserves full room delivery.
- Rollback: revert `frontend/src/services/socket.js` and `frontend/src/context/AuthContext.jsx`.
