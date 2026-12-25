import React from 'react';
import { getOccupantsForRoomInMonth } from '../../../utils/dateUtils';
import { PersonOccupancyGrid } from '../../common/PersonOccupancyGrid';

/**
 * Renders the 3-column monthly availability/occupancy grid for HostScheduleCalendar.
 */
export function MonthlyScheduleGrid({
  upcomingMonths = [],
  selectedRoomCard,
  activeCategory,
  guests = [],
  selectedSlotIndices = [],
  isPropertyApproved,
  isRoomSavedToDb,
  getMonthlyBooking,
  selectedBookedGuest,
  extractDateKey,
  isGuestMatchingSelected,
  forceLight,
  isUserRequestSelection,
  requestedUserBooking,
  openOccupantWindow,
  setActiveMonthModalKey,
  handleToggleSlotMonth,
}) {
  const roomCapacity = Math.max(
    1,
    Math.min(10, Number(selectedRoomCard?.capacity) || Number(activeCategory?.capacity) || 1)
  );

  return (
    <div className="space-y-4">
      <div className="w-full bg-transparent border-0 shadow-none p-0">
        <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
          {upcomingMonths.map((m) => {
            const monthOccupants = getOccupantsForRoomInMonth(selectedRoomCard, m.monthKey, guests);
            const occupiedCount = Math.min(
              roomCapacity,
              monthOccupants.reduce((sum, g) => sum + (Number(g.personCount) || 1), 0)
            );
            const isFullyBooked = occupiedCount >= roomCapacity;
            const isPartiallyBooked = occupiedCount > 0 && occupiedCount < roomCapacity;
            const hasAnyBooked = isFullyBooked || isPartiallyBooked;
            const isSelected = selectedSlotIndices.includes(m.index);
            const isLocked = (!isPropertyApproved || !isRoomSavedToDb) && !isFullyBooked && occupiedCount === 0;

            const primaryOccupant = monthOccupants[0] || getMonthlyBooking(m.monthKey);

            const isGuestBookedInThisMonth = Boolean(
              selectedBookedGuest &&
              (() => {
                if (Array.isArray(selectedBookedGuest.bookedMonths) && selectedBookedGuest.bookedMonths.length > 0) {
                  return selectedBookedGuest.bookedMonths.includes(m.monthKey);
                }
                if (Array.isArray(selectedBookedGuest.bookedDates) && selectedBookedGuest.bookedDates.length > 0) {
                  return selectedBookedGuest.bookedDates.some((d) => String(d).startsWith(m.monthKey));
                }
                const inVal = selectedBookedGuest.checkInISO || selectedBookedGuest.checkIn;
                const outVal = selectedBookedGuest.checkOutISO || selectedBookedGuest.checkOut;
                if (inVal && outVal) {
                  const inK = extractDateKey(inVal);
                  const outK = extractDateKey(outVal);
                  if (inK && outK) {
                    return m.monthKey >= inK.slice(0, 7) && m.monthKey <= outK.slice(0, 7);
                  }
                }
                return false;
              })()
            );

            const isSelectedBookedMonth = Boolean(
              selectedBookedGuest &&
              isGuestBookedInThisMonth &&
              (
                (primaryOccupant && isGuestMatchingSelected(primaryOccupant, selectedBookedGuest)) ||
                monthOccupants.some((occ) => isGuestMatchingSelected(occ, selectedBookedGuest)) ||
                isGuestBookedInThisMonth
              )
            );

            const isOnlineBooking = Boolean(
              primaryOccupant?.isOnline === true ||
              primaryOccupant?.bookingSource === 'ONLINE_USER' ||
              (primaryOccupant?.source === 'booking' && primaryOccupant?.bookingSource !== 'OFFLINE_HOST')
            );

            const isSelectedMonthOnline = Boolean(
              isOnlineBooking ||
              selectedBookedGuest?.isOnline === true ||
              selectedBookedGuest?.bookingSource === 'ONLINE_USER' ||
              selectedBookedGuest?.bookingSource === 'ONLINE'
            );

            const isRequestedUserMonth = Boolean(isSelected && isUserRequestSelection);
            const isBlinkingUserMonth = Boolean(forceLight && isSelectedBookedMonth);
            const showBookedMonthHighlight = hasAnyBooked || (forceLight && isSelectedBookedMonth);

            return (
              <button
                type="button"
                key={m.monthKey}
                disabled={(!isFullyBooked && (!isPropertyApproved || !isRoomSavedToDb)) || (isUserRequestSelection && !isFullyBooked && !isPartiallyBooked)}
                onClick={() => {
                  if (isFullyBooked) {
                    openOccupantWindow(() => setActiveMonthModalKey(m.monthKey));
                  } else if (!isUserRequestSelection) {
                    handleToggleSlotMonth(m.index);
                  }
                }}
                className={`group relative aspect-square w-full p-2.5 sm:p-3 rounded-2xl select-none transition-all flex flex-col justify-between items-center text-center outline-none overflow-hidden bg-white ${
                  isSelectedBookedMonth && !forceLight
                    ? isSelectedMonthOnline
                      ? 'animate-slot-flash border-2 border-orange-500 font-medium shadow-md cursor-pointer'
                      : 'animate-booked-slot-flash border-2 border-orange-500 font-medium shadow-md cursor-pointer'
                    : isRequestedUserMonth
                    ? 'border-2 border-blue-600 animate-blue-border-blink z-10 cursor-pointer'
                    : isBlinkingUserMonth
                    ? 'border-2 border-red-500 animate-red-white-border z-10 cursor-pointer'
                    : isLocked
                    ? 'border border-dashed border-slate-300 text-slate-400 cursor-not-allowed opacity-60'
                    : isSelected && !isUserRequestSelection
                    ? 'border-2 border-black z-10 cursor-pointer'
                    : hasAnyBooked
                    ? 'border border-orange-500 cursor-pointer'
                    : isUserRequestSelection
                    ? 'border border-slate-200 text-slate-900 cursor-default pointer-events-none'
                    : 'border border-slate-200 hover:border-slate-300 cursor-pointer active:scale-95'
                }`}
              >
                <span
                  title={
                    isFullyBooked
                      ? 'Click to view occupants list'
                      : isPartiallyBooked
                      ? 'Click to select remaining available bed'
                      : undefined
                  }
                  className={`relative z-10 text-xs sm:text-sm font-bold px-3 py-1 rounded-full tracking-wide truncate max-w-[95%] leading-tight ${
                    isLocked
                      ? 'bg-slate-100 text-slate-500 border border-slate-200/80'
                      : isRequestedUserMonth
                      ? 'bg-blue-50 text-blue-600 border border-blue-200/90'
                      : isSelected && !isUserRequestSelection
                      ? 'bg-slate-900 text-white shadow-xs'
                      : showBookedMonthHighlight
                      ? 'bg-orange-50 text-orange-600 border border-orange-200/80'
                      : 'bg-blue-50/70 text-blue-700 border border-blue-100'
                  }`}
                >
                  {isFullyBooked
                    ? (roomCapacity > 1 ? `${roomCapacity}/${roomCapacity} Booked` : (primaryOccupant?.userName ? primaryOccupant.userName.split(' ')[0] : 'Booked'))
                    : isLocked
                    ? ' Locked'
                    : isRequestedUserMonth
                    ? 'Requested'
                    : isSelected && !isUserRequestSelection
                    ? 'Stay'
                    : isPartiallyBooked
                    ? `${occupiedCount}/${roomCapacity} Booked`
                    : forceLight && isSelectedBookedMonth
                    ? 'Selected'
                    : 'Available'}
                </span>

                <div className="relative z-10 my-auto flex flex-col items-center justify-center">
                  <span className={`text-[20px] sm:text-[23px] font-black leading-tight tracking-tight ${
                    isSelected && !isUserRequestSelection
                      ? 'text-[#1f1b16]'
                      : showBookedMonthHighlight
                      ? 'text-slate-800'
                      : 'text-slate-900'
                  }`}>{m.monthShort}</span>
                  <span className={`text-sm sm:text-base font-bold leading-tight ${
                    isSelected && !isUserRequestSelection
                      ? 'text-slate-600'
                      : showBookedMonthHighlight
                      ? 'text-slate-400'
                      : 'text-slate-500'
                  }`}>{m.year}</span>
                </div>

                <div className="relative z-10">
                  <PersonOccupancyGrid
                    capacity={roomCapacity}
                    occupiedCount={occupiedCount}
                    requestedCount={
                      isSelected && isUserRequestSelection
                        ? Math.max(1, Number(requestedUserBooking?.personCount) || 1)
                        : 0
                    }
                    requestedColor="text-[#1f1b16]"
                    className="py-0.5"
                    iconClassName="w-4 h-4 sm:w-4.5 sm:h-4.5"
                    occupiedColor={
                      isSelected && !isUserRequestSelection
                        ? 'text-[#1f1b16]'
                        : showBookedMonthHighlight
                        ? 'text-orange-500'
                        : 'text-slate-900'
                    }
                    vacantColor={
                      isSelected && !isUserRequestSelection
                        ? 'text-slate-400'
                        : showBookedMonthHighlight
                        ? 'text-orange-300'
                        : 'text-slate-300'
                    }
                    customTitle={
                      isSelected && isUserRequestSelection
                        ? `${Math.max(1, Number(requestedUserBooking?.personCount) || 1)} person slot${(Number(requestedUserBooking?.personCount) || 1) > 1 ? 's' : ''} requested in ${m.monthShort} ${m.year}`
                        : `${occupiedCount} of ${roomCapacity} slot${roomCapacity > 1 ? 's' : ''} occupied in ${m.monthShort} ${m.year} (solid = booked, outline = available)`
                    }
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default MonthlyScheduleGrid;
