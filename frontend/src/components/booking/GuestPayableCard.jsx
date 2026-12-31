/**
 * Full-width emerald payable/paid summary card shared across user bookings and host entries.
 */
export function GuestPayableCard({
  inputId,
  title,
  breakdown,
  isMonthly,
  isEditable,
  paidAmount,
  onPaidAmountChange,
  displayAmount,
  onOpenPriceBreakdown = null,
}) {
  const ContainerTag = isEditable ? 'label' : 'div';
  const containerProps = isEditable ? { htmlFor: inputId, title: 'Click to edit paid amount' } : {};

  return (
    <ContainerTag
      {...containerProps}
      className={`min-h-[60px] flex items-center justify-between gap-3 px-4 py-3.5 rounded-2xl bg-white border-[1.5px] border-[#111318] shadow-[0_10px_28px_-12px_rgba(17,19,24,0.22)] transition-all ${
        isEditable
          ? 'cursor-text focus-within:ring-2 focus-within:ring-slate-900/15'
          : ''
      }`}
    >
      <div className="min-w-0">
        <span className="block text-[14px] sm:text-[14.5px] font-bold text-[#111318] tracking-tight leading-tight">
          {title}
        </span>
        {!breakdown && (
          <span className="block text-[12.5px] font-medium text-slate-600 leading-tight mt-0.5 truncate">
            {isMonthly ? 'Select month(s) to calculate' : 'Select date(s) to calculate'}
          </span>
        )}
        {typeof onOpenPriceBreakdown === 'function' && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onOpenPriceBreakdown();
            }}
            className="inline-block mt-1 text-[12px] font-semibold text-blue-600 underline hover:text-blue-700 cursor-pointer focus:outline-none"
          >
            price breakdown
          </button>
        )}
      </div>

      {isEditable ? (
        <span className="shrink-0 inline-flex items-baseline gap-0.5 border-b border-dashed border-emerald-400 focus-within:border-emerald-700 pb-0.5">
          <span className="text-[21px] sm:text-[22px] font-black text-emerald-700 tracking-tight leading-none select-none">
            ₹
          </span>
          <input
            id={inputId}
            name="paidAmount"
            type="text"
            inputMode="numeric"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="done"
            required
            value={paidAmount}
            onChange={(e) => onPaidAmountChange(e.target.value.replace(/\D/g, ''))}
            placeholder="0"
            aria-label="Paid amount in rupees"
            style={{ width: `${Math.min(7, Math.max(2, String(paidAmount || '0').length))}ch` }}
            className="min-w-[2.5ch] py-1 bg-transparent text-right text-[21px] sm:text-[22px] font-black text-emerald-700 tracking-tight tabular-nums leading-none focus:outline-none placeholder:text-slate-300"
          />
        </span>
      ) : (
        <span className="shrink-0 text-[21px] sm:text-[22px] font-black text-emerald-700 tracking-tight tabular-nums leading-none whitespace-nowrap">
          ₹{Number(displayAmount || 0).toLocaleString('en-IN')}
        </span>
      )}
    </ContainerTag>
  );
}
