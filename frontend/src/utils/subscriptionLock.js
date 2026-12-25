export const ROOM_COUNT_LOCKED_MESSAGE =
  'Room count cannot be changed while your paid plan is active. You can add or remove rooms after your current plan ends.';

/**
 * Returns true if the host/subscription has an active admin-approved paid plan
 * (ACTIVE, unexpired, amountPaid > 0, and not the free launch offer).
 */
export function hasActivePaidPlan(subscriptionOrHost, now = new Date()) {
  const sub = subscriptionOrHost?.subscription ? subscriptionOrHost.subscription : subscriptionOrHost;
  if (!sub || sub.status !== 'ACTIVE') return false;
  if (!sub.expiresAt || new Date(sub.expiresAt) <= now) return false;
  if (sub.lastPaymentRef === 'FREE_OFFER_JUNE_2027') return false;
  return Number(sub.amountPaid || 0) > 0;
}
