import { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { bookingsAPI } from '../../services/api';
import {
 groupDaysByMonth,
 getUpcoming12Months,
 isMonthlyRateUnit,
 getOccupantsForRoomInMonth,
 isBookingRequestExpired,
} from '../../utils/dateUtils';

import { HostScheduleCalendar } from './schedule/HostScheduleCalendar';
import { HostOccupantsList } from './schedule/HostOccupantsList';
import { GuestDetailsCard } from '../booking/GuestDetailsCard';
import { DotGridWaveLoader } from '../common/DotGridWaveLoader';
import { useWeeklySlotActions } from './schedule/useWeeklySlotActions';
import { isPerPersonPricing } from '../../utils/priceUtils';

const ResidentIdPassModal = lazy(() =>
 import('./schedule/ResidentIdPassModal').then((m) => ({ default: m.ResidentIdPassModal }))
);

export default function HostWeeklySlotSchedule({
 selectedRoomCard,
 activeCategory,
 upcomingWeek = [],
 guests = [],
 setGuests,
 hostProperty,
 onRefreshBookings,
 showToast = () => {},
 activeRightPanelTab = 'guest',
 setActiveRightPanelTab = () => {},
 requestedUserBooking = null,
 onClearRequestedBooking = () => {},
 selectedBookedGuest = null,
 onClearBookedGuest = () => {},
 isRoomSavedToDb = true,
 isLoadingGuests = false,
 onGoBackToVisited = null,
}) {
 const [selectedSlotIndices, setSelectedSlotIndices] = useState([]);
 const [hostUserName, setHostUserName] = useState('');
 const [hostUserPhone, setHostUserPhone] = useState('');
 const [hostUserEmail, setHostUserEmail] = useState('');
 const [hostUserAadharPhoto, setHostUserAadharPhoto] = useState('');
 const [hostPaidAmount, setHostPaidAmount] = useState('');
 const [hostPersonCount, setHostPersonCount] = useState(1);
 const [hostGender, setHostGender] = useState('Male');
 const [isUpdatingSlot, setIsUpdatingSlot] = useState(false);
 const [selectedMonthIdx, setSelectedMonthIdx] = useState(0);
 const [isAddGuestModalOpen, setIsAddGuestModalOpen] = useState(false);

 const isMonthly = useMemo(
 () => isMonthlyRateUnit(selectedRoomCard?.rateUnit || activeCategory?.rateUnit || hostProperty?.rateUnit),
 [selectedRoomCard?.rateUnit, activeCategory?.rateUnit, hostProperty?.rateUnit]
 );
 const isPropertyApproved = hostProperty?.status === 'Approved';
 const upcomingMonths = useMemo(() => getUpcoming12Months(), []);

 const monthGroups = useMemo(() => groupDaysByMonth(upcomingWeek), [upcomingWeek]);
 const todayISO = upcomingWeek[0]?.fullISO;
 const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

 useEffect(() => {
 if (typeof onRefreshBookings !== 'function') return;
 const handleFocus = () => {
 if (!document.hidden) onRefreshBookings();
 };
 window.addEventListener('focus', handleFocus);
 return () => {
 window.removeEventListener('focus', handleFocus);
 };
 }, [onRefreshBookings]);

 const isTargetRoom = useMemo(() => {
 if (!requestedUserBooking || !selectedRoomCard) return false;
 const reqRoom = String(requestedUserBooking.roomNumber || '').trim().toLowerCase();
 const cardRoom = String(selectedRoomCard.roomNumber || '').trim().toLowerCase();
 if (reqRoom && cardRoom && reqRoom === cardRoom) return true;

 const reqDigits = reqRoom.replace(/[^0-9]/g, '');
 const cardDigits = cardRoom.replace(/[^0-9]/g, '');
 if (reqDigits && cardDigits && reqDigits === cardDigits) return true;

 const reqId = String(requestedUserBooking.roomId || requestedUserBooking.roomCardId || requestedUserBooking.room_id || '');
 const cardId = String(selectedRoomCard._id || '');
 if (reqId && cardId && reqId === cardId) return true;

 return false;
 }, [requestedUserBooking, selectedRoomCard]);

 const isTargetRoomForBooked = useMemo(() => {
 if (!selectedBookedGuest || !selectedRoomCard) return false;
 const reqRoom = String(selectedBookedGuest.roomNumber || '').trim().toLowerCase();
 const cardRoom = String(selectedRoomCard.roomNumber || '').trim().toLowerCase();
 if (reqRoom && cardRoom && reqRoom === cardRoom) return true;

 const reqDigits = reqRoom.replace(/[^0-9]/g, '');
 const cardDigits = cardRoom.replace(/[^0-9]/g, '');
 if (reqDigits && cardDigits && reqDigits === cardDigits) return true;

 const reqId = String(selectedBookedGuest.roomId || selectedBookedGuest.roomCardId || selectedBookedGuest.room_id || '');
 const cardId = String(selectedRoomCard._id || '');
 if (reqId && cardId && reqId === cardId) return true;

 return false;
 }, [selectedBookedGuest, selectedRoomCard]);

 const isUserRequestSelection = Boolean(requestedUserBooking && isTargetRoom);
 const activeRequestedBooking = isTargetRoom ? requestedUserBooking : null;
 const isExpiredRequest = useMemo(() => isBookingRequestExpired(activeRequestedBooking), [activeRequestedBooking]);
 const activeBookedGuest = isTargetRoomForBooked ? selectedBookedGuest : null;

 useEffect(() => {
 if (!activeBookedGuest) return;
 const rawDate = activeBookedGuest.checkInISO || activeBookedGuest.checkIn;
 if (rawDate && Array.isArray(monthGroups)) {
 const d = new Date(rawDate);
 if (!isNaN(d.getTime())) {
 const y = d.getFullYear() < 2025 ? 2026 : d.getFullYear();
 const m = String(d.getMonth() + 1).padStart(2, '0');
 const day = String(d.getDate()).padStart(2, '0');
 const dateISO = `${y}-${m}-${day}`;
 const grpIdx = monthGroups.findIndex((g) => g.days.some((dayObj) => dayObj.fullISO === dateISO));
 if (grpIdx !== -1) {
 // eslint-disable-next-line react-hooks/set-state-in-effect
 setSelectedMonthIdx(grpIdx);
 }
 }
 }
 }, [activeBookedGuest, monthGroups]);

 useEffect(() => {
 if (!isUserRequestSelection) {
 // eslint-disable-next-line react-hooks/set-state-in-effect
 setSelectedSlotIndices([]);
 setHostPaidAmount('');
 setHostUserName('');
 setHostUserPhone('');
 setHostUserEmail('');
 setHostUserAadharPhoto('');
 setHostPersonCount(1);
 setHostGender('Male');
 }
 setSelectedOccupantForModal(null);
 setIsModalEditing(false);
 setConfirmDeleteId(null);
 setConfirmModalDelete(false);
 }, [selectedRoomCard?._id, selectedRoomCard?.roomNumber, isUserRequestSelection]);

 useEffect(() => {
 if (!isUserRequestSelection || !requestedUserBooking) return;

 // 1. Pre-fill guest details from online request
 const cleanName = requestedUserBooking.userName || requestedUserBooking.fullName || requestedUserBooking.guestName || '';
 const cleanPhone = String(requestedUserBooking.phone || requestedUserBooking.guestPhone || requestedUserBooking.userPhone || '').replace(/\D/g, '').slice(-10);
 const cleanEmail = requestedUserBooking.email || requestedUserBooking.guestEmail || requestedUserBooking.userEmail || '';
 const cleanAadharPhoto = requestedUserBooking.aadharPhoto || requestedUserBooking.guestAadharPhoto || '';

 // eslint-disable-next-line react-hooks/set-state-in-effect
 setHostUserName(cleanName);
 setHostUserPhone(cleanPhone);
 setHostUserEmail(cleanEmail);
 setHostUserAadharPhoto(cleanAadharPhoto);
 if (requestedUserBooking.totalAmount !== undefined && requestedUserBooking.totalAmount !== null) {
 setHostPaidAmount(String(requestedUserBooking.totalAmount));
 }
 const reqPersons = Number(requestedUserBooking.personCount) || 1;
 setHostPersonCount(reqPersons);
 if (requestedUserBooking.gender) setHostGender(requestedUserBooking.gender);

 // 2. Select the requested slot schedule
 if (isMonthly) {
 let reqMonths = [];
 if (Array.isArray(requestedUserBooking.bookedMonths) && requestedUserBooking.bookedMonths.length > 0) {
 reqMonths = requestedUserBooking.bookedMonths;
 } else if (requestedUserBooking.checkIn && requestedUserBooking.checkOut) {
 const inD = new Date(requestedUserBooking.checkIn);
 const outD = new Date(requestedUserBooking.checkOut);
 if (!isNaN(inD.getTime()) && !isNaN(outD.getTime())) {
 let curr = new Date(inD.getFullYear(), inD.getMonth(), 1);
 const endM = new Date(outD.getFullYear(), outD.getMonth(), 1);
 while (curr <= endM) {
 const y = curr.getFullYear();
 const m = String(curr.getMonth() + 1).padStart(2, '0');
 reqMonths.push(`${y}-${m}`);
 curr.setMonth(curr.getMonth() + 1);
 }
 }
 }

 const durMatch = String(
 requestedUserBooking.durationDisplay || requestedUserBooking.duration || ''
 ).match(/(\d+)\s*month/i);
 const expectedMonths =
 Number(requestedUserBooking.durationMonths) || (durMatch ? parseInt(durMatch[1], 10) : 0);
 if (expectedMonths > reqMonths.length && (requestedUserBooking.checkIn || reqMonths.length > 0)) {
 const inD = new Date(requestedUserBooking.checkIn || Date.now());
 if (!isNaN(inD.getTime())) {
 reqMonths = [];
 let curr = new Date(inD.getFullYear(), inD.getMonth(), 1);
 for (let i = 0; i < expectedMonths; i++) {
 const y = curr.getFullYear();
 const m = String(curr.getMonth() + 1).padStart(2, '0');
 reqMonths.push(`${y}-${m}`);
 curr.setMonth(curr.getMonth() + 1);
 }
 }
 }

 const matchedMonthIndices = [];
 reqMonths.forEach((mKey) => {
 const foundIdx = upcomingMonths.findIndex((m) => m.monthKey === mKey);
 if (foundIdx !== -1) matchedMonthIndices.push(foundIdx);
 });
 if (matchedMonthIndices.length > 0) {
 setSelectedSlotIndices(matchedMonthIndices);
 }
 } else {
 let reqDates = [];
 if (Array.isArray(requestedUserBooking.bookedDates) && requestedUserBooking.bookedDates.length > 0) {
 reqDates = requestedUserBooking.bookedDates;
 } else if (requestedUserBooking.checkIn && requestedUserBooking.checkOut) {
 const inD = new Date(requestedUserBooking.checkIn);
 const outD = new Date(requestedUserBooking.checkOut);
 if (!isNaN(inD.getTime()) && !isNaN(outD.getTime())) {
 let curr = new Date(inD);
 const endD = new Date(outD);
 while (curr < endD) {
 const y = curr.getFullYear();
 const m = String(curr.getMonth() + 1).padStart(2, '0');
 const d = String(curr.getDate()).padStart(2, '0');
 reqDates.push(`${y}-${m}-${d}`);
 curr.setDate(curr.getDate() + 1);
 }
 if (reqDates.length === 0) {
 const y = inD.getFullYear();
 const m = String(inD.getMonth() + 1).padStart(2, '0');
 const d = String(inD.getDate()).padStart(2, '0');
 reqDates.push(`${y}-${m}-${d}`);
 }
 }
 }

 const matchedDateIndices = [];
 reqDates.forEach((dStr) => {
 const foundIdx = upcomingWeek.findIndex((slot) => slot.fullISO === dStr);
 if (foundIdx !== -1) matchedDateIndices.push(foundIdx);
 });

 if (matchedDateIndices.length > 0) {
 setSelectedSlotIndices(matchedDateIndices);
 const firstSelectedISO = upcomingWeek[matchedDateIndices[0]]?.fullISO;
 if (firstSelectedISO && Array.isArray(monthGroups)) {
 const grpIdx = monthGroups.findIndex((g) => g.days.some((d) => d.fullISO === firstSelectedISO));
 if (grpIdx !== -1) {
 setSelectedMonthIdx(grpIdx);
 }
 }
 }
 }
 }, [requestedUserBooking, isUserRequestSelection, selectedRoomCard?._id, selectedRoomCard?.roomNumber, isMonthly, upcomingMonths, upcomingWeek, monthGroups]);

 const roomBookingInfo = useMemo(() => {
 if (!selectedRoomCard) return { guest: null, bookedDates: new Set(), dateToGuestMap: {}, bookedMonths: new Set(), monthToGuestMap: {}, monthOccupantsMap: {} };
 const rawCardNum = String(selectedRoomCard.roomNumber || '').replace(/[^0-9]/g, '');
 const capacity = Math.max(1, Math.min(10, Number(selectedRoomCard?.capacity) || Number(activeCategory?.capacity) || 1));

 const bookedDates = new Set();
 const dateToGuestMap = {};
 const bookedMonths = new Set();
 const monthToGuestMap = {};
 const monthOccupantsMap = {};
 const monthOccupiedCountMap = {};

 let matchedGuest = null;
 guests.forEach((g) => {
 const gStatus = String(g.status || '').toUpperCase();
 if (gStatus === 'REJECTED' || gStatus === 'CANCELLED' || gStatus === 'CHECKED_OUT' || gStatus.includes('PENDING')) return;
 const gNum = String(g.roomNumber || '').replace(/[^0-9]/g, '');
 if (gNum && rawCardNum && gNum === rawCardNum) {
 if (!matchedGuest) matchedGuest = g;

 const guestObj = {
 ...g,
 _id: g._id || g.id,
 id: g._id || g.id || g.bookingReferenceId,
 bookingId: g.bookingId || g._id || g.bookingReferenceId,
 checkInCode: (g.bookingSource === 'OFFLINE_HOST' || g.source === 'offline' || g.paymentMethod === 'OFFLINE') ? '' : (g.checkInCode || ''),
 userName: g.userName || g.fullName || g.guestName || 'Guest User',
 name: g.userName || g.fullName || g.guestName || 'Guest User',
 userEmail: g.userEmail || g.email || g.guestEmail || '',
 email: g.userEmail || g.email || g.guestEmail || '',
 userPhone: g.userPhone || g.phone || g.guestPhone || '',
 phone: g.userPhone || g.phone || g.guestPhone || '',
 aadharPhoto: g.aadharPhoto || g.guestAadharPhoto || '',
 guestAadharPhoto: g.guestAadharPhoto || g.aadharPhoto || '',
 status: g.status || 'CONFIRMED',
 checkIn: g.checkIn || '',
 checkOut: g.checkOut || '',
 totalAmount: g.totalAmount !== undefined ? g.totalAmount : (g.paidAmount || 0),
 paidAmount: g.paidAmount !== undefined ? g.paidAmount : (g.totalAmount || 0),
 source: g.source || (g.bookingSource === 'OFFLINE_HOST' ? 'offline' : 'booking'),
 bookingSource: g.bookingSource || (g.source === 'offline' ? 'OFFLINE_HOST' : 'ONLINE_USER'),
 isOnline: g.isOnline !== undefined ? g.isOnline : (g.bookingSource !== 'OFFLINE_HOST' && g.source !== 'offline'),
 bookingReferenceId: g.bookingReferenceId,
 personCount: Number(g.personCount) || 1,
 };

 if (Array.isArray(g.bookedMonths) && g.bookedMonths.length > 0) {
 g.bookedMonths.forEach((m) => {
 monthOccupantsMap[m] = [...(monthOccupantsMap[m] || []), guestObj];
 monthOccupiedCountMap[m] = (monthOccupiedCountMap[m] || 0) + (guestObj.personCount || 1);
 if (!monthToGuestMap[m]) monthToGuestMap[m] = guestObj;
 if (monthOccupiedCountMap[m] >= capacity) {
 bookedMonths.add(m);
 }
 });
 }

 const gDates = [];
 const isMonthlyBooking = String(g.rateUnit || '').includes('month') || (Array.isArray(g.bookedMonths) && g.bookedMonths.length > 0);
 if (Array.isArray(g.bookedDates) && g.bookedDates.length > 0) {
 gDates.push(...g.bookedDates);
 } else if ((g.checkInISO || g.checkIn) && (g.checkOutISO || g.checkOut)) {
 const inD = new Date(g.checkInISO || g.checkIn);
 const outD = new Date(g.checkOutISO || g.checkOut);
 if (!isNaN(inD.getTime()) && !isNaN(outD.getTime())) {
 let curr = new Date(Date.UTC(inD.getUTCFullYear(), inD.getUTCMonth(), inD.getUTCDate()));
 const end = new Date(Date.UTC(outD.getUTCFullYear(), outD.getUTCMonth(), outD.getUTCDate()));
 const shouldIncludeEnd = isMonthlyBooking || outD.getUTCHours() >= 18;
 while (shouldIncludeEnd ? curr <= end : curr < end) {
 const y = curr.getUTCFullYear();
 const m = String(curr.getUTCMonth() + 1).padStart(2, '0');
 const d = String(curr.getUTCDate()).padStart(2, '0');
 gDates.push(`${y}-${m}-${d}`);
 curr.setUTCDate(curr.getUTCDate() + 1);
 }
 }
 }

 gDates.forEach((d) => {
 bookedDates.add(d);
 dateToGuestMap[d] = guestObj;
 const mKey = String(d).slice(0, 7);
 if (mKey.length === 7) {
 if (!monthOccupantsMap[mKey] || !monthOccupantsMap[mKey].some((o) => o._id === guestObj._id)) {
 monthOccupantsMap[mKey] = [...(monthOccupantsMap[mKey] || []), guestObj];
 monthOccupiedCountMap[mKey] = (monthOccupiedCountMap[mKey] || 0) + (guestObj.personCount || 1);
 }
 if (!monthToGuestMap[mKey]) {
 monthToGuestMap[mKey] = guestObj;
 }
 if (monthOccupiedCountMap[mKey] >= capacity) {
 bookedMonths.add(mKey);
 }
 }
 });
 }
 });

 return { guest: matchedGuest, bookedDates, dateToGuestMap, bookedMonths, monthToGuestMap, monthOccupantsMap };
 }, [selectedRoomCard, guests, activeCategory]);

 const roomOccupantsList = useMemo(() => {
 if (!selectedRoomCard) return [];
 const list = [];
 const seenBookingIds = new Set();
 const seenKeys = new Set();
 const rawCardNum = String(selectedRoomCard.roomNumber || '').replace(/[^0-9]/g, '');

 guests.forEach((g) => {
 const gStatus = String(g.status || '').toUpperCase();
 if (gStatus === 'REJECTED' || gStatus === 'CANCELLED' || gStatus === 'CHECKED_OUT' || gStatus.includes('PENDING')) return;
 const gNum = String(g.roomNumber || '').replace(/[^0-9]/g, '');
 if (gNum && rawCardNum && gNum === rawCardNum) {
 const dates = Array.isArray(g.bookedDates) && g.bookedDates.length > 0
 ? g.bookedDates
 : (g.checkInISO && g.checkOutISO ? [g.checkInISO] : []);
 const months = Array.isArray(g.bookedMonths) ? g.bookedMonths : [];
 const mail = g.userEmail || g.email || g.guestEmail || '';
 const phone = (g.userPhone || g.phone || g.guestPhone || '').trim();
 const cleanDigits = phone.replace(/\D/g, '').slice(-10);
 const uniqueKey = cleanDigits || phone || g.bookingReferenceId || g._id;
 const bId = g._id || g.bookingReferenceId;

 if (!seenKeys.has(uniqueKey) && !seenBookingIds.has(bId)) {
 seenKeys.add(uniqueKey);
 if (bId) seenBookingIds.add(bId);
 list.push({
 ...g,
 _id: g._id || bId,
 id: bId,
 bookingId: g.bookingId || bId,
 checkInCode: (g.bookingSource === 'OFFLINE_HOST' || g.source === 'offline' || g.paymentMethod === 'OFFLINE') ? '' : (g.checkInCode || ''),
 bookingReferenceId: g.bookingReferenceId || (cleanDigits ? `BK-${cleanDigits}` : ''),
 name: g.userName || g.fullName || g.guestName || 'Guest User',
 email: mail,
 phone: phone,
 aadharPhoto: g.aadharPhoto || g.guestAadharPhoto || '',
 guestAadharPhoto: g.guestAadharPhoto || g.aadharPhoto || '',
 personCount: Number(g.personCount) || 1,
 gender: g.gender || '',
 bookedDates: dates,
 bookedMonths: months,
 rateUnit: g.rateUnit,
 checkIn: g.checkIn,
 checkOut: g.checkOut,
 checkInISO: g.checkInISO,
 checkOutISO: g.checkOutISO,
 status: g.status || 'CONFIRMED',
 totalAmount: g.totalAmount !== undefined ? g.totalAmount : (g.paidAmount || 0),
 paidAmount: g.paidAmount !== undefined ? g.paidAmount : (g.totalAmount || 0),
 createdAt: g.createdAt || g.bookingDate,
 bookingSource: g.bookingSource || (g.source === 'offline' ? 'OFFLINE_HOST' : 'ONLINE_USER'),
 isOnline: g.isOnline !== undefined ? g.isOnline : (g.bookingSource !== 'OFFLINE_HOST' && g.source !== 'offline'),
 source: g.source || (g.bookingSource === 'OFFLINE_HOST' ? 'offline' : 'booking'),
 });
 }
 }
 });

 return list;
 }, [selectedRoomCard, guests]);

  const {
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
  } = useWeeklySlotActions({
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
  });

 if (!selectedRoomCard) return null;

 return (
 <div className="w-full flex flex-col justify-center my-auto">
 <div className="grid grid-cols-1 xl:grid-cols-8 gap-gutter-desktop items-start xl:items-start">
 <motion.div layout="position" transition={{ layout: { duration: 0.36, ease: [0.25, 1, 0.5, 1] } }} className="xl:col-span-5 w-full flex flex-col justify-center items-center my-auto min-h-0">
 <HostScheduleCalendar
 isMonthly={isMonthly}
 isPropertyApproved={isPropertyApproved}
 hostProperty={hostProperty}
 roomDisplay={roomDisplay}
 roomTypeDisplay={roomTypeDisplay}
 priceDisplay={priceDisplay}
 reservationDetails={reservationDetails}
 sortedSelected={sortedSelected}
 upcomingMonths={upcomingMonths}
 roomBookingInfo={roomBookingInfo}
 selectedSlotIndices={selectedSlotIndices}
 handleToggleSlotMonth={handleToggleSlotMonth}
 monthGroups={monthGroups}
 selectedMonthIdx={selectedMonthIdx}
 setSelectedMonthIdx={setSelectedMonthIdx}
 upcomingWeek={upcomingWeek}
 WEEKDAYS={WEEKDAYS}
 todayISO={todayISO}
 handleToggleSlotDay={handleToggleSlotDay}
 handleOpenOccupantModal={handleOpenOccupantModal}
 roomOccupantsList={roomOccupantsList}
 isUserRequestSelection={isUserRequestSelection}
 requestedUserBooking={activeRequestedBooking}
 selectedRoomCard={selectedRoomCard}
 activeCategory={activeCategory}
 guests={guests}
 isOccupantModalOpen={Boolean(selectedOccupantForModal)}
 isRoomSavedToDb={isRoomSavedToDb}
 isLoadingGuests={isLoadingGuests}
 onRefreshBookings={onRefreshBookings}
 selectedBookedGuest={activeBookedGuest}
 onClearBookedGuest={onClearBookedGuest}
 onOpenAddGuestModal={() => setIsAddGuestModalOpen(true)}
 />
 </motion.div>

 <div id="room-occupants-section" className="hidden xl:block xl:col-span-3 w-full relative">
 <AnimatePresence mode="wait" initial={false}>
 {activeRightPanelTab === 'guest' ? (
 <motion.div
 key="guest-form-panel"
 initial={{ opacity: 0, y: -10 }}
 animate={{ opacity: 1, y: 0 }}
 exit={{ opacity: 0, y: 6 }}
 transition={{
 duration: 0.14,
 ease: 'easeOut',
 }}
 className="w-full"
 >
 <GuestDetailsCard
 mode="host"
 isPropertyApproved={isPropertyApproved}
 isRoomSavedToDb={isRoomSavedToDb}
 isMonthly={isMonthly}
 roomDisplay={roomDisplay}
 roomTypeDisplay={roomTypeDisplay}
 reservationDetails={reservationDetails}
 guestName={hostUserName}
 setGuestName={setHostUserName}
 guestPhone={hostUserPhone}
 setGuestPhone={setHostUserPhone}
 personCount={hostPersonCount}
 setPersonCount={handleHostPersonCountChange}
 maxAllowedPersons={maxAllowedPersons}
 guestAadharPhoto={hostUserAadharPhoto}
 setGuestAadharPhoto={setHostUserAadharPhoto}
 paidAmount={hostPaidAmount}
 setPaidAmount={setHostPaidAmount}
 submitting={isUpdatingSlot}
 selectedSlotIndices={sortedSelected}
 onSubmit={handleHostMarkSlotBooked}
 isUserRequestSelection={isUserRequestSelection}
 isExpiredRequest={isExpiredRequest}
 requestedUserBooking={activeRequestedBooking}
 onClearRequestedBooking={onClearRequestedBooking}
 onClearForm={() => {
 setSelectedSlotIndices([]);
 setHostUserName('');
 setHostUserPhone('');
 setHostUserEmail('');
 setHostUserAadharPhoto('');
 setHostPaidAmount('');
 setHostPersonCount(1);
 setHostGender('Male');
 if (onClearRequestedBooking) onClearRequestedBooking();
 }}
 />
 </motion.div>
 ) : (
 <motion.div
 key="occupants-list-panel"
 initial={{ opacity: 0, y: -10 }}
 animate={{ opacity: 1, y: 0 }}
 exit={{ opacity: 0, y: 6 }}
 transition={{
 duration: 0.14,
 ease: 'easeOut',
 }}
 className="w-full"
 >
 <HostOccupantsList
 roomDisplay={roomDisplay}
 roomOccupantsList={roomOccupantsList}
 selectedBookedGuest={activeBookedGuest}
 confirmDeleteId={confirmDeleteId}
 setConfirmDeleteId={setConfirmDeleteId}
 isUpdatingSlot={isUpdatingSlot}
 handleRemoveOccupant={handleRemoveOccupant}
 handleOpenOccupantModal={handleOpenOccupantModal}
 handleApproveCheckout={handleApproveCheckout}
 isLoading={isLoadingGuests}
 onAddGuestClick={() => setActiveRightPanelTab('guest')}
 onGoBackToVisited={onGoBackToVisited}
 />
 </motion.div>
 )}
 </AnimatePresence>
 </div>
 </div>

 {/* Native Top-Layer Modal Dialog for Host "Add Guest" matching User Side */}
 <GuestDetailsCard
 mode="host"
 isModal={true}
 isOpen={isAddGuestModalOpen}
 onClose={() => setIsAddGuestModalOpen(false)}
 isPropertyApproved={isPropertyApproved}
 isRoomSavedToDb={isRoomSavedToDb}
 isMonthly={isMonthly}
 roomDisplay={roomDisplay}
 roomTypeDisplay={roomTypeDisplay}
 reservationDetails={reservationDetails}
 guestName={hostUserName}
 setGuestName={setHostUserName}
 guestPhone={hostUserPhone}
 setGuestPhone={setHostUserPhone}
 personCount={hostPersonCount}
 setPersonCount={handleHostPersonCountChange}
 maxAllowedPersons={maxAllowedPersons}
 guestAadharPhoto={hostUserAadharPhoto}
 setGuestAadharPhoto={setHostUserAadharPhoto}
 paidAmount={hostPaidAmount}
 setPaidAmount={setHostPaidAmount}
 submitting={isUpdatingSlot}
 selectedSlotIndices={sortedSelected}
 onSubmit={async (e, resolvedAadharPhoto) => {
 const ok = await handleHostMarkSlotBooked(e, resolvedAadharPhoto);
 if (ok) setIsAddGuestModalOpen(false);
 }}
 isUserRequestSelection={isUserRequestSelection}
 isExpiredRequest={isExpiredRequest}
 requestedUserBooking={activeRequestedBooking}
 onClearRequestedBooking={onClearRequestedBooking}
 onClearForm={() => {
 setSelectedSlotIndices([]);
 setHostUserName('');
 setHostUserPhone('');
 setHostUserEmail('');
 setHostUserAadharPhoto('');
 setHostPaidAmount('');
 setHostPersonCount(1);
 setHostGender('Male');
 if (onClearRequestedBooking) onClearRequestedBooking();
 }}
 />

 {selectedOccupantForModal && (
 <Suspense fallback={<DotGridWaveLoader />}>
 <ResidentIdPassModal
 selectedOccupantForModal={selectedOccupantForModal}
 handleCloseOccupantModal={handleCloseOccupantModal}
 isModalEditing={isModalEditing}
 handleSaveModalEdit={handleSaveModalEdit}
 modalName={modalName}
 handleModalNameChange={handleModalNameChange}
 modalPhone={modalPhone}
 handleModalPhoneChange={handleModalPhoneChange}
 modalPaidAmount={modalPaidAmount}
 setModalPaidAmount={setModalPaidAmount}
 modalEmail={modalEmail}
 setModalEmail={setModalEmail}
 isMonthly={isMonthly}
 modalGender={modalGender}
 setModalGender={setModalGender}
 handleCancelEditFromModal={handleCancelEditFromModal}
 isSavingModalOccupant={isSavingModalOccupant}
 roomDisplay={roomDisplay}
 roomTypeDisplay={roomTypeDisplay}
 modalStayInfo={modalStayInfo}
 confirmModalDelete={confirmModalDelete}
 setConfirmModalDelete={setConfirmModalDelete}
 isUpdatingSlot={isUpdatingSlot}
 handleRemoveOccupant={handleRemoveOccupant}
 handleStartEditFromModal={handleStartEditFromModal}
 />
 </Suspense>
 )}
 </div>
 );
}