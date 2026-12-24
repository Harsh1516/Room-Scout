import { useState } from 'react';
import { Key, LogOut, ShieldCheck } from 'lucide-react';
import { bookingsAPI, paymentsAPI } from '../../services/api';
import { toast } from '../../context/ToastContext';
import { broadcastBookingChange } from '../../utils/bookingPayment';
import { getCollectedPaidAmount, getRemainingBalance } from '../../utils/guestFilters';
import { InstantDialog } from '../common/InstantDialog';

const MODE_CONFIG = {
  checkin: {
    nextStatus: 'CHECKED_IN',
    title: 'Confirm Check-In?',
    verb: 'Check in',
    preposition: 'to',
    loadingText: 'Checking In...',
    sender: 'HostCheckIn',
    Icon: Key,
    iconBoxClass: 'bg-emerald-50 text-emerald-600 border-emerald-200/70',
    confirmBtnClass: 'bg-emerald-600 hover:bg-emerald-700',
    successMessage: (guestName, roomNumber) =>
      roomNumber ? `${guestName} checked in to Room ${roomNumber}` : `${guestName} checked in`,
    errorFallback: 'Check-in failed',
  },
  checkout: {
    nextStatus: 'CHECKED_OUT',
    title: 'Confirm Check-Out?',
    verb: 'Check out',
    preposition: 'from',
    loadingText: 'Checking Out...',
    sender: 'HostCheckOut',
    Icon: LogOut,
    iconBoxClass: 'bg-indigo-50 text-indigo-600 border-indigo-200/70',
    confirmBtnClass: 'bg-indigo-600 hover:bg-indigo-700',
    successMessage: (guestName, roomNumber) =>
      roomNumber ? `${guestName} checked out from Room ${roomNumber}` : `${guestName} checked out`,
    errorFallback: 'Check-out failed',
  },
  settle: {
    nextStatus: null,
    title: 'Verify Complete Payment?',
    verb: 'Verify remaining payment for',
    preposition: 'in',
    loadingText: 'Verifying...',
    sender: 'HostSettleBalance',
    Icon: ShieldCheck,
    iconBoxClass: 'bg-amber-50 text-amber-600 border-amber-200/70',
    confirmBtnClass: 'bg-[#1f1b16] hover:bg-[#0f766e]',
    successMessage: (guestName) => `Complete payment verified for ${guestName}`,
    errorFallback: 'Balance verification failed',
  },
};

