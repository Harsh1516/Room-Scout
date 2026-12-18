import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ZoomIn, Receipt, ExternalLink, X, ShieldCheck, AlertTriangle, Check } from 'lucide-react';
import { paymentsAPI } from '../../services/api';
import { toast } from '../../context/ToastContext';
import { broadcastBookingChange } from '../../utils/bookingPayment';
import { formatUtrNumber } from '../../utils/bookingDetailsHelpers';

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

 return createPortal(
 <AnimatePresence>
 <div
 className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-4 overflow-y-auto bg-[#1f1b16]/60 backdrop-blur-md"
 onClick={() => {
 if (!isVerifying && !isRejecting) onClose();
 }}
 >
 <motion.div
 initial={{ opacity: 0, scale: 0.95, y: 15 }}
 animate={{ opacity: 1, scale: 1, y: 0 }}
 exit={{ opacity: 0, scale: 0.95, y: 15 }}
 transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
 onClick={(e) => e.stopPropagation()}
 className="relative w-full max-w-md sm:max-w-lg rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-6"
 >
 {/* Header */}
 <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 bg-[#f7f4ee]/80 shrink-0">
 <div className="flex items-center gap-2.5 min-w-0">
 <div
 className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 ${
 showRejectInput
 ? 'bg-rose-500/15 border-rose-500/30 text-rose-600'
 : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-600'
 }`}
 >
 {showRejectInput ? (
 <AlertTriangle className="w-4 h-4" />
 ) : (
 <ShieldCheck className="w-4.5 h-4.5" />
 )}
 </div>
 <div className="min-w-0">
 <h3 className="font-semibold text-[#1f1b16] text-sm sm:text-base truncate">
 {showRejectInput
 ? 'Confirm Reject Payment?'
 : isExtension
 ? 'Confirm Validity Extension Payment?'
 : 'Confirm Accept Payment?'}
 </h3>
 <p className="text-[11px] sm:text-xs text-slate-500 truncate">
 Room {roomNumber} • {guestName}
 {isExtension && extInfo?.targetMonthLabel ? ` • ${extInfo.targetMonthLabel}` : ''}
 </p>
 </div>
 </div>

 <button
 type="button"
 disabled={isVerifying || isRejecting}
 onClick={onClose}
 className="w-10 h-10 rounded-full text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 flex items-center justify-center transition-colors shrink-0 cursor-pointer disabled:opacity-50"
 aria-label="Close"
 >
 <X className="w-4.5 h-4.5" />
 </button>
 </div>

 <div className="p-4 sm:p-6 space-y-4 max-h-[80vh] overflow-y-auto">
 {/* Amount & Transaction Ref Summary Box */}
 <div className="p-4 rounded-2xl bg-[#f7f4ee] border border-slate-200/80 space-y-3">
 <div className="flex items-center justify-between gap-2 flex-wrap">
 <div className="flex items-center gap-2">
 <span className="text-xs text-slate-500 font-medium">Expected Amount:</span>
 {isAdvanceVerify && (
 <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
 Advance ₹500
 </span>
 )}
 {isExtension && (
 <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
 Extending Validity
 </span>
 )}
 </div>
 <span className="text-xl font-semibold text-emerald-600 font-mono">
 ₹{amount.toLocaleString('en-IN')}
 </span>
 </div>
 {isAdvanceVerify && balanceAtCheckIn > 0 && (
 <p className="text-[11.5px] text-amber-800 font-medium">
 Remaining ₹{balanceAtCheckIn.toLocaleString('en-IN')} (out of ₹{totalBookingAmount.toLocaleString('en-IN')}) will be collected at check-in.
 </p>
 )}

 <div className="pt-2 border-t border-slate-200/60">
 <span className="text-[11px] text-slate-400 font-medium block mb-1">
 Submitted UPI Transaction Reference (UTR / RRN)
 </span>
 <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-slate-200 flex-wrap sm:flex-nowrap">
 <code className="text-xs sm:text-sm font-mono font-medium text-[#1f1b16] select-all break-all">
 {formatUtrNumber(transactionRef) || 'NO REFERENCE SUBMITTED'}
 </code>
 {transactionRef && (
 <button
 type="button"
 onClick={handleCopyRef}
 className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
 >
 {copiedRef ? 'Copied!' : 'Copy'}
 </button>
 )}
 </div>
 </div>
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
 className="flex-1 py-2.5 rounded-2xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
 >
 {initialIntent === 'reject' ? 'Cancel' : 'Back'}
 </button>
 <button
 type="button"
 disabled={isRejecting}
 onClick={handleReject}
 className="flex-1 py-2.5 rounded-2xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-sm"
 >
 {isRejecting ? (
 <>
 <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
 <span>Rejecting...</span>
 </>
 ) : (
 <>
 <X className="w-3.5 h-3.5 stroke-[2.5]" />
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
 className="py-3 px-4 rounded-2xl font-semibold text-xs border border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer disabled:opacity-50"
 >
 Reject Payment
 </button>

 <button
 type="button"
 disabled={isVerifying || !transactionRef}
 onClick={handleVerify}
 className="flex-1 py-3 px-4 rounded-2xl font-semibold text-xs bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white shadow-md shadow-emerald-600/25 transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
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
 </motion.div>

 {/* ── Receipt Full Lightbox Modal (Blurred Background & Centered Image) ── */}
 <AnimatePresence>
 {isLightboxOpen && receiptUrl && (
 <motion.div
 initial={{ opacity: 0 }}
 animate={{ opacity: 1 }}
 exit={{ opacity: 0 }}
 transition={{ duration: 0.2 }}
 className="fixed inset-0 z-[100] bg-[#1f1b16]/85 flex items-center justify-center p-3 sm:p-6 cursor-pointer"
 onClick={() => setIsLightboxOpen(false)}
 >
 <motion.div
 initial={{ scale: 0.92, opacity: 0, y: 12 }}
 animate={{ scale: 1, opacity: 1, y: 0 }}
 exit={{ scale: 0.92, opacity: 0, y: 12 }}
 transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
 className="relative max-w-4xl max-h-[92vh] w-full bg-slate-900/95 rounded-3xl p-3 sm:p-5 border border-white/15 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col cursor-default"
 onClick={(e) => e.stopPropagation()}
 >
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
 className="px-4 py-1.5 rounded-xl bg-[#0f766e] hover:bg-[#115e59] text-white font-medium text-xs cursor-pointer transition-colors shadow-sm"
 >
 Close Preview
 </button>
 </div>
 </motion.div>
 </motion.div>
 )}
 </AnimatePresence>
 </div>
 </AnimatePresence>,
 document.body
 );
}

export default HostPaymentVerificationModal;

