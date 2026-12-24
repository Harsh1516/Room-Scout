import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Receipt, Calendar, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useBookings } from '../context/BookingsContext';
import { Left } from '../components/navbar/Left';
import { computeDuration, formatBookedMonths } from '../utils/bookingDetailsHelpers';
import { DotGridWaveLoader } from '../components/common/DotGridWaveLoader';

function resolveStayName(item) {
  if (item?.stayTitle && item.stayTitle !== 'Host Room Stay' && item.stayTitle !== 'Host Stay') {
    return item.stayTitle;
  }
  if (typeof item?.stayId === 'object') {
    return item.stayId?.propertyName || item.stayId?.title || 'Verified Stay';
  }
  return item?.propertyName || 'Verified Stay';
}

export function PaymentHistoryPage() {
  const navigate = useNavigate();
  const { bookings = [], loading } = useBookings();

  const completedStays = useMemo(() => {
    return (Array.isArray(bookings) ? bookings : [])
      .filter((b) => String(b?.status || '').toUpperCase() === 'CHECKED_OUT')
      .sort((a, b) => new Date(b?.updatedAt || b?.createdAt || 0) - new Date(a?.updatedAt || a?.createdAt || 0));
  }, [bookings]);

  const totalSpent = useMemo(() => {
    return completedStays.reduce((sum, b) => sum + Math.max(0, Number(b?.totalAmount || b?.paidAmount || 0)), 0);
  }, [completedStays]);

  if (loading && bookings.length === 0) {
    return <DotGridWaveLoader />;
  }

  return (
    <div className="min-h-screen bg-[#ebedf0] text-[#1f1b16] pb-16">
      <header className="relative w-full h-[72px] sm:h-[88px] pointer-events-none select-none z-50">
        <Left showBadge={false} fallbackUrl="/explore" />

        <div className="fixed top-2.5 sm:top-5 left-1/2 -translate-x-1/2 z-50 flex items-center justify-center pointer-events-auto h-[54px] sm:h-[56px] max-w-[calc(100vw-130px)] px-2">
          <h1 className="text-[19px] sm:text-2xl font-bold text-[#1f1b16] tracking-tight truncate">
            Payment History
          </h1>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 pt-3 sm:pt-4 space-y-5">
        {/* Summary Card */}
        <div className="rounded-[28px] bg-white border border-slate-200/90 p-5 sm:p-6 shadow-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-200/80 text-blue-600 flex items-center justify-center shrink-0">
              <Receipt className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                Completed Stays
              </span>
              <span className="text-2xl font-black text-[#1f1b16] tabular-nums">
                {completedStays.length}
              </span>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
              Total Paid
            </span>
            <span className="text-2xl sm:text-3xl font-black text-emerald-700 font-mono tracking-tight tabular-nums">
              ₹{totalSpent.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        {/* Completed Stays List */}
        {completedStays.length === 0 ? (
          <div className="rounded-[28px] bg-white border border-slate-200/90 p-8 sm:p-10 text-center space-y-3 shadow-xs">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Receipt className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-[#1f1b16]">No Completed Stays Yet</h2>
            <p className="text-sm text-slate-500 max-w-sm mx-auto">
              Once you check out from a stay, your stay summary and payment total will appear here.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => navigate('/explore')}
                className="min-h-[44px] px-6 rounded-full bg-[#1f1b16] hover:bg-black text-white text-sm font-bold cursor-pointer active:scale-95 transition-all"
              >
                Explore Stays
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {completedStays.map((item) => {
              const id = item._id || item.bookingReferenceId;
              const stayName = resolveStayName(item);
              const durationText = computeDuration(item);
              const monthsLabel = formatBookedMonths(item);
              const totalPaid = Math.max(0, Number(item.totalAmount || item.paidAmount || 0));

              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigate(`/booking/${id}`)}
                  className="w-full text-left rounded-3xl bg-white border border-slate-200/90 hover:border-slate-300 p-4 sm:p-5 shadow-xs hover:shadow-md transition-all cursor-pointer active:scale-[0.99] flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-bold text-[#1f1b16] truncate">
                        {stayName}
                      </h3>
                      {(item.roomNumber || item.roomType) && (
                        <p className="text-xs sm:text-[13px] font-medium text-slate-500 mt-0.5 truncate">
                          {item.roomNumber ? `Room ${item.roomNumber}` : ''}
                          {item.roomNumber && item.roomType ? ' • ' : ''}
                          {item.roomType || ''}
                        </p>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200/80 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Checked Out</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-slate-100 flex-wrap">
                    <div className="flex items-center gap-1.5 text-xs sm:text-[13px] font-semibold text-slate-600 min-w-0">
                      <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="truncate">
                        {monthsLabel ? `${monthsLabel} (${durationText})` : durationText}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 ml-auto">
                      <span className="text-lg sm:text-xl font-black text-emerald-700 font-mono tabular-nums">
                        ₹{totalPaid.toLocaleString('en-IN')}
                      </span>
                      <ArrowRight className="w-4 h-4 text-slate-400" />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

export default PaymentHistoryPage;
