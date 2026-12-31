import { formatRangeSummary } from '../../utils/reservationPricing';

function HostRequestBanner({ isExpired, guestLabel, roomLabel, onDismiss }) {
  const containerClass = isExpired
    ? 'bg-rose-600 border-rose-400'
    : 'bg-purple-600 border-purple-400';
  const dotClass = isExpired ? 'bg-rose-200' : 'bg-purple-200';
  const badgeClass = isExpired ? 'bg-rose-800' : 'bg-purple-700';
  const subtextClass = isExpired ? 'text-rose-100' : 'text-purple-100';
  const dismissClass = isExpired
    ? 'bg-rose-800 hover:bg-rose-900 border-rose-400'
    : 'bg-purple-700 hover:bg-purple-800 border-purple-400';

  return (
    <div className={`p-3 rounded-2xl text-white border flex items-center justify-between gap-2.5 shadow-md ${containerClass}`}>
      <div className="flex items-center gap-2.5 min-w-0">
        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs font-medium text-white truncate flex items-center gap-1.5">
            <span>Online Booking Request</span>
            <span className={`text-[9px] px-1.5 py-0.5 rounded text-white font-semibold ${badgeClass}`}>
              {isExpired ? 'Request Expired' : 'Awaiting Approval'}
            </span>
          </p>
          <p className={`text-[10.5px] truncate ${subtextClass}`}>
            {isExpired
              ? 'Check-in date arrived before host approval • Request is now dismissed.'
              : `${guestLabel} • ${roomLabel}`}
          </p>
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg text-white transition-all cursor-pointer shrink-0 border ${dismissClass}`}
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

/**
 * Renders contextual request status, unsaved-room warning, selected date range, or empty tip banners.
 */
export function GuestStatusBanners({
  isHost,
  isUserRequestSelection,
  isExpiredRequest,
  requestedUserBooking,
  cleanRoomTitle,
  resolvedRoomType,
  onClearRequestedBooking,
  isRoomSavedToDb,
  isPendingBooking,
  reservationDetails,
  selectedCount,
  isMonthly,
}) {
  const guestName = requestedUserBooking?.userName || requestedUserBooking?.fullName || 'Guest';

  return (
    <>
      {isHost && isUserRequestSelection && (
        <HostRequestBanner
          isExpired={isExpiredRequest}
          guestLabel={guestName}
          roomLabel={`${cleanRoomTitle} (${resolvedRoomType})`}
          onDismiss={
            onClearRequestedBooking ? () => onClearRequestedBooking(requestedUserBooking) : null
          }
        />
      )}

      {isHost && !isRoomSavedToDb && (
        <div className="p-2.5 rounded-xl text-[12.5px] sm:text-[13px] flex items-center gap-2 shadow-2xs border bg-amber-500/15 border-amber-500/30 text-amber-700">
          <span>
            Room not updated in database yet. Click <strong className="font-medium">&quot;Update&quot;</strong> on category tab first.
          </span>
        </div>
      )}

      {isPendingBooking && reservationDetails ? (
        <div className="p-3 rounded-2xl bg-blue-50 border border-blue-200/80 flex items-center justify-between gap-2.5 shadow-2xs">
          <div className="min-w-0">
            <p className="text-[13.5px] font-semibold text-blue-900 truncate flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse shrink-0" aria-hidden="true" />
              <span>Waiting for Host Approval</span>
            </p>
            <p className="text-[12.5px] text-blue-700 truncate mt-0.5">
              {formatRangeSummary(reservationDetails, isMonthly)}
            </p>
          </div>
          <span className="text-[13.5px] font-semibold text-blue-800 bg-white px-2.5 py-1 rounded-full border border-blue-200 shrink-0">
            ₹{reservationDetails.totalPrice?.toLocaleString('en-IN') || '0'}
          </span>
        </div>
      ) : selectedCount > 0 && reservationDetails ? (
        <div className="min-h-[44px] sm:min-h-[46px] px-3.5 py-2 rounded-2xl text-[13px] sm:text-[13.5px] leading-snug flex items-center justify-between gap-2 border bg-[#f7f4ee] border-slate-200/60 text-slate-600">
          <span className="truncate font-medium">
            {formatRangeSummary(reservationDetails, isMonthly)}
          </span>
          <span className="text-[13px] sm:text-[13.5px] font-semibold text-emerald-700 shrink-0">
            {reservationDetails.durationLabel ||
              `${selectedCount} ${isMonthly ? 'Month' : 'Night'}${selectedCount > 1 ? 's' : ''}`}
          </span>
        </div>
      ) : (
        <div className="min-h-[44px] sm:min-h-[46px] px-3.5 py-2 rounded-2xl text-[12.5px] sm:text-[13px] leading-snug flex items-center gap-2 border bg-[#f7f4ee] border-slate-200/60 text-slate-600">
          <span className="material-symbols-outlined text-[16px] shrink-0 text-slate-400" aria-hidden="true">
            info
          </span>
          <span>
            Tip: Select available {isMonthly ? 'month(s)' : 'date(s)'} on the schedule before confirming.
          </span>
        </div>
      )}
    </>
  );
}
