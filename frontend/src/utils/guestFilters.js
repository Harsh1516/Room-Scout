/**
 * Helper utilities for guest categorization and payment validation
 */

export const isOnlineGuest = (g) => {
 if (!g) return false;
 if (
 g.bookingSource === 'OFFLINE_HOST' ||
 g.source === 'offline' ||
 g.paymentMethod === 'OFFLINE' ||
 g.paymentMethod === 'CASH'
 ) return false;
 if (
 g.bookingSource === 'ONLINE' ||
 g.bookingSource === 'ONLINE_USER' ||
 g.isOnline === true ||
 g.paymentMethod === 'UPI' ||
 g.upiPayment?.transactionRef ||
 g.paymentId
 ) return true;
 return false;
};

/**
 * Returns actual collected INR amount verified/paid so far.
 * For PARTIALLY_PAID (₹500 advance) bookings, counts paidAmount rather than uncollected totalAmount.
 */
export const getCollectedPaidAmount = (g) => {
 if (!g) return 0;
 const ps = String(g.paymentStatus || '').toUpperCase().trim();
 const bal = Number(g.balanceDue || 0);
 if (ps === 'PARTIALLY_PAID' || bal > 0) {
  return Math.max(0, Number(g.paidAmount || 0));
 }
 const paid = Number(g.paidAmount || 0);
 if (paid > 0) return paid;
 return Math.max(0, Number(g.totalAmount || 0));
};

/**
 * Returns remaining INR balance due at check-in (0 if paid in full).
 */
export const getRemainingBalance = (g) => {
 if (!g) return 0;
 const total = Math.max(0, Number(g.totalAmount || 0));
 const explicitBal = Number(g.balanceDue || 0);
 if (explicitBal > 0) return explicitBal;
 const ps = String(g.paymentStatus || '').toUpperCase().trim();
 if (ps === 'PARTIALLY_PAID') {
  return Math.max(0, total - Math.max(0, Number(g.paidAmount || 0)));
 }
 return 0;
};

/**
 * Returns true if guest has paid an advance (₹500 verified) and still owes a check-in balance.
 */
export const isPartiallyPaidGuest = (g) => {
 if (!g) return false;
 const ps = String(g.paymentStatus || '').toUpperCase().trim();
 return ps === 'PARTIALLY_PAID' || getRemainingBalance(g) > 0;
};

/**
 * Validates whether a booking qualifies as an authentic verified paid guest.
 * Advance ₹500 verified guests (PARTIALLY_PAID + VERIFIED) appear immediately in Paid Users,
 * and update to Paid in Full once remaining check-in balance is verified by the host.
 */
export const isPaidGuest = (g) => {
 if (!g) return false;
 const st = String(g.status || '').toUpperCase().trim();
 const ps = String(g.paymentStatus || '').toUpperCase().trim();
 const upiStatus = String(g.upiPayment?.verificationStatus || '').toUpperCase().trim();

 // Exclude non-active / non-confirmed / cancelled / expired / awaiting-payment statuses
 if (
 st === 'REJECTED' ||
 st === 'CANCELLED' ||
 st === 'EXPIRED' ||
 st === 'DRAFT' ||
 st === 'AWAITING_PAYMENT' ||
 st === 'PAYMENT_PENDING' ||
 st.includes('PENDING') ||
 st.includes('APPROVAL')
 ) {
 return false;
 }

 const isOnline = isOnlineGuest(g);

 if (isOnline) {
 // For online bookings: host MUST have completed successful verification
 if (
 upiStatus === 'PENDING_VERIFICATION' ||
 upiStatus === 'REJECTED' ||
 upiStatus === 'UNSUBMITTED'
 ) {
 return false;
 }

 const isVerifiedPaid =
 ps === 'PAID' ||
 ps === 'PARTIALLY_PAID' ||
 ps === 'VERIFIED' ||
 ps === 'COMPLETED' ||
 upiStatus === 'VERIFIED';

 const isConfirmedStatus =
 st === 'CONFIRMED' ||
 st === 'CHECKED_IN' ||
 st === 'CHECKED_OUT' ||
 st === 'COMPLETED' ||
 st === 'PAID';

 return isVerifiedPaid && isConfirmedStatus;
 }

 // For offline walk-in bookings (registered directly at desk by host)
 const isConfirmedOffline =
 st === 'CONFIRMED' ||
 st === 'CHECKED_IN' ||
 st === 'CHECKED_OUT' ||
 st === 'COMPLETED';

 const hasValidAmount =
 Number(g.totalAmount || g.paidAmount || 0) > 0 ||
 ps === 'PAID' ||
 g.isPaid === true;

 return isConfirmedOffline && hasValidAmount;
};

/**
 * Matches a host guest/booking record against a search query by guest name,
/**
 * Matches a guest/booking record by entry pass code or UTR / transaction reference
 * (supporting both compact and spaced/dashed formats).
 */
export const matchesGuestSearchQuery = (g, rawQuery) => {
 const q = String(rawQuery || '').trim().toLowerCase();
 if (!q) return true;
 if (!g) return false;

 const compactQ = q.replace(/[\s-]+/g, '');
 const passCode = String(g.checkInCode || g.booking?.checkInCode || g.passCode || '').toLowerCase();
 const compactPassCode = passCode.replace(/[\s-]+/g, '');

 if (passCode.includes(q) || (compactQ && compactPassCode.includes(compactQ))) {
  return true;
 }

 return [
  g.upiPayment?.transactionRef,
  g.transactionRef,
  g.utr,
  g.utrNumber,
  g.paymentId,
  ...(Array.isArray(g.paymentRecords) ? g.paymentRecords.map((r) => r?.transactionRef || r?.utr) : []),
  ...(Array.isArray(g.upiPaymentHistory) ? g.upiPaymentHistory.map((r) => r?.transactionRef || r?.utr) : []),
  ...(Array.isArray(g.paymentLedger) ? g.paymentLedger.map((r) => r?.transactionRef || r?.utr) : []),
 ].some((val) => {
  const str = String(val || '').toLowerCase();
  if (!str) return false;
  if (str.includes(q)) return true;
  return Boolean(compactQ) && str.replace(/[\s-]+/g, '').includes(compactQ);
 });
};
