import { useState, useMemo, useEffect } from 'react';
import { bookingsAPI } from '../services/api';
import { toast } from '../context/ToastContext';
import { cancelUserBooking } from '../utils/bookingPayment';
import { buildBookingPayload } from '../utils/bookingPayloadBuilder';
import { isPerPersonPricing } from '../utils/priceUtils';
import { getOccupantsForRoomInMonth, getDatesForMonthKeys } from '../utils/dateUtils';

export function useRoomBookingActions({
  id,
  user,
  isAuthenticated,
  stay,
  selectedRoom,
  activeRateObj,
  displayCategoryUnit,
  isMonthly,
  bookings,
  stayBookings,
  allKnownBookings,
  checkIsUserBooking,
  userPendingBookingForSelectedRoom,
  userConfirmedBooking,
  userBookedMonthsForRoom,
  userBookedSlotsForRoom,
  bookedMonthsForRoom,
  userRequestedMonthsForRoom,
  bookedSlotsForRoom,
  userRequestedSlotsForRoom,
  allRoomsBookedSlots,
  allRoomsBookedMonths,
  calculateRoomFreePercentage,
  deleteBooking,
  fetchStayBookings,
  setStayBookings,
  setIsBookingsOpen,
  onCloseGuestDetails,
  onLoginClick,
  pendingBookingIntentRef,
  guestName,
  guestPhone,
  guestEmail,
  guestGender,
  personCount,
  setPersonCount,
  selectedFoodPlan = null,
  guestAadharPhoto,
  setSubmitting,
  selectedSlotIndices,
  setSelectedSlotIndices,
  selectedMonthIndices,
  clearSelection,
  upcomingWeek,
  upcomingMonths,
  addBooking,
  formatRoomNo,
}) {
 const [cancellingPendingBooking, setCancellingPendingBooking] = useState(false);

 const handleCancelPendingBooking = async () => {
 if (!userPendingBookingForSelectedRoom) return;
 setCancellingPendingBooking(true);
 try {
 await cancelUserBooking({
 booking: userPendingBookingForSelectedRoom,
 onCancelled: () => {
 window.dispatchEvent(new Event('stayhub_my_bookings_updated'));
 window.dispatchEvent(new Event('stayhub_slots_updated'));
 fetchStayBookings();
 },
 });
 } catch (err) {
 console.error('Failed to cancel booking request:', err);
 toast.error('Cancel request failed');
 } finally {
 setCancellingPendingBooking(false);
 }
 };

 // Check if this room has a confirmed slot booked by the current user
 const hasUserConfirmedSlotForRoom = useMemo(() => {
 if (!selectedRoom) return false;
 const hasSlot = isMonthly
 ? Boolean(userBookedMonthsForRoom && userBookedMonthsForRoom.size > 0)
 : Boolean(userBookedSlotsForRoom && userBookedSlotsForRoom.size > 0);
 if (hasSlot) return true;

 if (userConfirmedBooking) {
 const numConfirmed = String(userConfirmedBooking.roomNumber || '').replace(/[^0-9]/g, '');
 const numSelected = String(selectedRoom.roomNumber || '').replace(/[^0-9]/g, '');
 if (numConfirmed && numSelected && numConfirmed === numSelected) return true;
 if (userConfirmedBooking.roomId && selectedRoom._id && String(userConfirmedBooking.roomId) === String(selectedRoom._id)) return true;
 }

 return false;
 }, [selectedRoom, isMonthly, userBookedMonthsForRoom, userBookedSlotsForRoom, userConfirmedBooking]);

 // Exact free percentage calculation for currently selected room
 const selectedRoomFreeStat = useMemo(() => {
 if (!selectedRoom) return null;
 return calculateRoomFreePercentage({
 room: selectedRoom,
 rate: activeRateObj,
 allRoomsBookedSlots,
 allRoomsBookedMonths,
 upcomingWeek,
 upcomingMonths,
 });
 }, [selectedRoom, activeRateObj, allRoomsBookedSlots, allRoomsBookedMonths, upcomingWeek, upcomingMonths]);

 // When room slot is booked and confirmed for the user, hide the Guest details tab on the right side
 const showGuestDetailsTab = !hasUserConfirmedSlotForRoom && !userConfirmedBooking;

 const roomCapacity = useMemo(
 () => Math.max(1, Math.min(10, Number(selectedRoom?.capacity) || 1)),
 [selectedRoom?.capacity]
 );

 const maxAllowedPersons = useMemo(() => {
 if (!selectedRoom) return roomCapacity;
 if (isMonthly) {
 if (selectedMonthIndices.length === 0) return roomCapacity;
 let minAvailable = roomCapacity;
 for (const idx of selectedMonthIndices) {
 const m = upcomingMonths[idx];
 if (!m) continue;
 const occupants = getOccupantsForRoomInMonth(selectedRoom, m.monthKey, allKnownBookings);
 const occupied = occupants.reduce((sum, g) => sum + (Number(g.personCount) || 1), 0);
 const available = Math.max(1, roomCapacity - occupied);
 if (available < minAvailable) {
 minAvailable = available;
 }
 }
 return Math.max(1, Math.min(roomCapacity, minAvailable));
 }
 return roomCapacity;
 }, [selectedRoom, roomCapacity, isMonthly, selectedMonthIndices, upcomingMonths, allKnownBookings]);

 useEffect(() => {
 if (personCount > maxAllowedPersons) {
 setPersonCount(maxAllowedPersons);
 }
 }, [maxAllowedPersons, personCount]);

 const handlePersonCountChange = (valOrFn) => {
 setPersonCount((prev) => {
 const nextVal = typeof valOrFn === 'function' ? valOrFn(prev) : valOrFn;
 const clamped = Math.max(1, Math.min(maxAllowedPersons, Number(nextVal) || 1));
 return clamped;
 });
 };

 // Submit Request Booking Approval to Host
 const handleRequestApproval = async (e, overrideAadharPhoto = null) => {
 if (e && typeof e.preventDefault === 'function') {
 e.preventDefault();
 }

 // Require user to be logged in first before requesting a slot
    if (!isAuthenticated || !user) {
      toast.warn('Sign in to request booking');
      pendingBookingIntentRef.current = true;
      onCloseGuestDetails();
      if (typeof onLoginClick === 'function') {
        onLoginClick();
      } else {
        window.dispatchEvent(
          new CustomEvent('auth:open_login', {
            detail: {
              role: 'user',
              prompt: 'Please sign in or register to request your booking slot.',
            },
          })
        );
      }
      return false;
    }

    const stayId = id || stay?._id;

 if (!selectedRoom) {
 toast.warn('Select an available room');
 return false;
 }

 const cleanName = guestName.trim();
 if (!cleanName) {
 toast.warn('Enter your full name');
 return false;
 }
 if (!/^[a-zA-Z\s.'()-]{2,80}$/.test(cleanName)) {
 toast.error('Name: letters only');
 return false;
 }

 const rawPhoneDigits = guestPhone.trim().replace(/\D/g, '');
 const cleanPhone = rawPhoneDigits.length === 12 && rawPhoneDigits.startsWith('91') ? rawPhoneDigits.slice(2) : rawPhoneDigits;
 if (!cleanPhone || cleanPhone.length !== 10) {
 toast.error('Enter valid 10-digit mobile');
 return false;
 }
 if (!/^[6-9]/.test(cleanPhone)) {
 toast.error('Mobile must start with 6-9');
 return false;
 }
 if (/^(\d)\1{9}$/.test(cleanPhone) || cleanPhone === '1234567890' || cleanPhone === '0123456789') {
 toast.error('Enter valid 10-digit mobile');
 return false;
 }

 const effectiveAadharPhoto = String(overrideAadharPhoto || guestAadharPhoto || '').trim();
 if (!effectiveAadharPhoto) {
 toast.error('Upload Aadhar card photo');
 return false;
 }

 if (isMonthly) {
 if (selectedMonthIndices.length === 0) {
 toast.warn('Select at least 1 month');
 return false;
 }
 } else {
 if (selectedSlotIndices.length === 0) {
 toast.warn('Select at least 1 day');
 return false;
 }
 }

 const rawCardNum = String(selectedRoom.roomNumber || '').replace(/[^0-9]/g, '');

 const allKnownBookings = [
 ...(Array.isArray(bookings) ? bookings : []),
 ...(Array.isArray(stayBookings) ? stayBookings : []),
 ];
 const isDuplicateInBookings = allKnownBookings.some((b) => {
 if (b.status === 'CANCELLED' || b.status === 'REJECTED' || b.status === 'CHECKED_OUT' || b.status === 'COMPLETED' || b.status === 'EXPIRED') return false;
 const bStayId = String(b.stayId?._id || b.stayId || '');
 const currentStayId = String(stayId || '');
 if (bStayId && currentStayId && bStayId !== currentStayId) return false;

 const bRoom = String(b.roomNumber || '').replace(/[^0-9]/g, '');
 if (bRoom && rawCardNum && bRoom === rawCardNum) {
 const bPhone = (b.phone || b.userPhone || b.guestPhone || '').replace(/\D/g, '').slice(-10);
 if (bPhone && bPhone === cleanPhone.slice(-10)) {
 if (isMonthly) {
 const bMonths = Array.isArray(b.bookedMonths) ? b.bookedMonths : [];
 const chosenMonthKeys = selectedMonthIndices.map((idx) => upcomingMonths[idx]?.monthKey).filter(Boolean);
 return chosenMonthKeys.some((m) => bMonths.includes(m));
 } else {
 const bDates = Array.isArray(b.bookedDates) ? b.bookedDates : [];
 const chosenDates = selectedSlotIndices.map((idx) => upcomingWeek[idx]?.fullISO).filter(Boolean);
 return chosenDates.some((d) => bDates.includes(d));
 }
 }
 }
 return false;
 });

 if (isDuplicateInBookings) {
 toast.error(`Mobile booked in Room ${selectedRoom.roomNumber}`);
 return false;
 }

 // MONTHLY FLOW
 if (isMonthly) {

 const sortedMonthIndices = [...selectedMonthIndices].sort((a, b) => a - b);
 for (let i = 1; i < sortedMonthIndices.length; i++) {
 if (sortedMonthIndices[i] !== sortedMonthIndices[i - 1] + 1) {
 toast.error('Months must be contiguous');
 return false;
 }
 }

 const firstMonth = upcomingMonths[sortedMonthIndices[0]];
 const lastMonth = upcomingMonths[sortedMonthIndices[sortedMonthIndices.length - 1]];

 const [sY, sM] = firstMonth.monthKey.split('-').map(Number);
 const exactMonthlyInUTC = new Date(Date.UTC(sY, sM - 1, 1, 0, 0, 0)).toISOString();
 const [eY, eM] = lastMonth.monthKey.split('-').map(Number);
 const exactMonthlyOutUTC = new Date(Date.UTC(eY, eM, 0, 23, 59, 59)).toISOString();

 const checkInLabel = `1st ${firstMonth.monthShort} ${firstMonth.year} (12:00 AM)`;
 const checkOutLabel = `${lastMonth.daysInMonth} ${lastMonth.monthShort} ${lastMonth.year} (11:59 PM)`;

 const chosenMonthKeys = sortedMonthIndices.map((idx) => upcomingMonths[idx]?.monthKey);
 const chosenDates = getDatesForMonthKeys(chosenMonthKeys);
 const hasConflict = chosenMonthKeys.some(
 (mKey) => bookedMonthsForRoom.has(mKey) || userRequestedMonthsForRoom.has(mKey)
 );
 if (hasConflict) {
 toast.error(`Room ${selectedRoom.roomNumber} already booked`);
 return false;
 }

 const rawPrice = selectedRoom?.price || stay?.price || 0;
 const unitPrice = typeof rawPrice === 'number' ? rawPrice : Number(String(rawPrice).replace(/[^0-9]/g, '')) || 0;
 const safePersons = Math.max(1, Number(personCount) || 1);
 const isPerPerson = isPerPersonPricing(stay, selectedRoom);
 const effectiveMultiplier = isPerPerson ? safePersons : 1;
 const computedTotal = unitPrice * sortedMonthIndices.length * effectiveMultiplier;
 const durationDisplay = `${sortedMonthIndices.length} Month${sortedMonthIndices.length > 1 ? 's' : ''}`;

 const allExistingRefs = new Set(
 allKnownBookings.map((b) => String(b.bookingReferenceId || '')).filter(Boolean)
 );
 let refSuffix = '';
 if (allExistingRefs.has('BK-' + cleanPhone)) {
 const matchingCount = allKnownBookings.filter((b) =>
 String(b.bookingReferenceId || '').startsWith('BK-' + cleanPhone)
 ).length;
 refSuffix = `-${matchingCount + 1}`;
 }
 const uniqueBookingRefId = `BK-${cleanPhone}${refSuffix}`;
 const uniqueSlotBookingId = `res_${cleanPhone}${refSuffix}`;
 const uniqueBookingId = `bk_${cleanPhone}${refSuffix}`;

 const bookingPayload = buildBookingPayload({
    isMonthly: true,
    selectedRoom,
    stay,
    stayId,
    cleanName,
    cleanPhone,
    guestEmail,
    guestAadharPhoto: effectiveAadharPhoto,
    safePersons,
    user,
    selectedMonthIndices,
    upcomingMonths,
    displayCategoryUnit,
    selectedSlotIndices,
    upcomingWeek,
    allKnownBookings,
    selectedFoodPlan,
  });

 setSubmitting(true);

 try {
 const res = await bookingsAPI.createBooking(bookingPayload);
 const savedBooking = res?.booking || bookingPayload;

 if (typeof clearSelection === 'function') {
 clearSelection();
 }

 addBooking(savedBooking);
 setStayBookings((prev) => [
 savedBooking,
 ...prev.filter(
 (b) =>
 String(b.bookingReferenceId || '') !== String(savedBooking.bookingReferenceId) &&
 String(b._id || '') !== String(savedBooking._id)
 ),
 ]);

 window.dispatchEvent(new Event('stayhub_slots_updated'));
 window.dispatchEvent(new Event('stayhub_my_bookings_updated'));

 toast.success(`Request sent: Room ${selectedRoom.roomNumber}`);
 setIsBookingsOpen(true);
 } catch (err) {
 console.error('Error requesting booking approval:', err);
 if (err?.data?.code === 'PRICE_QUOTE_CHANGED' && err?.data?.quote) {
   toast.warning(`Updated total: ₹${Number(err.data.quote.finalAmountPayable || 0).toLocaleString('en-IN')}. Please review and confirm.`);
   return false;
 }
 toast.error(
 err?.data?.message ||
 err?.message ||
 err?.response?.data?.message ||
 'Failed to submit request'
 );
 return false;
 } finally {
 setSubmitting(false);
 }
 return true;
 }

 // NIGHTLY FLOW
 if (selectedSlotIndices.length === 0) {
 toast.warn('Select at least 1 day');
 return false;
 }

 const sortedIndices = [...selectedSlotIndices].sort((a, b) => a - b);
 for (let i = 1; i < sortedIndices.length; i++) {
 if (sortedIndices[i] !== sortedIndices[i - 1] + 1) {
 toast.error('Dates must be contiguous');
 return false;
 }
 }

 const firstSlot = upcomingWeek[sortedIndices[0]];
 const lastSlot = upcomingWeek[sortedIndices[sortedIndices.length - 1]];

 const [yIn, mIn, dIn] = firstSlot.fullISO.split('-').map(Number);
 const exactCheckInUTC = new Date(Date.UTC(yIn, mIn - 1, dIn, 12, 0, 0)).toISOString();

 const [yLast, mLast, dLast] = lastSlot.fullISO.split('-').map(Number);
 const checkoutDateUTC = new Date(Date.UTC(yLast, mLast - 1, dLast + 1, 11, 59, 0));
 const exactCheckOutUTC = checkoutDateUTC.toISOString();

 const nextDayName = checkoutDateUTC.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
 const nextMonthDay = checkoutDateUTC.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

 const checkInLabel = `${firstSlot.dayName}, ${firstSlot.monthDay ? firstSlot.monthDay.replace('Sep', 'Sept') : ''} (12:00 PM)`;
 const checkOutLabel = `${nextDayName}, ${nextMonthDay ? nextMonthDay.replace('Sep', 'Sept') : ''} (11:59 AM)`;

 const hasConflict = selectedSlotIndices.some(
 (idx) => bookedSlotsForRoom.has(upcomingWeek[idx]?.fullISO) || userRequestedSlotsForRoom.has(upcomingWeek[idx]?.fullISO)
 );
 if (hasConflict) {
 toast.error(`Room ${selectedRoom.roomNumber} already booked`);
 return false;
 }

 const rawPrice = selectedRoom?.price || stay?.price || 0;
 const nightlyPrice = typeof rawPrice === 'number' ? rawPrice : Number(String(rawPrice).replace(/[^0-9]/g, '')) || 0;
 const safePersons = Math.max(1, Number(personCount) || 1);
 const isPerPerson = isPerPersonPricing(stay, selectedRoom);
 const effectiveMultiplier = isPerPerson ? safePersons : 1;
 const computedTotal = nightlyPrice * selectedSlotIndices.length * effectiveMultiplier;
 const durationDisplay = `${selectedSlotIndices.length} Night${selectedSlotIndices.length > 1 ? 's' : ''}`;

 const allExistingRefs = new Set(
 allKnownBookings.map((b) => String(b.bookingReferenceId || '')).filter(Boolean)
 );
 let refSuffix = '';
 if (allExistingRefs.has('BK-' + cleanPhone)) {
 const matchingCount = allKnownBookings.filter((b) =>
 String(b.bookingReferenceId || '').startsWith('BK-' + cleanPhone)
 ).length;
 refSuffix = `-${matchingCount + 1}`;
 }
 const uniqueBookingRefId = `BK-${cleanPhone}${refSuffix}`;
 const uniqueSlotBookingId = `res_${cleanPhone}${refSuffix}`;
 const uniqueBookingId = `bk_${cleanPhone}${refSuffix}`;
 const bookingPayload = buildBookingPayload({
    isMonthly: false,
    selectedRoom,
    stay,
    stayId,
    cleanName,
    cleanPhone,
    guestEmail,
    guestAadharPhoto: effectiveAadharPhoto,
    safePersons,
    user,
    selectedMonthIndices,
    upcomingMonths,
    displayCategoryUnit,
    selectedSlotIndices,
    upcomingWeek,
    allKnownBookings,
    selectedFoodPlan,
  });

 setSubmitting(true);

 try {
 const res = await bookingsAPI.createBooking(bookingPayload);
 const savedBooking = res?.booking || bookingPayload;

 if (typeof clearSelection === 'function') {
 clearSelection();
 }

 addBooking(savedBooking);
 setStayBookings((prev) => [
 savedBooking,
 ...prev.filter(
 (b) =>
 String(b.bookingReferenceId || '') !== String(savedBooking.bookingReferenceId) &&
 String(b._id || '') !== String(savedBooking._id)
 ),
 ]);

 window.dispatchEvent(new Event('stayhub_slots_updated'));
 window.dispatchEvent(new Event('stayhub_my_bookings_updated'));

 toast.success(`Request sent: Room ${selectedRoom.roomNumber}`);
 setIsBookingsOpen(true);
 } catch (err) {
 console.error('Error requesting booking approval:', err);
 if (err?.data?.code === 'PRICE_QUOTE_CHANGED' && err?.data?.quote) {
   toast.warning(`Updated total: ₹${Number(err.data.quote.finalAmountPayable || 0).toLocaleString('en-IN')}. Please review and confirm.`);
   return false;
 }
 toast.error(
 err?.data?.message ||
 err?.message ||
 err?.response?.data?.message ||
 'Failed to submit request'
 );
 return false;
 } finally {
 setSubmitting(false);
 }
 return true;
 };


  return {
    cancellingPendingBooking,
    handleCancelPendingBooking,
    hasUserConfirmedSlotForRoom,
    handlePersonCountChange,
    handleRequestApproval,
    maxAllowedPersons,
    showGuestDetailsTab,
  };
}
