import { Smartphone, ExternalLink, Copy, Check } from 'lucide-react';
import { formatCountdown, buildUpiPaymentUri } from '../../utils/bookingPayment';
import { formatUtrNumber } from '../../utils/bookingDetailsHelpers';
import { getRemainingBalance } from '../../utils/guestFilters';
import { SplitPaymentModeSelector } from './SplitPaymentModeSelector';

export function BookingPaymentSection({
  booking,
  upiDetails,
  statusMeta,
  isPermanentlyTimedOut,
  isMaxAttemptsExceeded,
  countdownSec,
  totalAmount,
  payableNow,
  balanceAfterPayment,
  paymentMode = 'FULL',
  onSelectPaymentMode,
  isSwitchingPaymentMode = false,
  recipientUpiId,
  recipientPayee,
  copiedUpi,
  onCopyUpi,
  transactionRef,
  setTransactionRef,
  receiptImage,
  setReceiptImage,
  setReceiptPreview,
  isSubmittingPayment,
  onSubmitPayment,
  onReceiptFileChange,
}) {
  const amountDueNow = Number(payableNow ?? totalAmount ?? 0);
  const restDueAtCheckIn = Number(balanceAfterPayment ?? Math.max(0, totalAmount - amountDueNow));
  const isAdvanceSelected = paymentMode === 'ADVANCE_500' && totalAmount > 500;
  const submittedExpectedAmt = Number(
    booking?.upiPayment?.expectedAmount || upiDetails?.expectedAmount || amountDueNow
  );
  const verifiedPaidSoFar =
    Number(booking?.paidAmount || 0) > 0 ? Number(booking.paidAmount) : Number(totalAmount || 0);
  const verifiedRemainingDue = getRemainingBalance(booking);

  const upiIntentUrl =
    upiDetails?.upiUri ||
    (recipientUpiId
      ? buildUpiPaymentUri({
          upiId: recipientUpiId,
          payeeName: recipientPayee,
          amount: amountDueNow,
          bookingRef: booking?.bookingReferenceId || booking?._id,
        })
      : '');

  if (statusMeta.step < 2) return null;

  return (
    <div className="w-full space-y-4 pt-2">
      {/* Black horizontal line dividing Requested data from Payment */}
      <hr className="border-black border-t" />

      <span className="text-xs sm:text-sm font-bold text-slate-400 uppercase tracking-wider block px-1">
        # Step 2. Payment
      </span>

      {/* Alert: Host Re-request for Correct UTR */}
      {statusMeta.type === 'upi_rejected' && (
        <div className="rounded-3xl p-6 sm:p-7 border-2 border-rose-300 bg-rose-50/70 space-y-4 shadow-2xs">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-bold text-rose-900">
                  Host Requested Correct Payment Details
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">
                  {isMaxAttemptsExceeded ? 'Attempts Exceeded' : 'Final Chance (Attempt 2 of 2)'}
                </span>
              </div>
              <p className="text-xs text-rose-700/90 mt-1 font-medium leading-relaxed">
                The host reviewed your payment reference and could not verify the credit in their bank statement.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-rose-200/80 space-y-1">
            <span className="text-[11px] font-bold text-rose-600 uppercase tracking-wider block">
              Reason Given by Host:
            </span>
            <p className="text-sm font-semibold text-[#1f1b16] italic">
              &ldquo;{booking?.upiPayment?.rejectionReason || upiDetails?.rejectionReason || 'UPI reference did not match host bank records'}&rdquo;
            </p>
            {booking?.upiPayment?.transactionRef && (
              <p className="text-xs text-slate-500 pt-1 font-medium">
                Previously submitted reference: <span className="font-mono font-bold text-slate-700">{formatUtrNumber(booking.upiPayment.transactionRef)}</span>
              </p>
            )}
          </div>

          {!isMaxAttemptsExceeded ? (
            <p className="text-xs text-slate-600 font-medium">
              Please open your UPI app (Google Pay, PhonePe, Paytm, BHIM) and locate the <strong>12-digit UTR or Bank Reference ID (RRN)</strong>. Enter it below and attach your payment receipt screenshot.
            </p>
          ) : (
            <div className="p-3.5 rounded-2xl bg-rose-600/10 text-rose-700 text-xs font-semibold">
              Maximum submission attempts reached. If you have already paid, please contact the host directly via phone/WhatsApp to confirm manually.
            </div>
          )}
        </div>
      )}

      {/* Permanent Timeout Card */}
      {isPermanentlyTimedOut && (
        <div className="rounded-3xl border border-rose-200 bg-rose-50/60 p-5 sm:p-6 space-y-3 shadow-xs">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold text-rose-950">
                Payment Window Closed
              </h3>
              <p className="text-xs sm:text-sm text-rose-800/90 font-medium mt-0.5">
                The payment deadline has elapsed and this booking slot has been released.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Active Payment Box (QR + UTR Input Form) */}
      {(statusMeta.type === 'awaiting_payment' || (statusMeta.type === 'upi_rejected' && !isMaxAttemptsExceeded)) && (
        <div className="rounded-[28px] border border-slate-200/90 bg-white p-5 sm:p-7 space-y-6 shadow-[0_18px_50px_-15px_rgba(15,23,42,0.12)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-[11px] font-bold text-amber-800 uppercase tracking-wider">
                # Step 2 · Payment
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-[#1f1b16] mt-2 tracking-tight">
                Pay Host via UPI
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 font-medium mt-0.5">
                Scan the QR code, open your UPI app directly, or copy the UPI ID below.
              </p>
            </div>

            {countdownSec !== null && countdownSec > 0 && (
              <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50/70 border border-amber-200/80 text-amber-900 shadow-2xs shrink-0">
                <svg className="w-4 h-4 animate-spin text-amber-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <div className="text-left">
                  <span className="text-[10px] block font-bold uppercase tracking-wider text-amber-600">Time to Pay</span>
                  <span className="font-mono text-sm font-black tabular-nums">{formatCountdown(countdownSec)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Pay Full Amount vs Pay ₹500 Advance Option */}
          <SplitPaymentModeSelector
            totalAmount={totalAmount}
            paymentMode={paymentMode}
            onSelectMode={onSelectPaymentMode}
            disabled={isSubmittingPayment}
            isSwitching={isSwitchingPaymentMode}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6 items-center p-4 sm:p-6 rounded-3xl bg-gradient-to-br from-slate-50 via-white to-emerald-50/40 border border-slate-200/80">
            <div className="flex flex-col items-center text-center p-2">
              {upiDetails?.qrCodeDataUrl ? (
                <div className="p-3.5 bg-white rounded-3xl shadow-md ring-1 ring-slate-200/80">
                  <img
                    decoding="async"
                    loading="lazy"
                    src={upiDetails.qrCodeDataUrl}
                    alt="Scan Host UPI QR Code to Pay"
                    className="w-44 h-44 sm:w-52 sm:h-52 object-contain"
                  />
                </div>
              ) : (
                <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-3xl bg-slate-100 border border-dashed border-slate-300 flex flex-col items-center justify-center p-4 text-center">
                  <svg className="w-10 h-10 text-slate-400 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 013.75 9.375v-4.5zM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 01-1.125-1.125v-4.5zM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0113.5 9.375v-4.5z" />
                  </svg>
                  <span className="text-xs text-slate-500 font-semibold">QR Code Unavailable</span>
                  <span className="text-[11px] text-slate-400 mt-1">Please use the UPI ID below to pay directly</span>
                </div>
              )}
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mt-3">
                Scan with any UPI App
              </span>
              <span className="text-xs text-slate-400 font-medium">GPay • PhonePe • Paytm • BHIM</span>
            </div>

            <div className="space-y-3.5">
              <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                  {isAdvanceSelected ? 'Advance Amount to Pay Now' : 'Total Amount to Pay'}
                </span>
                <div className="flex items-baseline gap-2.5 flex-wrap mt-1">
                  <div className="text-3xl sm:text-4xl font-black text-emerald-600 tabular-nums tracking-tight">
                    ₹{amountDueNow.toLocaleString('en-IN')}
                  </div>
                  {isAdvanceSelected && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      ₹500 Advance
                    </span>
                  )}
                </div>
                {isAdvanceSelected && restDueAtCheckIn > 0 && (
                  <p className="text-xs font-semibold text-amber-700 mt-1.5">
                    Pay rest ₹{restDueAtCheckIn.toLocaleString('en-IN')} at property during check-in (Total: ₹{totalAmount.toLocaleString('en-IN')})
                  </p>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-1">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">Payee Name</span>
                <div className="text-sm font-bold text-[#1f1b16] truncate">{recipientPayee}</div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white border border-slate-200/80 shadow-2xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Host UPI ID</span>
                  <button
                    type="button"
                    onClick={onCopyUpi}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-xs font-bold text-teal-700 cursor-pointer active:scale-95 transition-all"
                  >
                    {copiedUpi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedUpi ? 'Copied!' : 'Copy'}</span>
                  </button>
                </div>
                <div className="font-mono text-sm font-black text-[#1f1b16] break-all select-all">
                  {recipientUpiId || 'UPI ID not provided by host'}
                </div>
              </div>
            </div>
          </div>

          {/* Open UPI App CTA Button (above UTR field) */}
          {upiIntentUrl && (
            <div className="space-y-2.5">
              <a
                href={upiIntentUrl}
                className="w-full min-h-[48px] py-3 px-6 rounded-2xl font-bold text-sm sm:text-base text-white bg-gradient-to-r from-[#0f766e] to-emerald-600 hover:from-[#0d655e] hover:to-emerald-700 shadow-md shadow-emerald-900/15 transition-all active:scale-[0.99] flex items-center justify-center gap-2.5"
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>Open App</span>
                <ExternalLink className="w-4 h-4 opacity-85 shrink-0" />
              </a>
              <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                <div className="h-px flex-1 bg-slate-200/80" />
                <span>After paying, enter your 12-digit UTR below</span>
                <div className="h-px flex-1 bg-slate-200/80" />
              </div>
            </div>
          )}

          {/* Submission Form for 12-digit UTR */}
          <form onSubmit={onSubmitPayment} className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                12-Digit UPI Transaction Reference (UTR) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={14}
                required
                value={formatUtrNumber(transactionRef)}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, '').slice(0, 12);
                  setTransactionRef(val);
                }}
                onKeyDown={(e) => {
                  if (
                    !/^\d$/.test(e.key) &&
                    !['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter'].includes(e.key) &&
                    !e.ctrlKey &&
                    !e.metaKey
                  ) {
                    e.preventDefault();
                  }
                }}
                placeholder="Enter 12-digit UPI reference (e.g. 430219882711)"
                className="w-full px-4 py-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 text-[#1f1b16] font-mono text-base font-bold focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-4 focus:ring-teal-500/10 transition-all"
              />
              <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
                <span>Found in your UPI app receipt under &ldquo;UPI Transaction ID&rdquo; or &ldquo;UTR&rdquo;.</span>
                <span className={`font-mono font-bold px-2 py-0.5 rounded-md ${transactionRef.length === 12 ? 'bg-emerald-50 text-emerald-700' : 'text-slate-400'}`}>
                  {transactionRef.length}/12
                </span>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmittingPayment || transactionRef.trim().length !== 12}
                className={`w-full min-h-[48px] py-3.5 px-6 rounded-full font-bold text-sm sm:text-base text-white shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 ${
                  statusMeta.type === 'upi_rejected'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#1f1b16] hover:bg-[#0f766e]'
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {isSubmittingPayment ? (
                  <>
                    <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    <span>Sending for Verification...</span>
                  </>
                ) : statusMeta.type === 'upi_rejected' ? (
                  <>
                    <span>Submit Corrected UTR (Final Attempt)</span>
                    <span>→</span>
                  </>
                ) : (
                  <>
                    <span>Send for Verification</span>
                    <span>→</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Case: Payment Submitted • Awaiting Verification */}
      {statusMeta.type === 'verifying' && (
        <div className="rounded-3xl border border-teal-200/90 bg-teal-50/60 p-6 sm:p-8 space-y-5 shadow-2xs">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <span className="text-xs font-bold text-teal-700 uppercase tracking-wider">
                # Step 2. Payment
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-[#1f1b16] mt-0.5">
                Payment Reference Submitted — Host is Verifying
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed font-medium">
                Thank you! Your UPI reference number has been delivered to the host. The host is checking their bank statement and will approve your booking shortly.
              </p>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-teal-200/80 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="text-slate-400 font-bold uppercase tracking-wider">Amount Sent:</span>
              <span className="font-mono font-bold text-emerald-700">
                ₹{submittedExpectedAmt.toLocaleString('en-IN')}
                {booking?.paymentPlan === 'ADVANCE_500' && totalAmount > submittedExpectedAmt
                  ? ` (Advance • ₹${(totalAmount - submittedExpectedAmt).toLocaleString('en-IN')} at check-in)`
                  : ' (Full)'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="text-slate-400 font-bold uppercase tracking-wider">Submitted Reference (UTR):</span>
              <span className="font-mono font-bold text-[#1f1b16]">
                {formatUtrNumber(booking?.upiPayment?.transactionRef || transactionRef) || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="text-slate-400 font-bold uppercase tracking-wider">Submitted At:</span>
              <span className="text-slate-800 font-bold">
                {booking?.upiPayment?.submittedAt ? new Date(booking.upiPayment.submittedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs sm:text-sm">
              <span className="text-slate-400 font-bold uppercase tracking-wider">Host Notification:</span>
              <span className="text-emerald-700 font-bold">Sent via Email & Dashboard</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
            <svg className="w-4 h-4 text-teal-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            <span>Most hosts verify within 15–30 minutes. You can leave this page safely.</span>
          </div>
        </div>
      )}

      {/* Case: Payment Confirmed (Step >= 3) */}
      {statusMeta.step >= 3 && (
        <div className="w-full space-y-3 px-1 py-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-base sm:text-lg font-bold text-[#1f1b16]">
              {verifiedRemainingDue > 0
                ? 'Advance Verified by Host'
                : 'Payment Verified by Host'}
            </div>
            {verifiedRemainingDue > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs sm:text-sm font-bold bg-amber-50 text-amber-800 border border-amber-200">
                ₹{verifiedPaidSoFar.toLocaleString('en-IN')} Paid • ₹{verifiedRemainingDue.toLocaleString('en-IN')} Due at Check-In
              </span>
            ) : (
              <span className="text-sm sm:text-base font-bold text-emerald-600">
                Paid in Full (₹{verifiedPaidSoFar.toLocaleString('en-IN')})
              </span>
            )}
          </div>
          {verifiedRemainingDue > 0 && (
            <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/90 text-xs sm:text-sm text-amber-900 font-medium">
              Your ₹{verifiedPaidSoFar.toLocaleString('en-IN')} advance has locked your room. Pay the remaining balance of{' '}
              <strong className="font-mono">₹{verifiedRemainingDue.toLocaleString('en-IN')}</strong> directly to the host at check-in.
            </div>
          )}
          {(booking?.upiPayment?.transactionRef || transactionRef) && (
            <div className="flex items-center justify-between text-xs sm:text-sm pt-2 border-t border-slate-200/80">
              <span className="text-slate-500 font-medium">Submitted Reference (UTR):</span>
              <span className="font-mono font-bold text-slate-800">{formatUtrNumber(booking.upiPayment?.transactionRef || transactionRef)}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
