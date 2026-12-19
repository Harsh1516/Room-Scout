import { useState, useMemo, useDeferredValue, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, XCircle } from 'lucide-react';
import { bookingsAPI, paymentsAPI } from '../../services/api';

const ResidentIdPassModal = lazy(() =>
 import('./schedule/ResidentIdPassModal').then((m) => ({ default: m.ResidentIdPassModal }))
);

import { VisitedSubNavbar } from './visited/VisitedSubNavbar';
import { PaidUsersList } from './paid/PaidUsersList';
import { isPaidGuest, isOnlineGuest, matchesGuestSearchQuery, getRemainingBalance } from '../../utils/guestFilters';
import { VisitedRequestsView } from './visited/VisitedRequestsView';
import { HostPaymentVerificationModal } from './HostPaymentVerificationModal';
import { CheckInVerificationModal } from './CheckInVerificationModal';
import { DotGridWaveLoader } from '../common/DotGridWaveLoader';
import { broadcastBookingChange } from '../../utils/bookingPayment';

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
 const [actionLoadingId, setActionLoadingId] = useState(null);

 // Resident ID Pass Modal state
 const [selectedOccupantForModal, setSelectedOccupantForModal] = useState(null);
 const [isModalEditing, setIsModalEditing] = useState(false);
 const [modalName, setModalName] = useState('');
 const [modalPhone, setModalPhone] = useState('');
 const [modalEmail, setModalEmail] = useState('');
 const [modalPaidAmount, setModalPaidAmount] = useState('');
 const [modalAdults, setModalAdults] = useState(1);
 const [modalChildren, setModalChildren] = useState(0);
 const [modalGender, setModalGender] = useState('Male');
 const [isSavingModalOccupant, setIsSavingModalOccupant] = useState(false);
 const [confirmModalDelete, setConfirmModalDelete] = useState(false);
 const [isRemovingModalOccupant, setIsRemovingModalOccupant] = useState(false);
 const [verifyingPaymentModal, setVerifyingPaymentModal] = useState(null);
 const [checkActionModal, setCheckActionModal] = useState(null);
 const [requestConfirmModal, setRequestConfirmModal] = useState(null);

 // Current Local Date ISO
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
 if (st === 'REJECTED' || st === 'CANCELLED' || st === 'EXPIRED' || st === 'CONFIRMED' || st === 'CHECKED_IN') return false;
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

 const handleOpenOccupantModal = (guestRecord) => {
 if (!guestRecord) return;
 const occ = {
 ...guestRecord,
 name: guestRecord.userName || guestRecord.fullName || guestRecord.guestName || 'Guest User',
 phone: guestRecord.userPhone || guestRecord.phone || guestRecord.guestPhone || '',
 email: guestRecord.userEmail || guestRecord.email || guestRecord.guestEmail || '',
 aadharPhoto: guestRecord.aadharPhoto || guestRecord.guestAadharPhoto || '',
 guestAadharPhoto: guestRecord.guestAadharPhoto || guestRecord.aadharPhoto || '',
 totalAmount: guestRecord.totalAmount !== undefined ? guestRecord.totalAmount : guestRecord.price || 0,
 adults: Number(guestRecord.adults) || 1,
 children: Number(guestRecord.children) || 0,
 gender: guestRecord.guestGender || guestRecord.gender || 'Male',
 status: guestRecord.status || 'CONFIRMED',
 roomNumber: guestRecord.roomNumber,
 roomType: guestRecord.roomType,
 };

 setSelectedOccupantForModal(occ);
 setIsModalEditing(false);
 setConfirmModalDelete(false);
 setModalName(occ.name);
 setModalPhone((occ.phone || '').replace(/\D/g, '').slice(-10));
 setModalEmail(occ.email && !occ.email.includes('@stayhub.local') ? occ.email : '');
 setModalPaidAmount(String(occ.totalAmount || '0'));
 setModalAdults(occ.adults);
 setModalChildren(occ.children);
 setModalGender(occ.gender);
 };

 const handleCloseOccupantModal = () => {
 setSelectedOccupantForModal(null);
 setIsModalEditing(false);
 setConfirmModalDelete(false);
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
 const parsedAmount = parseInt(String(modalPaidAmount).replace(/\D/g, ''), 10) || 0;

 setIsSavingModalOccupant(true);
 try {
 const targetId = selectedOccupantForModal.bookingId || selectedOccupantForModal._id;
 if (targetId) {
 await bookingsAPI.updateBookingStatus(targetId, {
 userName: cleanName,
 fullName: cleanName,
 guestName: cleanName,
 phone: cleanPhone,
 userPhone: cleanPhone,
 email: modalEmail.trim().toLowerCase(),
 userEmail: modalEmail.trim().toLowerCase(),
 adults: modalAdults,
 children: modalChildren,
 gender: modalGender,
 totalAmount: parsedAmount,
 });
 }

 setGuests((prev) =>
 prev.map((g) => {
 const match = (g.bookingId || g._id) === targetId;
 if (match) {
 return {
 ...g,
 userName: cleanName,
 fullName: cleanName,
 phone: cleanPhone,
 userPhone: cleanPhone,
 email: modalEmail,
 userEmail: modalEmail,
 adults: modalAdults,
 children: modalChildren,
 gender: modalGender,
 totalAmount: parsedAmount,
 };
 }
 return g;
 })
 );

 setSelectedOccupantForModal((prev) => ({
 ...prev,
 name: cleanName,
 phone: cleanPhone,
 email: modalEmail,
 adults: modalAdults,
 children: modalChildren,
 gender: modalGender,
 totalAmount: parsedAmount,
 }));

 setIsModalEditing(false);
 showToast('Occupant details updated', 'success');
 refreshGuests();
 } catch (err) {
 console.error('Error saving occupant edit:', err);
 showToast('Failed to update occupant', 'error');
 } finally {
 setIsSavingModalOccupant(false);
 }
 };

 const handleRemoveOccupant = async (occupant) => {
 if (!occupant) return;
 setIsRemovingModalOccupant(true);
 const targetId = occupant.bookingId || occupant._id || occupant.bookingReferenceId;
 const phone = occupant.phone || occupant.userPhone || occupant.guestPhone || '';
 const cleanPhone = String(phone).replace(/\D/g, '').slice(-10);
 const roomNum = occupant.roomNumber || '';
 const rawRoom = String(roomNum).replace(/[^0-9]/g, '');

 // 1. Optimistic local removal
 setGuests((prev) =>
 prev.filter((g) => {
 const gId = g.bookingId || g._id;
 if (targetId && gId && (gId === targetId || String(gId) === String(targetId))) return false;
 if (occupant.bookingReferenceId && g.bookingReferenceId === occupant.bookingReferenceId) return false;
 const gPhone = String(g.userPhone || g.phone || g.guestPhone || '').replace(/\D/g, '').slice(-10);
 const gRoom = String(g.roomNumber || '').replace(/[^0-9]/g, '');
 if (cleanPhone && rawRoom && gPhone === cleanPhone && gRoom === rawRoom) return false;
 return true;
 })
 );

 try {
 await bookingsAPI.removeOccupantBooking({
 hostEmail: hostProperty?.email || hostProperty?.hostEmail,
 roomNumber: roomNum,
 occupantId: targetId,
 bookingId: targetId,
 bookingReferenceId: occupant.bookingReferenceId,
 slotBookingId: occupant.slotBookingId,
 phone: cleanPhone || phone,
 name: occupant.name || occupant.fullName || occupant.guestName || occupant.userName,
 stayId: hostProperty?._id,
 hostId: hostProperty?.hostId?._id || hostProperty?.hostId || hostProperty?._id,
 });

 if (targetId && !String(targetId).startsWith('res_')) {
 await bookingsAPI.deleteBooking(targetId).catch(() => {});
 }

 showToast('Occupant removed', 'success');
 handleCloseOccupantModal();
 refreshGuests();
 const propId = hostProperty?._id;
 if (propId) broadcastStayUpdate(propId);
 broadcastBookingChange({
 bookingId: targetId,
 status: 'REJECTED',
 stayId: propId,
 sender: 'HostReject',
 });
 window.dispatchEvent(new Event('stayhub_rooms_updated'));
 window.dispatchEvent(new CustomEvent('stayhub_admin_sync'));
 localStorage.setItem('stayhub_admin_sync_ts', String(Date.now()));
 } catch (err) {
 console.error('Error removing occupant:', err);
 showToast('Failed to remove occupant', 'error');
 } finally {
 setIsRemovingModalOccupant(false);
 setConfirmModalDelete(false);
 }
 };

 const modalStayInfo = useMemo(() => {
 if (!selectedOccupantForModal) return null;
 const occ = selectedOccupantForModal;
 const isMonthlyGuest = String(occ.rateUnit || '').toLowerCase().includes('month');
 const rawIn = occ.checkInISO || occ.checkIn;
 const rawOut = occ.checkOutISO || occ.checkOut;

 let checkInFormatted = 'Move-in date';
 let checkOutFormatted = 'Departure date';
 let durationLabel = occ.durationDisplay || '';

 if (rawIn && rawOut) {
 const inD = new Date(rawIn);
 const outD = new Date(rawOut);

 if (!isNaN(inD.getTime()) && !isNaN(outD.getTime())) {
 if (isMonthlyGuest) {
 const count = Math.max(
 1,
 (outD.getUTCFullYear() - inD.getUTCFullYear()) * 12 +
 (outD.getUTCMonth() - inD.getUTCMonth()) + 1
 );
 durationLabel = `${count} ${count === 1 ? 'Month' : 'Months'}`;
 checkInFormatted = formatModalDate(rawIn, '12:00 AM');
 checkOutFormatted = formatModalDate(rawOut, '11:59 PM');
 } else {
 const count = Math.max(1, Math.round((outD.getTime() - inD.getTime()) / (1000 * 60 * 60 * 24)));
 durationLabel = `${count} ${count === 1 ? 'Night' : 'Nights'}`;
 checkInFormatted = formatModalDate(rawIn, '12:00 PM');
 checkOutFormatted = formatModalDate(rawOut, '11:59 AM');
 }
 }
 } else {
 if (rawIn) checkInFormatted = formatModalDate(rawIn, isMonthlyGuest ? '12:00 AM' : '12:00 PM');
 if (rawOut) checkOutFormatted = formatModalDate(rawOut, isMonthlyGuest ? '11:59 PM' : '11:59 AM');
 }

 return {
 durationLabel: durationLabel || (isMonthlyGuest ? '1 Month' : '1 Night'),
 checkInFormatted,
 checkOutFormatted,
 };
 }, [selectedOccupantForModal]);

 const handleApproveRequest = async (request) => {
 const bookingId = request.bookingId || request._id;
 if (!bookingId) return;
 setActionLoadingId(bookingId);

 const isOnline =
 request.bookingSource === 'ONLINE' ||
 request.isOnline === true ||
 (request.source === 'booking' && request.bookingSource !== 'OFFLINE_HOST');

 const nextStatus = isOnline ? 'AWAITING_PAYMENT' : 'CONFIRMED';
 const approvedAt = new Date().toISOString();
 const deadline = new Date(Date.now() + 10 * 60 * 1000).toISOString();

 // Optimistically update status so request card immediately animates and transitions
 setGuests((prev) =>
 prev.map((item) =>
 (item.bookingId || item._id) === bookingId
 ? {
 ...item,
 status: nextStatus,
 approvedAt,
 paymentDeadline: isOnline ? deadline : null,
 paymentStatus: isOnline ? 'UNPAID' : 'PAID',
 }
 : item
 )
 );

 try {
 await bookingsAPI.updateBookingStatus(bookingId, {
 status: nextStatus,
 approvedAt,
 paymentDeadline: isOnline ? deadline : null,
 paymentStatus: isOnline ? 'UNPAID' : 'PAID',
 });
 const propId = hostProperty?._id;
 if (propId) broadcastStayUpdate(propId);
 broadcastBookingChange({
 bookingId,
 status: nextStatus,
 paymentDeadline: isOnline ? deadline : null,
 stayId: propId,
 sender: 'HostApproval',
 });

 if (isOnline) {
 showToast(`Room ${request.roomNumber} approved`, 'success');
 } else {
 showToast(`Room ${request.roomNumber} confirmed`, 'success');
 }
 refreshGuests();
 } catch (err) {
 console.error('Error approving request:', err);
 showToast('Failed to approve request', 'error');
 refreshGuests();
 } finally {
 setActionLoadingId(null);
 }
 };

 const handleAcceptUtr = async (request) => {
 const mongoBookingId = request._id || request.bookingId;
 const actionKey = request.bookingId || request._id;
 const isExt = request.activeExtension?.status === 'PENDING_VERIFICATION';
 if (!mongoBookingId) return;
 setActionLoadingId(actionKey);

 try {
 const res = await paymentsAPI.verifyReference({
 bookingId: mongoBookingId,
 action: 'VERIFY',
 verificationNote: isExt
 ? 'Verified Extend Validity UTR by host'
 : 'Verified UTR and accepted by host',
 });

 const updatedServerBooking = res?.booking || null;
 const passKey = res?.checkInCode || updatedServerBooking?.checkInCode || request.checkInCode || '';

 const nextPaymentStatus = updatedServerBooking?.paymentStatus || 'PAID';
 const isAdvanceApproved = nextPaymentStatus === 'PARTIALLY_PAID';

 setGuests((prev) =>
 prev.map((item) => {
 const isTarget =
 (item._id && item._id === request._id) ||
 (item.bookingId && item.bookingId === request.bookingId);
 if (!isTarget) return item;
 if (updatedServerBooking) {
                return {
                  ...item,
                  ...updatedServerBooking,
                  bookingId: updatedServerBooking._id || item.bookingId,
                  userName: updatedServerBooking.fullName || item.userName,
                };
 }
 return {
 ...item,
 status: 'CONFIRMED',
 paymentStatus: nextPaymentStatus,
 checkInCode: passKey,
 upiPayment: {
 ...(item.upiPayment || {}),
 verificationStatus: 'VERIFIED',
 },
 };
 })
 );

 const propId = hostProperty?._id;
 if (propId) broadcastStayUpdate(propId);
 broadcastBookingChange({
 bookingId: mongoBookingId,
 status: updatedServerBooking?.status || 'CONFIRMED',
 paymentStatus: nextPaymentStatus,
 paidAmount: updatedServerBooking?.paidAmount,
 balanceDue: updatedServerBooking?.balanceDue,
 verificationStatus: 'VERIFIED',
 checkInCode: passKey,
 stayId: propId,
 sender: 'HostAcceptUtr',
 });

 showToast(
 res?.isExtension
 ? res?.message || `Validity extended for Room ${updatedServerBooking?.roomNumber || request.roomNumber}`
 : isAdvanceApproved
 ? `₹${Number(updatedServerBooking?.paidAmount || 500).toLocaleString('en-IN')} advance verified! Added to Paid Users (₹${Number(updatedServerBooking?.balanceDue || 0).toLocaleString('en-IN')} due at check-in)`
 : passKey
 ? `UTR accepted! Confirmation & Pass Key (${passKey}) sent`
 : `UTR accepted! Room ${request.roomNumber} confirmed`,
 'success'
 );
 refreshGuests();
 } catch (err) {
 console.error('Error accepting UTR:', err);
 showToast(err?.message || 'Failed to accept UTR', 'error');
 refreshGuests();
 } finally {
 setActionLoadingId(null);
 }
 };

 const handleRejectRequest = async (request) => {
 const bookingId = request.bookingId || request._id;
 const mongoBookingId = request._id || request.bookingId;
 if (!bookingId) return;
 setActionLoadingId(bookingId);

 // If rejecting an Extend Validity UTR, only reject activeExtension (keep active/checked-out stay intact!)
 if (request.activeExtension?.status === 'PENDING_VERIFICATION') {
 setGuests((prev) =>
 prev.map((item) =>
 (item.bookingId || item._id) === bookingId
 ? {
 ...item,
 activeExtension: {
 ...(item.activeExtension || {}),
 status: 'REJECTED',
 rejectionReason: 'Extension UTR could not be verified in host bank statement',
 },
 }
 : item
 )
 );
 try {
 await paymentsAPI.verifyReference({
 bookingId: mongoBookingId,
 action: 'REJECT',
 rejectionReason: 'Extension UTR could not be verified in host bank statement',
 });
 const propId = hostProperty?._id;
 if (propId) broadcastStayUpdate(propId);
 showToast('Extension UTR flagged — resident can re-submit a valid 12-digit UTR', 'info');
 refreshGuests();
 } catch (err) {
 console.error('Error rejecting extension UTR:', err);
 showToast(err?.message || 'Failed to reject extension UTR', 'error');
 refreshGuests();
 } finally {
 setActionLoadingId(null);
 }
 return;
 }

 // Optimistically update status to REJECTED so request card immediately animates and disappears
 setGuests((prev) =>
 prev.map((item) => ((item.bookingId || item._id) === bookingId ? { ...item, status: 'REJECTED' } : item))
 );
 try {
 await bookingsAPI.updateBookingStatus(bookingId, { status: 'REJECTED' });
 const propId = hostProperty?._id;
 if (propId) broadcastStayUpdate(propId);
 broadcastBookingChange({
 bookingId,
 status: 'REJECTED',
 stayId: propId,
 sender: 'HostReject',
 });
 showToast('Request rejected', 'info');
 refreshGuests();
 } catch (err) {
 console.error('Error rejecting request:', err);
 showToast('Failed to reject request', 'error');
 refreshGuests();
 } finally {
 setActionLoadingId(null);
 }
 };

 const handleMarkCheckIn = (booking) => {
 if (!booking) return;
 setCheckActionModal({ booking, mode: 'checkin' });
 };

 const handleMarkCheckOut = (booking) => {
 if (!booking) return;
 setCheckActionModal({ booking, mode: 'checkout' });
 };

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
 <Suspense fallback={<DotGridWaveLoader />}>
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
 />
 </Suspense>
 )}

 {/* Centered Approve / Reject Booking Request Confirmation Modal */}
 {requestConfirmModal?.guest &&
 typeof document !== 'undefined' &&
 createPortal(
 <div
 className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
 onClick={() => {
 if (!actionLoadingId) setRequestConfirmModal(null);
 }}
 >
 <div
 className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border border-slate-100"
 onClick={(e) => e.stopPropagation()}
 >
 {(() => {
 const targetGuest = requestConfirmModal.guest;
 const isApprove = requestConfirmModal.action === 'approve';
 const guestName = targetGuest.userName || targetGuest.fullName || 'this guest';
 const roomLabel = targetGuest.roomNumber ? `Room ${targetGuest.roomNumber}` : 'Selected room';
 const payable = Number(targetGuest.totalAmount || 0);
 const isProcessing =
 Boolean(actionLoadingId) &&
 actionLoadingId === (targetGuest.bookingId || targetGuest._id);

 return (
 <>
 <div className="flex flex-col items-center text-center">
 <div
 className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-3 ${
 isApprove ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
 }`}
 >
 {isApprove ? (
 <CheckCircle2 className="w-6 h-6" />
 ) : (
 <XCircle className="w-6 h-6" />
 )}
 </div>
 <h3 className="text-lg font-extrabold text-slate-900">
 {isApprove ? 'Approve Booking Request?' : 'Reject Booking Request?'}
 </h3>
 <p className="mt-1.5 text-sm text-slate-600">
 {isApprove
 ? `Confirm approving ${guestName}'s request for ${roomLabel}?`
 : `Are you sure you want to reject ${guestName}'s request for ${roomLabel}?`}
 </p>
 <div className="mt-3 w-full rounded-2xl bg-slate-50 border border-slate-100 px-3.5 py-2.5 text-xs text-slate-600 flex items-center justify-between">
 <span className="font-semibold text-slate-800 truncate">{guestName}</span>
 <span className="font-bold text-slate-900 shrink-0 ml-2">
 {roomLabel}
 {payable > 0 ? ` • ₹${payable.toLocaleString('en-IN')}` : ''}
 </span>
 </div>
 <p className="mt-2.5 text-xs text-slate-500">
 {isApprove
 ? 'The guest will be notified by email to proceed with their booking.'
 : 'This request will be declined and the guest will be notified.'}
 </p>
 </div>

 <div className="mt-5 grid grid-cols-2 gap-2.5">
 <button
 type="button"
 disabled={isProcessing}
 onClick={() => setRequestConfirmModal(null)}
 className="h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold transition-colors disabled:opacity-60"
 >
 Cancel
 </button>
 <button
 type="button"
 disabled={isProcessing}
 onClick={async () => {
 setRequestConfirmModal(null);
 if (isApprove) {
 await handleApproveRequest(targetGuest);
 } else {
 await handleRejectRequest(targetGuest);
 }
 }}
 className={`h-10 rounded-xl text-white text-sm font-bold shadow-xs transition-colors disabled:opacity-60 ${
 isApprove
 ? 'bg-emerald-600 hover:bg-emerald-700'
 : 'bg-rose-600 hover:bg-rose-700'
 }`}
 >
 {isProcessing ? 'Please wait...' : isApprove ? 'Yes, Approve' : 'Yes, Reject'}
 </button>
 </div>
 </>
 );
 })()}
 </div>
 </div>,
 document.body
 )}
 </div>
 );
}

export default HostUsersVisitedSection;