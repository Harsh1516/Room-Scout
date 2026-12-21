import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { protect, optionalProtect, adminKeyIsValid } from '../middleware/authMiddleware.js';
import { acquireRoomLock, getBookingAadharPhoto } from '../controllers/bookingController.js';
import { verifyHostPayment } from '../controllers/paymentController.js';
import { resolveAuthorizedAadharUrl } from '../utils/imageSecurity.js';
import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { Stay } from '../models/Stay.js';
import { Host } from '../models/Host.js';
import {
  getCachedStayResponse,
  setCachedStayResponse,
  getOrFetchCachedStay,
  pruneExpiredStayCache,
  invalidateStayCache,
} from '../utils/stayCache.js';

describe('Security & Free-Tier Cache Hardening', () => {
  describe('JWT Query-String Rejection & Constant-Time Admin Key', () => {
    it('protect rejects JWT passed solely in req.query.token', async () => {
      let statusCode = null;
      let jsonBody = null;
      const req = {
        headers: {},
        query: { token: 'fake.jwt.token' },
      };
      const res = {
        status(code) {
          statusCode = code;
          return this;
        },
        json(body) {
          jsonBody = body;
          return this;
        },
      };
      let nextCalled = false;
      await protect(req, res, () => {
        nextCalled = true;
      });
      assert.equal(nextCalled, false);
      assert.equal(statusCode, 401);
      assert.match(jsonBody.message, /Missing authentication token/i);
    });

    it('optionalProtect ignores req.query.token and sets req.user = null', async () => {
      const req = {
        headers: {},
        query: { token: 'fake.jwt.token' },
      };
      let nextCalled = false;
      await optionalProtect(req, {}, () => {
        nextCalled = true;
      });
      assert.equal(nextCalled, true);
      assert.equal(req.user, null);
    });

    it('adminKeyIsValid rejects mismatched length and wrong keys safely', () => {
      const prevKey = process.env.ADMIN_KEY;
      process.env.ADMIN_KEY = 'super_secret_stayin_admin_key_test';
      try {
        assert.equal(
          adminKeyIsValid({ headers: { 'x-admin-key': 'short' } }),
          false
        );
        assert.equal(
          adminKeyIsValid({ headers: { 'x-admin-key': 'super_secret_stayin_admin_key_wrong' } }),
          false
        );
      } finally {
        if (prevKey === undefined) delete process.env.ADMIN_KEY;
        else process.env.ADMIN_KEY = prevKey;
      }
    });
  });

  describe('Bounded LRU StayCache & In-Flight Deduplication', () => {
    it('deduplicates concurrent getOrFetchCachedStay misses into a single fetcher call', async () => {
      invalidateStayCache();
      let fetchCount = 0;
      const fetcher = async () => {
        fetchCount += 1;
        await new Promise((r) => setTimeout(r, 15));
        return { stays: ['stay_1', 'stay_2'] };
      };

      const results = await Promise.all(
        Array.from({ length: 10 }, () => getOrFetchCachedStay('list:all', fetcher))
      );

      assert.equal(fetchCount, 1);
      results.forEach((res) => assert.deepEqual(res, { stays: ['stay_1', 'stay_2'] }));
      invalidateStayCache();
    });

    it('evicts oldest entries beyond 60-entry cap and prunes expired items', async () => {
      invalidateStayCache();
      for (let i = 0; i < 65; i++) {
        setCachedStayResponse(`k_${i}`, { i }, 10000, 10000);
      }
      assert.equal(getCachedStayResponse('k_0'), null);
      assert.deepEqual(getCachedStayResponse('k_64'), { i: 64 });

      setCachedStayResponse('short_lived', { ok: true }, 1, 1);
      await new Promise((r) => setTimeout(r, 10));
      const pruned = pruneExpiredStayCache();
      assert.ok(pruned >= 1);
      invalidateStayCache();
    });
  });

  describe('Booking & Payment Concurrency Guards', () => {
    it('acquireRoomLock serializes concurrent room lock acquisitions without overlap', async () => {
      let activeInsideCriticalSection = 0;
      let maxObservedConcurrent = 0;

      const worker = async () => {
        const release = await acquireRoomLock('stay_conc_1', '101', 2000);
        try {
          activeInsideCriticalSection += 1;
          maxObservedConcurrent = Math.max(maxObservedConcurrent, activeInsideCriticalSection);
          await new Promise((r) => setTimeout(r, 20));
        } finally {
          activeInsideCriticalSection -= 1;
          release();
        }
      };

      await Promise.all([worker(), worker(), worker()]);
      assert.equal(maxObservedConcurrent, 1);

      // Timeout returns 409 when lock is held past maxWaitMs
      const releaseHolder = await acquireRoomLock('stay_conc_2', '102', 1000);
      try {
        await assert.rejects(
          () => acquireRoomLock('stay_conc_2', '102', 60),
          (err) => err.statusCode === 409
        );
      } finally {
        releaseHolder();
      }
    });

    it('verifyHostPayment prevents duplicate verification atomically under concurrent requests', async () => {
      const origFindById = Booking.findById;
      const origFindOneAndUpdate = Booking.findOneAndUpdate;
      const origPaymentUpdate = Payment.findOneAndUpdate;
      const origStayFindById = Stay.findById;
      const origHostFindById = Host.findById;

      const bookingId = new mongoose.Types.ObjectId();
      const hostId = new mongoose.Types.ObjectId();
      let dbVerified = false;

      const makeBookingDoc = () => ({
        _id: bookingId,
        hostId,
        stayId: new mongoose.Types.ObjectId(),
        bookingReferenceId: 'BK-CONC-1',
        totalAmount: 2000,
        roomNumber: '101',
        roomType: 'Double Bed',
        fullName: 'Test Guest',
        email: '',
        checkInCode: '12345678',
        upiPayment: {
          verificationStatus: 'PENDING_VERIFICATION',
          paymentMode: 'FULL',
          transactionRef: '123456789012',
        },
        auditLog: [],
      });

      Booking.findById = async () => makeBookingDoc();
      Booking.findOneAndUpdate = async (filter) => {
        // Simulate atomic MongoDB conditional update: only first caller wins when status != VERIFIED
        await new Promise((r) => setTimeout(r, 10));
        if (dbVerified && filter['upiPayment.verificationStatus']?.$ne === 'VERIFIED') {
          return null;
        }
        dbVerified = true;
        return { ...makeBookingDoc(), upiPayment: { verificationStatus: 'VERIFIED' } };
      };
      Payment.findOneAndUpdate = async () => ({});
      Stay.findById = () => ({ select: () => ({ lean: async () => null }) });
      Host.findById = () => ({ select: () => ({ lean: async () => null }) });

      const invokeVerify = () =>
        new Promise((resolve) => {
          let statusCode = 200;
          const res = {
            status(code) {
              statusCode = code;
              return this;
            },
            json(body) {
              resolve({ statusCode, body });
              return this;
            },
          };
          verifyHostPayment(
            {
              body: { bookingId: bookingId.toString(), action: 'VERIFY' },
              user: { _id: hostId, role: 'host' },
            },
            res,
            (err) => resolve({ statusCode: 500, body: { error: err?.message } })
          );
        });

      try {
        const [r1, r2] = await Promise.all([invokeVerify(), invokeVerify()]);
        const statuses = [r1.statusCode, r2.statusCode].sort();
        assert.deepEqual(statuses, [200, 409]);
      } finally {
        Booking.findById = origFindById;
        Booking.findOneAndUpdate = origFindOneAndUpdate;
        Payment.findOneAndUpdate = origPaymentUpdate;
        Stay.findById = origStayFindById;
        Host.findById = origHostFindById;
      }
    });

    it('verifyHostPayment triggers no side effects if Payment DB update fails', async () => {
      const origFindById = Booking.findById;
      const origFindOneAndUpdate = Booking.findOneAndUpdate;
      const origPaymentUpdate = Payment.findOneAndUpdate;
      const origStayFindById = Stay.findById;
      const origHostFindById = Host.findById;

      const bookingId = new mongoose.Types.ObjectId();
      const hostId = new mongoose.Types.ObjectId();
      let stayQueriedForSideEffects = false;

      Booking.findById = async () => ({
        _id: bookingId,
        hostId,
        stayId: new mongoose.Types.ObjectId(),
        bookingReferenceId: 'BK-ROLLBACK-1',
        totalAmount: 1500,
        roomNumber: '102',
        roomType: 'Single',
        fullName: 'Test Guest',
        email: '',
        checkInCode: '87654321',
        upiPayment: { verificationStatus: 'PENDING_VERIFICATION', paymentMode: 'FULL', transactionRef: '999888777666' },
        auditLog: [],
      });
      Booking.findOneAndUpdate = async () => ({ _id: bookingId });
      Payment.findOneAndUpdate = async () => {
        throw new Error('Simulated Payment write failure');
      };
      Stay.findById = () => {
        stayQueriedForSideEffects = true;
        return { select: () => ({ lean: async () => null }) };
      };
      Host.findById = () => ({ select: () => ({ lean: async () => null }) });

      try {
        let forwardedErr = null;
        await verifyHostPayment(
          { body: { bookingId: bookingId.toString(), action: 'VERIFY' }, user: { _id: hostId, role: 'host' } },
          { status() { return this; }, json() { return this; } },
          (err) => {
            forwardedErr = err;
          }
        );
        assert.ok(forwardedErr instanceof Error);
        assert.match(forwardedErr.message, /Simulated Payment write failure/);
        assert.equal(stayQueriedForSideEffects, false);
      } finally {
        Booking.findById = origFindById;
        Booking.findOneAndUpdate = origFindOneAndUpdate;
        Payment.findOneAndUpdate = origPaymentUpdate;
        Stay.findById = origStayFindById;
        Host.findById = origHostFindById;
      }
    });
  });

  describe('Authenticated Aadhaar Delivery & Authorization', () => {
    it('resolveAuthorizedAadharUrl enforces expires_at via private_download_url and rejects unauthorized callers with 403', async () => {
      const origCloud = env.CLOUDINARY_CLOUD_NAME;
      const origKey = env.CLOUDINARY_API_KEY;
      const origSecret = env.CLOUDINARY_API_SECRET;
      env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
      env.CLOUDINARY_API_KEY = 'test-api-key';
      env.CLOUDINARY_API_SECRET = 'test-secret-key';
      cloudinary.config({ cloud_name: 'test-cloud', api_key: 'test-api-key', api_secret: 'test-secret-key' });

      const origFindOne = Booking.findOne;
      const bookingId = new mongoose.Types.ObjectId();
      const ownerId = new mongoose.Types.ObjectId();
      const hostId = new mongoose.Types.ObjectId();
      const strangerId = new mongoose.Types.ObjectId();

      Booking.findOne = () => ({
        select: () => ({
          lean: async () => ({
            _id: bookingId,
            userId: ownerId,
            hostId,
            email: 'owner@example.com',
            aadharPhoto: 'https://res.cloudinary.com/test-cloud/image/authenticated/v1/stayin/aadhar/rs_synthetic_doc.webp',
          }),
        }),
      });

      try {
        const beforeSec = Math.floor(Date.now() / 1000);
        const signed = resolveAuthorizedAadharUrl(
          'https://res.cloudinary.com/test-cloud/image/authenticated/v1/stayin/aadhar/rs_synthetic_doc.webp',
          { ttlSeconds: 300 }
        );
        const parsed = new URL(signed);
        assert.match(signed, /^https:\/\/api\.cloudinary\.com\/v1_1\/test-cloud\/image\/download/);
        assert.equal(parsed.searchParams.get('type'), 'authenticated');
        assert.ok(parsed.searchParams.get('signature'));
        const expiresAt = Number(parsed.searchParams.get('expires_at'));
        assert.ok(expiresAt >= beforeSec + 295 && expiresAt <= beforeSec + 305);

        // Unauthorized caller -> 403
        let unauthStatus = null;
        await getBookingAadharPhoto(
          { params: { id: bookingId.toString() }, user: { _id: strangerId, email: 'stranger@example.com', role: 'user' } },
          { status(c) { unauthStatus = c; return this; }, json() { return this; }, set() {} },
          () => {}
        );
        assert.equal(unauthStatus, 403);

        // Authorized host -> 200 with private no-store header & expiration-enforced URL
        let authBody = null;
        let cacheHeader = null;
        await getBookingAadharPhoto(
          { params: { id: bookingId.toString() }, user: { _id: hostId, role: 'host' } },
          {
            set(k, v) { if (k === 'Cache-Control') cacheHeader = v; },
            status() { return this; },
            json(b) { authBody = b; return this; },
          },
          () => {}
        );
        assert.equal(cacheHeader, 'private, no-store');
        assert.equal(authBody?.success, true);
        assert.match(authBody?.url || '', /expires_at=/);
        assert.match(authBody?.url || '', /signature=/);
      } finally {
        Booking.findOne = origFindOne;
        env.CLOUDINARY_CLOUD_NAME = origCloud;
        env.CLOUDINARY_API_KEY = origKey;
        env.CLOUDINARY_API_SECRET = origSecret;
      }
    });
  });
});
