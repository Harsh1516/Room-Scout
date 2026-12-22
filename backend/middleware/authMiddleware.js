import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { Host } from '../models/Host.js';
import { PropertyManagerAssignment } from '../models/PropertyManagerAssignment.js';
import { env } from '../config/env.js';

// Retrieve secure JWT Secret
function getJwtSecret() {
  const secret = env.JWT_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('FATAL SECURITY ERROR: JWT_SECRET environment variable is missing.');
  }
  return secret;
}

// Standalone JWT Token Generator (7 days expiration)
export function generateToken(userOrId) {
  const secret = getJwtSecret();

  if (typeof userOrId === 'object' && userOrId !== null) {
    const id = (userOrId._id || userOrId.userId)?.toString();
    return jwt.sign(
      {
        userId: id,
        id,
        name: userOrId.name,
        email: userOrId.email ? userOrId.email.toLowerCase().trim() : '',
        role: userOrId.role || 'user',
        isAdmin: userOrId.role === 'admin' || Boolean(userOrId.isAdmin),
      },
      secret,
      { expiresIn: '7d' }
    );
  }

  const id = userOrId?.toString();
  return jwt.sign(
    {
      userId: id,
      id,
    },
    secret,
    { expiresIn: '7d' }
  );
}

// Route Protection Middleware
export async function protect(req, res, next) {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.headers.cookie) {
    const match = req.headers.cookie.match(/(?:^|;\s*)stayin_token=([^;]+)/);
    if (match) {
      token = decodeURIComponent(match[1]);
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized: Missing authentication token' });
  }

  try {
    const secret = getJwtSecret();
    const decoded = jwt.verify(token, secret);
    const rawId = decoded.userId || decoded._id;
    const cleanEmail = (decoded.email || '').toLowerCase().trim();

    req.user = null;

    if (decoded.role === 'host') {
      if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
        req.user = await Host.findById(rawId).select('-password').lean();
      }
      if (!req.user && cleanEmail) {
        req.user = await Host.findOne({ email: cleanEmail }).select('-password').lean();
      }
    } else {
      if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
        req.user = await User.findById(rawId).select('-password').lean();
      }
      if (!req.user && cleanEmail) {
        req.user = await User.findOne({ email: cleanEmail }).select('-password').lean();
      }
    }

    // Secondary fallback if token role was unspecified or mismatched
    if (!req.user && rawId && mongoose.Types.ObjectId.isValid(rawId)) {
      req.user =
        (await Host.findById(rawId).select('-password').lean()) ||
        (await User.findById(rawId).select('-password').lean());
    }

    if (!req.user) {
      return res.status(401).json({
        status: 'ACCOUNT_DELETED',
        message: 'Account not found or has been removed. Please sign in again.',
      });
    }

    return next();
  } catch (error) {
    console.warn('JWT Token Verification Error:', error.message);
    return res.status(401).json({
      status: 'SESSION_EXPIRED',
      message: 'Session expired or token invalid. Please sign in again.',
    });
  }
}

export function idsMatch(a, b) {
  if (a == null || b == null) return false;
  const strA = (a._id || a)?.toString();
  const strB = (b._id || b)?.toString();
  return Boolean(strA && strB && strA === strB);
}

export function isAdminUser(req) {
  return Boolean(req.user && (req.user.role === 'admin' || req.user.isAdmin));
}

export function isHostUser(req) {
  return Boolean(req.user && (req.user.role === 'host' || isAdminUser(req)));
}

export function actorId(req) {
  const raw = req.user?._id;
  return raw ? raw.toString() : null;
}

// Require Host Privileges (admins allowed)
export async function requireHost(req, res, next) {
  if (isHostUser(req)) {
    return next();
  }

  if (req.user?.email || req.user?._id) {
    try {
      const cleanEmail = req.user?.email ? req.user.email.toLowerCase().trim() : '';
      if (cleanEmail) {
        const host = await Host.findOne({ email: cleanEmail }).lean();
        if (host) {
          req.hostAccount = host;
          return next();
        }
      }

      const mgrQuery = [];
      if (req.user?._id && mongoose.Types.ObjectId.isValid(req.user._id)) {
        mgrQuery.push({ managerAccountId: req.user._id }, { managerUserId: req.user._id });
      }
      if (cleanEmail) mgrQuery.push({ managerEmail: cleanEmail });

      if (mgrQuery.length > 0) {
        const hasActiveManagedStay = await PropertyManagerAssignment.exists({
          status: 'ACTIVE',
          $or: mgrQuery,
        });
        if (hasActiveManagedStay) {
          req.isPropertyManager = true;
          return next();
        }
      }
    } catch (err) {
      console.warn('requireHost lookup error:', err);
    }
  }

  return res.status(403).json({
    success: false,
    message: 'Access denied: Property Host account required',
  });
}

