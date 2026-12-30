import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { getConsoleSegmentClassName } from './segmentButtonClass';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseISODate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatCompactRange(checkIn, checkOut) {
  const d1 = parseISODate(checkIn);
  const d2 = parseISODate(checkOut);
  if (!d1) return 'When';
  if (!d2) return `${d1.getDate()} ${MONTHS_SHORT[d1.getMonth()]}`;
  if (d1.getMonth() === d2.getMonth() && d1.getFullYear() === d2.getFullYear()) {
    return `${d1.getDate()}-${d2.getDate()} ${MONTHS_SHORT[d1.getMonth()]}`;
  }
  return `${d1.getDate()} ${MONTHS_SHORT[d1.getMonth()]}-${d2.getDate()} ${MONTHS_SHORT[d2.getMonth()]}`;
}

function formatChipDate(iso) {
  const d = parseISODate(iso);
  if (!d) return 'Select';
  return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
}

export function WhenControl({
  checkIn = '',
  checkOut = '',
  onChangeDates,
  isOpen,
  onToggle,
  onClose,
  dropdownPortal = null,
}) {
  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);
  const todayISO = useMemo(() => toISODate(today), [today]);

  const [viewMonth, setViewMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const isWhenActive = Boolean(checkIn && checkOut);
  const displayLabel = isWhenActive ? formatCompactRange(checkIn, checkOut) : checkIn ? formatChipDate(checkIn) : 'When';

  const calendarDays = useMemo(() => {
    const y = viewMonth.getFullYear();
    const m = viewMonth.getMonth();
    const firstDow = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDow; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dt = new Date(y, m, d);
      cells.push({ day: d, iso: toISODate(dt), isPast: dt < today });
    }
    return cells;
  }, [viewMonth, today]);

  const canGoPrev =
    viewMonth.getFullYear() > today.getFullYear() ||
    (viewMonth.getFullYear() === today.getFullYear() && viewMonth.getMonth() > today.getMonth());

  const handleDayClick = (iso) => {
    if (!checkIn || (checkIn && checkOut)) {
      onChangeDates?.({ checkIn: iso, checkOut: '' });
      return;
    }
    if (iso <= checkIn) {
      onChangeDates?.({ checkIn: iso, checkOut: '' });
      return;
    }
    onChangeDates?.({ checkIn, checkOut: iso });
    onClose?.();
  };

  const applyPreset = (offsetDays, nights) => {
    const start = new Date(today);
    start.setDate(start.getDate() + offsetDays);
    const end = new Date(start);
    end.setDate(end.getDate() + nights);
    onChangeDates?.({ checkIn: toISODate(start), checkOut: toISODate(end) });
    onClose?.();
  };

  const handleReset = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onChangeDates?.({ checkIn: '', checkOut: '' });
    onClose?.();
  };

  return (
    <div className="z-20 h-full">
      {/* Trigger Pill (First position in console) */}
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        }}
        className={getConsoleSegmentClassName(Boolean(checkIn), 'rounded-l-full rounded-r-none')}
        title="Select check-in & check-out dates (per-night stays)"
      >
        <span className="max-w-20 sm:max-w-28 truncate text-center font-bold text-[13px] sm:text-[15px] tracking-tight leading-none">
          {displayLabel}
        </span>
      </button>

      {/* Date Range Picker Pop-up */}
      {isOpen && (() => {
        const dropdownContent = (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${
              dropdownPortal ? '' : 'absolute top-full mt-2.5 sm:mt-3.5 left-1/2 -translate-x-1/2 z-50 '
            }w-[296px] sm:w-[320px] max-w-[calc(100vw-24px)] p-3 rounded-2xl apple-liquid-dropdown text-[#1f1b16] space-y-2.5 animate-in fade-in duration-75 shadow-xl border border-slate-200/90 bg-white`}
          >
            {/* Header: Check-in / Check-out summary + Reset */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                <span className={`px-2.5 py-1 rounded-lg border ${checkIn ? 'bg-blue-50 border-[#2563EB]/30 text-[#1D4ED8]' : 'bg-[#f7f4ee] border-slate-200 text-slate-600'}`}>
                  In: {formatChipDate(checkIn)}
                </span>
                <span className="text-slate-400">→</span>
                <span className={`px-2.5 py-1 rounded-lg border ${checkOut ? 'bg-blue-50 border-[#2563EB]/30 text-[#1D4ED8]' : 'bg-[#f7f4ee] border-slate-200 text-slate-600'}`}>
                  Out: {formatChipDate(checkOut)}
                </span>
              </div>
              {(checkIn || checkOut) && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs font-bold text-rose-500 hover:underline cursor-pointer px-1.5 py-1"
                >
                  Clear
                </button>
              )}
            </div>

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset(0, 1)}
                className="flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-[#f7f4ee] hover:bg-slate-100 border border-slate-200/80 text-slate-700 cursor-pointer transition-colors"
              >
                Tonight
              </button>
              <button
                type="button"
                onClick={() => applyPreset(1, 1)}
                className="flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-[#f7f4ee] hover:bg-slate-100 border border-slate-200/80 text-slate-700 cursor-pointer transition-colors"
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() => applyPreset(0, 2)}
                className="flex-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-[#f7f4ee] hover:bg-slate-100 border border-slate-200/80 text-slate-700 cursor-pointer transition-colors"
              >
                2 Nights
              </button>
            </div>

            {/* Month Navigation */}
            <div className="flex items-center justify-between pt-0.5">
              <button
                type="button"
                disabled={!canGoPrev}
                onClick={() => canGoPrev && setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}
                className={`w-9 h-9 rounded-full flex items-center justify-center bg-slate-50 border border-slate-200 text-slate-700 transition-colors ${
                  canGoPrev ? 'hover:bg-slate-100 active:scale-95 cursor-pointer' : 'opacity-35 cursor-not-allowed'
                }`}
                aria-label="Previous month"
              >
                <svg className="w-4 h-4 stroke-[2.5]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <span className="text-sm font-bold text-slate-800">
                {MONTHS_SHORT[viewMonth.getMonth()]} {viewMonth.getFullYear()}
              </span>
              <button
                type="button"
                onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}
                className="w-9 h-9 rounded-full flex items-center justify-center bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100 active:scale-95 cursor-pointer transition-colors"
                aria-label="Next month"
              >
                <svg className="w-4 h-4 stroke-[2.5]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>

            {/* Weekday Header + Grid */}
            <div className="grid grid-cols-7 gap-y-1 text-center">
              {WEEKDAYS.map((wd) => (
                <span key={wd} className="text-[10px] font-bold text-slate-400 pb-1">
                  {wd}
                </span>
              ))}
              {calendarDays.map((cell, idx) => {
                if (!cell) return <div key={`blank-${idx}`} className="h-8" />;
                const isStart = cell.iso === checkIn;
                const isEnd = cell.iso === checkOut;
                const isInRange = Boolean(checkIn && checkOut && cell.iso > checkIn && cell.iso < checkOut);
                const isToday = cell.iso === todayISO;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={cell.isPast}
                    onClick={() => handleDayClick(cell.iso)}
                    className={`h-8 text-xs font-semibold transition-all flex items-center justify-center ${
                      cell.isPast
                        ? 'text-slate-300 cursor-not-allowed'
                        : isStart || isEnd
                        ? 'bg-[#2563EB] text-white rounded-full shadow-xs cursor-pointer'
                        : isInRange
                        ? 'bg-blue-50 text-[#1D4ED8] cursor-pointer'
                        : isToday
                        ? 'text-[#2563EB] border border-[#2563EB]/40 rounded-full hover:bg-blue-50 cursor-pointer'
                        : 'text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer'
                    }`}
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>

            <p className="text-[10.5px] text-slate-500 text-center pt-0.5">
              Per-night stays available for your selected dates
            </p>
          </div>
        );
        return dropdownPortal ? createPortal(dropdownContent, dropdownPortal) : dropdownContent;
      })()}
    </div>
  );
}

export default WhenControl;
