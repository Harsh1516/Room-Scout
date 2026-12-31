import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeBookingCommissionAmount,
  resolveBookingCommissionableAmount,
  recordOnlineBookingNightlyBilling,
} from '../services/nightlyBillingService.js';
import { Booking } from '../models/Booking.js';
import { Host } from '../models/Host.js';
import { Stay } from '../models/Stay.js';
import { HostNightlyBilling } from '../models/HostNightlyBilling.js';
import { PlatformPaymentSettings } from '../models/PlatformPaymentSettings.js';

describe('Admin Configurable Booking Commission (%) Tests', () => {
  const originals = {};

  beforeEach(() => {
    originals.settingsFindOne = PlatformPaymentSettings.findOne;
    originals.bookingFindOneAndUpdate = Booking.findOneAndUpdate;
    originals.hostFindById = Host.findById;
    originals.stayFindById = Stay.findById;
    originals.billingFindOneAndUpdate = HostNightlyBilling.findOneAndUpdate;
    originals.billingUpdateOne = HostNightlyBilling.updateOne;
  });

  afterEach(() => {
    PlatformPaymentSettings.findOne = originals.settingsFindOne;
    Booking.findOneAndUpdate = originals.bookingFindOneAndUpdate;
    Host.findById = originals.hostFindById;
    Stay.findById = originals.stayFindById;
    HostNightlyBilling.findOneAndUpdate = originals.billingFindOneAndUpdate;
    HostNightlyBilling.updateOne = originals.billingUpdateOne;
  });

  it('computes x% commission on booking subtotal excluding GST', () => {
    const bookingWithGst = {
      totalAmount: 6300,
      pricingSnapshot: {
        baseAmount: 6000,
        foodAmount: 0,
        taxes: 300,
        totalAmount: 6300,
      },
    };
    assert.equal(resolveBookingCommissionableAmount(bookingWithGst), 6000);

    const res5 = computeBookingCommissionAmount(bookingWithGst, 5);
    assert.equal(res5.bookingAmount, 6000);
    assert.equal(res5.commissionPercent, 5);
    assert.equal(res5.amount, 300);

    const res125 = computeBookingCommissionAmount(bookingWithGst, 12.5);
    assert.equal(res125.amount, 750);
  });

  it('records admin-configured x% commission into HostNightlyBilling for online Hotel bookings', async () => {
    let pushedUpdate = null;

    PlatformPaymentSettings.findOne = () => ({
      select: () => ({
        lean: async () => ({ nightlyCommissionPercent: 8 }),
      }),
    });
    Booking.findOneAndUpdate = async () => ({ _id: 'bk_1', nightlyBilled: true });
    Host.findById = () => ({
      select: () => ({
        lean: async () => ({ _id: 'host_1', name: 'Hotel Host', email: 'host@test.com' }),
      }),
    });
    HostNightlyBilling.findOneAndUpdate = async (_query, update) => {
      pushedUpdate = update;
      return {
        _id: 'bill_1',
        status: 'OPEN',
        totalBookedNights: 3,
        totalAmountDue: update.$inc.totalAmountDue,
        amountPaid: 0,
      };
    };

    const booking = {
      _id: 'bk_1',
      stayId: 'stay_1',
      hostId: 'host_1',
      bookingSource: 'ONLINE',
      bookingReferenceId: 'BK-1001',
      fullName: 'Guest One',
      roomNumber: '101',
      roomType: 'Deluxe',
      bookedDates: ['2027-01-10', '2027-01-11', '2027-01-12'],
      totalAmount: 6300,
      pricingSnapshot: { baseAmount: 6000, foodAmount: 0, taxes: 300, totalAmount: 6300 },
    };
    const stayDoc = { _id: 'stay_1', hostId: 'host_1', title: 'Dummy Hotel', type: 'Hotel' };

    const bill = await recordOnlineBookingNightlyBilling(booking, stayDoc);
    assert.ok(bill);
    assert.equal(pushedUpdate.$set.commissionPercent, 8);
    assert.equal(pushedUpdate.$inc.totalBookedNights, 3);
    assert.equal(pushedUpdate.$inc.totalAmountDue, 480); // 8% of ₹6,000 = ₹480
    assert.equal(pushedUpdate.$push.entries.bookingAmount, 6000);
    assert.equal(pushedUpdate.$push.entries.commissionPercent, 8);
    assert.equal(pushedUpdate.$push.entries.amount, 480);
  });

  it('skips offline bookings and prevents duplicate billing', async () => {
    const offlineResult = await recordOnlineBookingNightlyBilling(
      { _id: 'bk_off', bookingSource: 'OFFLINE', totalAmount: 4000 },
      { _id: 'stay_1', hostId: 'host_1', type: 'Hotel' }
    );
    assert.equal(offlineResult, null);

    PlatformPaymentSettings.findOne = () => ({
      select: () => ({ lean: async () => ({ nightlyCommissionPercent: 10 }) }),
    });
    Booking.findOneAndUpdate = async () => null; // already nightlyBilled: true
    const dupResult = await recordOnlineBookingNightlyBilling(
      { _id: 'bk_dup', bookingSource: 'ONLINE', totalAmount: 4000 },
      { _id: 'stay_1', hostId: 'host_1', type: 'Hotel' }
    );
    assert.equal(dupResult, null);
  });
});
