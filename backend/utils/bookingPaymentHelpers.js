import {
  buildSeededPaymentHistory,
  formatMonthKeyLabel,
  getBookedMonthsList,
} from './bookingExtensionHelpers.js';

export const ADVANCE_BOOKING_AMOUNT = 500;

/**
 * Resolves server-trusted payable amount and remaining balance for FULL vs ADVANCE_500 mode.
 */
export function resolveBookingPaymentAmounts(bookingOrTotal, requestedMode = 'FULL') {
  const rawTotal =
    typeof bookingOrTotal === 'object' && bookingOrTotal !== null
      ? Number(bookingOrTotal.totalAmount || 0)
      : Number(bookingOrTotal || 0);
  const totalAmount = Math.max(0, Number.isFinite(rawTotal) ? rawTotal : 0);
  const advanceAllowed = totalAmount > ADVANCE_BOOKING_AMOUNT;
  const normalizedRequested = String(requestedMode || 'FULL').toUpperCase().trim();
  const paymentMode =
    normalizedRequested === 'ADVANCE_500' && advanceAllowed ? 'ADVANCE_500' : 'FULL';
  const payableNow = paymentMode === 'ADVANCE_500' ? ADVANCE_BOOKING_AMOUNT : totalAmount;
  const balanceAfterPayment = Math.max(0, totalAmount - payableNow);

  return {
    totalAmount,
    advanceAllowed,
    advanceAmount: ADVANCE_BOOKING_AMOUNT,
    paymentMode,
    payableNow,
    balanceAfterPayment,
  };
}

/**
 * Computes how much is still owed on a booking with split-payment awareness.
 */
export function getRemainingBookingBalance(booking) {
  if (!booking) return 0;
  const total = Math.max(0, Number(booking.totalAmount || 0));
  const explicitBalance = Number(booking.balanceDue);
  if (Number.isFinite(explicitBalance) && explicitBalance > 0) {
    return Math.min(total || explicitBalance, explicitBalance);
  }
  const ps = String(booking.paymentStatus || '').toUpperCase().trim();
  if (ps === 'PARTIALLY_PAID') {
    const paid = Math.max(0, Number(booking.paidAmount || 0));
    return Math.max(0, total - paid);
  }
  return 0;
}

/**
 * Evaluates whether a booking is authorized to transition to CHECKED_IN.
 * Supports fully paid, verified ₹500 advance (PARTIALLY_PAID), and Pay-at-Property/Offline bookings,
 * while strictly blocking unconfirmed bookings and unverified/pending/rejected UPI payments.
 */
export function evaluateCheckInAuthorization(booking) {
  if (!booking) {
    return {
      allowed: false,
      alreadyCheckedIn: false,
      reason: 'Booking record not found.',
    };
  }

  const rawStatus = String(booking.status || '').toUpperCase().trim();
  const rawPayStatus = String(booking.paymentStatus || '').toUpperCase().trim();
  const rawPayMethod = String(booking.paymentMethod || '').toUpperCase().trim();
  const rawUpiStatus = String(booking.upiPayment?.verificationStatus || '').toUpperCase().trim();
  const rawSource = String(booking.bookingSource || booking.source || '').toUpperCase().trim();

  if (rawStatus === 'CHECKED_IN') {
    return { allowed: true, alreadyCheckedIn: true, reason: '' };
  }

  const isConfirmedStatus = rawStatus === 'CONFIRMED' || rawStatus === 'PAID';
  if (!isConfirmedStatus) {
    return {
      allowed: false,
      alreadyCheckedIn: false,
      reason:
        'Check-in cannot be authorized: booking must be confirmed and payment verified by the host prior to room allocation.',
    };
  }

  const isPayAtProperty =
    ['PAY_ON_ARRIVAL', 'OFFLINE', 'CASH'].includes(rawPayMethod) ||
    rawSource === 'OFFLINE_HOST' ||
    rawSource === 'OFFLINE' ||
    rawSource === 'WALK_IN';

  const isExplicitlyBlockedPayment =
    rawPayStatus === 'FAILED' ||
    rawPayStatus === 'REFUND_PENDING' ||
    rawPayStatus === 'REFUNDED' ||
    rawUpiStatus === 'PENDING_VERIFICATION' ||
    rawUpiStatus === 'REJECTED';

  const hasVerifiedPaymentStatus =
    rawPayStatus === 'PAID' ||
    rawPayStatus === 'PARTIALLY_PAID' ||
    rawPayStatus === 'COMPLETED' ||
    rawPayStatus === 'VERIFIED';

  const isUpiExplicitlyVerified = rawUpiStatus === 'VERIFIED';

  const isAuthorized =
    isPayAtProperty ||
    (!isExplicitlyBlockedPayment && (isUpiExplicitlyVerified || hasVerifiedPaymentStatus));

  if (!isAuthorized) {
    return {
      allowed: false,
      alreadyCheckedIn: false,
      reason:
        'Check-in cannot be authorized: booking must be confirmed and payment verified by the host prior to room allocation.',
    };
  }

  return { allowed: true, alreadyCheckedIn: false, reason: '' };
}

