/**
 * Checks if a specific room is booked/occupied on a target date (YYYY-MM-DD)
 * using interval overlap matching:
 * - Nightly check-in: 12:00 PM UTC
 * - Nightly check-out: 11:59 AM UTC
 */
export function isRoomOccupiedOnDate(room, targetDateISO, guests = []) {
  const rawRoomNum = String(room.roomNumber || '').replace(/[^0-9]/g, '');
  const targetTime = targetDateISO ? new Date(targetDateISO).getTime() : 0;
  if (!targetTime) return false;

  const [tY, tM, tD] = targetDateISO.split('-').map(Number);
  // Standard hotel day check-in window: 12:00 PM UTC on target date to 11:59 AM UTC next day
  const slotStart = new Date(Date.UTC(tY, tM - 1, tD, 12, 0, 0)).getTime();
  const slotEnd = new Date(Date.UTC(tY, tM - 1, tD + 1, 11, 59, 0)).getTime();

  const isBooked = guests.some((g) => {
    if (!g) return false;
    const status = String(g.status || '').toUpperCase();
    const isExpiredOrRejected =
      status === 'REJECTED' ||
      status === 'CANCELLED' ||
      status === 'CHECKED_OUT' ||
      status === 'LEFT' ||
      status === 'EXPIRED' ||
      g.paymentStatus === 'EXPIRED' ||
      (g.paymentDeadline && new Date(g.paymentDeadline).getTime() < Date.now() && g.paymentStatus !== 'PAID' && g.paymentStatus !== 'SUCCESS' && status !== 'CONFIRMED' && status !== 'PAID' && status !== 'OCCUPIED' && status !== 'ACTIVE');

    if (isExpiredOrRejected) return false;

    // STRICT HOST-SIDE VISIBILITY: Online bookings only appear on room cards after PAYMENT IS VERIFIED
    const isOnline = g.bookingSource === 'ONLINE' || g.isOnline === true;
    if (isOnline && status !== 'CONFIRMED' && status !== 'PAID' && status !== 'OCCUPIED' && status !== 'ACTIVE' && g.paymentStatus !== 'PAID' && g.paymentStatus !== 'SUCCESS') {
      return false;
    }

    const gNum = String(g.roomNumber || '').replace(/[^0-9]/g, '');
    const gId = g.roomId ? String(g.roomId) : '';
    const rId = room._id ? String(room._id) : '';

    if (!((rId && gId && rId === gId) || (rawRoomNum && gNum && rawRoomNum === gNum))) {
      return false;
    }

    // Check checkIn/checkOut interval overlap
    const inTime = new Date(g.checkIn).getTime();
    const outTime = new Date(g.checkOut).getTime();
    if (!isNaN(inTime) && !isNaN(outTime)) {
      return inTime < slotEnd && outTime > slotStart;
    }
    // Fallback to bookedDates array
    if (Array.isArray(g.bookedDates)) {
      return g.bookedDates.some((d) => String(d).startsWith(targetDateISO));
    }
    return false;
  });

  return isBooked;
}
