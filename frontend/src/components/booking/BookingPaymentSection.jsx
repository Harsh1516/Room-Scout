import { useState } from 'react';
import { Smartphone, ExternalLink, Copy, Check, ChevronDown, X } from 'lucide-react';
import { formatCountdown, buildUpiPaymentUri } from '../../utils/bookingPayment';
import { formatUtrNumber } from '../../utils/bookingDetailsHelpers';
import { getRemainingBalance } from '../../utils/guestFilters';
import { InstantDialog } from '../common/InstantDialog';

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
  const canSplitAdvance = Number(totalAmount || 0) > 500;
  const isAdvanceSelected = paymentMode === 'ADVANCE_500' && canSplitAdvance;
  const [showMethodMenu, setShowMethodMenu] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showUtrGuide, setShowUtrGuide] = useState(false);
  const [utrAppTab, setUtrAppTab] = useState('paytm');
  const [hasSelectedMethod, setHasSelectedMethod] = useState(
    () => !canSplitAdvance || statusMeta.type === 'upi_rejected'
  );

  const handleChooseMethod = async (mode) => {
    setShowMethodMenu(false);
    setHasSelectedMethod(true);
    setShowQrModal(true);
    if (mode !== paymentMode && typeof onSelectPaymentMode === 'function') {
      await onSelectPaymentMode(mode);
    }
  };
  const submittedExpectedAmt = Number(
    booking?.upiPayment?.expectedAmount || upiDetails?.expectedAmount || amountDueNow
  );
  const verifiedPaidSoFar =
    Number(booking?.paidAmount || 0) > 0 ? Number(booking.paidAmount) : Number(totalAmount || 0);
  const verifiedRemainingDue = getRemainingBalance(booking);

  const upiIntentUrl = recipientUpiId
    ? buildUpiPaymentUri({
        upiId: recipientUpiId,
        payeeName: recipientPayee,
        amount: amountDueNow,
        bookingRef: booking?.bookingReferenceId || booking?._id,
      })
    : upiDetails?.upiUri || '';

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

      {/* Active Payment Box (Timer -> Method Button -> Unified QR Card -> UTR Form) */}
      {!isPermanentlyTimedOut && (statusMeta.type === 'awaiting_payment' || (statusMeta.type === 'upi_rejected' && !isMaxAttemptsExceeded)) && (
        <div className="rounded-[28px] border border-slate-200/90 bg-white p-5 sm:p-6 space-y-4 shadow-[0_18px_50px_-15px_rgba(15,23,42,0.12)]">
          {countdownSec !== null && countdownSec > 0 && (
            <div className="flex items-center justify-between gap-2.5 px-4 py-3 rounded-2xl bg-gradient-to-r from-amber-50 to-orange-50/70 border border-amber-200/80 text-amber-900 shadow-2xs">
              <div className="flex items-center gap-2">
                <svg className="w-4.5 h-4.5 animate-spin text-amber-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <span className="text-[13px] sm:text-sm font-bold uppercase tracking-wider text-amber-700">Time to Pay</span>
              </div>
              <span className="font-mono text-base sm:text-lg font-black tabular-nums">{formatCountdown(countdownSec)}</span>
            </div>
          )}

          {/* Method Button + Centered Instant Dialog */}
          <button
            type="button"
            disabled={isSubmittingPayment || isSwitchingPaymentMode}
            onClick={() => (canSplitAdvance ? setShowMethodMenu(true) : setShowQrModal(true))}
            className="w-full min-h-[50px] px-4 py-3 rounded-2xl border-2 border-slate-200 hover:border-slate-300 bg-slate-50/80 hover:bg-slate-100/80 flex items-center justify-between gap-3 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60"
          >
            <span className="text-[15px] sm:text-base font-bold text-[#1f1b16] truncate">
              {!canSplitAdvance
                ? `Pay ₹${Number(totalAmount || 0).toLocaleString('en-IN')} via UPI`
                : !hasSelectedMethod
                ? 'Select payment method'
                : isAdvanceSelected
                ? 'Pay ₹500 Advance Now'
                : 'Pay Full Money'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {isSwitchingPaymentMode && (
                <span className="w-4 h-4 rounded-full border-2 border-teal-200 border-t-teal-700 animate-spin" />
              )}
              <ChevronDown className="w-4.5 h-4.5 text-slate-600" />
            </div>
          </button>

          {canSplitAdvance && showMethodMenu && (
            <InstantDialog
              label="Select Payment Method"
              busy={isSubmittingPayment || isSwitchingPaymentMode}
              onDismiss={() => setShowMethodMenu(false)}
              backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
              className="w-[calc(100%-2rem)] max-w-[380px] sm:max-w-[400px]"
            >
              <div className="w-full rounded-[28px] border border-slate-200/90 bg-white text-[#1f1b16] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.22)] overflow-hidden select-none">
                <div className="flex items-center justify-center px-4 py-3.5 sm:py-4 border-b border-slate-100">
                  <h3 className="text-[22px] sm:text-[24px] font-bold text-[#1f1b16] tracking-tight leading-none text-center">
                    Select Payment Method
                  </h3>
                </div>

                <div className="p-4 sm:p-5 space-y-3">
                  <button
                    type="button"
                    disabled={isSubmittingPayment || isSwitchingPaymentMode}
                    onClick={() => handleChooseMethod('FULL')}
                    className={`w-full text-left p-4 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60 ${
                      hasSelectedMethod && !isAdvanceSelected
                        ? 'border-[#1f1b16] bg-[#1f1b16]/[0.04] shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[15px] font-bold text-[#1f1b16]">Pay Full Money</span>
                      <span className="text-lg font-black text-emerald-700 font-mono">
                        ₹{Number(totalAmount || 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 font-medium mt-1">
                      One-time complete payment • ₹0 due later
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={isSubmittingPayment || isSwitchingPaymentMode}
                    onClick={() => handleChooseMethod('ADVANCE_500')}
                    className={`w-full text-left p-4 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60 ${
                      hasSelectedMethod && isAdvanceSelected
                        ? 'border-emerald-600 bg-emerald-50/70 shadow-xs'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[15px] font-bold text-[#1f1b16] truncate">
                          Pay ₹500 Advance Now
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white shrink-0">
                          Advance
                        </span>
                      </div>
                      <span className="text-lg font-black text-emerald-700 font-mono shrink-0">₹500</span>
                    </div>
                    <p className="text-xs text-slate-600 font-medium mt-1">
                      Pay rest ₹{Math.max(0, Number(totalAmount || 0) - 500).toLocaleString('en-IN')} at check-in
                    </p>
                  </button>
                </div>
              </div>
            </InstantDialog>
          )}

          {showQrModal && (
            <InstantDialog
              label="UPI Payment QR"
              onDismiss={() => setShowQrModal(false)}
              backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
              className="w-[calc(100%-2rem)] max-w-[380px] sm:max-w-[400px]"
            >
              <div className="w-full rounded-[28px] border border-slate-200/90 bg-white text-[#1f1b16] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.22)] overflow-hidden select-none">
                <div className="flex items-center justify-center px-4 py-3.5 sm:py-4 border-b border-slate-100">
                  <h3 className="text-[22px] sm:text-[24px] font-bold text-[#1f1b16] tracking-tight leading-none text-center">
                    Scan &amp; Pay
                  </h3>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  {/* Unified QR Card: Payee Name & UPI ID above QR, Price below QR */}
                  <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-slate-50 via-white to-emerald-50/40 border border-slate-200/80 flex flex-col items-center text-center space-y-3.5">
                    {/* Above QR: Payee Name + Host UPI ID */}
                    <div className="w-full space-y-2 border-b border-slate-200/70 pb-3.5">
                      <div className="text-base sm:text-lg font-extrabold text-[#1f1b16] truncate">
                        {recipientPayee}
                      </div>
                      <div className="flex items-center justify-center gap-2 flex-wrap">
                        <span className="font-mono text-sm sm:text-[15px] font-bold text-slate-700 break-all select-all">
                          {recipientUpiId || 'UPI ID not provided by host'}
                        </span>
                        {recipientUpiId && (
                          <button
                            type="button"
                            onClick={onCopyUpi}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-50 hover:bg-teal-100 text-xs font-bold text-teal-700 cursor-pointer active:scale-95 transition-all shrink-0"
                          >
                            {copiedUpi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedUpi ? 'Copied!' : 'Copy'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Center: QR Code */}
                    {isSwitchingPaymentMode ? (
                      <div className="w-44 h-44 sm:w-48 sm:h-48 rounded-3xl bg-white border border-slate-200/80 flex flex-col items-center justify-center gap-2.5">
                        <span className="w-7 h-7 rounded-full border-[3px] border-emerald-200 border-t-emerald-600 animate-spin" />
                        <span className="text-xs font-semibold text-slate-500">Updating QR...</span>
                      </div>
                    ) : upiDetails?.qrCodeDataUrl ? (
                      <div className="p-3 bg-white rounded-3xl shadow-md ring-1 ring-slate-200/80">
                        <img
                          decoding="async"
                          loading="lazy"
                          src={upiDetails.qrCodeDataUrl}
                          alt="Scan Host UPI QR Code to Pay"
                          className="w-44 h-44 sm:w-48 sm:h-48 object-contain"
                        />
                      </div>
                    ) : (
                      <div className="w-44 h-44 sm:w-48 sm:h-48 rounded-3xl bg-slate-100 border border-dashed border-slate-300 flex flex-col items-center justify-center p-4 text-center">
                        <span className="text-xs text-slate-500 font-semibold">QR Code Unavailable</span>
                        <span className="text-[11px] text-slate-400 mt-1">Use the UPI ID above to pay directly</span>
                      </div>
                    )}

                    {/* Below QR: Price */}
                    <div className="w-full border-t border-slate-200/70 pt-3 space-y-1">
                      <div className="flex items-center justify-center gap-2 flex-wrap">
                        <span className="text-3xl font-black text-emerald-600 tabular-nums tracking-tight">
                          ₹{amountDueNow.toLocaleString('en-IN')}
                        </span>
                        {isAdvanceSelected && (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            Advance
                          </span>
                        )}
                      </div>
                      {isAdvanceSelected && restDueAtCheckIn > 0 && (
                        <p className="text-xs font-semibold text-amber-700">
                          Rest ₹{restDueAtCheckIn.toLocaleString('en-IN')} due at check-in
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Bottom: Wrapped Real Pay Now Button */}
                  {upiIntentUrl && (
                    <div className="flex justify-center pt-1">
                      <a
                        href={isSwitchingPaymentMode ? undefined : upiIntentUrl}
                        aria-disabled={isSwitchingPaymentMode}
                        onClick={(e) => {
                          if (isSwitchingPaymentMode) e.preventDefault();
                        }}
                        className={`w-fit min-h-[50px] py-3 px-9 rounded-full font-extrabold text-base text-white bg-gradient-to-b from-[#10b981] to-[#047857] hover:from-[#059669] hover:to-[#065f46] shadow-[0_10px_24px_-6px_rgba(5,150,105,0.5),0_2px_6px_rgba(0,0,0,0.12)] ring-1 ring-inset ring-white/30 transition-all active:scale-95 flex items-center justify-center gap-2.5 ${
                          isSwitchingPaymentMode ? 'opacity-60 pointer-events-none' : ''
                        }`}
                      >
                        <Smartphone className="w-5 h-5 shrink-0" />
                        <span>Pay Now</span>
                        <ExternalLink className="w-4 h-4 opacity-90 shrink-0" />
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </InstantDialog>
          )}

          {/* Submission Form for 12-digit UTR */}
          <form onSubmit={onSubmitPayment} className="space-y-4 pt-1">
            <div className="space-y-2">
              <label className="block text-[13px] sm:text-sm font-bold text-slate-800 tracking-tight">
                12-Digit UPI Reference (UTR) <span className="text-rose-500">*</span>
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
                placeholder="Enter 12 digit UTR to verify your payment"
                className="w-full px-4 py-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 text-[#1f1b16] font-mono text-base sm:text-lg font-bold tracking-wider placeholder:font-sans placeholder:font-medium placeholder:tracking-normal placeholder:text-sm sm:placeholder:text-[15px] focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-4 focus:ring-teal-500/10 transition-all"
              />
              <div className="flex items-center justify-between gap-2 text-[13px] sm:text-sm font-medium">
                <button
                  type="button"
                  onClick={() => setShowUtrGuide(true)}
                  className="text-blue-600 hover:text-blue-700 font-semibold underline underline-offset-2 cursor-pointer transition-colors"
                >
                  Where to find this UTR?
                </button>
                <span className={`font-mono text-xs sm:text-[13px] font-bold px-2 py-0.5 rounded-md ${transactionRef.length === 12 ? 'bg-emerald-50 text-emerald-700' : 'text-slate-500'}`}>
                  {transactionRef.length}/12
                </span>
              </div>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={isSubmittingPayment || transactionRef.trim().length !== 12}
                className={`w-full min-h-[50px] py-3.5 px-6 rounded-full font-extrabold text-[15px] sm:text-base tracking-tight text-white shadow-md transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 ${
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

          {showUtrGuide && (
            <InstantDialog
              label="Where to find 12-digit UTR"
              onDismiss={() => setShowUtrGuide(false)}
              backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
              className="w-[calc(100%-1.5rem)] max-w-[400px]"
            >
              <div className="w-full max-h-[88dvh] flex flex-col rounded-[28px] border border-slate-200/90 bg-white text-[#1f1b16] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.22)] overflow-hidden select-none">
                <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-100 shrink-0">
                  <h3 className="text-[19px] sm:text-[21px] font-bold text-[#1f1b16] tracking-tight leading-none">
                    Where to find this UTR?
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowUtrGuide(false)}
                    aria-label="Close UTR guide"
                    className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer active:scale-95 transition-all"
                  >
                    <X className="w-4 h-4 stroke-[2.4]" />
                  </button>
                </div>

                <div className="px-4 pt-3 pb-2 shrink-0">
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-full bg-slate-100 border border-slate-200/80">
                    {[
                      { id: 'paytm', label: 'Paytm' },
                      { id: 'phonepe', label: 'PhonePe' },
                      { id: 'gpay', label: 'Google Pay' },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setUtrAppTab(tab.id)}
                        className={`py-2 px-2 rounded-full text-xs sm:text-[13px] font-bold transition-all cursor-pointer ${
                          utrAppTab === tab.id
                            ? 'bg-[#1f1b16] text-white shadow-xs'
                            : 'text-slate-600 hover:text-[#1f1b16]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 pt-2 overflow-y-auto flex-1 min-h-0 flex flex-col items-center">
                  <div className="w-full rounded-2xl overflow-hidden border border-slate-200/90 bg-slate-950 shadow-sm">
                    <img
                      src={
                        utrAppTab === 'phonepe'
                          ? '/images/utr/phonepe-utr.jpg'
                          : utrAppTab === 'paytm'
                          ? '/images/utr/paytm-utr.jpg'
                          : '/images/utr/gpay-utr.jpg'
                      }
                      alt={`Example showing where to find the 12-digit UTR in ${
                        utrAppTab === 'phonepe' ? 'PhonePe' : utrAppTab === 'paytm' ? 'Paytm' : 'Google Pay'
                      }`}
                      className="w-full h-auto max-h-[60dvh] object-contain mx-auto"
                    />
                  </div>
                </div>
              </div>
            </InstantDialog>
          )}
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
          {(() => {
            const utrRef = booking?.upiPayment?.transactionRef || transactionRef;
            const isAdvanceBooking =
              booking?.paymentPlan === 'ADVANCE_500' ||
              booking?.upiPayment?.paymentMode === 'ADVANCE_500' ||
              (Number(booking?.upiPayment?.expectedAmount || 0) > 0 &&
                Number(booking?.upiPayment?.expectedAmount || 0) < Number(totalAmount || 0));
            const utrPaidAmt = Number(
              booking?.upiPayment?.expectedAmount ||
                booking?.advancePaidAmount ||
                (isAdvanceBooking ? 500 : 0)
            );
            const checkInPaidAmt =
              verifiedRemainingDue === 0 && isAdvanceBooking && utrPaidAmt > 0
                ? Math.max(0, verifiedPaidSoFar - utrPaidAmt)
                : 0;

            return (
              <div className="space-y-2 pt-2 border-t border-slate-200/80 text-xs sm:text-sm">
                {checkInPaidAmt > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 font-medium">Advance Paid (via UTR):</span>
                    <span className="font-bold text-emerald-700 tabular-nums">
                      ₹{utrPaidAmt.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
                {utrRef && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 font-medium">Submitted Reference (UTR):</span>
                    <span className="font-mono font-bold text-slate-800">{formatUtrNumber(utrRef)}</span>
                  </div>
                )}
                {checkInPaidAmt > 0 && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500 font-medium">Rest Paid at Check-in:</span>
                    <span className="font-bold text-emerald-700 tabular-nums">
                      ₹{checkInPaidAmt.toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