export function CheckInVerificationModal({
  isOpen,
  mode = 'checkin',
  onClose,
  booking,
  onCheckInSuccess,
}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [balanceMethod, setBalanceMethod] = useState('CASH');
  const [balanceUtr, setBalanceUtr] = useState('');

  const modalKey = `${mode}-${booking?._id || booking?.bookingReferenceId || ''}`;
  const [prevKey, setPrevKey] = useState(modalKey);
  if (prevKey !== modalKey) {
    setPrevKey(modalKey);
    setBalanceMethod('CASH');
    setBalanceUtr('');
  }

  if (!isOpen || !booking) return null;

  const cfg = MODE_CONFIG[mode] || MODE_CONFIG.checkin;
  const { Icon } = cfg;

  const rawId = booking._id;
  const bookingId =
    rawId && /^[0-9a-fA-F]{24}$/.test(String(rawId))
      ? rawId
      : booking.bookingId || booking.bookingReferenceId || rawId;

  const guestName =
    booking.fullName ||
    booking.userName ||
    booking.guestName ||
    booking.name ||
    'Guest';

  const roomNumber = booking.roomNumber
    ? String(booking.roomNumber).replace(/\D/g, '') || booking.roomNumber
    : '';
  const roomType = booking.roomType || '';
  const roomLabel = roomNumber
    ? roomType
      ? `Room ${roomNumber} (${roomType})`
      : `Room ${roomNumber}`
    : roomType;

  const totalBookingAmount = Math.max(0, Number(booking.totalAmount || 0));
  const paidSoFar = getCollectedPaidAmount(booking);
  const remainingBalance = getRemainingBalance(booking);
  const showPendingBalanceInfo =
    remainingBalance > 0 && (mode === 'checkin' || mode === 'settle');

  const handleConfirm = async () => {
    if (!bookingId || isSubmitting) return;
    if (
      (mode === 'settle' || mode === 'checkin') &&
      remainingBalance > 0 &&
      balanceMethod === 'UPI' &&
      balanceUtr.trim() &&
      !/^\d{12}$/.test(balanceUtr.trim())
    ) {
      toast.error('Enter valid 12-digit UTR');
      return;
    }

    setIsSubmitting(true);
    try {
      let res;
      if (mode === 'settle') {
        res = await paymentsAPI.settleBalance({
          bookingId,
          paymentMethod: balanceMethod,
          transactionRef: balanceMethod === 'UPI' ? balanceUtr.trim() : '',
        });
      } else {
        res = await bookingsAPI.updateBookingStatus(bookingId, {
          status: cfg.nextStatus,
          ...(mode === 'checkin' && remainingBalance > 0
            ? {
                collectRemainingBalance: true,
                balancePaymentMethod: balanceMethod,
                balanceTransactionRef: balanceMethod === 'UPI' ? balanceUtr.trim() : '',
              }
            : {}),
        });
      }
      const updatedBooking = res?.booking || booking;
      toast.success(res?.message || cfg.successMessage(guestName, roomNumber));
      broadcastBookingChange({
        bookingId,
        status: updatedBooking?.status || cfg.nextStatus || booking.status,
        paymentStatus: updatedBooking?.paymentStatus,
        paidAmount: updatedBooking?.paidAmount,
        balanceDue: updatedBooking?.balanceDue,
        sender: cfg.sender,
      });
      if (onCheckInSuccess) {
        onCheckInSuccess(updatedBooking, updatedBooking?.status || cfg.nextStatus || booking.status);
      }
      onClose();
    } catch (err) {
      console.error(`${cfg.title} Error:`, err);
      toast.error(err.message || cfg.errorFallback);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <InstantDialog
      label={cfg.title}
      busy={isSubmitting}
      onDismiss={onClose}
      backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
      className="w-[calc(100%-2rem)] max-w-[380px] sm:max-w-[400px]"
    >
      <div className="w-full bg-white text-[#1f1b16] rounded-[28px] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.22)] border border-slate-200/90 p-5 sm:p-6 select-none">
        <div className="flex flex-col items-center text-center pt-1">
          <div
            className={`w-12 h-12 rounded-2xl border flex items-center justify-center mb-3.5 ${cfg.iconBoxClass}`}
          >
            <Icon className="w-5 h-5 stroke-[2.3]" />
          </div>

          <h3 className="text-[22px] sm:text-2xl font-bold text-[#1f1b16] tracking-tight leading-snug">
            {cfg.title}
          </h3>

          <p className="text-sm sm:text-[15px] text-slate-600 font-medium mt-2 leading-relaxed">
            {cfg.verb} <span className="font-bold text-[#1f1b16]">{guestName}</span>
            {roomLabel ? (
              <>
                {' '}
                {cfg.preposition} <span className="font-bold text-[#1f1b16]">{roomLabel}</span>
              </>
            ) : null}
            ?
          </p>
        </div>

        {showPendingBalanceInfo && (
          <div className="mt-4 p-4 rounded-2xl bg-amber-50/80 border border-amber-200/90 space-y-2.5 text-left">
            <div className="flex items-center justify-between text-sm sm:text-[15px]">
              <span className="text-slate-700 font-semibold">Advance Paid:</span>
              <span className="font-mono text-lg sm:text-xl font-extrabold text-emerald-700">
                ₹{paidSoFar.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex items-center justify-between text-sm sm:text-[15px] pt-2.5 border-t border-amber-200/70">
              <span className="text-amber-900 font-bold">
                Balance Due (of ₹{totalBookingAmount.toLocaleString('en-IN')}):
              </span>
              <span className="font-mono text-lg sm:text-xl font-black text-amber-800">
                ₹{remainingBalance.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        )}

        <div className="flex items-center gap-3 mt-5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="flex-1 min-h-[48px] px-4 py-2 rounded-full border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[15px] sm:text-base font-bold transition-all active:scale-95 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleConfirm}
            className={`flex-1 min-h-[48px] px-4 py-2 rounded-full text-[15px] sm:text-base font-bold flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50 whitespace-nowrap ${
              mode === 'checkin' && remainingBalance > 0
                ? 'bg-yellow-400 hover:bg-yellow-500 text-[#1f1b16]'
                : `text-white ${cfg.confirmBtnClass}`
            }`}
          >
            {isSubmitting ? (
              <>
                <span className={`w-3.5 h-3.5 border-2 rounded-full animate-spin shrink-0 ${
                  mode === 'checkin' && remainingBalance > 0
                    ? 'border-[#1f1b16]/30 border-t-[#1f1b16]'
                    : 'border-white/40 border-t-white'
                }`} />
                <span>{cfg.loadingText}</span>
              </>
            ) : (
              <span>{mode === 'checkin' && remainingBalance > 0 ? 'Completely Paid' : 'Confirm'}</span>
            )}
          </button>
        </div>
      </div>
    </InstantDialog>
  );
}

export default CheckInVerificationModal;