// Fast in-memory cache for verified admin keys (avoids expensive synchronous bcrypt on every request)
const verifiedAdminKeyCache = new Map();

export function adminKeyIsValid(req) {
  if (req && req._adminKeyValid !== undefined) {
    return req._adminKeyValid;
  }

  const adminKeyHeader = req.headers?.['x-admin-key'];
  const validAdminKey = env.ADMIN_KEY || process.env.ADMIN_KEY;
  if (!validAdminKey || !adminKeyHeader) {
    if (req) req._adminKeyValid = false;
    return false;
  }

  const enteredKey = adminKeyHeader.trim();
  const storedKey = validAdminKey.trim();

  // Check in-memory cache first
  if (verifiedAdminKeyCache.has(enteredKey)) {
    const isCachedValid = verifiedAdminKeyCache.get(enteredKey);
    if (req) req._adminKeyValid = isCachedValid;
    return isCachedValid;
  }

  let isValid = false;
  // If stored key is a Bcrypt hash ($2a$, $2b$, $2y$, $2x$)
  if (/^\$2[abxy]\$\d+\$/.test(storedKey)) {
    try {
      isValid = bcrypt.compareSync(enteredKey, storedKey);
    } catch (err) {
      console.error('[Admin Key Auth Error]:', err.message);
      isValid = false;
    }
  } else {
    // Constant-time comparison for legacy plaintext stored passkey
    const a = Buffer.from(enteredKey, 'utf8');
    const b = Buffer.from(storedKey, 'utf8');
    isValid = a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  // Cache verified result
  if (verifiedAdminKeyCache.size > 50) verifiedAdminKeyCache.clear();
  verifiedAdminKeyCache.set(enteredKey, isValid);

  if (req) req._adminKeyValid = isValid;
  return isValid;
}

// Require Admin Privileges (JWT admin role or master key header)
export function requireAdmin(req, res, next) {
  if (adminKeyIsValid(req)) {
    req.isAdminKey = true;
    return next();
  }

  // Fallback: If protect was not mounted in front, decode JWT Bearer token directly
  if (!req.user && req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      const token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, env.JWT_SECRET || process.env.JWT_SECRET);
      if (decoded) {
        req.user = decoded;
      }
    } catch {
      /* ignore */
    }
  }

  if (isAdminUser(req)) {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: 'Access denied: Master admin privileges required',
  });
}

/** Host may only act on their own email/id unless admin. */
export function assertSelfHostOrAdmin(req, { hostId, hostEmail } = {}) {
  if (isAdminUser(req) || req.isAdminKey) return true;
  const callerId = actorId(req)?.toString();
  const callerEmail = (req.user?.email || '').toLowerCase().trim();
  const hostAccId = req.hostAccount?._id?.toString();

  if (hostId && (idsMatch(callerId, hostId) || idsMatch(hostAccId, hostId))) {
    return true;
  }
  if (hostEmail && callerEmail && hostEmail.toLowerCase().trim() === callerEmail) {
    return true;
  }
  return false;
}

/** Express middleware: enforce caller is either the host identified by :email/:id or an admin */
export function requireSelfHostOrAdmin(req, res, next) {
  if (isAdminUser(req) || req.isAdminKey) {
    return next();
  }

  const emailParam = req.params.email || req.query.email;
  const idParam = req.params.id || req.params.hostId || req.query.hostId;
  const callerId = actorId(req)?.toString();
  const callerEmail = (req.user?.email || '').toLowerCase().trim();
  const hostAccId = req.hostAccount?._id?.toString();

  if (emailParam && emailParam.toLowerCase().trim() === callerEmail) {
    return next();
  }

  if (idParam && (idsMatch(callerId, idParam) || idsMatch(hostAccId, idParam))) {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: 'Access denied: You are not authorized to view or modify this host account.',
  });
}

// Optional Protection Middleware: Populates req.user if token present, but does not block guests
export async function optionalProtect(req, res, next) {
  let token;
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.headers.cookie) {
    const match = req.headers.cookie.match(/(?:^|;\s*)stayin_token=([^;]+)/);
    if (match) {
      token = decodeURIComponent(match[1]);
    }
  }

  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const secret = getJwtSecret();
    const decoded = jwt.verify(token, secret);
    const rawId = decoded.userId || decoded._id;
    const cleanEmail = (decoded.email || '').toLowerCase().trim();

    if (decoded.role === 'host') {
      if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
        req.user = await Host.findById(rawId).select('-password').lean();
      }
      if (!req.user && cleanEmail) {
        req.user = await Host.findOne({ email: cleanEmail }).select('-password').lean();
      }
    } else {
      if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
        req.user = await User.findById(rawId).select('-password').lean();
      }
      if (!req.user && cleanEmail) {
        req.user = await User.findOne({ email: cleanEmail }).select('-password').lean();
      }
    }
  } catch {
    req.user = null;
  }
  return next();
}