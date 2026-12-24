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
}) {
  const ContainerTag = isEditable ? 'label' : 'div';
  const containerProps = isEditable ? { htmlFor: inputId, title: 'Click to edit paid amount' } : {};

  return (
    <ContainerTag
      {...containerProps}
      className={`min-h-[54px] flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-gradient-to-r from-[#f3fbf8] via-[#edf9f4] to-[#e7f6ef] border border-emerald-300/65 shadow-[0_6px_18px_-8px_rgba(15,118,110,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] transition-all ${
        isEditable
          ? 'cursor-text focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/15'
          : ''
      }`}
    >
      <div className="min-w-0">
        <span className="block text-[13.5px] sm:text-[14px] font-bold text-emerald-950 tracking-tight leading-tight">
          {title}
        </span>
        <span className="block text-[12.5px] font-medium text-emerald-800/75 leading-tight mt-0.5 truncate">
          {breakdown || (isMonthly ? 'Select month(s) to calculate' : 'Select date(s) to calculate')}
        </span>
      </div>

      {isEditable ? (
        <span className="shrink-0 inline-flex items-baseline gap-0.5 border-b border-dashed border-emerald-700/35 focus-within:border-emerald-700 pb-0.5">
          <span className="text-[19px] sm:text-[20px] font-extrabold text-[#0b5c55] tracking-tight leading-none select-none">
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
            className="min-w-[2.5ch] py-1 bg-transparent text-right text-[19px] sm:text-[20px] font-extrabold text-[#0b5c55] tracking-tight tabular-nums leading-none focus:outline-none placeholder:text-[#0b5c55]/40"
          />
        </span>
      ) : (
        <span className="shrink-0 text-[19px] sm:text-[20px] font-extrabold text-[#0b5c55] tracking-tight tabular-nums leading-none whitespace-nowrap">
          ₹{Number(displayAmount || 0).toLocaleString('en-IN')}
        </span>
      )}
    </ContainerTag>
  );
}
