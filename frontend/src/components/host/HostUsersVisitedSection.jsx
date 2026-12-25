import { useState, useMemo, useDeferredValue } from 'react';
import { bookingsAPI } from '../../services/api';

import { ResidentIdPassModal } from './schedule/ResidentIdPassModal';

import { VisitedSubNavbar } from './visited/VisitedSubNavbar';
import { PaidUsersList } from './paid/PaidUsersList';
import { isPaidGuest, isOnlineGuest, matchesGuestSearchQuery, getRemainingBalance } from '../../utils/guestFilters';
import { VisitedRequestsView } from './visited/VisitedRequestsView';
import { HostPaymentVerificationModal } from './HostPaymentVerificationModal';
import { CheckInVerificationModal } from './CheckInVerificationModal';
import { broadcastBookingChange } from '../../utils/bookingPayment';
import { useVisitedActions } from './visited/useVisitedActions';
import { RequestConfirmModal } from './visited/RequestConfirmModal';

function extractDateKey(dateVal) {
 if (!dateVal) return '';
 if (Array.isArray(dateVal)) return dateVal.length > 0 ? extractDateKey(dateVal[0]) : '';
 const str = String(dateVal).trim();
 const d = new Date(str);
 if (!isNaN(d.getTime())) {
 const year = d.getFullYear() < 2025 ? 2026 : d.getFullYear();
 const month = String(d.getMonth() + 1).padStart(2, '0');
 const day = String(d.getDate()).padStart(2, '0');
 return `${year}-${month}-${day}`;
 }
 const match = str.match(/(\d{4})-(\d{2})-(\d{2})/);
 if (match) {
 const [, y, m, d] = match;
 const finalYear = parseInt(y, 10) < 2025 ? '2026' : y;
 return `${finalYear}-${m}-${d}`;
 }
 return str;
}

function parseCleanDate(rawStr) {
 if (!rawStr) return null;
 if (rawStr instanceof Date) {
 if (isNaN(rawStr.getTime())) return null;
 const year = rawStr.getFullYear() < 2025 ? 2026 : rawStr.getFullYear();
 return new Date(year, rawStr.getMonth(), rawStr.getDate(), 12, 0, 0);
 }
 if (typeof rawStr === 'string') {
 const trimmed = rawStr.trim();
 const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
 if (isoMatch) {
 const y = Number(isoMatch[1]);
 const m = Number(isoMatch[2]);
 const d = Number(isoMatch[3]);
 const year = y < 2025 ? 2026 : y;
 return new Date(year, m - 1, d, 12, 0, 0);
 }
 }
 const parsed = new Date(rawStr);
 if (!isNaN(parsed.getTime())) {
 const year = parsed.getFullYear() < 2025 ? 2026 : parsed.getFullYear();
 return new Date(year, parsed.getMonth(), parsed.getDate(), 12, 0, 0);
 }
 return null;
}

function formatModalDate(rawDateStr, fallbackTime = '') {
 if (!rawDateStr || rawDateStr === '—') return rawDateStr || '—';
 if (typeof rawDateStr === 'string' && rawDateStr.includes('(') && rawDateStr.includes(')')) {
 return rawDateStr;
 }
 const d = parseCleanDate(rawDateStr);
 if (!d) return String(rawDateStr || '—');
 const dayName = d.toLocaleDateString('en-US', { weekday: 'short' });
 const dateNum = d.getDate();
 const monthName = d.toLocaleDateString('en-US', { month: 'short' });
 const yearNum = d.getFullYear();
 return `${dayName} ${dateNum} ${monthName} ${yearNum}${fallbackTime ? ` (${fallbackTime})` : ''}`;
}

