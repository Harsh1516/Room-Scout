import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateStayGstQuote,
  getNightlyGstSlabBps,
  toPaise,
  fromPaise,
} from '../utils/gstCalculator.js';

describe('GST Accommodation Price & Tax Engine (Paise-Exact)', () => {
  const hotelStay = {
    _id: '65f000000000000000000001',
    type: 'Hotel',
    state: 'Uttarakhand',
    gstConfig: {
      enabled: true,
      supplyType: 'AUTO',
      supplierState: 'Uttarakhand',
      gstin: '',
    },
  };

  it('₹2,000 × 3 nights: subtotal ₹6,000, GST ₹300 (CGST ₹150 + SGST ₹150), total ₹6,300', () => {
    const q = calculateStayGstQuote({
      stay: hotelStay,
      unitRentRupees: 2000,
      roomsCount: 1,
      nightsCount: 3,
      isMonthly: false,
    });

    assert.equal(q.isTaxable, true);
    assert.equal(q.roomSubtotal, 6000);
    assert.equal(q.gstRate, 5);
    assert.equal(q.cgstRate, 2.5);
    assert.equal(q.cgstAmount, 150);
    assert.equal(q.sgstRate, 2.5);
    assert.equal(q.sgstAmount, 150);
    assert.equal(q.igstAmount, 0);
    assert.equal(q.totalGst, 300);
    assert.equal(q.finalAmountPayable, 6300);
  });

  it('₹3,000 × 3 nights: subtotal ₹9,000, GST ₹450 (still 5%, NOT 18%), total ₹9,450', () => {
    const q = calculateStayGstQuote({
      stay: hotelStay,
      unitRentRupees: 3000,
      roomsCount: 1,
      nightsCount: 3,
      isMonthly: false,
    });

    assert.equal(q.roomSubtotal, 9000);
    assert.equal(q.gstRate, 5);
    assert.equal(q.cgstAmount, 225);
    assert.equal(q.sgstAmount, 225);
    assert.equal(q.totalGst, 450);
    assert.equal(q.finalAmountPayable, 9450);
  });

  it('₹7,500 × 1 night boundary: 5% GST (₹375), total ₹7,875', () => {
    const q = calculateStayGstQuote({
      stay: hotelStay,
      unitRentRupees: 7500,
      roomsCount: 1,
      nightsCount: 1,
      isMonthly: false,
    });

    assert.equal(getNightlyGstSlabBps(toPaise(7500)), 500);
    assert.equal(q.gstRate, 5);
    assert.equal(q.cgstAmount, 187.5);
    assert.equal(q.sgstAmount, 187.5);
    assert.equal(q.totalGst, 375);
    assert.equal(q.finalAmountPayable, 7875);
  });

  it('₹8,000 × 1 night (> ₹7,500): 18% GST (₹1,440), total ₹9,440', () => {
    const q = calculateStayGstQuote({
      stay: hotelStay,
      unitRentRupees: 8000,
      roomsCount: 1,
      nightsCount: 1,
      isMonthly: false,
    });

    assert.equal(getNightlyGstSlabBps(toPaise(8000)), 1800);
    assert.equal(q.gstRate, 18);
    assert.equal(q.cgstRate, 9);
    assert.equal(q.cgstAmount, 720);
    assert.equal(q.sgstRate, 9);
    assert.equal(q.sgstAmount, 720);
    assert.equal(q.totalGst, 1440);
    assert.equal(q.finalAmountPayable, 9440);
  });

  it('Mixed nightly rates across multiple rooms calculates GST per room/night and sums accurately', () => {
    const q = calculateStayGstQuote({
      stay: hotelStay,
      roomNights: [
        { roomNumber: '101', roomType: 'Deluxe', nightDate: '2026-12-31', rentRupees: 5000 }, // 5% => ₹250
        { roomNumber: '101', roomType: 'Deluxe', nightDate: '2027-01-01', rentRupees: 8000 }, // 18% => ₹1,440
        { roomNumber: '201', roomType: 'Suite', nightDate: '2026-12-31', rentRupees: 10000 }, // 18% => ₹1,800
        { roomNumber: '201', roomType: 'Suite', nightDate: '2027-01-01', rentRupees: 6000 }, // 5% => ₹300
      ],
      isMonthly: false,
    });

    assert.equal(q.hasMixedRates, true);
    assert.equal(q.roomsCount, 2);
    assert.equal(q.nightsCount, 2);
    assert.equal(q.roomSubtotal, 29000);
    assert.equal(q.totalGst, 250 + 1440 + 1800 + 300); // 3790
    assert.equal(q.cgstAmount, 1895);
    assert.equal(q.sgstAmount, 1895);
    assert.equal(q.finalAmountPayable, 32790);
  });

  it('Inter-state supply applies IGST instead of CGST + SGST; never uses guest home state', () => {
    const interStateStay = {
      ...hotelStay,
      state: 'Uttarakhand',
      gstConfig: {
        enabled: true,
        supplyType: 'INTER_STATE',
        supplierState: 'Delhi',
      },
    };
    const q = calculateStayGstQuote({
      stay: interStateStay,
      unitRentRupees: 2000,
      roomsCount: 1,
      nightsCount: 2,
    });

    assert.equal(q.supplyType, 'INTER_STATE');
    assert.equal(q.cgstAmount, 0);
    assert.equal(q.sgstAmount, 0);
    assert.equal(q.igstRate, 5);
    assert.equal(q.igstAmount, 200);
    assert.equal(q.totalGst, 200);
    assert.equal(q.finalAmountPayable, 4200);
  });

  it('Unregistered host on Hotel/HomeStay is NOT automatically tax-exempt', () => {
    const unregisteredHomeStay = {
      type: 'HomeStay',
      state: 'Himachal Pradesh',
      gstConfig: { enabled: true, gstin: '' },
    };
    const q = calculateStayGstQuote({
      stay: unregisteredHomeStay,
      unitRentRupees: 2000,
      roomsCount: 1,
      nightsCount: 1,
    });

    assert.equal(q.isTaxable, true);
    assert.equal(q.liabilityParty, 'PLATFORM_ECO');
    assert.equal(q.totalGst, 100);
    assert.equal(q.finalAmountPayable, 2100);
  });

  it('Exempt categories (PG, Independent Room), monthly stays, admin exemptions, and effective dates', () => {
    const pgQuote = calculateStayGstQuote({
      stay: { type: 'PG', state: 'Uttarakhand' },
      unitRentRupees: 6000,
      roomsCount: 1,
      nightsCount: 1,
      isMonthly: true,
    });
    assert.equal(pgQuote.isTaxable, false);
    assert.equal(pgQuote.totalGst, 0);
    assert.equal(pgQuote.finalAmountPayable, 6000);

    const indQuote = calculateStayGstQuote({
      stay: { type: 'Independent Room', state: 'Uttarakhand' },
      unitRentRupees: 3000,
      roomsCount: 1,
      nightsCount: 2,
      isMonthly: false,
    });
    assert.equal(indQuote.isTaxable, false);
    assert.equal(indQuote.exemptReason, 'CATEGORY_EXEMPT');
    assert.equal(indQuote.totalGst, 0);

    const adminExempt = calculateStayGstQuote({
      stay: { ...hotelStay, gstConfig: { enabled: true, isExempt: true, exemptReason: 'ADMIN_EXEMPT' } },
      unitRentRupees: 2000,
      nightsCount: 2,
    });
    assert.equal(adminExempt.isTaxable, false);
    assert.equal(adminExempt.totalGst, 0);

    const beforeEffective = calculateStayGstQuote({
      stay: { ...hotelStay, gstConfig: { enabled: true, effectiveFrom: '2027-02-01T00:00:00.000Z' } },
      unitRentRupees: 2000,
      nightsCount: 2,
      checkInDate: '2027-01-15T00:00:00.000Z',
    });
    assert.equal(beforeEffective.isTaxable, false);
    assert.equal(beforeEffective.exemptReason, 'BEFORE_EFFECTIVE_DATE');
    assert.equal(beforeEffective.totalGst, 0);
  });

  it('Unknown tax configuration fails safely without applying arbitrary tax', () => {
    const unknownCat = calculateStayGstQuote({
      stay: { type: 'Houseboat', state: 'Kerala' },
      unitRentRupees: 5000,
      nightsCount: 1,
    });
    assert.equal(unknownCat.taxStatus, 'UNKNOWN_CONFIG');
    assert.equal(unknownCat.isTaxable, false);
    assert.equal(unknownCat.totalGst, 0);

    const unknownSupply = calculateStayGstQuote({
      stay: { ...hotelStay, gstConfig: { enabled: true, supplyType: 'INVALID_SUPPLY' } },
      unitRentRupees: 5000,
      nightsCount: 1,
    });
    assert.equal(unknownSupply.taxStatus, 'UNKNOWN_CONFIG');
    assert.equal(unknownSupply.isTaxable, false);
    assert.equal(unknownSupply.totalGst, 0);
  });

  it('Paise rounding consistency on odd rupee amounts (e.g. ₹1,999 × 1 night)', () => {
    const q = calculateStayGstQuote({
      stay: hotelStay,
      unitRentRupees: 1999,
      roomsCount: 1,
      nightsCount: 1,
    });
    // 1999 * 2.5% = 49.975 => Math.round(4997.5) = 4998 paise = ₹49.98 each => totalGst = ₹99.96
    assert.equal(q.cgstAmount, 49.98);
    assert.equal(q.sgstAmount, 49.98);
    assert.equal(q.totalGst, 99.96);
    assert.equal(fromPaise(q.paise.finalAmountPayable), 2098.96);
  });
});
