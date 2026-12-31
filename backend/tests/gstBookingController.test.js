import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import { getBookingQuote, createBooking } from '../controllers/bookingController.js';
import { Stay } from '../models/Stay.js';
import { Host } from '../models/Host.js';
import { User } from '../models/User.js';
import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { PlatformPaymentSettings } from '../models/PlatformPaymentSettings.js';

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

describe('Booking Controller Authoritative Quote & Security Tests', () => {
  const originals = {};

  const sampleStay = {
    _id: '65f000000000000000000101',
    hostId: '65f000000000000000000201',
    title: 'Mountain View Hotel',
    type: 'Hotel',
    state: 'Uttarakhand',
    isPublished: true,
    isApproved: true,
    rateUnit: '/night',
    price: 2000,
    rooms: [
      { roomNumber: '101', type: 'Deluxe', price: 2000, rateUnit: '/night', capacity: 2 },
    ],
    roomRates: [{ type: 'Deluxe', price: 2000, rateUnit: '/night', capacity: 2 }],
    upiSettings: { upiId: 'hotel@okaxis', payeeName: 'Mountain View Hotel' },
    gstConfig: { enabled: true, supplyType: 'AUTO', supplierState: 'Uttarakhand' },
  };

  beforeEach(() => {
    originals.startSession = mongoose.startSession;
    originals.stayFindById = Stay.findById;
    originals.settingsFindOne = PlatformPaymentSettings.findOne;
    originals.hostFindById = Host.findById;
    originals.userFindById = User.findById;
    originals.bookingExists = Booking.exists;
    originals.bookingFindOne = Booking.findOne;
    originals.bookingFind = Booking.find;
    originals.bookingCreate = Booking.create;
    originals.paymentCreate = Payment.create;

    mongoose.startSession = async () => ({
      withTransaction: async (fn) => fn(),
      endSession: async () => {},
    });
    Stay.findById = () => ({ lean: async () => ({ ...sampleStay }) });
    PlatformPaymentSettings.findOne = () => ({ select: () => ({ lean: async () => ({ gstPolicy: { enabled: true } }) }) });
    Host.findById = () => ({ select: () => ({ lean: async () => ({ _id: sampleStay.hostId, name: 'Host', email: 'host@test.com', upiSettings: sampleStay.upiSettings }) }) });
    User.findById = () => ({ select: () => ({ lean: async () => ({ _id: '65f000000000000000000301', aadharPhoto: 'https://res.cloudinary.com/demo/image/upload/v1/aadhar.jpg' }) }) });
    Booking.exists = async () => false;
    Booking.findOne = () => {
      const q = {
        select: () => q,
        session: () => q,
        lean: async () => null,
      };
      return q;
    };
    Booking.find = () => {
      const q = {
        select: () => q,
        session: () => q,
        lean: async () => [],
      };
      return q;
    };
    Booking.create = async (docs) => {
      const list = Array.isArray(docs) ? docs : [docs];
      return list.map((doc) => ({ ...doc, _id: '65f000000000000000000901', toObject() { return this; } }));
    };
    Payment.create = async (docs) => (Array.isArray(docs) ? docs : [docs]);
  });

  afterEach(() => {
    mongoose.startSession = originals.startSession;
    Stay.findById = originals.stayFindById;
    PlatformPaymentSettings.findOne = originals.settingsFindOne;
    Host.findById = originals.hostFindById;
    User.findById = originals.userFindById;
    Booking.exists = originals.bookingExists;
    Booking.findOne = originals.bookingFindOne;
    Booking.find = originals.bookingFind;
    Booking.create = originals.bookingCreate;
    Payment.create = originals.paymentCreate;
  });

  it('POST /api/bookings/quote returns authoritative paise-exact GST quote', async () => {
    const req = {
      body: {
        stayId: sampleStay._id,
        roomNumber: '101',
        checkIn: '2027-01-10T00:00:00.000Z',
        checkOut: '2027-01-13T00:00:00.000Z',
        bookedDates: ['2027-01-10', '2027-01-11', '2027-01-12'],
        personCount: 1,
      },
    };
    const res = createMockRes();
    await getBookingQuote(req, res, (err) => { throw err; });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.quote.roomSubtotal, 6000);
    assert.equal(res.body.quote.cgstAmount, 150);
    assert.equal(res.body.quote.sgstAmount, 150);
    assert.equal(res.body.quote.totalGst, 300);
    assert.equal(res.body.quote.finalAmountPayable, 6300);
    assert.ok(res.body.quote.quoteHash);
  });

  it('createBooking ignores tampered frontend totalAmount and saves authoritative GST snapshot', async () => {
    let createdDoc = null;
    Booking.create = async (docs) => {
      const list = Array.isArray(docs) ? docs : [docs];
      createdDoc = list[0];
      return list.map((doc) => ({ ...doc, _id: '65f000000000000000000902', toObject() { return this; } }));
    };

    const req = {
      user: { _id: '65f000000000000000000301', name: 'Test Guest', email: 'guest@test.com' },
      body: {
        stayId: sampleStay._id,
        roomNumber: '101',
        checkIn: '2027-01-10T00:00:00.000Z',
        checkOut: '2027-01-13T00:00:00.000Z',
        bookedDates: ['2027-01-10', '2027-01-11', '2027-01-12'],
        personCount: 1,
        fullName: 'Test Guest',
        phone: '9876543210',
        totalAmount: 100, // Tampered frontend amount
      },
    };
    const res = createMockRes();
    await createBooking(req, res, (err) => { throw err; });

    assert.equal(res.statusCode, 201);
    assert.equal(createdDoc.totalAmount, 6300);
    assert.equal(createdDoc.pricingSnapshot.baseAmount, 6000);
    assert.equal(createdDoc.pricingSnapshot.taxes, 300);
    assert.equal(createdDoc.pricingSnapshot.cgstAmount, 150);
    assert.equal(createdDoc.pricingSnapshot.sgstAmount, 150);
    assert.equal(createdDoc.pricingSnapshot.totalAmount, 6300);
    assert.equal(createdDoc.pricingSnapshot.version, '2026.1');
  });

  it('createBooking returns 409 PRICE_QUOTE_CHANGED with refreshed quote when rates changed before confirmation', async () => {
    const req = {
      user: { _id: '65f000000000000000000301', name: 'Test Guest', email: 'guest@test.com' },
      body: {
        stayId: sampleStay._id,
        roomNumber: '101',
        checkIn: '2027-01-10T00:00:00.000Z',
        checkOut: '2027-01-13T00:00:00.000Z',
        bookedDates: ['2027-01-10', '2027-01-11', '2027-01-12'],
        personCount: 1,
        fullName: 'Test Guest',
        phone: '9876543210',
        clientQuoteTotal: 5250, // Stale quote before host raised price
      },
    };
    const res = createMockRes();
    await createBooking(req, res, (err) => { throw err; });

    assert.equal(res.statusCode, 409);
    assert.equal(res.body.code, 'PRICE_QUOTE_CHANGED');
    assert.equal(res.body.quote.finalAmountPayable, 6300);
  });

  it('createBooking blocks duplicate pending requests / duplicate payment submissions for same guest & dates', async () => {
    Booking.findOne = () => ({
      select: () => ({
        lean: async () => ({ _id: '65f000000000000000000888', bookingReferenceId: 'BK-EXISTING' }),
      }),
    });

    const req = {
      user: { _id: '65f000000000000000000301', name: 'Test Guest', email: 'guest@test.com' },
      body: {
        stayId: sampleStay._id,
        roomNumber: '101',
        checkIn: '2027-01-10T00:00:00.000Z',
        checkOut: '2027-01-13T00:00:00.000Z',
        bookedDates: ['2027-01-10', '2027-01-11', '2027-01-12'],
        personCount: 1,
        fullName: 'Test Guest',
        phone: '9876543210',
      },
    };
    const res = createMockRes();
    await createBooking(req, res, (err) => { throw err; });

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
  });
});
