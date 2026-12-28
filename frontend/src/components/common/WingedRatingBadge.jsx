/**
 * WingedRatingBadge
 * Renders the wings emblem with a crisp geometric lining-numeral rating value
 * and a refined metallic gold "RATING" label aligned to the Response / Reviews row.
 */
export function WingedRatingBadge({ rating, className = '' }) {
  const displayValue = rating || 'New';

  return (
    <div
      className={`inline-flex items-end justify-center gap-2 sm:gap-3 select-none ${className}`}
      aria-label={`Rating: ${displayValue}`}
    >
      {/* Left Wing */}
      <div className="w-[74px] sm:w-[92px] overflow-hidden shrink-0">
        <img
          src="/rating-wings.png"
          alt=""
          aria-hidden="true"
          draggable={false}
          className="w-[172px] sm:w-[214px] max-w-none h-auto block pointer-events-none select-none"
        />
      </div>

      {/* Centered Rating Value & Label */}
      <div className="flex flex-col items-center justify-center py-1.5 text-center shrink-0">
        <span
          className={`font-black leading-none bg-gradient-to-b from-slate-950 via-slate-800 to-slate-600 bg-clip-text text-transparent drop-shadow-[0_1px_1px_rgba(255,255,255,0.9)] ${
            rating
              ? 'text-[17px] sm:text-[20px] tracking-[-0.04em] tabular-nums'
              : 'text-[13px] sm:text-[14px] tracking-[0.06em] uppercase'
          }`}
        >
          {displayValue}
        </span>
        <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-[0.18em] leading-tight mt-0.5 bg-gradient-to-r from-amber-600 via-yellow-500 to-amber-600 bg-clip-text text-transparent">
          Rating
        </span>
      </div>

      {/* Right Wing */}
      <div className="w-[74px] sm:w-[92px] overflow-hidden shrink-0 flex justify-end">
        <img
          src="/rating-wings.png"
          alt=""
          aria-hidden="true"
          draggable={false}
          className="w-[172px] sm:w-[214px] max-w-none h-auto block pointer-events-none select-none"
        />
      </div>
    </div>
  );
}
