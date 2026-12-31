import { Booking } from '../models/Booking.js';
import { Host } from '../models/Host.js';
import { Stay } from '../models/Stay.js';
import { HostNightlyBilling } from '../models/HostNightlyBilling.js';
import { PlatformPaymentSettings } from '../models/PlatformPaymentSettings.js';
import { emitToHost, emitToGlobal } from './socketService.js';
import { invalidateStayCache } from '../utils/stayCache.js';

export const NIGHTLY_RATE_INR = 50;
export const DEFAULT_NIGHTLY_COMMISSION_PERCENT = 5;
const NIGHTLY_BILLING_TYPES = new Set(['hotel', 'homestay']);

export async function getConfiguredCommissionPercent() {
  try {
    const settings = await PlatformPaymentSettings.findOne({ key: 'platform' })
      .select('nightlyCommissionPercent')
      .lean();
    const pct = Number(settings?.nightlyCommissionPercent);
    return Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : DEFAULT_NIGHTLY_COMMISSION_PERCENT;
  } catch {
    return DEFAULT_NIGHTLY_COMMISSION_PERCENT;
  }
}

export async function getConfiguredNightlyRate() {
  return getConfiguredCommissionPercent();
}

export function resolveBookingCommissionableAmount(booking) {
  if (!booking) return 0;
  const snap = booking.pricingSnapshot;
  if (snap && Number(snap.baseAmount) > 0) {
    return Math.max(0, Number(snap.baseAmount) + Number(snap.foodAmount || 0));
  }
  const total = Number(booking.totalAmount || 0);
  const taxes = Number(snap?.taxes || 0);
  return Math.max(0, Math.round((total - taxes) * 100) / 100);
}

export function computeBookingCommissionAmount(booking, commissionPercent = DEFAULT_NIGHTLY_COMMISSION_PERCENT) {
  const pct = Number.isFinite(Number(commissionPercent))
    ? Math.max(0, Math.min(100, Number(commissionPercent)))
    : DEFAULT_NIGHTLY_COMMISSION_PERCENT;
  const bookingAmount = resolveBookingCommissionableAmount(booking);
  const bookingPaise = Math.round(bookingAmount * 100);
  const commissionPaise = Math.round((bookingPaise * pct) / 100);
  return {
    bookingAmount: bookingPaise / 100,
    commissionPercent: pct,
    amount: commissionPaise / 100,
  };
}

export function isNightlyBillingPropertyType(type) {
  return NIGHTLY_BILLING_TYPES.has(String(type || '').trim().toLowerCase());
}

export function getBillingMonthKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  // Format in IST (UTC+5:30) so month boundaries align with local Indian billing months
  const istMs = d.getTime() + 5.5 * 60 * 60 * 1000;
  const istDate = new Date(istMs);
  const year = istDate.getUTCFullYear();
  const month = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getNextMonthGraceExpiry(date = new Date()) {
  const monthKey = getBillingMonthKey(date);
  const [y, m] = monthKey.split('-').map(Number);
  // Exact end of the current IST month (1st of next month 00:00 IST = 18:30 UTC on last day)
  const nextMonth = m === 12 ? 1 : m + 1;
  const nextYear = m === 12 ? y + 1 : y;
  return new Date(Date.UTC(nextYear, nextMonth - 1, 1, 0, 0, 0) - 5.5 * 60 * 60 * 1000);
}

export function computeBookingNights(booking) {
  if (!booking) return 1;
  if (Array.isArray(booking.bookedDates) && booking.bookedDates.length > 0) {
    return Math.max(1, booking.bookedDates.length);
  }
  if (booking.checkIn && booking.checkOut) {
    const start = new Date(booking.checkIn);
    const end = new Date(booking.checkOut);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays >= 1) return diffDays;
    }
  }
  const rawDur = String(booking.durationDisplay || booking.duration || '').trim();
  const match = rawDur.match(/(\d+)/);
  if (match) {
    const parsed = parseInt(match[1], 10);
    if (parsed >= 1) return parsed;
  }
  return 1;
}

/**
 * Records +N nights and x% commission on the booking amount into the host's monthly
 * HostNightlyBilling ledger when an online Hotel/HomeStay booking is approved/confirmed.
 * Idempotent: uses Booking.nightlyBilled atomic flag so a booking is never double-counted.
 */
