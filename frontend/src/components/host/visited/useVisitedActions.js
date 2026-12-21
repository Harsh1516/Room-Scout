import { useState, useMemo } from 'react';
import { bookingsAPI, paymentsAPI } from '../../../services/api';
import { broadcastBookingChange } from '../../../utils/bookingPayment';

export function useVisitedActions({
  hostProperty,
  setGuests,
  showToast,
  refreshGuests,
  broadcastStayUpdate,
  parseCleanDate,
  formatModalDate,
}) {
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


  return {
    actionLoadingId,
    setActionLoadingId,
    selectedOccupantForModal,
    setSelectedOccupantForModal,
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
  };
}
