import { useState, useMemo, useEffect } from 'react';
import { bookingsAPI } from '../../../services/api';
import {
  isMonthlyRateUnit,
  getOccupantsForRoomInMonth,
} from '../../../utils/dateUtils';
import { isPerPersonPricing } from '../../../utils/priceUtils';

export function useWeeklySlotActions({
  selectedRoomCard,
  activeCategory,
  guests,
  setGuests,
  hostProperty,
  onRefreshBookings,
  showToast,
  isPropertyApproved,
  isRoomSavedToDb,
  isMonthly,
  isUserRequestSelection,
  upcomingWeek,
  upcomingMonths,
  roomBookingInfo,
  selectedSlotIndices,
  setSelectedSlotIndices,
  hostUserName,
  setHostUserName,
  hostUserPhone,
  setHostUserPhone,
  hostUserEmail,
  setHostUserEmail,
  hostUserAadharPhoto,
  setHostUserAadharPhoto,
  hostPaidAmount,
  setHostPaidAmount,
  hostPersonCount,
  setHostPersonCount,
  hostGender,
  setHostGender,
  isUpdatingSlot,
  setIsUpdatingSlot,
  onClearRequestedBooking,
  isExpiredRequest,
  roomOccupantsList,
  activeRequestedBooking,
  setActiveRightPanelTab,
}) {
 const [selectedOccupantForModal, setSelectedOccupantForModal] = useState(null);
 const [isModalEditing, setIsModalEditing] = useState(false);
 const [modalName, setModalName] = useState('');
 const [modalPhone, setModalPhone] = useState('');
 const [modalEmail, setModalEmail] = useState('');
 const [modalPaidAmount, setModalPaidAmount] = useState('');
 const [modalGender, setModalGender] = useState('Male');
 const [isSavingModalOccupant, setIsSavingModalOccupant] = useState(false);
 const [confirmDeleteId, setConfirmDeleteId] = useState(null);
 const [confirmModalDelete, setConfirmModalDelete] = useState(false);

 useEffect(() => {
 const handleKeyDown = (e) => {
 if (e.key === 'Escape' && selectedOccupantForModal) {
 setSelectedOccupantForModal(null);
 setIsModalEditing(false);
 setConfirmModalDelete(false);
 }
 };
 window.addEventListener('keydown', handleKeyDown);
 return () => window.removeEventListener('keydown', handleKeyDown);
 }, [selectedOccupantForModal]);

 const handleModalNameChange = (e) => {
 const textOnly = e.target.value.replace(/[^a-zA-Z\s]/g, '');
 setModalName(textOnly);
 };

 const handleModalPhoneChange = (e) => {
 const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 10);
 setModalPhone(digitsOnly);
 };


 const handleToggleSlotDay = (index) => {
 if (isUserRequestSelection) {
 // Online requests are strictly read-only / display-only
 return;
 }
 if (!isPropertyApproved) {
 showToast('Slots locked: Approval pending', 'error');
 return;
 }
 if (!isRoomSavedToDb) {
 showToast('Update room category first', 'info');
 return;
 }
 const slotISO = upcomingWeek[index]?.fullISO;
 if (roomBookingInfo.bookedDates.has(slotISO)) {
 showToast('Slot already booked', 'info');
 return;
 }
 setSelectedSlotIndices((prev) => {
 if (prev.length === 0) return [index];
 if (prev.length === 1 && prev[0] === index) return [];
 const start = Math.min(prev[0], index);
 const end = Math.max(prev[0], index);
 const range = [];
 for (let i = start; i <= end; i++) {
 if (roomBookingInfo.bookedDates.has(upcomingWeek[i]?.fullISO)) {
 showToast('Range contains booked slots', 'error');
 return prev;
 }
 range.push(i);
 }
 return range;
 });
 };

 const handleToggleSlotMonth = (index) => {
 if (isUserRequestSelection) {
 // Online requests are strictly read-only / display-only
 return;
 }
 if (!isPropertyApproved) {
 showToast('Slots locked: Approval pending', 'error');
 return;
 }
 if (!isRoomSavedToDb) {
 showToast('Update room category first', 'info');
 return;
 }
 const monthKey = upcomingMonths[index]?.monthKey;
 const roomCapacity = Math.max(1, Math.min(10, Number(selectedRoomCard?.capacity) || Number(activeCategory?.capacity) || 1));
 const monthOccupants = getOccupantsForRoomInMonth(selectedRoomCard, monthKey, guests);
 const occupiedSlots = monthOccupants.reduce((sum, g) => sum + (Number(g.personCount) || 1), 0);

 if (occupiedSlots >= roomCapacity) {
 showToast(`Room ${selectedRoomCard?.roomNumber || ''} is fully booked`, 'info');
 return;
 }

 setSelectedSlotIndices((prev) => {
 if (prev.length === 0) return [index];
 if (prev.length === 1 && prev[0] === index) return [];
 const start = Math.min(prev[0], index);
 const end = Math.max(prev[0], index);
 const range = [];
 for (let i = start; i <= end; i++) {
 const mKey = upcomingMonths[i]?.monthKey;
 const occ = getOccupantsForRoomInMonth(selectedRoomCard, mKey, guests);
 const count = occ.reduce((sum, g) => sum + (Number(g.personCount) || 1), 0);
 if (count >= roomCapacity) {
 showToast(`${upcomingMonths[i]?.monthShort} is fully booked`, 'error');
 return prev;
 }
 range.push(i);
 }
 return range;
 });
 };

 const sortedSelected = useMemo(() => [...selectedSlotIndices].sort((a, b) => a - b), [selectedSlotIndices]);
 const roomDisplay = selectedRoomCard ? `Room-${selectedRoomCard.roomNumber}` : '';
 const roomTypeDisplay = selectedRoomCard?.type || activeCategory?.type || 'Room';

 const currentCategory = useMemo(() => {
 if (Array.isArray(hostProperty?.roomRates)) {
 if (selectedRoomCard?.rateId) {
 const matchById = hostProperty.roomRates.find(
 (r) => (r._id && String(r._id) === String(selectedRoomCard.rateId))
 );
 if (matchById) return matchById;
 }
 if (selectedRoomCard?.type) {
 const match = hostProperty.roomRates.find(
 (r) => r.type && r.type.trim().toLowerCase() === selectedRoomCard.type.trim().toLowerCase()
 );
 if (match) return match;
 }
 if (typeof selectedRoomCard?.categoryIndex === 'number' && hostProperty.roomRates[selectedRoomCard.categoryIndex]) {
 return hostProperty.roomRates[selectedRoomCard.categoryIndex];
 }
 }
 return activeCategory || null;
 }, [selectedRoomCard, hostProperty, activeCategory]);

 const roomCapacity = useMemo(
 () => Math.max(1, Math.min(10, Number(selectedRoomCard?.capacity) || Number(currentCategory?.capacity) || Number(activeCategory?.capacity) || 1)),
 [selectedRoomCard?.capacity, currentCategory?.capacity, activeCategory?.capacity]
 );

 const maxAllowedPersons = useMemo(() => {
 if (!selectedRoomCard) return roomCapacity;
 if (isMonthly) {
 if (sortedSelected.length === 0) return roomCapacity;
 let minAvailable = roomCapacity;
 for (const idx of sortedSelected) {
 const m = upcomingMonths[idx];
 if (!m) continue;
 const occupants = getOccupantsForRoomInMonth(selectedRoomCard, m.monthKey, guests);
 const occupied = occupants.reduce((sum, g) => sum + (Number(g.personCount) || 1), 0);
 const available = Math.max(1, roomCapacity - occupied);
 if (available < minAvailable) {
 minAvailable = available;
 }
 }
 return Math.max(1, Math.min(roomCapacity, minAvailable));
 }
 return roomCapacity;
 }, [selectedRoomCard, roomCapacity, isMonthly, sortedSelected, upcomingMonths, guests]);

 useEffect(() => {
 if (hostPersonCount > maxAllowedPersons) {
 // eslint-disable-next-line react-hooks/set-state-in-effect
 setHostPersonCount(maxAllowedPersons);
 }
 }, [maxAllowedPersons, hostPersonCount]);

 const handleHostPersonCountChange = (valOrFn) => {
 setHostPersonCount((prev) => {
 const nextVal = typeof valOrFn === 'function' ? valOrFn(prev) : valOrFn;
 const clamped = Math.max(1, Math.min(maxAllowedPersons, Number(nextVal) || 1));
 return clamped;
 });
 };

 const priceDisplay = useMemo(() => {
 const rawPrice = selectedRoomCard?.price || currentCategory?.price || hostProperty?.price || '';
 if (!rawPrice && rawPrice !== 0) return '';
 const num = typeof rawPrice === 'number'
 ? rawPrice
 : Number(String(rawPrice).replace(/[^0-9]/g, '')) || 0;
 if (!num) return '';
 const rawUnit = selectedRoomCard?.rateUnit || currentCategory?.rateUnit || hostProperty?.rateUnit || '';
 const unit = isMonthlyRateUnit(rawUnit) ? '/month' : '/night';
 return `₹${num.toLocaleString('en-IN')}${unit}`;
 }, [selectedRoomCard?.price, selectedRoomCard?.rateUnit, currentCategory?.price, currentCategory?.rateUnit, hostProperty?.price, hostProperty?.rateUnit]);

 const reservationDetails = useMemo(() => {
 if (!selectedRoomCard) return null;
 if (isMonthly) {
 if (sortedSelected.length === 0) return null;
 const firstMonth = upcomingMonths[sortedSelected[0]];
 const lastMonth = upcomingMonths[sortedSelected[sortedSelected.length - 1]];
 if (!firstMonth || !lastMonth) return null;

 const durationMonths = sortedSelected.length;
 const rawPrice = selectedRoomCard?.price || activeCategory?.price || hostProperty?.price || 0;
 const unitPrice = typeof rawPrice === 'number' ? rawPrice : Number(String(rawPrice).replace(/\D/g, '')) || 0;
 const safePersons = Math.max(1, Number(hostPersonCount) || 1);
			const isPerPerson = isPerPersonPricing(hostProperty, selectedRoomCard || activeCategory);
			const effectiveMultiplier = isPerPerson ? safePersons : 1;
			const totalPrice = unitPrice * durationMonths * effectiveMultiplier;

 return {
 isMonthly: true,
 durationLabel: `${durationMonths} ${durationMonths === 1 ? 'Month' : 'Months'}`,
 checkInDate: `1st ${firstMonth.monthShort} ${firstMonth.year}`,
 checkInTime: '12:00 AM',
 checkOutDate: `${lastMonth.daysInMonth} ${lastMonth.monthShort} ${lastMonth.year}`,
 checkOutTime: '11:59 PM',
 priceBreakdown: `₹${unitPrice.toLocaleString('en-IN')}/mo × ${durationMonths} mo${durationMonths > 1 ? 's' : ''}${isPerPerson && safePersons > 1 ? ` × ${safePersons} persons` : ''}`,
 unitPrice,
 totalPrice,
 };
 }

 if (sortedSelected.length === 0) return null;
 const firstSlot = upcomingWeek[sortedSelected[0]];
 const lastSlot = upcomingWeek[sortedSelected[sortedSelected.length - 1]];

 const nextDateObj = lastSlot?.dateObj ? new Date(lastSlot.dateObj) : new Date();
 nextDateObj.setDate(nextDateObj.getDate() + 1);
 const checkoutDayName = nextDateObj.toLocaleDateString('en-US', { weekday: 'short' });
 const checkoutMonthDay = nextDateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
 const checkoutYear = nextDateObj.getFullYear();
 const durationNights = sortedSelected.length;

 const rawPrice = selectedRoomCard?.price || activeCategory?.price || hostProperty?.price || 0;
 const nightlyPrice = typeof rawPrice === 'number' ? rawPrice : Number(String(rawPrice).replace(/\D/g, '')) || 0;
 const safePersons = Math.max(1, Number(hostPersonCount) || 1);
 const isPerPerson = isPerPersonPricing(hostProperty, selectedRoomCard || activeCategory);
 const effectiveMultiplier = isPerPerson ? safePersons : 1;
 const totalPrice = nightlyPrice * durationNights * effectiveMultiplier;

 return {
 isMonthly: false,
 firstSlot,
 lastSlot,
 nextDateObj,
 durationLabel: `${durationNights} ${durationNights === 1 ? 'Night' : 'Nights'}`,
 checkInDate: `${firstSlot?.dayName}, ${firstSlot?.monthDay}`,
 checkInTime: '12:00 PM',
 checkOutDate: `${checkoutDayName}, ${checkoutMonthDay} ${checkoutYear}`,
 checkOutTime: '11:59 AM',
 priceBreakdown: `₹${nightlyPrice.toLocaleString('en-IN')} × ${durationNights} night${durationNights > 1 ? 's' : ''}${isPerPerson && safePersons > 1 ? ` × ${safePersons} persons` : ''}`,
 unitPrice: nightlyPrice,
 totalPrice,
 };
 }, [isMonthly, sortedSelected, upcomingMonths, upcomingWeek, selectedRoomCard, activeCategory, hostProperty, hostPersonCount]);

 useEffect(() => {
 if (reservationDetails && reservationDetails.totalPrice !== undefined) {
 // eslint-disable-next-line react-hooks/set-state-in-effect
 setHostPaidAmount(String(reservationDetails.totalPrice));
 } else if (sortedSelected.length === 0) {
 const rawPrice = selectedRoomCard?.price || activeCategory?.price || hostProperty?.price || 0;
 const unitPrice = typeof rawPrice === 'number' ? rawPrice : Number(String(rawPrice).replace(/\D/g, '')) || 0;
 if (unitPrice > 0) {
 const safePersons = Math.max(1, Number(hostPersonCount) || 1);
 const isPerPerson = isPerPersonPricing(hostProperty, selectedRoomCard || activeCategory);
 const effectiveMultiplier = isPerPerson ? safePersons : 1;
 // eslint-disable-next-line react-hooks/set-state-in-effect
 setHostPaidAmount(String(unitPrice * effectiveMultiplier));
 } else {
 // eslint-disable-next-line react-hooks/set-state-in-effect
 setHostPaidAmount('');
 }
 } else {
 // eslint-disable-next-line react-hooks/set-state-in-effect
 setHostPaidAmount('');
 }
 }, [reservationDetails, hostPersonCount, selectedRoomCard, activeCategory, hostProperty, sortedSelected.length]);

 const handleHostMarkSlotBooked = async (_e, resolvedAadharPhoto) => {
 if (isUserRequestSelection && isExpiredRequest) {
 showToast('Booking request expired', 'error');
 if (onClearRequestedBooking) onClearRequestedBooking();
 return false;
 }
 if (!isPropertyApproved) {
 showToast('Slots locked: Approval pending', 'error');
 return false;
 }
 if (!isRoomSavedToDb) {
 showToast('Update room category first', 'error');
 return false;
 }
 if (!selectedRoomCard || selectedSlotIndices.length === 0) {
 showToast(isMonthly ? 'Select a month' : 'Select a date slot', 'error');
 return false;
 }

 const cleanName = hostUserName.trim();
 if (!cleanName) {
 showToast('Enter guest name', 'error');
 return false;
 }
 if (!/^[a-zA-Z\s]{2,50}$/.test(cleanName)) {
 showToast('Name must be letters only', 'error');
 return false;
 }

 const cleanPhone = hostUserPhone.trim().replace(/\D/g, '');
 if (!cleanPhone || cleanPhone.length !== 10) {
 showToast('Enter valid 10-digit mobile', 'error');
 return false;
 }

 const isDuplicatePhone = roomOccupantsList.some((occ) => {
 const p = (occ.phone || occ.userPhone || '').replace(/\D/g, '');
 const isSamePhone = p && p.slice(-10) === cleanPhone.slice(-10);
 if (!isSamePhone) return false;
 if (activeRequestedBooking) {
 const occId = String(occ._id || occ.bookingReferenceId || '');
 const reqId = String(activeRequestedBooking._id || activeRequestedBooking.bookingReferenceId || '');
 if (occId && reqId && occId === reqId) return false;
 }
 return true;
 });
 if (isDuplicatePhone) {
 showToast(`Phone already booked in Room ${selectedRoomCard.roomNumber}`, 'error');
 return false;
 }

 const parsedPaid = parseInt(String(hostPaidAmount).replace(/\D/g, ''), 10);
 const finalAmount = !isNaN(parsedPaid) ? parsedPaid : (reservationDetails?.totalPrice || 0);
 const finalAadharPhoto = resolvedAadharPhoto || hostUserAadharPhoto || '';

 // --- MONTHLY RESERVATION FLOW ---
 if (isMonthly) {
 setIsUpdatingSlot(true);
 try {
 const chosenMonths = sortedSelected.map((idx) => upcomingMonths[idx]?.monthKey).filter(Boolean);
 const cleanEmail = hostUserEmail.trim().toLowerCase() || `${cleanName.toLowerCase().replace(/\s+/g, '')}${cleanPhone.slice(-4)}@stayhub.local`;

 // 1. Update existing booking if activeRequestedBooking, else create offline booking
 try {
 if (activeRequestedBooking?._id) {
 const bookingId = activeRequestedBooking._id;
 const isOnline = activeRequestedBooking.bookingSource === 'ONLINE' || activeRequestedBooking.isOnline === true;
 const isPayOnArrival = ['PAY_ON_ARRIVAL', 'OFFLINE', 'CASH'].includes(String(activeRequestedBooking.paymentMethod || '').toUpperCase());
 const needsOnlinePayment = isOnline && !isPayOnArrival;
 const deadline = new Date(Date.now() + 10 * 60 * 1000);
 await bookingsAPI.updateBookingStatus(bookingId, {
 status: needsOnlinePayment ? 'AWAITING_PAYMENT' : 'CONFIRMED',
 totalAmount: finalAmount,
 fullName: cleanName,
 phone: cleanPhone,
 email: cleanEmail,
 personCount: hostPersonCount,
 gender: hostGender || 'Other',
 approvedAt: new Date().toISOString(),
 paymentDeadline: needsOnlinePayment ? deadline.toISOString() : null,
 paymentStatus: needsOnlinePayment || isPayOnArrival ? 'UNPAID' : 'PAID',
 });
 } else {
 await bookingsAPI.createOfflineBooking({
 hostId: hostProperty?.hostId?._id || hostProperty?.hostId || hostProperty?._id,
 stayId: hostProperty?.stayId || hostProperty?._id,
 hostEmail: hostProperty?.email || hostProperty?.hostEmail || '',
 roomNumber: selectedRoomCard.roomNumber,
 roomType: selectedRoomCard.type || activeCategory?.type || 'Room',
 rateUnit: '/month',
 guestName: cleanName,
 phone: cleanPhone,
 email: cleanEmail,
 aadharPhoto: finalAadharPhoto,
 personCount: hostPersonCount,
 gender: hostGender || 'Other',
 bookedDates: chosenMonths,
 totalAmount: finalAmount,
 stayTitle: hostProperty?.propertyName || hostProperty?.title || 'Room Reservation',
 });
 }
 } catch (apiErr) {
 console.error('Booking collection write error:', apiErr);
 showToast(apiErr.message || 'Failed to save booking', 'error');
 setIsUpdatingSlot(false);
 return false;
 }

 // Booking is saved to single source of truth (bookings collection)
 showToast(
 activeRequestedBooking
 ? `Request confirmed: ${cleanName}`
 : `Month reserved: ${cleanName}`,
 'success'
 );
 if (activeRequestedBooking && onClearRequestedBooking) {
 onClearRequestedBooking();
 }
 setSelectedSlotIndices([]);
 setHostUserName('');
 setHostUserPhone('');
 setHostUserEmail('');
 setHostUserAadharPhoto('');
 setHostPaidAmount('');
 setHostPersonCount(1);
 setActiveRightPanelTab('occupants');

 try {
 window.dispatchEvent(new CustomEvent('stayhub_slots_updated', { detail: { sender: 'HostDashboard' } }));
 } catch {
 /* ignore */
 }

 if (typeof onRefreshBookings === 'function') {
 onRefreshBookings();
 }
 return true;
 } catch (err) {
 console.error('Error marking room as booked:', err);
 showToast('Could not book month', 'error');
 return false;
 } finally {
 setIsUpdatingSlot(false);
 }
 }

 // --- NIGHTLY RESERVATION FLOW ---
 setIsUpdatingSlot(true);
 try {
 const chosenDates = sortedSelected.map((idx) => upcomingWeek[idx]?.fullISO).filter(Boolean);
 const cleanEmail = hostUserEmail.trim().toLowerCase() || `${cleanName.toLowerCase().replace(/\s+/g, '')}${cleanPhone.slice(-4)}@stayhub.local`;

 // 1. Update existing booking if activeRequestedBooking, else create offline booking
 try {
 if (activeRequestedBooking?._id) {
 const bookingId = activeRequestedBooking._id;
 const isOnline = activeRequestedBooking.bookingSource === 'ONLINE' || activeRequestedBooking.isOnline === true;
 const isPayOnArrival = ['PAY_ON_ARRIVAL', 'OFFLINE', 'CASH'].includes(String(activeRequestedBooking.paymentMethod || '').toUpperCase());
 const needsOnlinePayment = isOnline && !isPayOnArrival;
 const deadline = new Date(Date.now() + 10 * 60 * 1000);
 await bookingsAPI.updateBookingStatus(bookingId, {
 status: needsOnlinePayment ? 'AWAITING_PAYMENT' : 'CONFIRMED',
 totalAmount: finalAmount,
 fullName: cleanName,
 phone: cleanPhone,
 email: cleanEmail,
 personCount: hostPersonCount,
 gender: hostGender || 'Other',
 approvedAt: new Date().toISOString(),
 paymentDeadline: needsOnlinePayment ? deadline.toISOString() : null,
 paymentStatus: needsOnlinePayment || isPayOnArrival ? 'UNPAID' : 'PAID',
 });
 } else {
 await bookingsAPI.createOfflineBooking({
 hostId: hostProperty?.hostId?._id || hostProperty?.hostId || hostProperty?._id,
 stayId: hostProperty?.stayId || hostProperty?._id,
 hostEmail: hostProperty?.email || hostProperty?.hostEmail || '',
 roomNumber: selectedRoomCard.roomNumber,
 roomType: selectedRoomCard.type || activeCategory?.type || 'Room',
 rateUnit: '/night',
 guestName: cleanName,
 phone: cleanPhone,
 email: cleanEmail,
 aadharPhoto: finalAadharPhoto,
 personCount: hostPersonCount,
 gender: hostGender || 'Other',
 bookedDates: chosenDates,
 totalAmount: finalAmount,
 stayTitle: hostProperty?.propertyName || hostProperty?.title || 'Room Reservation',
 });
 }
 } catch (apiErr) {
 console.error('Booking collection write error:', apiErr);
 showToast(apiErr.message || 'Failed to save booking', 'error');
 setIsUpdatingSlot(false);
 return false;
 }

 // Booking is saved to single source of truth (bookings collection)
 showToast(
 activeRequestedBooking
 ? `Request approved: ${cleanName}`
 : `Slot reserved: ${cleanName}`,
 'success'
 );
 if (activeRequestedBooking && onClearRequestedBooking) {
 onClearRequestedBooking();
 }
 setSelectedSlotIndices([]);
 setHostUserName('');
 setHostUserPhone('');
 setHostUserEmail('');
 setHostUserAadharPhoto('');
 setHostPaidAmount('');
 setHostPersonCount(1);
 setActiveRightPanelTab('occupants');

 try {
 window.dispatchEvent(new CustomEvent('stayhub_slots_updated', { detail: { sender: 'HostDashboard' } }));
 } catch {
 /* ignore */
 }

 if (typeof onRefreshBookings === 'function') {
 onRefreshBookings();
 }
 return true;
 } catch (err) {
 console.error('Error marking room as booked:', err);
 showToast('Could not book slot', 'error');
 return false;
 } finally {
 setIsUpdatingSlot(false);
 }
 };

 const handleApproveCheckout = async (occupant) => {
 setIsUpdatingSlot(true);
 setConfirmDeleteId(null);
 setConfirmModalDelete(false);

 const occupantId = occupant._id || occupant.bookingId || occupant.bookingReferenceId || occupant.slotBookingId;
 const phone = occupant.phone || occupant.userPhone || occupant.guestPhone || '';
 const cleanPhone = String(phone).replace(/\D/g, '').slice(-10);
 const roomNum = selectedRoomCard?.roomNumber || occupant.roomNumber || '';
 const rawRoom = String(roomNum).replace(/[^0-9]/g, '');

 // 1. Optimistically remove from local state so slots and occupants list are freed up immediately (0ms)
 if (typeof setGuests === 'function') {
 setGuests((prev) =>
 prev.map((g) => {
 const gId = g._id || g.bookingId || g.bookingReferenceId;
 const isMatch = Boolean(
 (occupantId && gId && (gId === occupantId || String(gId) === String(occupantId))) ||
 (occupant.bookingReferenceId && g.bookingReferenceId === occupant.bookingReferenceId) ||
 (cleanPhone && rawRoom && String(g.userPhone || g.phone || g.guestPhone || '').replace(/\D/g, '').slice(-10) === cleanPhone && String(g.roomNumber || '').replace(/[^0-9]/g, '') === rawRoom)
 );
 return isMatch ? { ...g, status: 'CHECKED_OUT' } : g;
 })
 );
 }

 try {
 const targetBookingId =
 occupant.bookingReferenceId ||
 occupant._id ||
 occupant.slotBookingId;

 if (targetBookingId && !String(targetBookingId).startsWith('res_')) {
 await bookingsAPI.checkoutBooking(targetBookingId).catch(async () => {
 await bookingsAPI.updateBookingStatus(targetBookingId, { status: 'CHECKED_OUT' }).catch(() => {});
 });
 }

 await bookingsAPI
 .checkoutOccupant({
 hostEmail: hostProperty?.email || hostProperty?.hostEmail,
 roomNumber: roomNum,
 roomId: selectedRoomCard?._id || selectedRoomCard?._id,
 propertyId: hostProperty?._id,
 stayId: hostProperty?.stayId || hostProperty?._id,
 hostId: hostProperty?.hostId?._id || hostProperty?.hostId || hostProperty?._id,
 occupantId: occupant._id,
 bookingId: occupant.bookingId || occupant._id,
 slotBookingId: occupant.slotBookingId || occupant._id,
 bookingReferenceId: occupant.bookingReferenceId,
 phone: cleanPhone || phone,
 name: occupant.name || occupant.guestName || occupant.userName,
 userName: occupant.name || occupant.guestName || occupant.userName,
 })
 .catch((err) => console.warn('Checkout database notice:', err));

 showToast('Guest checked out', 'success');
 setSelectedSlotIndices([]);

 if (
 selectedOccupantForModal &&
 (selectedOccupantForModal._id === occupant._id ||
 selectedOccupantForModal.phone === occupant.phone)
 ) {
 setSelectedOccupantForModal(null);
 setIsModalEditing(false);
 }

 try {
 window.dispatchEvent(new CustomEvent('stayhub_slots_updated', { detail: { sender: 'HostDashboard' } }));
 window.dispatchEvent(new CustomEvent('stayhub_rooms_updated', { detail: { sender: 'HostDashboard' } }));
 window.dispatchEvent(new CustomEvent('stayhub_admin_sync', { detail: { sender: 'HostDashboard' } }));
 localStorage.setItem('stayhub_admin_sync_ts', String(Date.now()));
 if (typeof BroadcastChannel !== 'undefined') {
 const bc = new BroadcastChannel('stayhub_live_channel');
 bc.postMessage({ type: 'HOST_UPDATED', hostId: hostProperty?._id, sender: 'HostDashboard' });
 bc.close();
 }
 } catch {
 /* ignore */
 }

 if (typeof onRefreshBookings === 'function') {
 onRefreshBookings();
 }
 } catch (err) {
 console.error('Check-out error:', err);
 showToast('Check-out failed', 'error');
 } finally {
 setIsUpdatingSlot(false);
 }
 };

 const handleOpenOccupantModal = (occupant) => {
 if (!occupant) return;
 const cleanDigits = (occupant.phone || occupant.userPhone || '').replace(/\D/g, '').slice(-10);
 const matchedGuest = (Array.isArray(guests) ? guests : []).find((g) => {
 const gId = g._id || g.id || g.bookingReferenceId;
 const occId = occupant._id || occupant.id || occupant.bookingId || occupant.bookingReferenceId;
 if (gId && occId && String(gId) === String(occId)) return true;
 if (g.bookingReferenceId && occupant.bookingReferenceId && String(g.bookingReferenceId) === String(occupant.bookingReferenceId)) return true;
 const gDigits = (g.phone || g.userPhone || '').replace(/\D/g, '').slice(-10);
 if (cleanDigits && gDigits && cleanDigits === gDigits) return true;
 return false;
 });

 const fullOccupant = {
 ...(matchedGuest || {}),
 ...occupant,
 checkInCode: (occupant.bookingSource === 'OFFLINE_HOST' || occupant.isOffline || occupant.paymentMethod === 'OFFLINE' || matchedGuest?.bookingSource === 'OFFLINE_HOST' || matchedGuest?.paymentMethod === 'OFFLINE') ? '' : (occupant.checkInCode || matchedGuest?.checkInCode || ''),
 aadharPhoto:
 occupant.aadharPhoto ||
 occupant.guestAadharPhoto ||
 matchedGuest?.aadharPhoto ||
 matchedGuest?.guestAadharPhoto ||
 '',
 guestAadharPhoto:
 occupant.guestAadharPhoto ||
 occupant.aadharPhoto ||
 matchedGuest?.guestAadharPhoto ||
 matchedGuest?.aadharPhoto ||
 '',
 totalAmount:
 occupant.totalAmount !== undefined
 ? occupant.totalAmount
 : matchedGuest?.totalAmount !== undefined
 ? matchedGuest.totalAmount
 : occupant.paidAmount || matchedGuest?.paidAmount || 0,
 bookingReferenceId: occupant.bookingReferenceId || matchedGuest?.bookingReferenceId || '',
 };

 setSelectedOccupantForModal(fullOccupant);
 setIsModalEditing(false);
 setConfirmModalDelete(false);
 setModalName(fullOccupant.name || '');
 setModalPhone((fullOccupant.phone || fullOccupant.userPhone || '').replace(/\D/g, '').slice(-10));
 setModalEmail(
 fullOccupant.email && !fullOccupant.email.includes('@stayhub.local')
 ? fullOccupant.email
 : fullOccupant.userEmail || ''
 );
 setModalPaidAmount(fullOccupant.totalAmount !== undefined ? String(fullOccupant.totalAmount) : '0');
 setModalGender(fullOccupant.gender || 'Male');
 };

 const handleCloseOccupantModal = () => {
 setSelectedOccupantForModal(null);
 setIsModalEditing(false);
 setConfirmModalDelete(false);
 };

 const handleStartEditFromModal = () => {
 setIsModalEditing(true);
 };

 const handleCancelEditFromModal = () => {
 setIsModalEditing(false);
 if (selectedOccupantForModal) {
 setModalName(selectedOccupantForModal.name || '');
 setModalPhone((selectedOccupantForModal.phone || selectedOccupantForModal.userPhone || '').replace(/\D/g, '').slice(-10));
 setModalEmail(
 selectedOccupantForModal.email && !selectedOccupantForModal.email.includes('@stayhub.local')
 ? selectedOccupantForModal.email
 : selectedOccupantForModal.userEmail || ''
 );
 setModalPaidAmount(selectedOccupantForModal.totalAmount !== undefined ? String(selectedOccupantForModal.totalAmount) : '0');
 setModalGender(selectedOccupantForModal.gender || 'Male');
 }
 };

 const handleSaveModalEdit = async (e) => {
 if (e && e.preventDefault) e.preventDefault();
 if (!selectedOccupantForModal) return;

 const cleanName = modalName.trim();
 if (!cleanName) {
 showToast('Enter occupant name', 'error');
 return;
 }

 const cleanPhone = modalPhone.trim().replace(/\D/g, '');
 if (!cleanPhone || cleanPhone.length !== 10) {
 showToast('Enter valid 10-digit mobile', 'error');
 return;
 }

 const isDuplicateOther = roomOccupantsList.some((occ) => {
 if (occ._id === (selectedOccupantForModal?._id || selectedOccupantForModal?._id)) return false;
 const p = (occ.phone || occ.userPhone || '').replace(/\D/g, '');
 return p && p.slice(-10) === cleanPhone.slice(-10);
 });
 if (isDuplicateOther) {
 showToast(`Phone already exists in Room ${selectedRoomCard.roomNumber}`, 'error');
 return;
 }

 const parsedModalAmount = parseInt(String(modalPaidAmount).replace(/\D/g, ''), 10) || 0;
 const cleanModalPhone = (selectedOccupantForModal.phone || selectedOccupantForModal.userPhone || '').replace(/\D/g, '').slice(-10);

 setIsSavingModalOccupant(true);
 try {
 const cleanEmail =
 modalEmail.trim().toLowerCase() ||
 `${cleanName.toLowerCase().replace(/\s+/g, '')}${cleanPhone.slice(-4)}@stayhub.local`;

 // Save occupant details directly to single source of truth (bookings collection)
 const targetDates = Array.isArray(selectedOccupantForModal.bookedDates)
 ? selectedOccupantForModal.bookedDates
 : [];
 const matchingGuest = guests.find(
 (g) =>
 (selectedOccupantForModal.bookingReferenceId &&
 g.bookingReferenceId === selectedOccupantForModal.bookingReferenceId) ||
 (selectedOccupantForModal._id &&
 (g._id === selectedOccupantForModal._id ||
 
 g.slotBookingId === selectedOccupantForModal._id)) ||
 (g.phone && selectedOccupantForModal.phone &&
 g.phone.replace(/\D/g, '').slice(-10) === cleanModalPhone) ||
 (g.roomNumber &&
 selectedRoomCard.roomNumber &&
 String(g.roomNumber) === String(selectedRoomCard.roomNumber) &&
 Array.isArray(g.bookedDates) &&
 g.bookedDates.some((d) => targetDates.includes(d)))
 );

 const targetBookingId =
 matchingGuest?._id ||
 matchingGuest?._id ||
 matchingGuest?.bookingReferenceId ||
 selectedOccupantForModal.bookingReferenceId ||
 selectedOccupantForModal._id;

 if (targetBookingId) {
 await bookingsAPI
 .updateBookingStatus(targetBookingId, {
 userName: cleanName,
 fullName: cleanName,
 guestName: cleanName,
 phone: cleanPhone,
 userPhone: cleanPhone,
 guestPhone: cleanPhone,
 email: cleanEmail,
 userEmail: cleanEmail,
 guestEmail: cleanEmail,
 gender: modalGender,
 totalAmount: parsedModalAmount,
 status: matchingGuest?.status || 'CONFIRMED',
 hostEmail: hostProperty?.email,
 })
 .catch((err) => console.warn('Save booking status error:', err));
 }

 setSelectedOccupantForModal((prev) => ({
 ...prev,
 name: cleanName,
 phone: cleanPhone,
 userPhone: cleanPhone,
 email: cleanEmail,
 userEmail: cleanEmail,
 gender: modalGender,
 totalAmount: parsedModalAmount,
 }));

 setIsModalEditing(false);
 showToast('Occupant updated', 'success');

 try {
 window.dispatchEvent(new CustomEvent('stayhub_slots_updated', { detail: { sender: 'HostDashboard' } }));
 } catch {
 /* ignore */
 }

 if (typeof onRefreshBookings === 'function') {
 onRefreshBookings();
 }
 } catch (err) {
 console.error('Error saving occupant edit:', err);
 showToast('Failed to update occupant', 'error');
 } finally {
 setIsSavingModalOccupant(false);
 }
 };

 const handleRemoveOccupant = async (occupant) => {
 setIsUpdatingSlot(true);
 setConfirmDeleteId(null);

 const occupantId = occupant._id || occupant.bookingId || occupant.bookingReferenceId || occupant.slotBookingId;
 const phone = occupant.phone || occupant.userPhone || occupant.guestPhone || '';
 const cleanPhone = String(phone).replace(/\D/g, '').slice(-10);
 const roomNum = selectedRoomCard?.roomNumber || occupant.roomNumber || '';
 const rawRoom = String(roomNum).replace(/[^0-9]/g, '');
 const occName = String(occupant.name || occupant.userName || occupant.guestName || '').trim().toLowerCase();

 // 1. Optimistically remove from local state so slots are freed up immediately
 if (typeof setGuests === 'function') {
 setGuests((prev) =>
 prev.filter((g) => {
 const gId = g._id || g.bookingId || g.bookingReferenceId;
 if (occupantId && gId && (gId === occupantId || String(gId) === String(occupantId))) return false;
 if (occupant.bookingReferenceId && g.bookingReferenceId === occupant.bookingReferenceId) return false;
 const gPhone = String(g.userPhone || g.phone || g.guestPhone || '').replace(/\D/g, '').slice(-10);
 const gRoom = String(g.roomNumber || '').replace(/[^0-9]/g, '');
 if (cleanPhone && rawRoom && gPhone === cleanPhone && gRoom === rawRoom) return false;
 if (occName && (cleanPhone ? gPhone === cleanPhone : true) && (rawRoom ? gRoom === rawRoom : true)) {
 const gName = String(g.userName || g.name || g.guestName || '').trim().toLowerCase();
 if (gName && gName === occName) return false;
 }
 return true;
 })
 );
 }

 try {
 // 2. Remove from database
 await bookingsAPI
 .removeOccupantBooking({
 hostEmail: hostProperty?.email || hostProperty?.hostEmail,
 roomNumber: roomNum,
 roomId: selectedRoomCard?._id || selectedRoomCard?._id,
 propertyId: hostProperty?._id,
 stayId: hostProperty?.stayId || hostProperty?._id,
 hostId: hostProperty?.hostId?._id || hostProperty?.hostId || hostProperty?._id,
 occupantId: occupant._id,
 bookingId: occupant.bookingId || occupant._id,
 slotBookingId: occupant.slotBookingId || occupant._id,
 bookingReferenceId: occupant.bookingReferenceId,
 phone: cleanPhone || phone,
 name: occupant.name || occupant.guestName || occupant.userName,
 userName: occupant.name || occupant.guestName || occupant.userName,
 })
 .catch((err) => console.warn('Remove occupant database error:', err));

 const targetBookingId =
 occupant.bookingReferenceId ||
 occupant._id ||
 occupant.slotBookingId;

 if (targetBookingId && !String(targetBookingId).startsWith('res_')) {
 await bookingsAPI.deleteBooking(targetBookingId).catch(() => {});
 }

 showToast('Occupant removed', 'success');
 setSelectedSlotIndices([]);

 if (
 selectedOccupantForModal &&
 (selectedOccupantForModal._id === occupant._id ||
 selectedOccupantForModal.phone === occupant.phone)
 ) {
 setSelectedOccupantForModal(null);
 setIsModalEditing(false);
 }

 try {
 window.dispatchEvent(new CustomEvent('stayhub_slots_updated', { detail: { sender: 'HostDashboard' } }));
 window.dispatchEvent(new CustomEvent('stayhub_rooms_updated', { detail: { sender: 'HostDashboard' } }));
 window.dispatchEvent(new CustomEvent('stayhub_admin_sync', { detail: { sender: 'HostDashboard' } }));
 localStorage.setItem('stayhub_admin_sync_ts', String(Date.now()));
 if (typeof BroadcastChannel !== 'undefined') {
 const bc = new BroadcastChannel('stayhub_live_channel');
 bc.postMessage({ type: 'HOST_UPDATED', hostId: hostProperty?._id, sender: 'HostDashboard' });
 bc.close();
 }
 } catch {
 /* ignore */
 }

 if (typeof onRefreshBookings === 'function') {
 onRefreshBookings();
 }
 } catch (err) {
 console.error('Error removing occupant:', err);
 showToast('Failed to remove occupant', 'error');
 } finally {
 setIsUpdatingSlot(false);
 setConfirmModalDelete(false);
 }
 };

 const formatDateTimeWithTiming = (dateVal, timingStr) => {
 if (!dateVal) return '';
 if (typeof dateVal === 'string' && dateVal.includes('(') && dateVal.includes(')')) {
 return dateVal;
 }

 const d = typeof dateVal === 'string' ? new Date(dateVal) : dateVal;
 if (!d || isNaN(d.getTime())) return String(dateVal || '');

 // If date was an ISO string ending with 'Z' and has hour 23 or 0:
 // UTC interpretation ensures calendar date stability across positive UTC timezones (+5:30 IST)
 const isIsoUTC = typeof dateVal === 'string' && dateVal.endsWith('Z');
 const useUTC =
 isIsoUTC &&
 (d.getUTCHours() === 23 || d.getUTCHours() === 0 || d.getUTCHours() === 11 || d.getUTCHours() === 12);

 const dayName = d.toLocaleDateString('en-US', {
 timeZone: useUTC ? 'UTC' : undefined,
 weekday: 'short',
 });
 const dateNum = useUTC ? d.getUTCDate() : d.getDate();
 const monthName = d.toLocaleDateString('en-US', {
 timeZone: useUTC ? 'UTC' : undefined,
 month: 'short',
 });
 const yearNum = useUTC ? d.getUTCFullYear() : d.getFullYear();
 return `${dayName} ${dateNum} ${monthName} ${yearNum} (${timingStr})`;
 };

 const modalStayInfo = useMemo(() => {
 if (!selectedOccupantForModal) return null;
 const occ = selectedOccupantForModal;

 const isMonthlyOccupant =
 isMonthly ||
 String(occ.rateUnit || '').toLowerCase().includes('month');

 const rawIn = occ.checkInISO || occ.checkIn;
 const rawOut = occ.checkOutISO || occ.checkOut;

 let checkInFormatted = 'Move-in date';
 let checkOutFormatted = 'Departure date';
 let durationLabel = occ.durationDisplay || '';
 let datesList = '';
 let datesArray = [];

 if (rawIn && rawOut) {
 const inD = new Date(rawIn);
 const outD = new Date(rawOut);

 if (!isNaN(inD.getTime()) && !isNaN(outD.getTime())) {
 if (isMonthlyOccupant) {
 // Dynamic month count from timestamps: (endYear - startYear)*12 + (endMonth - startMonth) + 1
 const count = Math.max(
 1,
 (outD.getUTCFullYear() - inD.getUTCFullYear()) * 12 +
 (outD.getUTCMonth() - inD.getUTCMonth()) + 1
 );
 durationLabel = `${count} ${count === 1 ? 'Month' : 'Months'}`;
 checkInFormatted = formatDateTimeWithTiming(rawIn, '12:00 AM');
 checkOutFormatted = formatDateTimeWithTiming(rawOut, '11:59 PM');

 // Dynamically generate the months list for the modal from timestamps
 let currM = new Date(Date.UTC(inD.getUTCFullYear(), inD.getUTCMonth(), 1));
 const endM = new Date(Date.UTC(outD.getUTCFullYear(), outD.getUTCMonth(), 1));
 while (currM <= endM) {
 datesArray.push(
 currM.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', year: 'numeric' })
 );
 currM.setUTCMonth(currM.getUTCMonth() + 1);
 }
 datesList = datesArray.join(', ');
 } else {
 // Dynamic night count from timestamps: Math.round((end - start) / 24h)
 const count = Math.max(1, Math.round((outD.getTime() - inD.getTime()) / (1000 * 60 * 60 * 24)));
 durationLabel = `${count} ${count === 1 ? 'Night' : 'Nights'}`;
 checkInFormatted = formatDateTimeWithTiming(rawIn, '12:00 PM');
 checkOutFormatted = formatDateTimeWithTiming(rawOut, '11:59 AM');

 // Dynamically generate the nights list for the modal from timestamps
 let currD = new Date(Date.UTC(inD.getUTCFullYear(), inD.getUTCMonth(), inD.getUTCDate()));
 const endD = new Date(Date.UTC(outD.getUTCFullYear(), outD.getUTCMonth(), outD.getUTCDate()));
 while (currD < endD) {
 datesArray.push(
 currD.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })
 );
 currD.setUTCDate(currD.getUTCDate() + 1);
 }
 datesList = datesArray.join(', ');
 }
 }
 } else {
 if (rawIn) {
 checkInFormatted = formatDateTimeWithTiming(rawIn, isMonthlyOccupant ? '12:00 AM' : '12:00 PM');
 }
 if (rawOut) {
 checkOutFormatted = formatDateTimeWithTiming(rawOut, isMonthlyOccupant ? '11:59 PM' : '11:59 AM');
 }
 }

 return {
 durationLabel: durationLabel || (isMonthlyOccupant ? '1 Month' : '1 Night'),
 checkInFormatted,
 checkOutFormatted,
 datesList,
 datesArray,
 };
 }, [selectedOccupantForModal, isMonthly]);


  return {
    selectedOccupantForModal,
    setSelectedOccupantForModal,
    isModalEditing,
    setIsModalEditing,
    modalName,
    modalPhone,
    modalEmail,
    setModalEmail,
    modalPaidAmount,
    setModalPaidAmount,
    modalGender,
    setModalGender,
    isSavingModalOccupant,
    confirmDeleteId,
    setConfirmDeleteId,
    confirmModalDelete,
    setConfirmModalDelete,
    handleModalNameChange,
    handleModalPhoneChange,
    handleToggleSlotDay,
    handleToggleSlotMonth,
    handleHostPersonCountChange,
    handleHostMarkSlotBooked,
    handleApproveCheckout,
    handleOpenOccupantModal,
    handleCloseOccupantModal,
    handleStartEditFromModal,
    handleCancelEditFromModal,
    handleSaveModalEdit,
    handleRemoveOccupant,
    modalStayInfo,
    sortedSelected,
    roomDisplay,
    roomTypeDisplay,
    maxAllowedPersons,
    priceDisplay,
    reservationDetails,
  };
}