export async function recordOnlineBookingNightlyBilling(booking, stayDoc = null) {
  try {
    if (!booking || !booking._id) return null;

    // Exclude offline/walk-in bookings created directly by host
    const source = String(booking.bookingSource || booking.source || '').trim().toUpperCase();
    if (source === 'OFFLINE') return null;

    const stay =
      stayDoc ||
      (booking.stayId ? await Stay.findById(booking.stayId).select('_id hostId title type').lean() : null);
    if (!stay || !isNightlyBillingPropertyType(stay.type)) return null;

    const nights = computeBookingNights(booking);
    const configuredPct = await getConfiguredCommissionPercent();
    const { bookingAmount, commissionPercent, amount } = computeBookingCommissionAmount(
      booking,
      configuredPct
    );

    // Atomic guard so concurrent or repeated approvals never double-bill the same booking
    const lockedBooking = await Booking.findOneAndUpdate(
      { _id: booking._id, nightlyBilled: { $ne: true } },
      { $set: { nightlyBilled: true, nightlyBilledNights: nights } },
      { new: true }
    );
    if (!lockedBooking) return null;

    const hostId = booking.hostId || stay.hostId;
    if (!hostId) return null;

    const host = await Host.findById(hostId).select('name email').lean();
    const monthKey = getBillingMonthKey(new Date());

    const updatedBill = await HostNightlyBilling.findOneAndUpdate(
      { hostId, monthKey },
      {
        $setOnInsert: {
          hostId,
          stayId: stay._id,
          propertyTitle: stay.title || '',
          propertyType: stay.type || 'Hotel',
          hostName: host?.name || '',
          hostEmail: host?.email || '',
          monthKey,
          status: 'OPEN',
        },
        $set: {
          commissionPercent,
        },
        $inc: {
          totalBookedNights: nights,
          totalAmountDue: amount,
        },
        $push: {
          entries: {
            bookingId: booking._id,
            bookingReferenceId: booking.bookingReferenceId || '',
            guestName: booking.fullName || '',
            roomNumber: booking.roomNumber || '',
            roomType: booking.roomType || '',
            nightsCount: nights,
            bookingAmount,
            commissionPercent,
            amount,
            recordedAt: new Date(),
          },
        },
      },
      { upsert: true, new: true }
    );

    // If host had already paid earlier in the same month (status === 'PAID'), re-open bill for the new balance
    if (updatedBill.status === 'PAID' && Number(updatedBill.totalAmountDue || 0) > 0) {
      updatedBill.status = 'OPEN';
      await HostNightlyBilling.updateOne({ _id: updatedBill._id }, { $set: { status: 'OPEN' } });
    }

    emitToHost(hostId, 'billing:updated', {
      monthKey,
      commissionPercent,
      totalBookedNights: updatedBill.totalBookedNights,
      totalAmountDue: updatedBill.totalAmountDue,
      amountPaid: updatedBill.amountPaid || 0,
    });

    return updatedBill;
  } catch (err) {
    console.warn('recordOnlineBookingNightlyBilling non-fatal error:', err?.message || err);
    return null;
  }
}

/**
 * Returns hostIds that have any unpaid previous-month bill (including PAYMENT_PENDING awaiting admin approval).
 * Used to hide Hotel/HomeStay properties immediately in the new month until admin approves full due.
 */
export async function getBlockedNightlyBillingHostIds(now = new Date()) {
  try {
    const currentMonthKey = getBillingMonthKey(now);
    return await HostNightlyBilling.find({
      monthKey: { $lt: currentMonthKey },
      totalAmountDue: { $gt: 0 },
    }).distinct('hostId');
  } catch {
    return [];
  }
}

/**
 * Returns true if the given host has any previous-month bill with remaining unpaid balance
 * or awaiting admin approval.
 */
export async function hasUnpaidPastNightlyBill(hostId, now = new Date()) {
  if (!hostId) return false;
  const currentMonthKey = getBillingMonthKey(now);
  const unpaid = await HostNightlyBilling.findOne({
    hostId,
    monthKey: { $lt: currentMonthKey },
    totalAmountDue: { $gt: 0 },
  })
    .select('_id')
    .lean();
  return Boolean(unpaid);
}

/**
 * Ensures an approved Hotel/HomeStay stay remains ACTIVE for the current month only,
 * and is unpublished immediately in the new month if any previous-month due is not
 * fully cleared and approved by admin.
 */
export async function syncNightlyBillingHostActiveState(host, stay, now = new Date()) {
  if (!host || !stay || !isNightlyBillingPropertyType(stay.type)) return null;
  if (host.status !== 'Approved' && !stay.isApproved) return null;

  const hasOverdueBill = await hasUnpaidPastNightlyBill(host._id, now);

  if (hasOverdueBill) {
    if (host.subscription?.status !== 'EXPIRED' || stay.isPublished !== false) {
      await Host.updateOne({ _id: host._id }, { $set: { 'subscription.status': 'EXPIRED' } });
      await Stay.updateOne(
        { _id: stay._id },
        { $set: { 'subscription.status': 'EXPIRED', isPublished: false } }
      );
      invalidateStayCache();
      emitToGlobal('stay:updated', { stayId: stay._id.toString() });
    }
    return { isActive: false, hasOverdueBill: true };
  }

  const graceExpiry = getNextMonthGraceExpiry(now);
  const needsActivation =
    host.subscription?.status !== 'ACTIVE' ||
    host.subscription?.planCode !== 'nightly_billing' ||
    !host.subscription?.expiresAt ||
    new Date(host.subscription.expiresAt) < graceExpiry ||
    stay.subscription?.status !== 'ACTIVE' ||
    stay.isPublished !== true;

  if (needsActivation) {
    const configuredPct = await getConfiguredCommissionPercent();
    const subFields = {
      'subscription.status': 'ACTIVE',
      'subscription.planCode': 'nightly_billing',
      'subscription.planLabel': `Booking Commission (${configuredPct}%/booking)`,
      'subscription.durationMonths': 1,
      'subscription.amountPaid': 0,
      'subscription.expiresAt': graceExpiry,
      'subscription.activatedAt': host.subscription?.activatedAt || now,
    };
    await Host.updateOne({ _id: host._id }, { $set: subFields });
    await Stay.updateOne(
      { _id: stay._id },
      { $set: { ...subFields, isPublished: true, isApproved: true } }
    );
    invalidateStayCache();
    emitToGlobal('stay:updated', { stayId: stay._id.toString() });
  }

  return { isActive: true, hasOverdueBill: false, expiresAt: graceExpiry };
}
