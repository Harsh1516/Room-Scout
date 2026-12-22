import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { PropertyManagerAssignment } from '../models/PropertyManagerAssignment.js';
import { Stay } from '../models/Stay.js';
import { Host } from '../models/Host.js';
import { AuditLog } from '../models/AuditLog.js';
import {
  generateInviteToken,
  hashInviteToken,
  resolveCustomerContactForStay,
  applyPublicManagerContact,
  resolveOperationalEmailRecipient,
  resolvePropertyAccess,
} from '../utils/propertyManagerService.js';
import { resetStayRevenue, updateStayRooms } from '../controllers/stayController.js';
import { upsertOrRemovePropertyManager } from '../controllers/managerController.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('Property Manager System', () => {
  const originalMethods = [];
  function stub(obj, method, fn) {
    originalMethods.push([obj, method, obj[method]]);
    obj[method] = fn;
  }

  afterEach(() => {
    while (originalMethods.length > 0) {
      const [obj, method, orig] = originalMethods.pop();
      obj[method] = orig;
    }
  });

  it('generates and hashes single-use invite tokens deterministically', () => {
    const { rawToken, tokenHash } = generateInviteToken();
    assert.ok(rawToken && rawToken.length === 64);
    assert.equal(hashInviteToken(rawToken), tokenHash);
    assert.notEqual(rawToken, tokenHash);
  });

  it('masks owner contact when manager is ACTIVE and preserves UPI settings', () => {
    const baseStay = {
      _id: new mongoose.Types.ObjectId(),
      title: 'Sunset Stay',
      hostName: 'Owner Name',
      hostPhone: '9999999999',
      hostEmail: 'owner@stayin.test',
      hostId: { name: 'Owner Name', phone: '9999999999', email: 'owner@stayin.test' },
      upiSettings: { upiId: 'owner@okhdfcbank', payeeName: 'Owner Name', isConfigured: true },
    };

    // PENDING -> falls back to host
    const pendingRes = applyPublicManagerContact(baseStay, {
      status: 'PENDING',
      managerName: 'Mgr',
      managerPhone: '8888888888',
      managerEmail: 'mgr@stayin.test',
    });
    assert.equal(pendingRes.hostName, 'Owner Name');
    assert.equal(pendingRes.hostEmail, 'owner@stayin.test');
    assert.equal(pendingRes.publicContact.contactRole, 'HOST_OWNER');
    assert.equal(pendingRes.upiSettings.upiId, 'owner@okhdfcbank');

    // ACTIVE -> masks owner contact with manager contact, keeps host UPI
    const activeRes = applyPublicManagerContact(baseStay, {
      status: 'ACTIVE',
      managerName: 'Active Manager',
      managerPhone: '8888888888',
      managerEmail: 'mgr@stayin.test',
    });
    assert.equal(activeRes.hostName, 'Active Manager');
    assert.equal(activeRes.hostPhone, '8888888888');
    assert.equal(activeRes.hostEmail, 'mgr@stayin.test');
    assert.equal(activeRes.hostId.email, 'mgr@stayin.test');
    assert.equal(activeRes.publicContact.contactRole, 'PROPERTY_MANAGER');
    assert.equal(activeRes.publicContact.isManagedByManager, true);
    assert.equal(activeRes.upiSettings.upiId, 'owner@okhdfcbank');

    // REMOVED -> restores host contact
    const removedRes = applyPublicManagerContact(baseStay, {
      status: 'REMOVED',
      managerName: 'Active Manager',
      managerPhone: '8888888888',
      managerEmail: 'mgr@stayin.test',
    });
    assert.equal(removedRes.hostName, 'Owner Name');
    assert.equal(removedRes.publicContact.contactRole, 'HOST_OWNER');
  });

  it('routes operational emails ONLY to ACTIVE manager, with automatic host fallback', async () => {
    const stayId = new mongoose.Types.ObjectId();
    const fallbackHost = { name: 'Owner', email: 'owner@stayin.test' };

    stub(PropertyManagerAssignment, 'findOne', () => ({
      lean: async () => ({
        _id: new mongoose.Types.ObjectId(),
        stayId,
        status: 'ACTIVE',
        managerName: 'Mgr One',
        managerEmail: 'mgr@stayin.test',
      }),
    }));

    const activeRecipient = await resolveOperationalEmailRecipient(stayId, fallbackHost);
    assert.equal(activeRecipient.to, 'mgr@stayin.test');
    assert.equal(activeRecipient.recipientRole, 'PROPERTY_MANAGER');

    // Now no ACTIVE manager -> falls back to host
    stub(PropertyManagerAssignment, 'findOne', () => ({
      lean: async () => null,
    }));

    const fallbackRecipient = await resolveOperationalEmailRecipient(stayId, fallbackHost);
    assert.equal(fallbackRecipient.to, 'owner@stayin.test');
    assert.equal(fallbackRecipient.recipientRole, 'HOST_OWNER');
  });

  it('enforces per-property RBAC and multi-property isolation', async () => {
    const ownerId = new mongoose.Types.ObjectId();
    const mgrId = new mongoose.Types.ObjectId();
    const stayA = { _id: new mongoose.Types.ObjectId(), hostId: ownerId, title: 'Property A' };
    const stayB = { _id: new mongoose.Types.ObjectId(), hostId: ownerId, title: 'Property B' };
    const stayC = { _id: new mongoose.Types.ObjectId(), hostId: mgrId, title: 'Property C (Owned by Mgr)' };

    const mgrReq = {
      user: { _id: mgrId, email: 'mgr@stayin.test', role: 'host' },
      hostAccount: { _id: mgrId, email: 'mgr@stayin.test', role: 'host' },
    };

    // Active manager ONLY on stayA, not stayB
    stub(PropertyManagerAssignment, 'findOne', (query) => ({
      lean: async () => {
        if (String(query.stayId) === String(stayA._id)) {
          return { _id: new mongoose.Types.ObjectId(), stayId: stayA._id, status: 'ACTIVE', managerEmail: 'mgr@stayin.test' };
        }
        return null;
      },
    }));

    const accessA = await resolvePropertyAccess(mgrReq, stayA);
    assert.equal(accessA.role, 'PROPERTY_MANAGER');
    assert.equal(accessA.canOperateRoomsAndBookings, true);
    assert.equal(accessA.canManageProperty, false);
    assert.equal(accessA.canEditUpi, false);
    assert.equal(accessA.canViewOwnerAnalytics, false);

    const accessB = await resolvePropertyAccess(mgrReq, stayB);
    assert.equal(accessB, null);

    // Same account owns stayC -> HOST_OWNER
    const accessC = await resolvePropertyAccess(mgrReq, stayC);
    assert.equal(accessC.role, 'HOST_OWNER');
    assert.equal(accessC.canManageProperty, true);
    assert.equal(accessC.canEditUpi, true);
  });

  it('blocks PROPERTY_MANAGER from resetStayRevenue and upsertOrRemovePropertyManager with 403', async () => {
    const ownerId = new mongoose.Types.ObjectId();
    const mgrId = new mongoose.Types.ObjectId();
    const stayId = new mongoose.Types.ObjectId();
    const stayDoc = { _id: stayId, hostId: ownerId, title: 'Test Stay', availableRooms: 3, save: async () => {} };

    stub(Stay, 'findById', () => ({
      select: () => ({ lean: async () => stayDoc }),
      then: (resolve) => resolve(stayDoc),
    }));
    stub(PropertyManagerAssignment, 'findOne', () => ({
      lean: async () => ({
        _id: new mongoose.Types.ObjectId(),
        stayId,
        status: 'ACTIVE',
        managerAccountId: mgrId,
        managerEmail: 'mgr@stayin.test',
      }),
    }));

    const mgrReq = {
      params: { id: stayId.toString() },
      body: { baselineTotal: 0 },
      user: { _id: mgrId, email: 'mgr@stayin.test', role: 'host' },
      hostAccount: { _id: mgrId, email: 'mgr@stayin.test', role: 'host' },
    };

    const resRev = createMockRes();
    await resetStayRevenue(mgrReq, resRev, (e) => { throw e; });
    assert.equal(resRev.statusCode, 403);

    const resMgr = createMockRes();
    await upsertOrRemovePropertyManager(mgrReq, resMgr, (e) => { throw e; });
    assert.equal(resMgr.statusCode, 403);
  });

  it('allows ACTIVE PROPERTY_MANAGER to updateStayRooms and records AuditLog', async () => {
    const ownerId = new mongoose.Types.ObjectId();
    const mgrId = new mongoose.Types.ObjectId();
    const stayId = new mongoose.Types.ObjectId();
    let saved = false;
    let auditedAction = null;
    const stayDoc = {
      _id: stayId,
      hostId: ownerId,
      title: 'Test Stay',
      availableRooms: 4,
      save: async () => { saved = true; },
    };

    stub(Stay, 'findById', async () => stayDoc);
    stub(PropertyManagerAssignment, 'findOne', () => ({
      lean: async () => ({
        _id: new mongoose.Types.ObjectId(),
        stayId,
        status: 'ACTIVE',
        managerAccountId: mgrId,
        managerEmail: 'mgr@stayin.test',
      }),
    }));
    stub(AuditLog, 'create', async (doc) => {
      auditedAction = doc.action;
      return doc;
    });

    const req = {
      params: { id: stayId.toString() },
      body: { availableRooms: 2 },
      user: { _id: mgrId, email: 'mgr@stayin.test', role: 'host' },
      hostAccount: { _id: mgrId, email: 'mgr@stayin.test', role: 'host' },
    };
    const res = createMockRes();
    await updateStayRooms(req, res, (e) => { throw e; });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.availableRooms, 2);
    assert.equal(saved, true);
    assert.equal(auditedAction, 'ROOM_AVAILABILITY_UPDATED');
  });
});