/**
 * Settles remaining check-in balance in-place on a Booking document,
 * seeding the advance entry if missing and appending the balance receipt entry.
 */
export function applyBalanceSettlementToBooking(
  booking,
  { hostUser = null, paymentMethod = 'CASH', transactionRef = '', note = '', now = new Date() } = {}
) {
  if (!booking) return 0;
  const total = Math.max(0, Number(booking.totalAmount || 0));
  const remaining = getRemainingBookingBalance(booking);
  if (remaining <= 0) {
    booking.paidAmount = Math.max(Number(booking.paidAmount || 0), total);
    booking.balanceDue = 0;
    booking.paymentStatus = 'PAID';
    return 0;
  }

  const paidSoFar = Math.max(0, Number(booking.paidAmount || 0));
  const baseHistory =
    Array.isArray(booking.paymentHistory) && booking.paymentHistory.length > 0
      ? [...booking.paymentHistory]
      : paidSoFar > 0
      ? buildSeededPaymentHistory(booking, { amount: paidSoFar, labelSuffix: 'Advance' })
      : [];

  const months = getBookedMonthsList(booking);
  const monthKey =
    months[0] || (booking.checkIn ? new Date(booking.checkIn).toISOString().slice(0, 7) : '');
  const baseLabel =
    months.length > 1
      ? months.map(formatMonthKeyLabel).join(', ')
      : formatMonthKeyLabel(monthKey) || booking.durationDisplay || 'Initial Stay';

  const cleanMethod = String(paymentMethod || 'CASH').toUpperCase();
  const cleanRef = String(transactionRef || '').trim().toUpperCase();

  baseHistory.push({
    monthKey,
    monthLabel: `${baseLabel} (Check-in Balance)`,
    roomNumber: String(booking.roomNumber || '').trim(),
    roomType: String(booking.roomType || 'Standard').trim(),
    amount: remaining,
    transactionRef: cleanRef,
    paymentMethod: cleanMethod,
    status: 'VERIFIED',
    verifiedAt: now,
    verifiedBy: hostUser || null,
    isExtension: false,
  });

  booking.paymentHistory = baseHistory;
  booking.paidAmount = total > 0 ? total : paidSoFar + remaining;
  booking.balanceDue = 0;
  booking.paymentStatus = 'PAID';
  booking.lastPaymentVerifiedAt = now;

  if (Array.isArray(booking.auditLog)) {
    booking.auditLog.push({
      action: 'BALANCE_PAYMENT_VERIFIED',
      performedBy: hostUser || null,
      performerRole: 'host',
      timestamp: now,
      details: {
        settledAmount: remaining,
        totalPaidAmount: booking.paidAmount,
        paymentMethod: cleanMethod,
        transactionRef: cleanRef,
      },
      note:
        note ||
        `Host verified remaining balance of ₹${remaining} (${cleanMethod}); full booking payment complete.`,
    });
  }

  return remaining;
}
