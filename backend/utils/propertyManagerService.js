import crypto from 'crypto';
import mongoose from 'mongoose';
import { PropertyManagerAssignment } from '../models/PropertyManagerAssignment.js';
import { AuditLog } from '../models/AuditLog.js';
import { Host } from '../models/Host.js';
import { Stay } from '../models/Stay.js';
import { idsMatch, isAdminUser } from '../middleware/authMiddleware.js';

export function hashInviteToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export function generateInviteToken() {
  const rawToken = crypto.randomBytes(32).toString('hex');
  return { rawToken, tokenHash: hashInviteToken(rawToken) };
}

/**
 * Records an immutable audit log entry without throwing on non-critical logging failures.
 */
export async function recordAuditLog({
  actorId = null,
  actorRole = 'SYSTEM',
  stayId = null,
  bookingId = null,
  action,
  details = {},
}) {
  if (!action) return null;
  // Avoid 10s Mongoose buffering timeout in disconnected unit tests unless AuditLog.create is stubbed
  if (mongoose.connection.readyState !== 1 && AuditLog.create === mongoose.Model.create) {
    return null;
  }
  try {
    return await AuditLog.create({
      actorId: actorId && mongoose.Types.ObjectId.isValid(actorId) ? actorId : null,
      actorRole,
      stayId: stayId && mongoose.Types.ObjectId.isValid(stayId) ? stayId : null,
      bookingId: bookingId && mongoose.Types.ObjectId.isValid(bookingId) ? bookingId : null,
      action,
      details,
      timestamp: new Date(),
    });
  } catch (err) {
    console.warn('[AuditLog Warning]:', err.message);
    return null;
  }
}

/**
 * Returns the single ACTIVE manager assignment for a property, or null.
 */
export async function getActiveManagerForStay(stayId) {
  if (!stayId || !mongoose.Types.ObjectId.isValid(stayId)) return null;
  return await PropertyManagerAssignment.findOne({
    stayId,
    status: 'ACTIVE',
  }).lean();
}

/**
 * Returns the current non-removed (PENDING or ACTIVE) manager assignment for a property.
 */
export async function getCurrentManagerAssignmentForStay(stayId) {
  if (!stayId || !mongoose.Types.ObjectId.isValid(stayId)) return null;
  return await PropertyManagerAssignment.findOne({
    stayId,
    status: { $in: ['PENDING', 'ACTIVE'] },
  }).lean();
}

/**
 * Resolves customer-facing contact details for a stay.
 * When an ACTIVE manager exists, masks the owner's private contact details and exposes the manager's.
 * Never alters host UPI settings.
 */
export function resolveCustomerContactForStay(stay, activeManager, hostDoc = null) {
  if (activeManager && activeManager.status === 'ACTIVE') {
    return {
      isManagedByManager: true,
      contactRole: 'PROPERTY_MANAGER',
      name: activeManager.managerName,
      phone: activeManager.managerPhone,
      email: activeManager.managerEmail,
    };
  }

  const hostName =
    stay?.hostName ||
    hostDoc?.name ||
    stay?.hostId?.name ||
    'Host Partner';
  const hostPhone =
    stay?.hostPhone ||
    hostDoc?.phone ||
    stay?.hostId?.phone ||
    '';
  const hostEmail =
    stay?.hostEmail ||
    hostDoc?.email ||
    stay?.hostId?.email ||
    '';

  return {
    isManagedByManager: false,
    contactRole: 'HOST_OWNER',
    name: hostName,
    phone: hostPhone,
    email: hostEmail,
  };
}

/**
 * Applies public contact masking to a stay object before sending to customers.
 * Preserves UPI settings untouched.
 */
export function applyPublicManagerContact(stay, activeManager) {
  if (!stay || typeof stay !== 'object') return stay;
  if (!activeManager || activeManager.status !== 'ACTIVE') {
    return {
      ...stay,
      publicContact: resolveCustomerContactForStay(stay, null),
    };
  }

  const contact = resolveCustomerContactForStay(stay, activeManager);
  const sanitized = {
    ...stay,
    hostName: contact.name,
    hostPhone: contact.phone,
    hostEmail: contact.email,
    publicContact: contact,
  };

  if (sanitized.hostId && typeof sanitized.hostId === 'object') {
    sanitized.hostId = {
      ...sanitized.hostId,
      name: contact.name,
      phone: contact.phone,
      email: contact.email,
    };
  }

  return sanitized;
}

/**
 * Centralized server-side operational email recipient resolver.
 * Resolves the active manager AT EVENT TIME; falls back to the host owner if none is ACTIVE.
 * Guarantees operational emails go to ONLY one recipient (manager OR host, never both).
 */
