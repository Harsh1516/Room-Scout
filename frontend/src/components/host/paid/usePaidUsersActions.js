import { useState, useMemo } from 'react';
import { bookingsAPI, staysAPI } from '../../../services/api';
import { useAadharPhotoViewer } from '../../../utils/aadharPhotoUtils';

export function usePaidUsersActions({
  hostProperty,
  setHostProperty,
  setGuests,
  showToast,
  refreshGuests,
  broadcastStayUpdate,
  rawTotalRevenue,
  rawOnlineRevenue,
  rawOfflineRevenue,
}) {
 const [actionLoadingId, setActionLoadingId] = useState(null);
 const [confirmCheckoutId, setConfirmCheckoutId] = useState(null);
 const [showResetModal, setShowResetModal] = useState(false);
 const [isResettingRevenue, setIsResettingRevenue] = useState(false);

 // Revenue Reset State with Stay DB settings as primary source and localStorage fallback
 const storageKey = `stayin_rev_reset_${hostProperty?._id || 'default'}`;
 const [localRevenueReset, setLocalRevenueReset] = useState(() => {
 try {
 const saved = localStorage.getItem(storageKey);
 if (saved) return JSON.parse(saved);
 } catch {
 // fallback
 }
 return null;
 });

 const revenueReset = useMemo(() => {
 const remote = hostProperty?.revenueResetSettings;
 if (remote !== undefined) {
 return remote?.resetAt ? remote : null;
 }
 return localRevenueReset?.resetAt ? localRevenueReset : null;
 }, [hostProperty?.revenueResetSettings, localRevenueReset]);

 // Modal occupant state
 const [selectedOccupantForModal, setSelectedOccupantForModal] = useState(null);
 const [slotModalGuest, setSlotModalGuest] = useState(null);
 const [settleBalanceGuest, setSettleBalanceGuest] = useState(null);
 const [isModalEditing, setIsModalEditing] = useState(false);
 const [modalName, setModalName] = useState('');
 const [modalPhone, setModalPhone] = useState('');
 const [modalEmail, setModalEmail] = useState('');
 const [modalPaidAmount, setModalPaidAmount] = useState('');
 const [modalGender, setModalGender] = useState('Male');
 const {
   previewUrl: aadharPreviewUrl,
   errorMessage: aadharErrorMsg,
   loadingId: aadharLoadingId,
   openForRecord: openAadharPhoto,
   close: closeAadharLightbox,
 } = useAadharPhotoViewer();
 const [isSavingModalOccupant, setIsSavingModalOccupant] = useState(false);
 const [confirmModalDelete, setConfirmModalDelete] = useState(false);
 const [isRemovingModalOccupant, setIsRemovingModalOccupant] = useState(false);

 const handleMarkCheckIn = async (booking) => {
 const bookingId = booking?.bookingId || booking?._id || booking?.bookingReferenceId;
 if (!bookingId) return;
 setActionLoadingId(bookingId);
 try {
 const targetId =
 booking._id && /^[0-9a-fA-F]{24}$/.test(booking._id)
 ? booking._id
 : !String(bookingId).startsWith('res_')
 ? bookingId
 : '';
 const res = targetId
 ? await bookingsAPI.updateBookingStatus(targetId, {
 status: 'CHECKED_IN',
 collectRemainingBalance: true,
 })
 : null;
 const serverBooking = res?.booking || null;
 setGuests((prev) =>
 prev.map((item) => {
 const itemId = String(item._id || '');
 const itemBookingId = String(item.bookingId || '');
 const bookingTargetId = String(booking._id || booking.bookingId || '');
 const match =
 (bookingTargetId && (itemId === bookingTargetId || itemBookingId === bookingTargetId)) ||
 (item.bookingReferenceId && item.bookingReferenceId === booking.bookingReferenceId);
 if (!match) return item;
 const totalAmt = Math.max(0, Number(serverBooking?.totalAmount ?? item.totalAmount ?? 0));
 return {
 ...item,
 ...(serverBooking || {}),
 bookingId: serverBooking?._id || item.bookingId,
 status: 'CHECKED_IN',
 paymentStatus: serverBooking?.paymentStatus || 'PAID',
 paidAmount: serverBooking?.paidAmount !== undefined ? serverBooking.paidAmount : totalAmt,
 balanceDue: serverBooking?.balanceDue !== undefined ? serverBooking.balanceDue : 0,
 };
 })
 );
 if (hostProperty?._id) broadcastStayUpdate(hostProperty._id);
 ['stayhub_slots_updated', 'stayhub_rooms_updated', 'stayhub_admin_sync'].forEach((e) =>
 window.dispatchEvent(new CustomEvent(e, { detail: { sender: 'HostDashboard' } }))
 );
 localStorage.setItem('stayhub_admin_sync_ts', String(Date.now()));
 showToast('Guest checked in', 'success');
 refreshGuests();
 } catch (err) {
 showToast(err?.message || 'Check-in failed', 'error');
 } finally {
 setActionLoadingId(null);
 }
 };

 // Check-Out Action - frees room slots for new bookings while safely PRESERVING the booking & host profit
 const handleMarkCheckOut = async (booking) => {
 const bookingId = booking?.bookingId || booking?._id || booking?.bookingReferenceId;
 if (!bookingId) return;
 setActionLoadingId(bookingId);
 try {
 const targetId = (booking._id && /^[0-9a-fA-F]{24}$/.test(booking._id)) ? booking._id : bookingId;
 await bookingsAPI.updateBookingStatus(targetId, { status: 'CHECKED_OUT' });
 setGuests((prev) =>
 prev.map((item) => {
 const match =
 (item.bookingId && item.bookingId === booking.bookingId) ||
 (item._id && item._id === booking._id) ||
 (item.bookingReferenceId && item.bookingReferenceId === booking.bookingReferenceId);
 return match ? { ...item, status: 'CHECKED_OUT' } : item;
 })
 );
 if (hostProperty?._id) broadcastStayUpdate(hostProperty._id);
 ['stayhub_slots_updated', 'stayhub_rooms_updated', 'stayhub_admin_sync'].forEach((e) =>
 window.dispatchEvent(new CustomEvent(e, { detail: { sender: 'HostDashboard' } }))
 );
 localStorage.setItem('stayhub_admin_sync_ts', String(Date.now()));
 showToast('Guest checked out', 'success');
 setConfirmCheckoutId(null);
 refreshGuests();
 } catch {
 showToast('Checkout failed', 'error');
 } finally {
 setActionLoadingId(null);
 }
 };

 // Host Manual Revenue Counter Reset to ₹0
 const handleResetRevenue = async () => {
 setIsResettingRevenue(true);
 try {
 const stayId = hostProperty?._id;
 const resetData = {
 resetAt: new Date().toISOString(),
 baselineTotal: rawTotalRevenue,
 baselineOnline: rawOnlineRevenue,
 baselineOffline: rawOfflineRevenue,
 };
 if (stayId) {
 await staysAPI.resetRevenue(stayId, resetData).catch((err) => {
 console.warn('Backend reset revenue sync error (non-fatal):', err);
 });
 }
 localStorage.setItem(storageKey, JSON.stringify(resetData));
 setLocalRevenueReset(resetData);
 setHostProperty((prev) => (prev ? { ...prev, revenueResetSettings: resetData } : prev));
 showToast('Revenue counter reset', 'success');
 setShowResetModal(false);
 } catch (err) {
 console.error('Reset revenue error:', err);
 showToast('Failed to reset revenue', 'error');
 } finally {
 setIsResettingRevenue(false);
 }
 };

 // Restore All-Time Revenue Counter
 const handleRestoreAllTime = async () => {
 setIsResettingRevenue(true);
 try {
 const stayId = hostProperty?._id;
 if (stayId) {
 await staysAPI.resetRevenue(stayId, { restoreAllTime: true }).catch((err) => {
 console.warn('Backend restore all-time sync error (non-fatal):', err);
 });
 }
 localStorage.removeItem(storageKey);
 setLocalRevenueReset(null);
 setHostProperty((prev) =>
 prev
 ? {
 ...prev,
 revenueResetSettings: {
 resetAt: null,
 baselineTotal: 0,
 baselineOnline: 0,
 baselineOffline: 0,
 },
 }
 : prev
 );
 showToast('Revenue restored', 'success');
 setShowResetModal(false);
 } catch (err) {
 console.error('Restore all-time revenue error:', err);
 showToast('Failed to restore revenue', 'error');
 } finally {
 setIsResettingRevenue(false);
 }
 };

 const handleOpenOccupantModal = (occupant) => {
 if (!occupant) return;
 const cleanName = occupant.fullName || occupant.userName || occupant.guestName || occupant.name || '';
 const rawPhone = occupant.phone || occupant.userPhone || occupant.guestPhone || '';
 const cleanPhone = String(rawPhone).replace(/\D/g, '').slice(-10);
 const cleanEmail = occupant.email || occupant.userEmail || '';
 const rawPaid = occupant.totalAmount || occupant.paidAmount || occupant.amount || '';
 const parsedPaid = rawPaid ? String(rawPaid).replace(/[^0-9.]/g, '') : '';
 const parsedGender = occupant.gender === 'Female' ? 'Female' : 'Male';

 const normalizedOccupant = {
 ...occupant,
 name: cleanName,
 phone: cleanPhone,
 email: cleanEmail,
 aadharPhoto: occupant.aadharPhoto || occupant.guestAadharPhoto || '',
 guestAadharPhoto: occupant.guestAadharPhoto || occupant.aadharPhoto || '',
 };

 setSelectedOccupantForModal(normalizedOccupant);
 setModalName(cleanName);
 setModalPhone(cleanPhone);
 setModalEmail(cleanEmail);
 setModalPaidAmount(parsedPaid);
 setModalGender(parsedGender);
 setIsModalEditing(false);
 setConfirmModalDelete(false);
 };

 const handleCloseOccupantModal = () => {
 setSelectedOccupantForModal(null);
 setIsModalEditing(false);
 setConfirmModalDelete(false);
 };

 const handleSaveModalEdit = async () => {
 if (!selectedOccupantForModal) return;
 const cleanName = modalName.trim();
 const cleanPhone = modalPhone.replace(/\D/g, '').slice(0, 10);
 const parsedAmount = Number(modalPaidAmount) || 0;
 if (!cleanName) { showToast('Name required', 'error'); return; }
 if (cleanPhone.length !== 10) { showToast('10-digit phone required', 'error'); return; }
 setIsSavingModalOccupant(true);
 const targetId = selectedOccupantForModal.bookingId || selectedOccupantForModal._id || selectedOccupantForModal.bookingReferenceId;
 try {
 setGuests((prev) =>
 prev.map((g) => {
 const match = (g.bookingId || g._id) === targetId;
 return match
 ? {
 ...g,
 userName: cleanName,
 fullName: cleanName,
 phone: cleanPhone,
 userPhone: cleanPhone,
 email: modalEmail,
 gender: modalGender,
 totalAmount: parsedAmount,
 }
 : g;
 })
 );
 setSelectedOccupantForModal((prev) => ({
 ...prev,
 name: cleanName,
 phone: cleanPhone,
 email: modalEmail,
 gender: modalGender,
 totalAmount: parsedAmount,
 }));
 setIsModalEditing(false);
 showToast('Occupant details updated', 'success');
 refreshGuests();
 } catch {
 showToast('Failed to update details', 'error');
 } finally {
 setIsSavingModalOccupant(false);
 }
 };

 const handleRemoveOccupant = async (occupant) => {
 if (!occupant) return;
 setIsRemovingModalOccupant(true);
 const targetId = occupant.bookingId || occupant._id || occupant.bookingReferenceId;
 setGuests((prev) => prev.filter((g) => (g.bookingId || g._id) !== targetId));
 try {
 if (targetId && !String(targetId).startsWith('res_')) {
 await bookingsAPI.deleteBooking(targetId).catch(() => {});
 }
 showToast('Occupant removed', 'success');
 handleCloseOccupantModal();
 refreshGuests();
 } catch {
 showToast('Failed to remove occupant', 'error');
 } finally {
 setIsRemovingModalOccupant(false);
 }
 };


  return {
    actionLoadingId,
    confirmCheckoutId,
    setConfirmCheckoutId,
    showResetModal,
    setShowResetModal,
    isResettingRevenue,
    localRevenueReset,
    setLocalRevenueReset,
    revenueReset,
    aadharPreviewUrl,
    aadharErrorMsg,
    aadharLoadingId,
    openAadharPhoto,
    closeAadharLightbox,
    selectedOccupantForModal,
    setSelectedOccupantForModal,
    slotModalGuest,
    setSlotModalGuest,
    settleBalanceGuest,
    setSettleBalanceGuest,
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
    modalGender,
    setModalGender,
    isSavingModalOccupant,
    confirmModalDelete,
    setConfirmModalDelete,
    isRemovingModalOccupant,
    handleMarkCheckIn,
    handleMarkCheckOut,
    handleResetRevenue,
    handleRestoreAllTime,
    handleOpenOccupantModal,
    handleCloseOccupantModal,
    handleSaveModalEdit,
    handleRemoveOccupant,
  };
}
