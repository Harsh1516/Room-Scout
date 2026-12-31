import { X } from 'lucide-react';
import { InstantDialog } from '../common/InstantDialog';

const formatInr = (val) => {
  const num = Number(val || 0);
  return `₹${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
};

export function PriceBreakdownModal({ isOpen, onClose, quote }) {
  if (!isOpen || !quote) return null;

  const isMonthly = Boolean(quote.isMonthly);
  const unitLabel = isMonthly ? 'Month' : 'Night';
  const unitsLabel = isMonthly ? 'Months' : 'Nights';
  const isTaxable = Boolean(quote.isTaxable);
  const gstPct = quote.gstRate ?? quote.effectiveGstRate ?? 0;

  return (
    <InstantDialog
      label="Price Breakdown"
      onDismiss={onClose}
      className="w-[calc(100%_-_1.5rem)] max-w-[390px] sm:max-w-[420px]"
    >
      <div className="w-full rounded-[26px] bg-white text-[#111318] border border-slate-200/90 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.22)] overflow-hidden select-none">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h3 className="text-[18px] sm:text-[19px] font-bold text-[#111318] tracking-tight">
            Price Breakdown
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer active:scale-95"
            aria-label="Close price breakdown"
          >
            <X className="w-4 h-4 stroke-[2.5]" />
          </button>
        </div>

        {/* Rows */}
        <div className="px-5 py-4 space-y-2.5 text-[13.5px] sm:text-[14px]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-600 font-medium">
              Room Rent per {unitLabel}{quote.hasMixedRates ? ' (Avg)' : ''}:
            </span>
            <span className="font-bold text-[#111318] tabular-nums">
              {formatInr(quote.roomRentPerNight)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-600 font-medium">{unitsLabel}:</span>
            <span className="font-bold text-[#111318] tabular-nums">
              {quote.nightsCount || 1}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <span className="text-slate-700 font-semibold">Room Rent Total:</span>
            <span className="font-bold text-[#111318] tabular-nums">
              {formatInr(quote.roomSubtotal)}
            </span>
          </div>

          {Number(quote.foodAmount) > 0 && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600 font-medium">Food Plan:</span>
              <span className="font-bold text-[#111318] tabular-nums">
                {formatInr(quote.foodAmount)}
              </span>
            </div>
          )}

          {isTaxable ? (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
              <span className="text-slate-700 font-semibold">
                Tax : {gstPct}%
              </span>
              <span className="font-bold text-[#111318] tabular-nums">
                {formatInr(quote.totalGst)}
              </span>
            </div>
          ) : (
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
              <span className="text-slate-600 font-medium">Tax : 0%</span>
              <span className="font-semibold text-slate-600 tabular-nums">
                ₹0
              </span>
            </div>
          )}

          {/* Final Total */}
          <div className="pt-3 mt-1 border-t-2 border-slate-200 flex items-center justify-between gap-3">
            <span className="text-[15px] sm:text-[16px] font-extrabold text-[#111318]">
              Final Amount Payable:
            </span>
            <span className="text-[18px] sm:text-[19px] font-black text-[#111318] tabular-nums">
              {formatInr(quote.finalAmountPayable)}
            </span>
          </div>

          <p className="text-[11px] text-slate-500 text-center pt-1">
            Zero platform fee · Direct host payment
          </p>
        </div>
      </div>
    </InstantDialog>
  );
}

export default PriceBreakdownModal;