export async function resolveOperationalEmailRecipient(stayId, fallbackHostDoc = null) {
  const activeManager = await getActiveManagerForStay(stayId);
  if (activeManager && activeManager.managerEmail) {
    return {
      to: activeManager.managerEmail,
      name: activeManager.managerName || 'Property Manager',
      recipientRole: 'PROPERTY_MANAGER',
      assignmentId: activeManager._id,
    };
  }

  let host = fallbackHostDoc;
  if ((!host || !host.email) && stayId && mongoose.Types.ObjectId.isValid(stayId)) {
    const stay = await Stay.findById(stayId).select('hostId').lean();
    if (stay?.hostId) {
      host = await Host.findById(stay.hostId).select('name email phone').lean();
    }
  }

  return {
    to: host?.email ? String(host.email).toLowerCase().trim() : '',
    name: host?.name || 'Host Partner',
    recipientRole: 'HOST_OWNER',
    assignmentId: null,
  };
}

/**
 * Resolves per-property RBAC permissions for the authenticated caller.
 * Returns null if caller has no access to the property.
 */
export async function resolvePropertyAccess(req, stayOrId) {
  const stay =
    stayOrId && typeof stayOrId === 'object' && stayOrId._id
      ? stayOrId
      : stayOrId && mongoose.Types.ObjectId.isValid(stayOrId)
      ? await Stay.findById(stayOrId).select('_id hostId title').lean()
      : null;

  if (!stay) return null;

  if (isAdminUser(req) || req.isAdminKey) {
    return {
      role: 'ADMIN',
      stay,
      isOwner: true,
      isManager: false,
      canManageProperty: true,
      canManageManagers: true,
      canEditUpi: true,
      canViewOwnerAnalytics: true,
      canOperateRoomsAndBookings: true,
    };
  }

  const callerId = req.user?._id?.toString();
  const callerEmail = req.user?.email ? String(req.user.email).toLowerCase().trim() : '';
  const hostAccId = req.hostAccount?._id?.toString();

  if (
    (callerId && idsMatch(stay.hostId, callerId)) ||
    (hostAccId && idsMatch(stay.hostId, hostAccId))
  ) {
    return {
      role: 'HOST_OWNER',
      stay,
      isOwner: true,
      isManager: false,
      canManageProperty: true,
      canManageManagers: true,
      canEditUpi: true,
      canViewOwnerAnalytics: true,
      canOperateRoomsAndBookings: true,
    };
  }

  const orConds = [];
  if (callerId && mongoose.Types.ObjectId.isValid(callerId)) {
    orConds.push({ managerAccountId: callerId });
    orConds.push({ managerUserId: callerId });
  }
  if (hostAccId && mongoose.Types.ObjectId.isValid(hostAccId)) {
    orConds.push({ managerAccountId: hostAccId });
  }
  if (callerEmail) {
    orConds.push({ managerEmail: callerEmail });
  }

  if (orConds.length === 0) return null;

  const activeAssignment = await PropertyManagerAssignment.findOne({
    stayId: stay._id,
    status: 'ACTIVE',
    $or: orConds,
  }).lean();

  if (!activeAssignment) return null;

  return {
    role: 'PROPERTY_MANAGER',
    stay,
    assignment: activeAssignment,
    isOwner: false,
    isManager: true,
    canManageProperty: false,
    canManageManagers: false,
    canEditUpi: false,
    canViewOwnerAnalytics: false,
    canOperateRoomsAndBookings: true,
  };
}

/**
 * Lists all ACTIVE PropertyManagerAssignment stayIds for a caller.
 */
export async function getManagedStayIdsForCaller(req) {
  const callerId = req.user?._id?.toString();
  const callerEmail = req.user?.email ? String(req.user.email).toLowerCase().trim() : '';
  const hostAccId = req.hostAccount?._id?.toString();

  const orConds = [];
  if (callerId && mongoose.Types.ObjectId.isValid(callerId)) {
    orConds.push({ managerAccountId: callerId });
    orConds.push({ managerUserId: callerId });
  }
  if (hostAccId && mongoose.Types.ObjectId.isValid(hostAccId)) {
    orConds.push({ managerAccountId: hostAccId });
  }
  if (callerEmail) {
    orConds.push({ managerEmail: callerEmail });
  }
  if (orConds.length === 0) return [];

  const assignments = await PropertyManagerAssignment.find({
    status: 'ACTIVE',
    $or: orConds,
  })
    .select('stayId')
    .lean();

  return assignments.map((a) => a.stayId);
}