export function HostUsersVisitedSection({
 guests = [],
 setGuests,
 hostProperty,
 showToast = () => {},
 refreshGuests = () => {},
 broadcastStayUpdate = () => {},
 onSelectUserRequest = () => {},
 subTab: externalSubTab,
 setSubTab: externalSetSubTab,
  roomRates = [],
  rooms = [],
}) {
 const [internalSubTab, setInternalSubTab] = useState('requests');
 const activeSubTab = externalSubTab || internalSubTab;

 const handleSubTabChange = (nextTab) => {
 if (typeof externalSetSubTab === 'function') {
 externalSetSubTab(nextTab);
 }
 setInternalSubTab(nextTab);
 setSelectedCategory('ALL');
 setSelectedRoomNumber('ALL');
 };

 const [scope, setScope] = useState('today');
 const handleScopeChange = (nextScope) => {
 setScope(nextScope);
 setSelectedCategory('ALL');
 setSelectedRoomNumber('ALL');
 };
 const [searchQuery, setSearchQuery] = useState('');
 const deferredSearchQuery = useDeferredValue(searchQuery);
 const [selectedCategory, setSelectedCategory] = useState('ALL');
 const [selectedRoomNumber, setSelectedRoomNumber] = useState('ALL');
  const {
    actionLoadingId,
    selectedOccupantForModal,
    isModalEditing,
    setIsModalEditing,
    modalName,
    setModalName,
    modalPhone,
    setModalPhone,
    modalEmail,
    setModalEmail,
    modalPaidAmount,
    setModalPaidAmount,
    modalAdults,
    setModalAdults,
    modalChildren,
    setModalChildren,
    modalGender,
    setModalGender,
    modalStayInfo,
    isSavingModalOccupant,
    confirmModalDelete,
    setConfirmModalDelete,
    isRemovingModalOccupant,
    verifyingPaymentModal,
    setVerifyingPaymentModal,
    checkActionModal,
    setCheckActionModal,
    requestConfirmModal,
    setRequestConfirmModal,
    handleOpenOccupantModal,
    handleCloseOccupantModal,
    handleSaveModalEdit,
    handleRemoveOccupant,
    handleApproveRequest,
    handleAcceptUtr,
    handleRejectRequest,
    handleMarkCheckIn,
    handleMarkCheckOut,
  } = useVisitedActions({
    hostProperty,
    setGuests,
    showToast,
    refreshGuests,
    broadcastStayUpdate,
    parseCleanDate,
    formatModalDate,
  });
 const todayISO = useMemo(() => {
 const d = new Date();
 const year = d.getFullYear();
 const month = String(d.getMonth() + 1).padStart(2, '0');
 const day = String(d.getDate()).padStart(2, '0');
 return `${year}-${month}-${day}`;
 }, []);

 const activeRoomNumbers = useMemo(() => {
 if (!Array.isArray(hostProperty?.rooms)) return new Set();
 return new Set(
 hostProperty.rooms
 .map((rm) => String(rm.roomNumber || '').replace(/[^0-9]/g, ''))
 .filter(Boolean)
 );
 }, [hostProperty]);

 const mergedGuests = useMemo(() => {
 return Array.isArray(guests) ? guests : [];
 }, [guests]);

 const pendingRequests = useMemo(() => {
 return mergedGuests.filter((g) => {
 const isPendingExt = g.activeExtension?.status === 'PENDING_VERIFICATION';
 const effectiveRoom = isPendingExt ? (g.activeExtension?.targetRoomNumber || g.roomNumber) : g.roomNumber;
 const gRoomNum = String(effectiveRoom || '').replace(/[^0-9]/g, '');
 if (activeRoomNumbers.size > 0 && (!gRoomNum || !activeRoomNumbers.has(gRoomNum))) return false;
 if (isPendingExt) return true;
 const st = String(g.status || '').toUpperCase();
 if (st === 'CANCELLED') {
   const dl = g.paymentDeadline ? new Date(g.paymentDeadline).getTime() : 0;
   if (dl) return dl > Date.now();
   const upd = g.updatedAt ? new Date(g.updatedAt).getTime() : 0;
   return Boolean(upd && Date.now() - upd < 10 * 60 * 1000);
 }
 if (st === 'REJECTED' || st === 'EXPIRED' || st === 'CONFIRMED' || st === 'CHECKED_IN') return false;
 return (
 st === 'PENDING HOST APPROVAL' ||
 st === 'PENDING' ||
 st === 'DRAFT' ||
 st === 'PAYMENT_PENDING' ||
 st === 'AWAITING_PAYMENT' ||
 st.includes('PENDING') ||
 st.includes('APPROVAL') ||
 g.upiPayment?.verificationStatus === 'PENDING_VERIFICATION'
 );
 });
 }, [mergedGuests, activeRoomNumbers]);

 const todayPendingRequests = useMemo(() => {
 return pendingRequests.filter((g) => {
 const rawDt =
 g.activeExtension?.status === 'PENDING_VERIFICATION'
 ? (g.activeExtension.submittedAt || g.createdAt || g.date)
 : (g.createdAt || g.checkInISO || g.checkIn || g.date);
 const dKey = extractDateKey(rawDt);
 return dKey === todayISO;
 });
 }, [pendingRequests, todayISO]);

 // Check-ins (All vs Today) - sorted recent / upcoming check-in date first
 const allCheckIns = useMemo(() => {
 return mergedGuests.filter((g) => {
 const st = String(g.status || '').toUpperCase();
 if (
 st === 'REJECTED' ||
 st === 'CANCELLED' ||
 st.includes('PENDING') ||
 st.includes('APPROVAL') ||
 st === 'AWAITING_PAYMENT' ||
 st === 'PAYMENT_PENDING' ||
 st === 'CHECKED_OUT' ||
 st === 'COMPLETED' ||
 st === 'EXPIRED'
 ) return false;

 // Online guests must have verified payment before appearing in check-ins
 if (isOnlineGuest(g) && !isPaidGuest(g)) return false;

 // Remove records already checked in and completely paid from Check-Ins list (shown in Paid list)
 if (st === 'CHECKED_IN' && getRemainingBalance(g) <= 0) return false;

 const gRoomNum = String(g.roomNumber || '').replace(/[^0-9]/g, '');
 if (activeRoomNumbers.size > 0 && (!gRoomNum || !activeRoomNumbers.has(gRoomNum))) return false;

 return Boolean(g.checkIn || g.checkInISO || g.date || g.bookingId || g._id);
 }).sort((a, b) => {
 const dateA = new Date(a.checkInISO || a.checkIn || a.date || 0).getTime();
 const dateB = new Date(b.checkInISO || b.checkIn || b.date || 0).getTime();
 if (!isNaN(dateA) && !isNaN(dateB) && dateA !== dateB) return dateA - dateB;
 return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
 });
 }, [mergedGuests, activeRoomNumbers]);

 const todayCheckIns = useMemo(() => {
 return allCheckIns.filter((g) => {
 const dateSources = [g.checkInISO, g.checkIn].filter(Boolean);
 const isToday = dateSources.some((src) => extractDateKey(src) === todayISO);
 if (isToday) return true;

 if (g.checkIn) {
 const today = new Date();
 const shortMonth = today.toLocaleDateString('en-US', { month: 'short' });
 const dayNum = today.getDate();
 if (g.checkIn.includes(shortMonth) && g.checkIn.includes(String(dayNum))) return true;
 }
 return false;
 });
 }, [allCheckIns, todayISO]);

 // Check-Outs / Departures (All vs Today) - sorted recent / upcoming departure date first
 const allCheckOuts = useMemo(() => {
 return mergedGuests.filter((g) => {
 const st = String(g.status || '').toUpperCase();
 if (
 st === 'REJECTED' ||
 st === 'CANCELLED' ||
 st.includes('PENDING') ||
 st.includes('APPROVAL') ||
 st === 'AWAITING_PAYMENT' ||
 st === 'PAYMENT_PENDING' ||
 st === 'EXPIRED' ||
 st === 'CHECKED_OUT' ||
 st === 'COMPLETED'
 ) return false;

 // Only currently in-house (checked-in) guests can be checked out
 if (st !== 'CHECKED_IN') return false;

 const gRoomNum = String(g.roomNumber || '').replace(/[^0-9]/g, '');
 if (activeRoomNumbers.size > 0 && (!gRoomNum || !activeRoomNumbers.has(gRoomNum))) return false;

 return Boolean(g.checkOut || g.checkOutISO || g.checkIn || g.bookingId || g._id);
 }).sort((a, b) => {
 const dateA = new Date(a.checkOutISO || a.checkOut || a.date || 0).getTime();
 const dateB = new Date(b.checkOutISO || b.checkOut || b.date || 0).getTime();
 if (!isNaN(dateA) && !isNaN(dateB) && dateA !== dateB) return dateA - dateB;
 return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
 });
 }, [mergedGuests, activeRoomNumbers]);

 const todayCheckOuts = useMemo(() => {
 return allCheckOuts.filter((g) => {
 const checkOutKey = extractDateKey(g.checkOutISO || g.checkOut);
 if (checkOutKey === todayISO) return true;

 if (g.checkOut) {
 const today = new Date();
 const shortMonth = today.toLocaleDateString('en-US', { month: 'short' });
 const dayNum = today.getDate();
 if (g.checkOut.includes(shortMonth) && g.checkOut.includes(String(dayNum))) return true;
 }
 return false;
 });
 }, [allCheckOuts, todayISO]);

 // Confirmed Paid Residents (Only verified by host with confirmed payment)
 const activePaidUsers = useMemo(() => {
 return mergedGuests.filter((g) => {
 const gRoom = String(g.roomNumber || '').replace(/[^0-9]/g, '');
 if (activeRoomNumbers.size > 0 && (!gRoom || !activeRoomNumbers.has(gRoom))) return false;
 return isPaidGuest(g);
 });
 }, [mergedGuests, activeRoomNumbers]);

 const activeSubTabGuests = useMemo(() => {
 if (activeSubTab === 'requests') {
 return pendingRequests;
 }
 if (activeSubTab === 'checkout') {
 return scope === 'today' ? todayCheckOuts : allCheckOuts;
 }
 if (activeSubTab === 'paid') {
 return activePaidUsers;
 }
 return scope === 'today' ? todayCheckIns : allCheckIns;
 }, [activeSubTab, scope, pendingRequests, todayCheckOuts, allCheckOuts, todayCheckIns, allCheckIns, activePaidUsers]);

 const visibleCategoriesWithRooms = useMemo(() => {
 const categoryMap = {};

 activeSubTabGuests.forEach((g) => {
 const catName = (g.roomType || 'Standard').trim();
 const rawRoom = String(g.roomNumber || '').replace(/[^0-9]/g, '');

 if (activeRoomNumbers.size > 0 && (!rawRoom || !activeRoomNumbers.has(rawRoom))) return;

 if (!categoryMap[catName]) {
 categoryMap[catName] = { type: catName, rooms: {} };
 }

 if (rawRoom) {
 if (!categoryMap[catName].rooms[rawRoom]) {
 categoryMap[catName].rooms[rawRoom] = {
 roomNumber: rawRoom,
 guestCount: 0,
 primaryGuest: g,
 allGuestsInRoom: [],
 };
 }
 categoryMap[catName].rooms[rawRoom].guestCount += 1;
 categoryMap[catName].rooms[rawRoom].allGuestsInRoom.push(g);
 }
 });

 return Object.values(categoryMap).map((cat) => ({
 type: cat.type,
 rooms: Object.values(cat.rooms),
 }));
 }, [activeSubTabGuests, activeRoomNumbers]);

 const activeRoomCategoryMap = useMemo(() => {
 const map = new Map();
 if (!Array.isArray(hostProperty?.rooms)) return map;
 hostProperty.rooms.forEach((rm) => {
 const rNum = String(rm.roomNumber || '').replace(/[^0-9]/g, '');
 const rType = String(rm.type || '').trim().toLowerCase();
 if (!rNum) return;
 if (!map.has(rNum)) map.set(rNum, new Set());
 if (rType) map.get(rNum).add(rType);
 });
 return map;
 }, [hostProperty]);

 const displayedGuests = useMemo(() => {
 const q = deferredSearchQuery.trim().toLowerCase();
 const cleanSelectedRoom = String(selectedRoomNumber || '').replace(/[^0-9]/g, '');
 const normSelectedCategory = String(selectedCategory || '').trim().toLowerCase();
 const isDuplicateRoomNum = cleanSelectedRoom && (activeRoomCategoryMap.get(cleanSelectedRoom)?.size || 0) > 1;

 const filtered = activeSubTabGuests.filter((g) => {
 const useExtTarget = activeSubTab === 'requests' && g.activeExtension?.status === 'PENDING_VERIFICATION';
 const effectiveRoomType = useExtTarget ? (g.activeExtension?.targetRoomType || g.roomType) : g.roomType;
 const effectiveRoomNumber = useExtTarget ? (g.activeExtension?.targetRoomNumber || g.roomNumber) : g.roomNumber;
 const gRoomType = (effectiveRoomType || 'Standard').trim().toLowerCase();
 const gRoomNumber = String(effectiveRoomNumber || '').replace(/[^0-9]/g, '');

 if (activeRoomNumbers.size > 0 && (!gRoomNumber || !activeRoomNumbers.has(gRoomNumber))) return false;
 if (selectedRoomNumber !== 'ALL') {
 if (gRoomNumber !== cleanSelectedRoom) return false;
 if (isDuplicateRoomNum && selectedCategory !== 'ALL' && gRoomType !== normSelectedCategory) return false;
 } else if (selectedCategory !== 'ALL' && gRoomType !== normSelectedCategory) {
 return false;
 }

 if (q && !matchesGuestSearchQuery(g, q)) {
 return false;
 }

 return true;
 });

 return [...filtered].sort((a, b) => {
 if (activeSubTab === 'checkout') {
 const dateA = new Date(a.checkOutISO || a.checkOut || a.date || 0).getTime();
 const dateB = new Date(b.checkOutISO || b.checkOut || b.date || 0).getTime();
 if (!isNaN(dateA) && !isNaN(dateB) && dateA !== dateB) return dateA - dateB;
 } else if (activeSubTab === 'checkin') {
 const dateA = new Date(a.checkInISO || a.checkIn || a.date || 0).getTime();
 const dateB = new Date(b.checkInISO || b.checkIn || b.date || 0).getTime();
 if (!isNaN(dateA) && !isNaN(dateB) && dateA !== dateB) return dateA - dateB;
 }
 return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
 });
 }, [activeSubTabGuests, activeSubTab, selectedCategory, selectedRoomNumber, activeRoomNumbers, activeRoomCategoryMap, deferredSearchQuery]);

 return (
 <div className="w-full flex-1 lg:min-h-0 flex flex-col lg:space-y-2.5 lg:overflow-hidden">
 {/* Top command bar: segmented scope toggle + calendar date info */}
 {activeSubTab !== 'paid' && (
 <VisitedSubNavbar
 operationTab={activeSubTab}
 setOperationTab={handleSubTabChange}
 scope={scope}
 setScope={handleScopeChange}
 pendingCount={pendingRequests.length}
 todayPendingCount={todayPendingRequests.length}
 todayCheckInCount={todayCheckIns.length}
 allCheckInCount={allCheckIns.length}
 todayCheckOutCount={todayCheckOuts.length}
 allCheckOutCount={allCheckOuts.length}
 paidUsersCount={activePaidUsers.length}
 onResetFilter={() => {
 setSelectedCategory('ALL');
 setSelectedRoomNumber('ALL');
 setSearchQuery('');
 }}
 />
 )}

 {/* When Paid Users is selected, render the dedicated Paid Users Roster */}
 {activeSubTab === 'paid' ? (
 <div className="w-full flex-1 flex flex-col min-h-0 pt-1 overflow-y-auto overscroll-y-contain">
 <PaidUsersList
 guests={activePaidUsers}
 allGuests={mergedGuests}
 setGuests={setGuests}
 hostProperty={hostProperty}
            roomRates={roomRates.length > 0 ? roomRates : hostProperty?.roomRates || []}
            rooms={rooms.length > 0 ? rooms : hostProperty?.rooms || []}
 showToast={showToast}
 refreshGuests={refreshGuests}
 broadcastStayUpdate={broadcastStayUpdate}
 onBack={() => handleSubTabChange('checkin')}
 onSelectUserRequest={onSelectUserRequest}
 />
 </div>
 ) : (
 <div className="w-full flex-1 lg:min-h-0 flex flex-col lg:overflow-hidden">
 <VisitedRequestsView
 subTab={activeSubTab}
 displayedGuests={displayedGuests}
 allRequests={activeSubTabGuests}
 allGuests={mergedGuests}
 categoriesWithRooms={visibleCategoriesWithRooms}
 hostProperty={hostProperty}
						roomRates={roomRates.length > 0 ? roomRates : hostProperty?.roomRates || []}
						rooms={rooms.length > 0 ? rooms : hostProperty?.rooms || []}
 selectedCategory={selectedCategory}
 onSelectCategory={setSelectedCategory}
 selectedRoomNumber={selectedRoomNumber}
 onSelectRoom={setSelectedRoomNumber}
 onResetFilter={() => {
 setSelectedCategory('ALL');
 setSelectedRoomNumber('ALL');
 setSearchQuery('');
 }}
 searchQuery={searchQuery}
 setSearchQuery={setSearchQuery}
 actionLoadingId={actionLoadingId}
 onOpenModal={handleOpenOccupantModal}
 onSelectUserRequest={onSelectUserRequest}
 onApproveRequest={(guest) => setRequestConfirmModal({ guest, action: 'approve' })}
 onAcceptUtr={handleAcceptUtr}
 onRejectRequest={(guest) => setRequestConfirmModal({ guest, action: 'reject' })}
 onMarkCheckIn={handleMarkCheckIn}
 onMarkCheckOut={handleMarkCheckOut}
 onVerifyPayment={(booking, intent = 'verify') =>
   setVerifyingPaymentModal({ booking, initialIntent: intent })
 }
 onSettleBalance={(booking) => setCheckActionModal({ booking, mode: 'settle' })}
 scope={scope}
 />
 </div>
 )}

 {/* UPI Host Payment Verification / Rejection Confirmation Modal */}
 {verifyingPaymentModal?.booking && (
 <HostPaymentVerificationModal
 isOpen={Boolean(verifyingPaymentModal?.booking)}
 booking={verifyingPaymentModal.booking}
 initialIntent={verifyingPaymentModal.initialIntent || 'verify'}
 onClose={() => setVerifyingPaymentModal(null)}
 onSuccess={(updatedServerBooking) => {
 if (updatedServerBooking) {
   setGuests((prev) =>
     prev.map((item) => {
       const match =
         (item._id && item._id === updatedServerBooking._id) ||
         (item.bookingId && item.bookingId === updatedServerBooking._id) ||
         (item.bookingReferenceId &&
           item.bookingReferenceId === updatedServerBooking.bookingReferenceId);
       return match
         ? {
             ...item,
             ...updatedServerBooking,
             bookingId: updatedServerBooking._id || item.bookingId,
             userName: updatedServerBooking.fullName || item.userName,
           }
         : item;
     })
   );
 }
 if (hostProperty?._id) broadcastStayUpdate(hostProperty._id);
 setVerifyingPaymentModal(null);
 refreshGuests();
 }}
 />
 )}

 {/* Guest Check-In / Check-Out Confirmation Modal */}
 {checkActionModal?.booking && (
 <CheckInVerificationModal
 isOpen={Boolean(checkActionModal?.booking)}
 mode={checkActionModal.mode}
 booking={checkActionModal.booking}
 onClose={() => setCheckActionModal(null)}
 onCheckInSuccess={(updatedBooking, nextStatus) => {
 if (updatedBooking && nextStatus) {
 const updatedId = String(updatedBooking._id || updatedBooking.bookingId || '');
 const updatedRef = String(updatedBooking.bookingReferenceId || '');
 setGuests((prev) =>
 prev.map((item) => {
 const itemId = String(item._id || '');
 const itemBookingId = String(item.bookingId || '');
 const itemRef = String(item.bookingReferenceId || '');
 const match =
 (updatedId && (itemId === updatedId || itemBookingId === updatedId)) ||
 (updatedRef && itemRef === updatedRef);
 return match
 ? {
 ...item,
 ...updatedBooking,
 bookingId: updatedBooking._id || item.bookingId,
 status: nextStatus,
 paidAmount:
 updatedBooking.paidAmount !== undefined ? updatedBooking.paidAmount : item.paidAmount,
 balanceDue:
 updatedBooking.balanceDue !== undefined ? updatedBooking.balanceDue : item.balanceDue,
 paymentStatus: updatedBooking.paymentStatus || item.paymentStatus,
 paymentHistory: updatedBooking.paymentHistory || item.paymentHistory,
 lastPaymentVerifiedAt:
 updatedBooking.lastPaymentVerifiedAt || item.lastPaymentVerifiedAt,
 }
 : item;
 })
 );
 }
 if (hostProperty?._id) broadcastStayUpdate(hostProperty._id);
 ['stayhub_slots_updated', 'stayhub_rooms_updated', 'stayhub_admin_sync'].forEach((ev) =>
 window.dispatchEvent(new CustomEvent(ev, { detail: { sender: 'HostDashboard' } }))
 );
 localStorage.setItem('stayhub_admin_sync_ts', String(Date.now()));
 setCheckActionModal(null);
 refreshGuests();
 }}
 />
 )}

 {selectedOccupantForModal && (
 <ResidentIdPassModal
 selectedOccupantForModal={selectedOccupantForModal}
 handleCloseOccupantModal={handleCloseOccupantModal}
 isModalEditing={isModalEditing}
 handleSaveModalEdit={handleSaveModalEdit}
 modalName={modalName}
 handleModalNameChange={(e) => setModalName(e.target.value.replace(/[^a-zA-Z\s]/g, ''))}
 modalPhone={modalPhone}
 handleModalPhoneChange={(e) => setModalPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
 modalPaidAmount={modalPaidAmount}
 setModalPaidAmount={setModalPaidAmount}
 modalEmail={modalEmail}
 setModalEmail={setModalEmail}
 isMonthly={false}
 modalGender={modalGender}
 setModalGender={setModalGender}
 modalAdults={modalAdults}
 setModalAdults={setModalAdults}
 modalChildren={modalChildren}
 setModalChildren={setModalChildren}
 handleCancelEditFromModal={() => setIsModalEditing(false)}
 isSavingModalOccupant={isSavingModalOccupant}
 roomDisplay={selectedOccupantForModal ? `Room-${selectedOccupantForModal.roomNumber || ''}` : ''}
 roomTypeDisplay={selectedOccupantForModal?.roomType || 'Room'}
 modalStayInfo={modalStayInfo}
 confirmModalDelete={confirmModalDelete}
 setConfirmModalDelete={setConfirmModalDelete}
 isUpdatingSlot={isRemovingModalOccupant}
 handleRemoveOccupant={handleRemoveOccupant}
 handleStartEditFromModal={() => setIsModalEditing(true)}
 hostProperty={hostProperty}
 />
 )}

      <RequestConfirmModal
        requestConfirmModal={requestConfirmModal}
        setRequestConfirmModal={setRequestConfirmModal}
        actionLoadingId={actionLoadingId}
        handleApproveRequest={handleApproveRequest}
        handleRejectRequest={handleRejectRequest}
      />
 </div>
 );
}

export default HostUsersVisitedSection;