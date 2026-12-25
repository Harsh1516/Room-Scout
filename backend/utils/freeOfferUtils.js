import { Host } from '../models/Host.js';
import { Stay } from '../models/Stay.js';
import { invalidateStayCache } from './stayCache.js';

export const FREE_OFFER_EXPIRES_AT = new Date('2027-06-01T00:00:00.000Z');
export const FREE_OFFER_PLAN_LABEL = 'Free Launch Offer (Until 1 Jun 2027)';
export const FREE_OFFER_REF = 'FREE_OFFER_JUNE_2027';
export const ROOM_COUNT_LOCKED_MESSAGE =
  'Room count cannot be changed while your paid plan is active. You can add or remove rooms after your current plan ends.';

/**
 * Returns true if the host (or subscription object) has an active admin-approved
 * paid subscription plan (ACTIVE, unexpired, amountPaid > 0, and not the free launch offer).
 */
export function hasActivePaidPlan(hostOrSub, now = new Date()) {
  const sub = hostOrSub?.subscription ? hostOrSub.subscription : hostOrSub;
  if (!sub || sub.status !== 'ACTIVE') return false;
  if (!sub.expiresAt || new Date(sub.expiresAt) <= now) return false;
  if (sub.lastPaymentRef === FREE_OFFER_REF) return false;
  return Number(sub.amountPaid || 0) > 0;
}

const ELIGIBLE_TYPE_REGEX = /^(pg|independent room)$/i;

/**
 * Returns true if the stay is a PG or Independent Room and the launch offer
 * cutoff (1 June 2027) has not yet passed.
 */
export function isEligibleForFreeLaunchOffer(stay, now = new Date()) {
  if (!stay || now >= FREE_OFFER_EXPIRES_AT) return false;
  const rawType = String(stay.type || stay.propertyType || '').trim();
  return ELIGIBLE_TYPE_REGEX.test(rawType);
}

/**
 * Returns true if the host/stay should be granted the free launch offer
 * (eligible type + before 1 June 2027 + no existing active plan extending past 1 June 2027).
 */
export function shouldApplyFreeLaunchOffer(host, stay, now = new Date()) {
  if (!isEligibleForFreeLaunchOffer(stay, now)) return false;
  const existingExpiresAt = host?.subscription?.expiresAt
    ? new Date(host.subscription.expiresAt)
    : null;
  const hasLongerActivePlan =
    host?.subscription?.status === 'ACTIVE' &&
    existingExpiresAt &&
    existingExpiresAt >= FREE_OFFER_EXPIRES_AT;
  return !hasLongerActivePlan;
}

/**
 * Builds the MongoDB $set payload for Host.subscription.
 */
export function buildFreeOfferHostFields(startDate = new Date(), now = new Date()) {
  const safeStart = startDate ? new Date(startDate) : now;
  const diffDays = Math.max(
    1,
    Math.ceil((FREE_OFFER_EXPIRES_AT.getTime() - safeStart.getTime()) / (1000 * 60 * 60 * 24))
  );
  const durationMonths = Math.max(1, Math.round(diffDays / 30));

  return {
    'subscription.planCode': 'custom',
    'subscription.planLabel': FREE_OFFER_PLAN_LABEL,
    'subscription.durationMonths': durationMonths,
    'subscription.amountPaid': 0,
    'subscription.startDate': safeStart,
    'subscription.expiresAt': FREE_OFFER_EXPIRES_AT,
    'subscription.status': 'ACTIVE',
    'subscription.lastPaymentRef': FREE_OFFER_REF,
    'subscription.lastVerifiedAt': now,
  };
}

/**
 * Builds the MongoDB $set payload for Stay.subscription + approval/publish flags.
 */
export function buildFreeOfferStayFields() {
  return {
    isApproved: true,
    isPublished: true,
    'subscription.status': 'ACTIVE',
    'subscription.planCode': 'custom',
    'subscription.planLabel': FREE_OFFER_PLAN_LABEL,
    'subscription.expiresAt': FREE_OFFER_EXPIRES_AT,
  };
}

/**
 * Idempotent startup backfill: grants the Free Launch Offer (until 1 June 2027)
 * to any previously added & admin-approved PG or Independent Room that does
 * not already have an active plan extending to or past 1 June 2027.
 */
export async function backfillFreeLaunchOfferForApprovedStays() {
  const now = new Date();
  if (now >= FREE_OFFER_EXPIRES_AT) return 0;

  const eligibleStays = await Stay.find({
    $or: [
      { type: ELIGIBLE_TYPE_REGEX },
      { propertyType: ELIGIBLE_TYPE_REGEX },
    ],
  })
    .select('_id hostId type propertyType isApproved createdAt subscription')
    .lean();

  if (!eligibleStays.length) return 0;

  const hostIds = [...new Set(eligibleStays.map((s) => s.hostId).filter(Boolean))];
  const hosts = await Host.find({ _id: { $in: hostIds } })
    .select('_id status createdAt subscription')
    .lean();
  const hostMap = new Map(hosts.map((h) => [String(h._id), h]));

  const hostUpdates = [];
  const stayUpdates = [];

  for (const stay of eligibleStays) {
    const host = hostMap.get(String(stay.hostId));
    if (!host) continue;
    const isApproved = host.status === 'Approved' || Boolean(stay.isApproved);
    if (!isApproved) continue;

    if (shouldApplyFreeLaunchOffer(host, stay, now)) {
      const startDate = stay.createdAt || host.createdAt || now;
      hostUpdates.push({
        updateOne: {
          filter: { _id: host._id },
          update: { $set: buildFreeOfferHostFields(startDate, now) },
        },
      });
      stayUpdates.push({
        updateOne: {
          filter: { _id: stay._id },
          update: { $set: buildFreeOfferStayFields() },
        },
      });
    }
  }

  if (hostUpdates.length > 0) {
    await Host.bulkWrite(hostUpdates, { ordered: false });
  }
  if (stayUpdates.length > 0) {
    await Stay.bulkWrite(stayUpdates, { ordered: false });
    invalidateStayCache();
    console.log(`[FreeLaunchOffer] Granted free plan until 1 Jun 2027 to ${stayUpdates.length} approved PG/Independent Room listing(s).`);
  }

  return stayUpdates.length;
}
