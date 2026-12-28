import { RotateCcw, X } from 'lucide-react';
import { InstantDialog } from '../../common/InstantDialog';

export function ResetRevenueModal({
  showResetModal,
  setShowResetModal,
  rawTotalRevenue,
  rawOnlineRevenue,
  rawOfflineRevenue,
  isResetActive,
  revenueReset,
  isResettingRevenue,
  handleResetRevenue,
  handleRestoreAllTime,
}) {
  if (!showResetModal) return null;

  return (
    <InstantDialog
      label="Reset Revenue Counter"
      onDismiss={() => setShowResetModal(false)}
      busy={isResettingRevenue}
      className="w-[calc(100%_-_1.5rem)] max-w-md"
    >
      <div className="w-full max-h-[90dvh] overflow-y-auto overscroll-contain bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.22)] space-y-4 select-none">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#1f1b16]">
                Reset Revenue Counter
              </h3>
              <p className="text-xs text-slate-500">
                Cycle baseline &amp; payout settlement
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isResettingRevenue}
            onClick={() => setShowResetModal(false)}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 space-y-2 text-xs">
          <div className="flex justify-between items-center text-slate-700">
            <span className="font-medium">All-Time Host Revenue:</span>
            <span className="font-mono font-medium text-emerald-600 text-sm">
              ₹{rawTotalRevenue.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex justify-between items-center text-slate-500 text-[11.5px]">
            <span>• Online (Direct UPI):</span>
            <span className="font-mono font-semibold text-indigo-600">
              ₹{rawOnlineRevenue.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex justify-between items-center text-slate-500 text-[11.5px]">
            <span>• Offline (Counter / Cash):</span>
            <span className="font-mono font-semibold text-teal-600">
              ₹{rawOfflineRevenue.toLocaleString('en-IN')}
            </span>
          </div>

          {isResetActive && (
            <div className="pt-2 border-t border-slate-200 text-[11px] text-amber-600 font-medium">
              Currently active cycle reset (Baseline: ₹{(revenueReset.baselineTotal || 0).toLocaleString('en-IN')})
            </div>
          )}
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          Resetting sets your active revenue display to ₹0 from this point onward. All guest bookings, past checked-out stays, transaction references, and invoices are permanently safe. You can restore your all-time earnings anytime.
        </p>

        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          <button
            type="button"
            onClick={() => setShowResetModal(false)}
            disabled={isResettingRevenue}
            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-all cursor-pointer"
          >
            Cancel
          </button>

          {isResetActive && (
            <button
              type="button"
              onClick={handleRestoreAllTime}
              disabled={isResettingRevenue}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-xs font-medium text-slate-800 transition-all cursor-pointer"
            >
              Restore All-Time (₹{rawTotalRevenue.toLocaleString('en-IN')})
            </button>
          )}

          <button
            type="button"
            onClick={handleResetRevenue}
            disabled={isResettingRevenue}
            className="flex-1 min-h-[48px] px-4 py-3 rounded-xl bg-[#1f1b16] text-white text-base font-semibold hover:bg-[#0f766e] transition-colors cursor-pointer flex items-center justify-center gap-1.5"
          >
            {isResettingRevenue ? (
              <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            <span>Reset to ₹0</span>
          </button>
        </div>
      </div>
    </InstantDialog>
  );
}
