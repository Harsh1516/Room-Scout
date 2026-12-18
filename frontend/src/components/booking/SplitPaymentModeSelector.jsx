export const ADVANCE_BOOKING_RUPEES = 500;

/**
 * Shared two-option selector letting guests pay full rent or ₹500 advance + rest at check-in.
 */
export function SplitPaymentModeSelector({
  totalAmount = 0,
  paymentMode = 'FULL',
  onSelectMode,
  disabled = false,
  isSwitching = false,
}) {
  const safeTotal = Math.max(0, Number(totalAmount || 0));
  if (safeTotal <= ADVANCE_BOOKING_RUPEES) return null;

  const restAmount = Math.max(0, safeTotal - ADVANCE_BOOKING_RUPEES);
  const isAdvance = paymentMode === 'ADVANCE_500';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
          Choose Payment Option
        </span>
        {isSwitching && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-teal-700">
            <span className="w-3 h-3 rounded-full border-2 border-teal-200 border-t-teal-700 animate-spin" />
            <span>Updating QR...</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={disabled || isSwitching}
          onClick={() => onSelectMode?.('FULL')}
          className={`text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed ${
            !isAdvance
              ? 'border-[#1f1b16] bg-[#1f1b16]/[0.04] shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs sm:text-[13px] font-bold text-[#1f1b16]">
              Pay Full Amount
            </span>
            <span
              className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                !isAdvance ? 'border-[#1f1b16] bg-[#1f1b16]' : 'border-slate-300'
              }`}
            >
              {!isAdvance && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
            </span>
          </div>
          <div className="text-base sm:text-lg font-black text-emerald-700 font-mono mt-1">
            ₹{safeTotal.toLocaleString('en-IN')}
          </div>
          <p className="text-[11px] text-slate-500 font-medium mt-0.5">
            One-time complete payment • ₹0 due later
          </p>
        </button>

        <button
          type="button"
          disabled={disabled || isSwitching}
          onClick={() => onSelectMode?.('ADVANCE_500')}
          className={`text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed ${
            isAdvance
              ? 'border-emerald-600 bg-emerald-50/70 shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs sm:text-[13px] font-bold text-[#1f1b16] truncate">
                Pay ₹500 Now
              </span>
              <span className="px-1.5 py-0.5 rounded-full text-[9.5px] font-bold bg-emerald-600 text-white shrink-0">
                Advance
              </span>
            </div>
            <span
              className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                isAdvance ? 'border-emerald-600 bg-emerald-600' : 'border-slate-300'
              }`}
            >
              {isAdvance && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
            </span>
          </div>
          <div className="text-base sm:text-lg font-black text-emerald-700 font-mono mt-1">
            ₹{ADVANCE_BOOKING_RUPEES.toLocaleString('en-IN')}
          </div>
          <p className="text-[11px] text-slate-600 font-medium mt-0.5">
            Pay rest ₹{restAmount.toLocaleString('en-IN')} while check-in
          </p>
        </button>
      </div>
    </div>
  );
}

export default SplitPaymentModeSelector;
