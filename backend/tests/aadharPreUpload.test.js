import { describe, it, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';

import { uploadAadharPhotoSchema } from '../validators/bookingValidator.js';
import { uploadAadharPhoto, createBooking } from '../controllers/bookingController.js';
import { Stay } from '../models/Stay.js';
import { Host } from '../models/Host.js';
import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { env } from '../config/env.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.payload = data;
      return this;
    },
  };
  return res;
}

// Valid 12-byte JPEG signature (FF D8 FF + JFIF header bytes)
const VALID_JPEG_BASE64 =
  'data:image/jpeg;base64,' +
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]).toString('base64');

// Valid PNG bytes spoofed as image/jpeg
const SPOOFED_PNG_AS_JPEG =
  'data:image/jpeg;base64,' +
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]).toString('base64');

describe('Aadhar Pre-Upload & Optimized Booking Creation', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  describe('uploadAadharPhotoSchema', () => {
    it('accepts either image or aadharPhoto field and rejects empty payloads', () => {
      assert.equal(uploadAadharPhotoSchema.safeParse({ image: VALID_JPEG_BASE64 }).success, true);
      assert.equal(uploadAadharPhotoSchema.safeParse({ aadharPhoto: VALID_JPEG_BASE64 }).success, true);
      assert.equal(uploadAadharPhotoSchema.safeParse({}).success, false);
      assert.equal(uploadAadharPhotoSchema.safeParse({ image: '   ' }).success, false);
    });
  });

  describe('uploadAadharPhoto controller', () => {
    it('rejects empty, non-image, SVG, and MIME-spoofed payloads with HTTP 400', async () => {
      const invalidInputs = [
        {},
        { image: 'not-an-image' },
        { image: 'data:image/svg+xml;base64,PHN2Zy8+' },
        { image: SPOOFED_PNG_AS_JPEG },
      ];

      for (const body of invalidInputs) {
        const req = { body };
        const res = createMockRes();
        let nextErr = null;
        await uploadAadharPhoto(req, res, (err) => {
          nextErr = err;
        });
        assert.equal(nextErr, null);
        assert.equal(res.statusCode, 400);
        assert.equal(res.payload.success, false);
      }
    });

    it('returns hosted HTTPS image URL immediately without calling Cloudinary upload', async () => {
      const uploadSpy = mock.method(cloudinary.uploader, 'upload', async () => {
        throw new Error('Should not upload an existing HTTPS URL');
      });

      const req = { body: { image: 'https://res.cloudinary.com/demo/image/upload/v1/stayin/aadhar/sample.webp' } };
      const res = createMockRes();
      await uploadAadharPhoto(req, res, (err) => {
        throw err;
      });

      assert.equal(uploadSpy.mock.callCount(), 0);
      assert.equal(res.statusCode, 200);
      assert.equal(res.payload.success, true);
      assert.equal(res.payload.url, req.body.image);
    });

    it('uploads valid JPEG Base64 to Cloudinary when configured and returns secure URL', async () => {
      const origCloud = env.CLOUDINARY_CLOUD_NAME;
      const origKey = env.CLOUDINARY_API_KEY;
      env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
      env.CLOUDINARY_API_KEY = 'test-key';

      const uploadSpy = mock.method(cloudinary.uploader, 'upload', async (_img, opts) => {
        assert.equal(opts.folder, 'stayin/aadhar');
        assert.equal(opts.format, 'webp');
        return { secure_url: 'https://res.cloudinary.com/test-cloud/image/upload/stayin/aadhar/pre.webp' };
      });

      try {
        const req = { body: { image: VALID_JPEG_BASE64 } };
        const res = createMockRes();
        await uploadAadharPhoto(req, res, (err) => {
          throw err;
        });

        assert.equal(uploadSpy.mock.callCount(), 1);
        assert.equal(res.statusCode, 200);
        assert.equal(res.payload.success, true);
        assert.equal(
          res.payload.url,
          'https://res.cloudinary.com/test-cloud/image/upload/stayin/aadhar/pre.webp'
        );
      } finally {
        env.CLOUDINARY_CLOUD_NAME = origCloud;
        env.CLOUDINARY_API_KEY = origKey;
      }
    });
  });

  describe('createBooking pre-uploaded URL fast path', () => {
    it('accepts pre-uploaded HTTPS Aadhar URL without invoking Cloudinary and saves booking in parallel', async () => {
      const stayId = new mongoose.Types.ObjectId();
      const hostId = new mongoose.Types.ObjectId();
      const userId = new mongoose.Types.ObjectId();
      const preUploadedUrl = 'https://res.cloudinary.com/test-cloud/image/upload/stayin/aadhar/fast.webp';

      mock.method(mongoose, 'startSession', async () => {
        throw new Error('Standalone mock');
      });

      mock.method(Stay, 'findById', () => ({
        lean: async () => ({
          _id: stayId,
          hostId,
          title: 'Sunrise Stay',
          location: 'Haldwani',
          type: 'PG',
          isPublished: true,
          subscription: { status: 'ACTIVE', expiresAt: new Date(Date.now() + 86400000 * 30) },
          rooms: [{ roomNumber: '110', type: 'Tripple Bed', price: 4000, rateUnit: '/month', capacity: 3 }],
          roomRates: [],
          upiSettings: { upiId: 'host@okaxis', payeeName: 'Host Owner' },
        }),
      }));

      mock.method(Host, 'findById', () => ({
        select: () => ({
          lean: async () => ({
            _id: hostId,
            name: 'Host Owner',
            email: '',
            upiSettings: { upiId: 'host@okaxis', payeeName: 'Host Owner' },
          }),
        }),
      }));

      mock.method(Booking, 'exists', async () => false);
      mock.method(Booking, 'find', () => ({
        select: () => ({
          lean: async () => [],
        }),
      }));
      mock.method(Booking, 'findOne', () => ({
        select: () => ({
          lean: async () => null,
        }),
      }));

      let capturedBookingDoc = null;
      mock.method(Booking, 'create', async (docs) => {
        capturedBookingDoc = { ...docs[0], _id: new mongoose.Types.ObjectId() };
        return [capturedBookingDoc];
      });
      mock.method(Payment, 'create', async (docs) => [{ ...docs[0], _id: new mongoose.Types.ObjectId() }]);

      const cloudinarySpy = mock.method(cloudinary.uploader, 'upload', async () => {
        throw new Error('Cloudinary should not be called when aadharPhoto is already a URL');
      });

      const req = {
        user: { _id: userId, role: 'user', email: '' },
        body: {
          stayId: stayId.toString(),
          roomNumber: '110',
          roomType: 'Tripple Bed',
          rateUnit: '/month',
          bookedMonths: ['2027-03', '2027-04'],
          checkIn: '2027-03-01T00:00:00.000Z',
          checkOut: '2027-04-30T23:59:59.000Z',
          fullName: 'Himani Gupta',
          phone: '9696969696',
          email: '',
          personCount: 1,
          aadharPhoto: preUploadedUrl,
          bookingReferenceId: 'BK-9696969696',
        },
      };
      const res = createMockRes();

      await createBooking(req, res, (err) => {
        throw err;
      });

      assert.equal(cloudinarySpy.mock.callCount(), 0);
      assert.equal(res.statusCode, 201);
      assert.equal(res.payload.success, true);
      assert.equal(capturedBookingDoc.aadharPhoto, preUploadedUrl);
      assert.equal(capturedBookingDoc.bookingReferenceId, 'BK-9696969696');
    });

    it('rejects missing Aadhar photo before running booking creation', async () => {
      const stayId = new mongoose.Types.ObjectId();
      const hostId = new mongoose.Types.ObjectId();

      mock.method(Stay, 'findById', () => ({
        lean: async () => ({
          _id: stayId,
          hostId,
          title: 'Sunrise Stay',
          type: 'PG',
          isPublished: true,
          subscription: { status: 'ACTIVE', expiresAt: new Date(Date.now() + 86400000 * 30) },
          rooms: [{ roomNumber: '110', type: 'Tripple Bed', price: 4000, rateUnit: '/month', capacity: 3 }],
          roomRates: [],
        }),
      }));

      const createSpy = mock.method(Booking, 'create', async () => []);

      const req = {
        body: {
          stayId: stayId.toString(),
          roomNumber: '110',
          bookedMonths: ['2027-03'],
          checkIn: '2027-03-01T00:00:00.000Z',
          checkOut: '2027-03-31T23:59:59.000Z',
          fullName: 'Himani Gupta',
          phone: '9696969696',
          aadharPhoto: '',
        },
      };
      const res = createMockRes();

      await createBooking(req, res, (err) => {
        throw err;
      });

      assert.equal(res.statusCode, 400);
      assert.match(res.payload.message, /Aadhar card photo is required/i);
      assert.equal(createSpy.mock.callCount(), 0);
    });
  });
});
