export function WingedRatingBadge({ rating, className = '' }) {
  const displayValue = rating || 'New';

  return (
    <div
      className={`inline-flex items-center justify-center select-none ${className}`}
      aria-label={`Rating: ${displayValue}`}
    >
      <div className="flex flex-col items-center justify-center py-1.5 text-center shrink-0">
        <span
          className={`font-black leading-none bg-gradient-to-b from-slate-950 via-slate-800 to-slate-600 bg-clip-text text-transparent drop-shadow-[0_1px_1px_rgba(255,255,255,0.9)] ${
            rating
              ? 'text-[17px] sm:text-[20px] tracking-[-0.04em] tabular-nums'
              : 'text-[13px] sm:text-[14px] tracking-tight uppercase'
          }`}
        >
          {displayValue}
        </span>
        <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-normal leading-tight mt-0.5 bg-gradient-to-r from-amber-600 via-yellow-500 to-amber-600 bg-clip-text text-transparent">
          Rating
        </span>
      </div>
    </div>
  );
}
