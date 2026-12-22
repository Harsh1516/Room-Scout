import crypto from 'crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { Stay } from '../models/Stay.js';
import { Host } from '../models/Host.js';
import { User } from '../models/User.js';
import { PropertyManagerAssignment } from '../models/PropertyManagerAssignment.js';
import { generateToken, isAdminUser } from '../middleware/authMiddleware.js';
import { invalidateStayCache } from '../utils/stayCache.js';
import {
  generateInviteToken,
  hashInviteToken,
  recordAuditLog,
  resolvePropertyAccess,
} from '../utils/propertyManagerService.js';
import {
  sendManagerInviteEmail,
  sendManagerAssignmentAlertToOwnerEmail,
  getPublicClientBaseUrl,
} from '../services/emailService.js';
import {
  emitToHost,
  emitToGlobal,
  revokeManagerSocketRooms,
} from '../services/socketService.js';

const INVITE_TTL_HOURS = 72;

function normalizePhone10(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * GET /api/stays/:id/manager
 * Owner or Admin gets the current (PENDING/ACTIVE) manager assignment for a property.
 */
export const getPropertyManager = async (req, res, next) => {
  try {
    const access = await resolvePropertyAccess(req, req.params.id);
    if (!access || (!access.canManageManagers && !isAdminUser(req) && !req.isAdminKey)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only the property owner can view manager settings.',
      });
    }

    const assignment = await PropertyManagerAssignment.findOne({
      stayId: access.stay._id,
      status: { $in: ['PENDING', 'ACTIVE'] },
    }).lean();

    return res.json({
      success: true,
      hasManager: Boolean(assignment),
      manager: assignment
        ? {
            _id: assignment._id,
            managerName: assignment.managerName,
            managerPhone: assignment.managerPhone,
            managerEmail: assignment.managerEmail,
            status: assignment.status,
            invitedAt: assignment.invitedAt,
            activatedAt: assignment.activatedAt,
          }
        : null,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * PUT /api/stays/:id/manager
 * Owner-only: Add, update, replace, or remove a Property Manager on a specific property.
 */
export const upsertOrRemovePropertyManager = async (req, res, next) => {
  try {
    const access = await resolvePropertyAccess(req, req.params.id);
    if (!access || !access.canManageManagers) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: Only the property owner can manage property managers.',
      });
    }

    const stay = await Stay.findById(access.stay._id);
    if (!stay) {
      return res.status(404).json({ success: false, message: 'Property not found.' });
    }

    const ownerHost = await Host.findById(stay.hostId).select('name email phone').lean();
    const { hasManager, managerName, managerPhone, managerEmail } = req.body || {};

    const existing = await PropertyManagerAssignment.findOne({
      stayId: stay._id,
      status: { $in: ['PENDING', 'ACTIVE'] },
    });

    // Case 1: Remove manager
    if (!hasManager) {
      if (existing) {
        existing.status = 'REMOVED';
        existing.removedAt = new Date();
        existing.removedBy = req.user?._id || stay.hostId;
        existing.inviteTokenHash = null;
        await existing.save();

        revokeManagerSocketRooms({
          stayId: stay._id,
          managerAccountId: existing.managerAccountId,
          managerEmail: existing.managerEmail,
        });

        emitToHost(
          [existing.managerAccountId, existing.managerEmail],
          'manager:revoked',
          { stayId: stay._id.toString(), stayTitle: stay.title }
        );
      }

      stay.hasManager = false;
      stay.managerAssignmentId = null;
      await stay.save();
      invalidateStayCache();

      await recordAuditLog({
        actorId: req.user?._id || stay.hostId,
        actorRole: isAdminUser(req) || req.isAdminKey ? 'ADMIN' : 'HOST_OWNER',
        stayId: stay._id,
        action: 'MANAGER_REMOVED',
        details: existing
          ? { managerEmail: existing.managerEmail, managerName: existing.managerName }
          : {},
      });

      emitToGlobal('stay:updated', { stayId: stay._id.toString() });

      if (ownerHost?.email && existing) {
        sendManagerAssignmentAlertToOwnerEmail({
          ownerEmail: ownerHost.email,
          ownerName: ownerHost.name,
          stayTitle: stay.title,
          actionLabel: 'Removed',
          managerName: existing.managerName,
          managerEmail: existing.managerEmail,
          dashboardUrl: `${getPublicClientBaseUrl(req)}/host/dashboard`,
        }).catch((e) => console.warn('[Owner Manager Alert Error]:', e.message));
      }

      return res.json({
        success: true,
        message: 'Property manager removed. Host contact details restored.',
        hasManager: false,
        manager: null,
      });
    }

    // Case 2: Add / Update / Replace manager
    const cleanName = String(managerName || '').trim();
    const cleanPhone = normalizePhone10(managerPhone);
    const cleanEmail = String(managerEmail || '').trim().toLowerCase();

    if (cleanName.length < 2) {
      return res.status(400).json({ success: false, message: 'Valid manager name is required.' });
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      return res.status(400).json({ success: false, message: 'Valid 10-digit Indian mobile number is required for manager.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'Valid manager email address is required.' });
    }
    if (ownerHost?.email && cleanEmail === ownerHost.email.toLowerCase().trim()) {
      return res.status(400).json({
        success: false,
        message: 'Manager email cannot be the same as the property owner email.',
      });
    }

    // Same email update
    if (existing && existing.managerEmail === cleanEmail) {
      existing.managerName = cleanName;
      existing.managerPhone = cleanPhone;
      let resentInvite = false;
      let rawInviteToken = null;
      if (existing.status === 'PENDING') {
        const tok = generateInviteToken();
        rawInviteToken = tok.rawToken;
        existing.inviteTokenHash = tok.tokenHash;
        existing.inviteExpiresAt = new Date(Date.now() + INVITE_TTL_HOURS * 3600 * 1000);
        existing.invitedAt = new Date();
        resentInvite = true;
      }
      await existing.save();
      invalidateStayCache();

      await recordAuditLog({
        actorId: req.user?._id || stay.hostId,
        actorRole: isAdminUser(req) || req.isAdminKey ? 'ADMIN' : 'HOST_OWNER',
        stayId: stay._id,
        action: 'MANAGER_UPDATED',
        details: { managerEmail: cleanEmail, managerName: cleanName, status: existing.status },
      });

      if (resentInvite && rawInviteToken) {
        const inviteUrl = `${getPublicClientBaseUrl(req)}/?managerRequests=1`;
        sendManagerInviteEmail({
          managerEmail: cleanEmail,
          managerName: cleanName,
          ownerName: ownerHost?.name,
          stayTitle: stay.title,
          inviteUrl,
          expiresHours: INVITE_TTL_HOURS,
        }).catch((e) => console.warn('[Manager Invite Email Error]:', e.message));
      }

      emitToGlobal('stay:updated', { stayId: stay._id.toString() });

      return res.json({
        success: true,
        message:
          existing.status === 'ACTIVE'
            ? 'Active manager details updated.'
            : 'Manager details updated and invitation re-sent.',
        hasManager: true,
        manager: {
          _id: existing._id,
          managerName: existing.managerName,
          managerPhone: existing.managerPhone,
          managerEmail: existing.managerEmail,
          status: existing.status,
        },
      });
    }

    // Replacing previous manager (different email) -> revoke old immediately & fall back to host until new manager activates
    if (existing) {
      existing.status = 'REMOVED';
      existing.removedAt = new Date();
      existing.removedBy = req.user?._id || stay.hostId;
      existing.inviteTokenHash = null;
      await existing.save();

      revokeManagerSocketRooms({
        stayId: stay._id,
        managerAccountId: existing.managerAccountId,
        managerEmail: existing.managerEmail,
      });
      emitToHost(
        [existing.managerAccountId, existing.managerEmail],
        'manager:revoked',
        { stayId: stay._id.toString(), stayTitle: stay.title }
      );
    }

    const { rawToken, tokenHash } = generateInviteToken();
    const newAssignment = await PropertyManagerAssignment.create({
      stayId: stay._id,
      ownerHostId: stay.hostId,
      managerName: cleanName,
      managerPhone: cleanPhone,
      managerEmail: cleanEmail,
      status: 'PENDING',
      inviteTokenHash: tokenHash,
      inviteExpiresAt: new Date(Date.now() + INVITE_TTL_HOURS * 3600 * 1000),
      invitedAt: new Date(),
    });

    // Until new manager completes verified login, property falls back to host
    stay.hasManager = false;
    stay.managerAssignmentId = newAssignment._id;
    await stay.save();
    invalidateStayCache();

    await recordAuditLog({
      actorId: req.user?._id || stay.hostId,
      actorRole: isAdminUser(req) || req.isAdminKey ? 'ADMIN' : 'HOST_OWNER',
      stayId: stay._id,
      action: existing ? 'MANAGER_REPLACED' : 'MANAGER_ASSIGNED',
      details: {
        managerEmail: cleanEmail,
        managerName: cleanName,
        previousManagerEmail: existing?.managerEmail || null,
      },
    });

    const inviteUrl = `${getPublicClientBaseUrl(req)}/?managerRequests=1`;
    sendManagerInviteEmail({
      managerEmail: cleanEmail,
      managerName: cleanName,
      ownerName: ownerHost?.name,
      stayTitle: stay.title,
      inviteUrl,
      expiresHours: INVITE_TTL_HOURS,
    }).catch((e) => console.warn('[Manager Invite Email Error]:', e.message));

    if (ownerHost?.email) {
      sendManagerAssignmentAlertToOwnerEmail({
        ownerEmail: ownerHost.email,
        ownerName: ownerHost.name,
        stayTitle: stay.title,
        actionLabel: existing ? 'Replaced (Pending Activation)' : 'Invited (Pending Activation)',
        managerName: cleanName,
        managerEmail: cleanEmail,
        dashboardUrl: `${getPublicClientBaseUrl(req)}/host/dashboard`,
      }).catch((e) => console.warn('[Owner Manager Alert Error]:', e.message));
    }

    emitToGlobal('stay:updated', { stayId: stay._id.toString() });

    return res.status(201).json({
      success: true,
      message: 'Manager invitation sent. Host remains active contact until manager verifies and logs in.',
      hasManager: true,
      manager: {
        _id: newAssignment._id,
        managerName: newAssignment.managerName,
        managerPhone: newAssignment.managerPhone,
        managerEmail: newAssignment.managerEmail,
        status: newAssignment.status,
      },
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * GET /api/managers/invite-info?token=...
 * Public pre-check so the Host Login UI can display property & existing-account status.
 */
export const getManagerInviteInfo = async (req, res, next) => {
  try {
    const rawToken = String(req.query?.token || '').trim();
    if (!rawToken) {
      return res.status(400).json({ success: false, message: 'Invitation token is required.' });
    }

    const tokenHash = hashInviteToken(rawToken);
    const assignment = await PropertyManagerAssignment.findOne({
      inviteTokenHash: tokenHash,
      status: 'PENDING',
    })
      .populate('stayId', 'title location city')
      .lean();

    if (!assignment || !assignment.inviteExpiresAt || new Date(assignment.inviteExpiresAt) < new Date()) {
      return res.status(410).json({
        success: false,
        message: 'This manager invitation is invalid or has expired.',
      });
    }

    const existingHost = await Host.findOne({ email: assignment.managerEmail })
      .select('_id name email authProvider')
      .lean();

    return res.json({
      success: true,
      invite: {
        stayId: assignment.stayId?._id || assignment.stayId,
        stayTitle: assignment.stayId?.title || 'Stay In Property',
        stayLocation: assignment.stayId?.location || assignment.stayId?.city || '',
        managerName: assignment.managerName,
        managerEmail: assignment.managerEmail,
        accountExists: Boolean(existingHost),
      },
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/managers/accept-invite
 * Verifies single-use invitation token, sets or verifies manager's own Host credentials,
 * activates the assignment (PENDING -> ACTIVE), and returns a standard Host JWT.
 */
export const acceptManagerInvite = async (req, res, next) => {
  try {
    const { token: rawToken, password, name } = req.body || {};
    if (!rawToken || typeof rawToken !== 'string') {
      return res.status(400).json({ success: false, message: 'Invitation token is required.' });
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password (minimum 6 characters) is required to verify or create your account.',
      });
    }

    const tokenHash = hashInviteToken(rawToken.trim());
    const assignment = await PropertyManagerAssignment.findOne({
      inviteTokenHash: tokenHash,
      status: 'PENDING',
    }).select('+inviteTokenHash');

    if (!assignment || !assignment.inviteExpiresAt || new Date(assignment.inviteExpiresAt) < new Date()) {
      return res.status(410).json({
        success: false,
        message: 'This manager invitation link is invalid, already used, or expired.',
      });
    }

    const managerEmail = assignment.managerEmail.toLowerCase().trim();
    let hostAccount = await Host.findOne({ email: managerEmail }).select('+password');

    if (hostAccount) {
      // Existing account: verify credentials before associating (never overwrite existing roles or create duplicate)
      if (hostAccount.password) {
        const isMatch = await bcrypt.compare(password, hostAccount.password);
        if (!isMatch) {
          return res.status(401).json({
            success: false,
            message: 'Incorrect password for your existing Stay In Host account.',
          });
        }
      } else {
        // Google-only existing account setting a local password on invite acceptance
        hostAccount.password = password;
        hostAccount.isEmailVerified = true;
        await hostAccount.save();
      }
    } else {
      hostAccount = await Host.create({
        name: (name && String(name).trim()) || assignment.managerName,
        email: managerEmail,
        phone: assignment.managerPhone,
        password,
        authProvider: 'local',
        isEmailVerified: true,
        role: 'host',
        status: 'Approved',
      });
    }

    // Atomically activate single-use invitation
    const activated = await PropertyManagerAssignment.findOneAndUpdate(
      { _id: assignment._id, status: 'PENDING', inviteTokenHash: tokenHash },
      {
        $set: {
          status: 'ACTIVE',
          activatedAt: new Date(),
          managerAccountId: hostAccount._id,
          inviteTokenHash: null,
        },
      },
      { new: true }
    );

    if (!activated) {
      return res.status(409).json({
        success: false,
        message: 'This invitation has already been accepted.',
      });
    }

    await Stay.updateOne(
      { _id: assignment.stayId },
      { $set: { hasManager: true, managerAssignmentId: activated._id } }
    );
    invalidateStayCache();

    await recordAuditLog({
      actorId: hostAccount._id,
      actorRole: 'PROPERTY_MANAGER',
      stayId: assignment.stayId,
      action: 'MANAGER_ACTIVATED',
      details: { managerEmail, assignmentId: activated._id },
    });

    emitToHost([assignment.ownerHostId, hostAccount._id, managerEmail], 'manager:activated', {
      stayId: assignment.stayId.toString(),
      managerName: activated.managerName,
      managerEmail: activated.managerEmail,
      status: 'ACTIVE',
    });
    emitToGlobal('stay:updated', { stayId: assignment.stayId.toString() });

    const jwtToken = generateToken({
      _id: hostAccount._id,
      name: hostAccount.name,
      email: hostAccount.email,
      role: 'host',
      isAdmin: false,
    });

    res.cookie('stayin_token', jwtToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.json({
      success: true,
      message: 'Manager invitation accepted. You now have access to the assigned property.',
      token: jwtToken,
      user: {
        _id: hostAccount._id,
        name: hostAccount.name,
        email: hostAccount.email,
        phone: hostAccount.phone,
        role: 'host',
        status: hostAccount.status,
      },
      stayId: assignment.stayId,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * Helper to ensure a Host login record exists for a verified User/Manager email
 * without duplicating accounts or overwriting existing host roles.
 */
async function ensureHostAccountForManager(reqUser, fallbackAssignment) {
  const email = (reqUser?.email || fallbackAssignment?.managerEmail || '').toLowerCase().trim();
  let hostAccount = await Host.findOne({ email });
  if (!hostAccount) {
    const authProvider = reqUser?.authProvider === 'google' ? 'google' : 'local';
    let resolvedPassword = undefined;

    if (authProvider === 'local') {
      if (reqUser?._id && mongoose.Types.ObjectId.isValid(reqUser._id)) {
        const userWithPwd = await User.findById(reqUser._id).select('+password').lean();
        if (userWithPwd?.password) {
          resolvedPassword = userWithPwd.password;
        }
      }
      if (!resolvedPassword) {
        resolvedPassword = crypto.randomBytes(32).toString('hex');
      }
    }

    hostAccount = await Host.create({
      name: reqUser?.name || fallbackAssignment?.managerName || 'Property Manager',
      email,
      phone: reqUser?.phone || fallbackAssignment?.managerPhone || '',
      authProvider,
      ...(resolvedPassword ? { password: resolvedPassword } : {}),
      isEmailVerified: true,
      role: 'host',
      status: 'Approved',
    });
  }
  return hostAccount;
}

/**
 * GET /api/managers/my-requests
 * Lists PENDING and ACTIVE property manager offers for the currently signed-in user.
 */
export const getMyManagerRequests = async (req, res, next) => {
  try {
    const callerEmail = (req.user?.email || '').toLowerCase().trim();
    const callerId = req.user?._id;
    const orConds = [];
    if (callerEmail) orConds.push({ managerEmail: callerEmail });
    if (callerId && mongoose.Types.ObjectId.isValid(callerId)) {
      orConds.push({ managerAccountId: callerId });
      orConds.push({ managerUserId: callerId });
    }
    if (orConds.length === 0) {
      return res.json({ success: true, requests: [] });
    }

    const assignments = await PropertyManagerAssignment.find({
      status: { $in: ['PENDING', 'ACTIVE'] },
      $or: orConds,
    })
      .populate('stayId', 'title location city state image')
      .populate('ownerHostId', 'name email phone')
      .sort({ createdAt: -1 })
      .lean();

    const requests = assignments.map((a) => ({
      _id: a._id,
      status: a.status,
      stayId: a.stayId?._id || a.stayId,
      propertyName: a.stayId?.title || 'Stay In Property',
      propertyLocation: [a.stayId?.city, a.stayId?.state].filter(Boolean).join(', ') || a.stayId?.location || '',
      propertyImage: a.stayId?.image || '',
      hostName: a.ownerHostId?.name || 'Property Host',
      hostEmail: a.ownerHostId?.email || '',
      managerName: a.managerName,
      managerEmail: a.managerEmail,
      invitedAt: a.invitedAt,
      activatedAt: a.activatedAt,
    }));

    return res.json({ success: true, requests });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/managers/requests/:assignmentId/accept
 * Logged-in user accepts a PENDING property manager offer and receives a Host/Manager JWT.
 */
export const acceptManagerRequestById = async (req, res, next) => {
  try {
    const { assignmentId } = req.params;
    const callerEmail = (req.user?.email || '').toLowerCase().trim();
    if (!mongoose.Types.ObjectId.isValid(assignmentId)) {
      return res.status(400).json({ success: false, message: 'Invalid request ID.' });
    }

    const assignment = await PropertyManagerAssignment.findById(assignmentId);
    if (!assignment || assignment.status !== 'PENDING') {
      return res.status(404).json({ success: false, message: 'Pending manager request not found.' });
    }

    if (!callerEmail || assignment.managerEmail.toLowerCase().trim() !== callerEmail) {
      return res.status(403).json({
        success: false,
        message: 'This manager offer was sent to a different email address.',
      });
    }

    const hostAccount = await ensureHostAccountForManager(req.user, assignment);

    const activated = await PropertyManagerAssignment.findOneAndUpdate(
      { _id: assignment._id, status: 'PENDING' },
      {
        $set: {
          status: 'ACTIVE',
          activatedAt: new Date(),
          managerAccountId: hostAccount._id,
          managerUserId: req.user._id,
          inviteTokenHash: null,
        },
      },
      { new: true }
    );

    if (!activated) {
      return res.status(409).json({ success: false, message: 'This offer has already been processed.' });
    }

    await Stay.updateOne(
      { _id: assignment.stayId },
      { $set: { hasManager: true, managerAssignmentId: activated._id } }
    );
    invalidateStayCache();

    await recordAuditLog({
      actorId: hostAccount._id,
      actorRole: 'PROPERTY_MANAGER',
      stayId: assignment.stayId,
      action: 'MANAGER_ACTIVATED',
      details: { managerEmail: callerEmail, assignmentId: activated._id, via: 'USER_REQUESTS_MODAL' },
    });

    emitToHost([assignment.ownerHostId, hostAccount._id, callerEmail], 'manager:activated', {
      stayId: assignment.stayId.toString(),
      managerName: activated.managerName,
      managerEmail: activated.managerEmail,
      status: 'ACTIVE',
    });
    emitToGlobal('stay:updated', { stayId: assignment.stayId.toString() });

    const jwtToken = generateToken({
      _id: hostAccount._id,
      name: hostAccount.name,
      email: hostAccount.email,
      role: 'host',
      isAdmin: false,
    });

    res.cookie('stayin_token', jwtToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const ownedCount = await Stay.countDocuments({ hostId: hostAccount._id });

    return res.json({
      success: true,
      message: 'Offer accepted! Opening Manager Dashboard...',
      token: jwtToken,
      host: {
        _id: hostAccount._id,
        name: hostAccount.name,
        email: hostAccount.email,
        phone: hostAccount.phone,
        role: 'host',
        status: hostAccount.status,
        hasProperty: true,
        isManager: ownedCount === 0,
      },
      stayId: assignment.stayId,
    });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/managers/requests/:assignmentId/decline
 * Logged-in user declines a PENDING property manager offer.
 */
export const declineManagerRequestById = async (req, res, next) => {
  try {
    const { assignmentId } = req.params;
    const callerEmail = (req.user?.email || '').toLowerCase().trim();
    if (!mongoose.Types.ObjectId.isValid(assignmentId)) {
      return res.status(400).json({ success: false, message: 'Invalid request ID.' });
    }

    const assignment = await PropertyManagerAssignment.findById(assignmentId);
    if (!assignment || assignment.status !== 'PENDING') {
      return res.status(404).json({ success: false, message: 'Pending manager request not found.' });
    }

    if (!callerEmail || assignment.managerEmail.toLowerCase().trim() !== callerEmail) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    assignment.status = 'REMOVED';
    assignment.removedAt = new Date();
    assignment.removedBy = req.user._id;
    assignment.inviteTokenHash = null;
    await assignment.save();

    await Stay.updateOne(
      { _id: assignment.stayId },
      { $set: { hasManager: false, managerAssignmentId: null } }
    );
    invalidateStayCache();

    await recordAuditLog({
      actorId: req.user._id,
      actorRole: 'PROPERTY_MANAGER',
      stayId: assignment.stayId,
      action: 'MANAGER_DECLINED',
      details: { managerEmail: callerEmail, assignmentId: assignment._id },
    });

    emitToHost([assignment.ownerHostId], 'manager:revoked', {
      stayId: assignment.stayId.toString(),
      managerEmail: callerEmail,
    });

    return res.json({ success: true, message: 'Offer declined.' });
  } catch (err) {
    return next(err);
  }
};

/**
 * POST /api/managers/requests/:assignmentId/open-dashboard
 * Issues a Host/Manager JWT for an already-ACTIVE manager signed in as a normal User.
 */
export const openManagerDashboardById = async (req, res, next) => {
  try {
    const { assignmentId } = req.params;
    const callerEmail = (req.user?.email || '').toLowerCase().trim();
    if (!mongoose.Types.ObjectId.isValid(assignmentId)) {
      return res.status(400).json({ success: false, message: 'Invalid request ID.' });
    }

    const assignment = await PropertyManagerAssignment.findOne({
      _id: assignmentId,
      status: 'ACTIVE',
      $or: [
        ...(callerEmail ? [{ managerEmail: callerEmail }] : []),
        { managerAccountId: req.user._id },
        { managerUserId: req.user._id },
      ],
    });

    if (!assignment) {
      return res.status(403).json({ success: false, message: 'No active manager assignment found.' });
    }

    const hostAccount = await ensureHostAccountForManager(req.user, assignment);
    const jwtToken = generateToken({
      _id: hostAccount._id,
      name: hostAccount.name,
      email: hostAccount.email,
      role: 'host',
      isAdmin: false,
    });

    res.cookie('stayin_token', jwtToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const ownedCount = await Stay.countDocuments({ hostId: hostAccount._id });

    return res.json({
      success: true,
      token: jwtToken,
      host: {
        _id: hostAccount._id,
        name: hostAccount.name,
        email: hostAccount.email,
        phone: hostAccount.phone,
        role: 'host',
        status: hostAccount.status,
        hasProperty: true,
        isManager: ownedCount === 0,
      },
      stayId: assignment.stayId,
    });
  } catch (err) {
    return next(err);
  }
};
