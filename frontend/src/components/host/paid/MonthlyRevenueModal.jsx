import { Calendar, Globe, Store, X } from 'lucide-react';
import { InstantDialog } from '../../common/InstantDialog';

/**
 * Centered dialog showing Previous Month and Current Month revenue records
 * (total, online/offline breakdown, and paid booking count).
 */
export function MonthlyRevenueModal({ isOpen, onClose, prevMonth, currentMonth }) {
  if (!isOpen) return null;

  const cards = [
    { ...prevMonth, tag: 'Previous Month', accent: 'bg-slate-100 text-slate-700 border-slate-200/80' },
    { ...currentMonth, tag: 'Current Month', accent: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' },
  ];

  return (
    <InstantDialog
      label="Monthly Revenue"
      onDismiss={onClose}
      className="w-[calc(100%_-_1.5rem)] max-w-md"
    >
      <div className="w-full max-h-[90dvh] overflow-y-auto overscroll-contain bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.22)] space-y-4 select-none">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#1f1b16]">
                Monthly Revenue
              </h3>
              <p className="text-xs text-slate-500">
                Previous &amp; current month breakdown
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close monthly revenue"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          {cards.map((item) => (
            <div
              key={item.key}
              className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${item.accent}`}>
                    {item.tag}
                  </span>
                  <h4 className="text-[15px] sm:text-base font-extrabold text-slate-900 mt-1">
                    {item.label}
                  </h4>
                </div>
                <div className="text-right">
                  <span className="text-xl sm:text-2xl font-extrabold font-mono text-emerald-700">
                    ₹{item.total.toLocaleString('en-IN')}
                  </span>
                  <p className="text-[11px] font-semibold text-slate-500">
                    {item.count} {item.count === 1 ? 'Booking' : 'Bookings'}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 font-mono">
                  <Globe className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Online: ₹{item.online.toLocaleString('en-IN')}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-teal-700 font-mono">
                  <Store className="w-3.5 h-3.5 text-teal-600" />
                  <span>Offline: ₹{item.offline.toLocaleString('en-IN')}</span>
                </span>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-full bg-[#1f1b16] hover:bg-black text-white text-sm font-bold transition-colors cursor-pointer active:scale-95"
        >
          Close
        </button>
      </div>
    </InstantDialog>
  );
}
