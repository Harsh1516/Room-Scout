import { describe, it, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';

import { updateBookingStatus } from '../controllers/bookingController.js';
import { Booking } from '../models/Booking.js';
import { Host } from '../models/Host.js';
import { Payment } from '../models/Payment.js';

function createMockRes() {
  return {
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
}

describe('Check-In Balance Auto-Settlement in updateBookingStatus', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('automatically settles remaining ₹15,500 due as completed payment on CHECKED_IN', async () => {
    const hostId = new mongoose.Types.ObjectId();
    const bookingId = new mongoose.Types.ObjectId();
    const stayId = new mongoose.Types.ObjectId();

    const baseBooking = {
      _id: bookingId,
      bookingReferenceId: 'BK-7088015192',
      stayId,
      hostId,
      userId: null,
      email: '',
      roomNumber: '101',
      roomType: 'Double Bed',
      rateUnit: '/month',
      bookedMonths: ['2027-03', '2027-04'],
      checkIn: new Date('2027-03-01T00:00:00.000Z'),
      checkOut: new Date('2027-04-30T23:59:59.000Z'),
      status: 'CONFIRMED',
      bookingSource: 'ONLINE',
      paymentMethod: 'UPI',
      paymentStatus: 'PARTIALLY_PAID',
      paymentPlan: 'ADVANCE_500',
      totalAmount: 16000,
      paidAmount: 500,
      balanceDue: 15500,
      checkInCode: '92433214',
      upiPayment: { verificationStatus: 'VERIFIED', transactionRef: '412345678901' },
      paymentHistory: [],
      auditLog: [],
    };

    mock.method(Booking, 'findOne', async () => ({ ...baseBooking }));
    mock.method(Booking, 'findById', async () => ({
      ...baseBooking,
      paymentHistory: [],
      auditLog: [],
    }));
    mock.method(Host, 'findOne', () => ({
      select: () => ({
        lean: async () => ({ _id: hostId, email: 'host@example.com' }),
      }),
    }));

    let persistedFields = null;
    mock.method(Booking, 'findByIdAndUpdate', async (_id, update) => {
      persistedFields = update.$set;
      return { ...baseBooking, ...persistedFields };
    });

    let createdPayment = null;
    mock.method(Payment, 'create', async (doc) => {
      createdPayment = doc;
      return { ...doc, _id: new mongoose.Types.ObjectId() };
    });

    const req = {
      params: { id: bookingId.toString() },
      user: { _id: hostId, role: 'host', email: 'host@example.com' },
      body: { status: 'CHECKED_IN' },
    };
    const res = createMockRes();

    await updateBookingStatus(req, res, (err) => {
      throw err;
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.success, true);
    assert.equal(res.payload.settledAmount, 15500);
    assert.equal(persistedFields.status, 'CHECKED_IN');
    assert.equal(persistedFields.paymentStatus, 'PAID');
    assert.equal(persistedFields.paidAmount, 16000);
    assert.equal(persistedFields.balanceDue, 0);
    assert.equal(persistedFields.paymentHistory.length, 2);
    assert.equal(persistedFields.paymentHistory[1].amount, 15500);
    assert.equal(createdPayment.amount, 15500);
    assert.equal(createdPayment.paymentStatus, 'COMPLETED');
    assert.equal(createdPayment.verificationStatus, 'VERIFIED');
  });

  it('rejects duplicate 12-digit balance UPI UTR on check-in with HTTP 409', async () => {
    const hostId = new mongoose.Types.ObjectId();
    const bookingId = new mongoose.Types.ObjectId();

    const baseBooking = {
      _id: bookingId,
      bookingReferenceId: 'BK-7088015192',
      stayId: new mongoose.Types.ObjectId(),
      hostId,
      roomNumber: '101',
      status: 'CONFIRMED',
      bookingSource: 'ONLINE',
      paymentMethod: 'UPI',
      paymentStatus: 'PARTIALLY_PAID',
      totalAmount: 16000,
      paidAmount: 500,
      balanceDue: 15500,
      checkInCode: '92433214',
      upiPayment: { verificationStatus: 'VERIFIED' },
    };

    let callCount = 0;
    mock.method(Booking, 'findOne', () => {
      callCount += 1;
      if (callCount === 1) {
        return Promise.resolve({ ...baseBooking });
      }
      return { lean: async () => ({ _id: new mongoose.Types.ObjectId() }) };
    });

    mock.method(Host, 'findOne', () => ({
      select: () => ({
        lean: async () => ({ _id: hostId, email: 'host@example.com' }),
      }),
    }));

    const updateSpy = mock.method(Booking, 'findByIdAndUpdate', async () => null);

    const req = {
      params: { id: bookingId.toString() },
      user: { _id: hostId, role: 'host', email: 'host@example.com' },
      body: {
        status: 'CHECKED_IN',
        collectRemainingBalance: true,
        balancePaymentMethod: 'UPI',
        balanceTransactionRef: '555566667777',
      },
    };
    const res = createMockRes();

    await updateBookingStatus(req, res, (err) => {
      throw err;
    });

    assert.equal(res.statusCode, 409);
    assert.match(res.payload.message, /already recorded/i);
    assert.equal(updateSpy.mock.callCount(), 0);
  });
});
