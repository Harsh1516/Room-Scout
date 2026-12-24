import http from 'http';
import mongoose from 'mongoose';
import { initSocketServer } from './services/socketService.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { connectDB } from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import stayRoutes from './routes/stayRoutes.js';
import bookingRoutes from './routes/bookingRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import wishlistRoutes from './routes/wishlistRoutes.js';
import subscriptionRoutes from './routes/subscriptionRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import managerRoutes from './routes/managerRoutes.js';
import errorMiddleware from './middleware/errorMiddleware.js';
import { apiLimiter } from './middleware/rateLimitMiddleware.js';
import { sanitizeInput } from './middleware/sanitizeMiddleware.js';
import { autoExpireBookings } from './controllers/bookingController.js';
import { processExtendValidityNotifications } from './services/renewalNotificationService.js';
import { backfillFreeLaunchOfferForApprovedStays } from './utils/freeOfferUtils.js';
import './config/env.js';
import { env } from './config/env.js';
import { createCorsOriginChecker } from './utils/corsConfig.js';

const app = express();

// Explicitly strip X-Powered-By header to remove Express fingerprint
app.disable('x-powered-by');

// Trust reverse proxy hops (critical for Render, Vercel, AWS ALB, and Cloudflare multi-hop proxies)
const resolveTrustProxy = () => {
  const envVal = env.TRUST_PROXY;
  if (!envVal) {
    // Safely traverse all internal private IP hops and resolve true visitor IP in production
    return env.NODE_ENV === 'production' ? 'loopback, linklocal, uniquelocal' : 1;
  }
  if (envVal.toLowerCase() === 'true') return true;
  if (envVal.toLowerCase() === 'false') return false;
  const num = Number(envVal);
  return isNaN(num) ? envVal : num;
};
app.set('trust proxy', resolveTrustProxy());

// Production HTTP Header Hardening with Helmet
app.use(
  helmet({
    // Strip X-Powered-By Express header
    hidePoweredBy: true,
    // Set X-Content-Type-Options: nosniff
    xContentTypeOptions: true,
    // Set X-Frame-Options: SAMEORIGIN (clickjacking protection)
    xFrameOptions: { action: 'sameorigin' },
    // Strict-Transport-Security (HSTS) with 1-year max-age and subdomains
    strictTransportSecurity: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
    // Allow cross-origin resource access for media and public API consumers
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // Allow OAuth popups while isolating window context
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    // Robust Content Security Policy (CSP) compatible with Leaflet, OpenStreetMap, Fonts, Cloudinary
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          "'unsafe-eval'",
          'https://unpkg.com',
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://fonts.googleapis.com',
          'https://unpkg.com',
        ],
        fontSrc: [
          "'self'",
          'https://fonts.gstatic.com',
          'data:',
        ],
        imgSrc: [
          "'self'",
          'data:',
          'blob:',
          'https://res.cloudinary.com',
          'https://*.tile.openstreetmap.org',
          'https://*.openstreetmap.org',
          'https://images.unsplash.com',
        ],
        connectSrc: [
          "'self'",
          'https://*.tile.openstreetmap.org',
          'https://*.openstreetmap.org',
          'ws:',
          'wss:',
        ],
        frameSrc: [
          "'self'",
        ],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        upgradeInsecureRequests: env.NODE_ENV === 'production' ? [] : null,
      },
    },
  })
);

// CORS Configuration
const corsOptions = {
  origin: createCorsOriginChecker(),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: [
    'Content-Type',
    'Authorization',
    'x-admin-key',
    'X-Requested-With',
    'Accept',
    'Origin',
  ],
  exposedHeaders: ['Authorization'],
  maxAge: 86400,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));

// Enable HTTP response compression (Gzip/Deflate) with 1KB threshold
app.use(
  compression({
    threshold: 1024,
    filter: (req, res) => {
      if (req.headers['x-no-compression']) return false;
      return compression.filter(req, res);
    },
  })
);

// Body parsers with payload limits scaled for Render memory safety
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Global NoSQL Injection Sanitization
app.use(sanitizeInput);

