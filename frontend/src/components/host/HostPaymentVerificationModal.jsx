import { useState, useEffect } from 'react';
import { ZoomIn, Receipt, ExternalLink, X, ShieldCheck, AlertTriangle, Check } from 'lucide-react';
import { paymentsAPI } from '../../services/api';
import { toast } from '../../context/ToastContext';
import { broadcastBookingChange } from '../../utils/bookingPayment';
import { formatUtrNumber } from '../../utils/bookingDetailsHelpers';
import { InstantDialog } from '../common/InstantDialog';

export function HostPaymentVerificationModal(props) {
  if (!props.isOpen || !props.booking) return null;
  const bookingKey = props.booking._id || props.booking.bookingId || 'verify';
  const intentKey = props.initialIntent || 'verify';
  return <HostPaymentVerificationModalContent key={`${bookingKey}-${intentKey}`} {...props} />;
}

const REJECT_REASON_PRESETS = [
  'UTR not found in bank statement',
  'Incorrect amount received',
  'Invalid or unreadable UTR number',
];

function HostPaymentVerificationModalContent({
  isOpen,
  onClose,
  booking,
  initialIntent = 'verify',
  onSuccess,
}) {
  const [isVerifying, setIsVerifying] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [showRejectInput, setShowRejectInput] = useState(initialIntent === 'reject');
  const [rejectionReason, setRejectionReason] = useState('');
  const [copiedRef, setCopiedRef] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const rawId = booking?._id;
  const bookingId =
    rawId && /^[0-9a-fA-F]{24}$/.test(String(rawId))
      ? rawId
      : booking?.bookingId || booking?.bookingReferenceId || rawId;

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isVerifying && !isRejecting) {
        if (isLightboxOpen) {
          setIsLightboxOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLightboxOpen, isVerifying, isRejecting, onClose]);

  if (!isOpen || !booking || typeof document === 'undefined') return null;

  const isExtension = booking.activeExtension?.status === 'PENDING_VERIFICATION';
  const extInfo = isExtension ? booking.activeExtension : null;

  const transactionRef = isExtension
    ? String(extInfo?.transactionRef || '').trim()
    : String(booking.upiPayment?.transactionRef || booking.transactionRef || '').trim();
  const totalBookingAmount = Number(booking.totalAmount || booking.paidAmount || booking.amount || 0);
  const expectedAmt = Number(booking.upiPayment?.expectedAmount || 0);
  const isAdvanceVerify = Boolean(
    !isExtension &&
      (booking.upiPayment?.paymentMode === 'ADVANCE_500' ||
        booking.paymentPlan === 'ADVANCE_500' ||
        (expectedAmt > 0 && expectedAmt < totalBookingAmount))
  );
  const amount = isExtension
    ? Number(extInfo?.amount || 0)
    : isAdvanceVerify && expectedAmt > 0
    ? expectedAmt
    : isAdvanceVerify && totalBookingAmount > 500
    ? 500
    : totalBookingAmount;
  const balanceAtCheckIn = isAdvanceVerify ? Math.max(0, totalBookingAmount - amount) : 0;
  const guestName = booking.fullName || booking.userName || booking.guestName || booking.name || 'Guest';
  const rawRoom = (isExtension ? extInfo?.targetRoomNumber : null) || booking.roomNumber || 'Room';
  const roomNumber = String(rawRoom).replace(/\D/g, '') || rawRoom;
  const receiptUrl = booking.upiPayment?.receiptUrl || booking.receiptUrl || '';

 const handleCopyRef = () => {
 if (!transactionRef) return;
 navigator.clipboard.writeText(transactionRef);
 setCopiedRef(true);
 toast.success('Reference copied');
 setTimeout(() => setCopiedRef(false), 2000);
 };

 const handleVerify = async () => {
 setIsVerifying(true);
 try {
 const res = await paymentsAPI.verifyReference({
 bookingId,
 action: 'VERIFY',
 verificationNote: isExtension
 ? 'Verified Extend Validity UTR by host'
 : 'Verified in host bank/UPI statement',
 });

 toast.success(
 res.message || `Payment verified! Room ${roomNumber} confirmed`
 );
 broadcastBookingChange({
 bookingId,
 status: res.booking?.status || 'CONFIRMED',
 paymentStatus: res.booking?.paymentStatus || 'PAID',
 paidAmount: res.booking?.paidAmount,
 balanceDue: res.booking?.balanceDue,
 checkInCode: res.checkInCode || res.booking?.checkInCode,
 verificationStatus: 'VERIFIED',
 sender: 'HostPaymentModalVerify',
 });

 if (onSuccess) onSuccess(res.booking || res, 'VERIFY');
 onClose();
 } catch (err) {
 console.error('Payment Verification Error:', err);
 toast.error(err.message || 'Verification failed');
 } finally {
 setIsVerifying(false);
 }
 };

 const handleReject = async () => {
 const cleanReason =
 rejectionReason.trim() || 'Payment could not be verified in host bank statement';

 setIsRejecting(true);
 try {
 const res = await paymentsAPI.verifyReference({
 bookingId,
 action: 'REJECT',
 rejectionReason: cleanReason,
 });

 toast.info(
 isExtension
 ? 'Extension UTR rejected — guest can re-submit'
 : 'Payment rejected. Guest notified'
 );
 broadcastBookingChange({
 bookingId,
 status: isExtension ? booking.status : 'FAILED',
 verificationStatus: 'REJECTED',
 rejectionReason: cleanReason,
 sender: 'HostPaymentModalReject',
 });

 if (onSuccess) onSuccess(res.booking || res, 'REJECT');
 onClose();
 } catch (err) {
 console.error('Payment Rejection Error:', err);
 toast.error(err.message || 'Rejection failed');
 } finally {
 setIsRejecting(false);
 }
 };

 return (
 <>
 <InstantDialog
 label={
 showRejectInput
 ? 'Confirm Reject Payment?'
 : isExtension
 ? 'Confirm Validity Extension Payment?'
 : 'Confirm Accept Payment?'
 }
 busy={isVerifying || isRejecting}
 onDismiss={onClose}
 backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
 className="w-[calc(100%-1.5rem)] max-w-[410px] sm:max-w-[440px]"
 >
 <div className="w-full max-h-[88dvh] flex flex-col rounded-[28px] bg-white border border-slate-200/90 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.22)] overflow-hidden select-none">
 {/* Header */}
 <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 bg-white shrink-0">
 <div className="flex items-center gap-2.5 min-w-0">
 <div
 className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
 showRejectInput
 ? 'bg-rose-50 border-rose-200/80 text-rose-600'
 : 'bg-emerald-50 border-emerald-200/80 text-emerald-600'
 }`}
 >
 {showRejectInput ? (
 <AlertTriangle className="w-4.5 h-4.5" />
 ) : (
 <ShieldCheck className="w-5 h-5" />
 )}
 </div>
 <div className="min-w-0">
 <h3 className="font-bold text-[#1f1b16] text-[17px] sm:text-[18px] tracking-tight truncate leading-tight">
 {showRejectInput
 ? 'Confirm Reject Payment?'
 : isExtension
 ? 'Confirm Validity Extension?'
 : 'Confirm Accept Payment?'}
 </h3>
 <p className="text-xs sm:text-[13px] text-slate-500 font-medium truncate mt-0.5">
 Room {roomNumber} • {guestName}
 {isExtension && extInfo?.targetMonthLabel ? ` • ${extInfo.targetMonthLabel}` : ''}
 </p>
 </div>
 </div>

 <button
 type="button"
 disabled={isVerifying || isRejecting}
 onClick={onClose}
 className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-50"
 aria-label="Close"
 >
 <X className="w-4 h-4 stroke-[2.4]" />
 </button>
 </div>

 <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1 min-h-0">
 {/* Paid & Pending Amount Summary Box */}
 <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
 <div className="flex items-center justify-between gap-2 flex-wrap">
 <div className="flex items-center gap-2">
 <span className="text-xs sm:text-[13px] text-slate-600 font-semibold">Paid Amount:</span>
 {isAdvanceVerify && (
 <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
 Advance ₹500
 </span>
 )}
 {isExtension && (
 <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
 Extending Validity
 </span>
 )}
 </div>
 <span className="text-xl sm:text-2xl font-extrabold text-emerald-600 font-mono tracking-tight">
 ₹{amount.toLocaleString('en-IN')}
 </span>
 </div>

 <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
 <span className="text-xs sm:text-[13px] text-slate-600 font-semibold">Pending Amount:</span>
 <span
 className={`text-lg sm:text-xl font-extrabold font-mono tracking-tight ${
 isAdvanceVerify && balanceAtCheckIn > 0 ? 'text-amber-700' : 'text-slate-700'
 }`}
 >
 ₹{(isAdvanceVerify ? Math.max(0, balanceAtCheckIn) : 0).toLocaleString('en-IN')}
 </span>
 </div>
 {isAdvanceVerify && balanceAtCheckIn > 0 && (
 <p className="text-[11.5px] text-amber-800 font-medium">
 Out of ₹{totalBookingAmount.toLocaleString('en-IN')} total · collect at check-in.
 </p>
 )}
 </div>

 {/* Optional Receipt Image Preview */}
 {receiptUrl && (
 <div className="p-3.5 rounded-2xl bg-[#f7f4ee] border border-slate-200/80 space-y-2">
 <div className="flex items-center justify-between">
 <span className="text-xs font-medium text-slate-700">
 Guest Uploaded Receipt:
 </span>
 <button
 type="button"
 onClick={() => setIsLightboxOpen(true)}
 className="text-[11px] font-medium text-emerald-600 hover:underline flex items-center gap-1 cursor-pointer"
 >
 <ZoomIn className="w-3.5 h-3.5" />
 <span>View Full Size</span>
 </button>
 </div>

 <div
 onClick={() => setIsLightboxOpen(true)}
 className="relative group rounded-xl overflow-hidden border border-slate-200 bg-black/5 cursor-zoom-in max-h-52 flex items-center justify-center p-1.5 transition-all hover:border-emerald-500/50"
 >
 <img decoding="async" loading="lazy"
 src={receiptUrl}
 alt="Uploaded payment receipt"
 className="max-h-48 w-full object-contain rounded-lg group-hover:scale-[1.01] transition-transform duration-200"
 />
 <div className="absolute inset-0 bg-[#1f1b16]/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 text-white text-xs font-medium backdrop-blur-[2px]">
 <div className="px-3.5 py-1.5 rounded-full bg-black/70 border border-white/20 flex items-center gap-2 shadow-lg">
 <ZoomIn className="w-4 h-4 stroke-[2.5]" />
 <span>Click to enlarge on screen</span>
 </div>
 </div>
 </div>

 <button
 type="button"
 onClick={() => setIsLightboxOpen(true)}
 className="text-[11px] text-emerald-600 hover:underline font-semibold flex items-center gap-1 cursor-pointer pt-0.5"
 >
 <span>Click to view full screenshot ↗</span>
 </button>
 </div>
 )}

 {/* Host Security Warning (shown in Verify flow) */}
 {!showRejectInput && (
 <div className="rounded-xl p-3 bg-amber-500/10 border border-amber-500/20 text-[11.5px] text-amber-900 leading-relaxed">
 <strong className="font-semibold">Confirm Bank Receipt: </strong>
 Verify in your UPI app (GPay, PhonePe, Paytm) or bank statement that{' '}
 <strong>₹{amount.toLocaleString('en-IN')}</strong> was credited with UTR{' '}
 <span className="font-mono font-semibold">{formatUtrNumber(transactionRef)}</span> before accepting.
 </div>
 )}

 {/* Reject Form Confirmation View */}
 {showRejectInput && (
 <div className="p-3.5 sm:p-4 rounded-2xl bg-rose-50/90 border border-rose-200 space-y-3">
 <div>
 <label className="block text-xs font-semibold text-rose-900 mb-1.5">
 Reason for Rejecting Payment <span className="font-normal text-rose-600">(Optional)</span>
 </label>
 <div className="flex flex-wrap gap-1.5 mb-2">
 {REJECT_REASON_PRESETS.map((preset) => (
 <button
 key={preset}
 type="button"
 onClick={() => setRejectionReason(preset)}
 className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
 rejectionReason === preset
 ? 'bg-rose-600 text-white border-rose-600'
 : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-100/70'
 }`}
 >
 {preset}
 </button>
 ))}
 </div>
 <textarea
 value={rejectionReason}
 onChange={(e) => setRejectionReason(e.target.value)}
 placeholder="Optional note (defaults to: Payment could not be verified in host bank statement)"
 rows={2}
 className="w-full p-2.5 text-xs rounded-xl bg-white border border-rose-300 text-[#1f1b16] focus:outline-none focus:ring-2 focus:ring-rose-500"
 />
 </div>
 <div className="flex items-center gap-2.5 pt-1">
 <button
 type="button"
 disabled={isRejecting}
 onClick={() => {
 if (initialIntent === 'reject') {
 onClose();
 } else {
 setShowRejectInput(false);
 }
 }}
 className="flex-1 min-h-[44px] px-4 rounded-full text-[13.5px] sm:text-sm font-bold bg-slate-100 border border-slate-200 text-slate-700 hover:bg-slate-200 cursor-pointer disabled:opacity-50 transition-all active:scale-95"
 >
 {initialIntent === 'reject' ? 'Cancel' : 'Back'}
 </button>
 <button
 type="button"
 disabled={isRejecting}
 onClick={handleReject}
 className="flex-1 min-h-[44px] px-4 rounded-full text-[13.5px] sm:text-sm font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-md shadow-rose-600/20 transition-all active:scale-95"
 >
 {isRejecting ? (
 <>
 <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
 <span>Rejecting...</span>
 </>
 ) : (
 <>
 <X className="w-4 h-4 stroke-[2.5]" />
 <span>Confirm Reject</span>
 </>
 )}
 </button>
 </div>
 </div>
 )}

 {/* Accept / Switch-to-Reject Action Buttons */}
 {!showRejectInput && (
 <div className="flex items-center gap-2.5 pt-1">
 <button
 type="button"
 disabled={isVerifying}
 onClick={() => {
 if (initialIntent === 'verify') {
 setShowRejectInput(true);
 } else {
 onClose();
 }
 }}
 className="min-h-[44px] px-4 rounded-full font-bold text-[13.5px] sm:text-sm border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
 >
 Reject Payment
 </button>

 <button
 type="button"
 disabled={isVerifying || !transactionRef}
 onClick={handleVerify}
 className="flex-1 min-h-[44px] px-4 rounded-full font-bold text-[13.5px] sm:text-sm bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white shadow-md shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
 >
 {isVerifying ? (
 <>
 <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
 <span>Confirming...</span>
 </>
 ) : (
 <>
 <Check className="w-4 h-4 stroke-[2.5]" />
 <span>{isExtension ? 'Confirm Extend Stay' : 'Confirm Accept Payment'}</span>
 </>
 )}
 </button>
 </div>
 )}
 </div>
 </div>
 </InstantDialog>

 {/* ── Receipt Full Lightbox Modal ── */}
 {isLightboxOpen && receiptUrl && (
 <InstantDialog
 label="Payment Receipt Preview"
 onDismiss={() => setIsLightboxOpen(false)}
 backdrop="backdrop:bg-[#121418]/75 backdrop:backdrop-blur-sm"
 className="w-[calc(100%-1.5rem)] max-w-2xl"
 >
 <div className="w-full max-h-[88dvh] flex flex-col rounded-[28px] bg-slate-900/95 border border-white/15 p-3 sm:p-5 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85)] overflow-hidden cursor-default">
 {/* Lightbox Header */}
 <div className="flex items-center justify-between px-2 py-1.5 border-b border-white/10 text-white text-xs font-medium shrink-0 mb-3">
 <div className="flex items-center gap-2.5">
 <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
 <Receipt className="w-4 h-4" />
 </div>
 <div>
 <span className="font-medium text-sm text-white block">
 Payment Screenshot / Receipt
 </span>
 <span className="text-[11px] font-mono text-slate-400 block font-normal">
 UTR: <strong className="text-white">{formatUtrNumber(transactionRef) || 'N/A'}</strong> • Amount:{' '}
 <strong className="text-emerald-400">₹{amount.toLocaleString('en-IN')}</strong>
 </span>
 </div>
 </div>

 <div className="flex items-center gap-2">
 <a
 href={receiptUrl}
 target="_blank"
 rel="noreferrer"
 className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
 title="Open original file in new browser tab"
 >
 <ExternalLink className="w-3.5 h-3.5" />
 <span className="hidden sm:inline">Open in New Tab</span>
 </a>
 <button
 type="button"
 onClick={() => setIsLightboxOpen(false)}
 className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-white/10 hover:bg-rose-500/80 hover:text-white text-slate-300 flex items-center justify-center transition-colors cursor-pointer"
 title="Close (Esc)"
 >
 <X className="w-4 h-4 stroke-[2.5]" />
 </button>
 </div>
 </div>

 {/* Center Image Container */}
 <div className="relative flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4 overflow-auto rounded-2xl bg-black/60 border border-white/5">
 <img decoding="async" loading="lazy"
 src={receiptUrl}
 alt="Payment Receipt Screenshot"
 className="max-h-[75vh] w-auto max-w-full object-contain rounded-xl shadow-2xl select-none"
 />
 </div>

 {/* Footer Controls */}
 <div className="pt-3 px-2 flex items-center justify-between text-[11px] text-slate-400 shrink-0">
 <span>Click outside image or press <strong>Esc</strong> to close</span>
 <button
 type="button"
 onClick={() => setIsLightboxOpen(false)}
 className="px-4 py-1.5 rounded-full bg-[#0f766e] hover:bg-[#115e59] text-white font-semibold text-xs cursor-pointer transition-colors shadow-sm"
 >
 Close Preview
 </button>
 </div>
 </div>
 </InstantDialog>
 )}
 </>
 );
}

export default HostPaymentVerificationModal;