// Health Check & Readiness Endpoint (Exempt from rate limiting for monitoring / Render probes)
app.get('/api/health', (req, res) => {
  const readyState = mongoose.connection.readyState;
  const isDbReady = readyState === 1;
  const statusMap = { 0: 'Disconnected', 1: 'Active', 2: 'Connecting', 3: 'Disconnecting' };
  res.status(isDbReady ? 200 : 503).json({
    status: isDbReady ? 'OK' : 'DEGRADED',
    serverTime: new Date(),
    uptimeSeconds: Math.round(process.uptime()),
    service: 'Stay In Node.js Express API',
    mongoStatus: statusMap[readyState] || 'Unknown',
  });
});

// Global API Rate Limiter
app.use('/api', apiLimiter);

// Lightweight request logging (dev: all requests; prod: slow >1.5s or 5xx responses only)
app.use((req, res, next) => {
  if (env.NODE_ENV !== 'production') {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    return next();
  }
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (res.statusCode >= 500 || duration > 1500) {
      console.warn(`[Slow/Error] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${duration}ms)`);
    }
  });
  return next();
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/stays', stayRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/enter', adminRoutes);
app.use('/api/managers', managerRoutes);

// Root Route
app.get('/', (req, res) => {
  res.send('Stay In Backend API running with Express, MongoDB, and Decoupled Architecture.');
});

// 404 Catch-All Handler (routes that don't match any declared endpoint)
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl || req.url}`,
  });
});

// Centralized Global Error Handler (MOUNTED AS ABSOLUTE LAST MIDDLEWARE)
app.use(errorMiddleware);

const PORT = env.PORT;

// Connect to MongoDB Database and initialize HTTP server
const server = http.createServer(app);
server.requestTimeout = 30000;
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;
const io = initSocketServer(server);

let sweepInterval = null;
let isAutoExpiring = false;
let isSendingRenewals = false;

connectDB().then(() => {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Backend Server running on port ${PORT} with real-time WebSockets`);
  });

  // Run initial booking request expiry check & schedule recurring background sweep with overlap guards
  backfillFreeLaunchOfferForApprovedStays().catch((err) => console.error('Initial free launch offer backfill error:', err));
  autoExpireBookings().catch((err) => console.error('Initial auto-expire error:', err));
  processExtendValidityNotifications().catch((err) => console.error('Initial renewal reminder error:', err));
  let renewalTick = 0;
  sweepInterval = setInterval(() => {
    if (!isAutoExpiring) {
      isAutoExpiring = true;
      autoExpireBookings()
        .catch((err) => console.error('Interval auto-expire error:', err))
        .finally(() => {
          isAutoExpiring = false;
        });
    }
    renewalTick += 1;
    // Check extend-validity email reminders every 15 minutes
    if (renewalTick % 15 === 0 && !isSendingRenewals) {
      isSendingRenewals = true;
      processExtendValidityNotifications()
        .catch((err) => console.error('Interval renewal reminder error:', err))
        .finally(() => {
          isSendingRenewals = false;
        });
    }
  }, 60 * 1000);
  if (typeof sweepInterval.unref === 'function') sweepInterval.unref();
});

const gracefulShutdown = async (signal) => {
  console.log(`[Shutdown] Received ${signal}. Closing server gracefully...`);
  if (sweepInterval) clearInterval(sweepInterval);
  try {
    if (io && typeof io.close === 'function') io.close();
  } catch {
    /* ignore */
  }
  server.close(async () => {
    try {
      await mongoose.connection.close();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Process-level unhandled promise rejection handler (logs safely without corrupting server state)
process.on('unhandledRejection', (reason, promise) => {
  console.error(
    `[${new Date().toISOString()}] Unhandled Promise Rejection:`,
    reason?.message || reason
  );
  if (env.NODE_ENV !== 'production' && reason?.stack) {
    console.error(reason.stack);
  }
});

// Process-level uncaught exception handler (logs safely and shuts down gracefully)
process.on('uncaughtException', (err) => {
  console.error(
    `[${new Date().toISOString()}] Uncaught Exception:`,
    err.message
  );
  if (env.NODE_ENV !== 'production' && err.stack) {
    console.error(err.stack);
  }
  if (server && typeof server.close === 'function') {
    server.close(() => {
      process.exit(1);
    });
  } else {
    process.exit(1);
  }
});

export { app, server };
export default app;
