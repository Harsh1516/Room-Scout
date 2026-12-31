import React, { useRef } from 'react';
import { motion } from 'framer-motion';

/**
 * Renders the 7-column nightly/daily calendar grid with month selector pills for HostScheduleCalendar.
 */
export function NightlyScheduleGrid({
  monthGroups = [],
  selectedMonthIdx = 0,
  setSelectedMonthIdx,
  weekdays = [],
  forceLight,
  getDailyBooking,
  selectedSlotIndices = [],
  isPropertyApproved,
  isRoomSavedToDb,
  selectedBookedGuest,
  isGuestMatchingSelected,
  isWithinSelectedRange,
  isUserRequestSelection,
  selectedISOSet,
  requestedUserBooking,
  openOccupantWindow,
  setActiveDateModalISO,
  handleToggleSlotDay,
}) {
  const touchStartRef = useRef(null);
  const swipeDirRef = useRef(1);

  const handleSelectMonth = (nextIdx) => {
    if (nextIdx === selectedMonthIdx || nextIdx < 0 || nextIdx >= monthGroups.length) return;
    swipeDirRef.current = nextIdx > selectedMonthIdx ? 1 : -1;
    setSelectedMonthIdx(nextIdx);
  };

  const handleTouchStart = (e) => {
    if (monthGroups.length <= 1 || e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || monthGroups.length <= 1 || e.changedTouches.length === 0) return;

    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0 && selectedMonthIdx < monthGroups.length - 1) {
        handleSelectMonth(selectedMonthIdx + 1);
      } else if (dx > 0 && selectedMonthIdx > 0) {
        handleSelectMonth(selectedMonthIdx - 1);
      }
    }
  };

  return (
    <div className="space-y-3.5 flex-1 flex flex-col">
      {monthGroups.length > 1 && (
        <div className="flex items-center justify-center pb-1">
          <div
            className="relative inline-grid items-center p-1 rounded-full bg-slate-100 border border-slate-200/80 shadow-2xs max-w-full"
            style={{ gridTemplateColumns: `repeat(${monthGroups.length}, minmax(0, 1fr))` }}
          >
            <span
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 rounded-full bg-[#c0c1ff] shadow-sm shadow-[#c0c1ff]/30 pointer-events-none will-change-transform"
              style={{
                width: `calc((100% - 8px) / ${monthGroups.length})`,
                transform: `translate3d(${Math.min(selectedMonthIdx, Math.max(0, monthGroups.length - 1)) * 100}%, 0, 0)`,
                transition: 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
            {monthGroups.map((group, gIdx) => {
              const isCurrent = selectedMonthIdx === gIdx;
              return (
                <button
                  key={group.monthYear}
                  type="button"
                  onClick={() => handleSelectMonth(gIdx)}
                  className="relative z-10 px-4 sm:px-5 py-1.5 sm:py-2 rounded-full text-[13.5px] sm:text-[15px] font-medium cursor-pointer whitespace-nowrap outline-none select-none transition-colors duration-200 text-center"
                >
                  <span className={`relative z-10 transition-colors duration-200 ${
                    isCurrent
                      ? 'text-[#07006c] font-semibold'
                      : 'text-slate-600 hover:text-[#1f1b16]'
                  }`}>
                    {group.monthYear}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className={`flex flex-col flex-1 w-full bg-transparent border-0 shadow-none p-0 touch-pan-y ${forceLight ? 'text-slate-900' : 'max-xl:text-slate-900 text-white'}`}
      >
        <div className={`grid grid-cols-7 text-center text-[11px] sm:text-xs font-semibold pb-3.5 pt-1 select-none ${forceLight ? 'text-slate-500' : 'max-xl:text-slate-500 text-sky-200'}`}>
          {weekdays.map((wd) => (
            <span key={wd}>{wd}</span>
          ))}
        </div>

        <div className="relative flex-1 w-full overflow-hidden">
          <div className="w-full relative pb-2.5 sm:pb-3 overflow-hidden">
            <div
              className="flex will-change-transform"
              style={{
                transform: `translate3d(-${Math.min(selectedMonthIdx, Math.max(0, monthGroups.length - 1)) * 100}%, 0, 0)`,
                transition: 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {monthGroups.map((activeGroup) => {
                const firstDayOfWeek = activeGroup.days[0]?.dayOfWeek || 0;
                const leadingBlanks = Array.from({ length: firstDayOfWeek });
                const totalGridCells = leadingBlanks.length + activeGroup.days.length;
                const lastRowStartIdx = Math.floor(Math.max(0, totalGridCells - 1) / 7) * 7;
                const rowDividerClass = forceLight
                  ? 'border-b border-slate-200/80'
                  : 'border-b border-slate-200/80 xl:border-white/15';
                const rowCellHeightClass = 'h-[84px] sm:h-[92px]';
                const dateCircleSizeClass = 'w-14 h-14 sm:w-15.5 sm:h-15.5 max-w-[96%]';
                const dateBarHeightClass = 'h-14 sm:h-15.5';
                const buildCapsuleTrackClass = (borderTone, { isRange = false, hasPrev = false, hasNext = false } = {}) => {
                  if (!isRange) return `mx-auto ${dateCircleSizeClass} rounded-full aspect-square shrink-0`;
                  if (hasPrev && hasNext) return `w-full ${dateBarHeightClass} rounded-none border-y-2 ${borderTone}`;
                  if (hasPrev && !hasNext) return `w-full ${dateBarHeightClass} rounded-r-full rounded-l-none border-y-2 border-r-2 ${borderTone}`;
                  if (!hasPrev && hasNext) return `w-full ${dateBarHeightClass} rounded-l-full rounded-r-none border-y-2 border-l-2 ${borderTone}`;
                  return `${dateCircleSizeClass} rounded-full mx-auto border-2 ${borderTone} aspect-square shrink-0`;
                };

                return (
                  <div key={activeGroup.monthYear} className="w-full shrink-0">
                    <div className="grid grid-cols-7 gap-y-0 items-center text-center">
                      {leadingBlanks.map((_, bIdx) => (
                        <div
                          key={`blank-${bIdx}`}
                          className={`flex items-center justify-center ${rowCellHeightClass} w-full ${bIdx < lastRowStartIdx ? rowDividerClass : ''}`}
                        />
                      ))}

                      {activeGroup.days.map((slot, dayIdx) => {
                        const slotGuest = getDailyBooking(slot.fullISO);
                        const isBooked = Boolean(slotGuest);
                        const isSelected = selectedSlotIndices.includes(slot.index);
                        const isLocked = (!isPropertyApproved || !isRoomSavedToDb) && !isBooked;

                        const isThisSlotSelectedGuest = Boolean(
                          selectedBookedGuest && isBooked && (
                            (slotGuest && isGuestMatchingSelected(slotGuest, selectedBookedGuest)) ||
                            isWithinSelectedRange(slot.fullISO)
                          )
                        );
                        const isGuestRangeHighlight = Boolean(selectedBookedGuest && isWithinSelectedRange(slot.fullISO));

                        const isOnlineBooking = Boolean(
                          slotGuest?.isOnline === true ||
                          slotGuest?.bookingSource === 'ONLINE_USER' ||
                          (slotGuest?.source === 'booking' && slotGuest?.bookingSource !== 'OFFLINE_HOST')
                        );
                        const isSelectedGuestOnline = Boolean(
                          isOnlineBooking ||
                          selectedBookedGuest?.isOnline === true ||
                          selectedBookedGuest?.bookingSource === 'ONLINE_USER' ||
                          selectedBookedGuest?.bookingSource === 'ONLINE'
                        );

                        const guestName = slotGuest?.userName ? slotGuest.userName.split(' ')[0] : 'Booked';
                        const dayOfWeek = slot.dayOfWeek;

                        const getGuestIdentifier = (g) => {
                          if (!g) return null;
                          return (
                            g.bookingId ||
                            g._id ||
                            g.bookingReferenceId ||
                            g.referenceId ||
                            (g.userName ? `${g.userName}_${g.phone || g.userPhone || g.totalAmount || ''}` : null)
                          );
                        };

                        const currentKey = isBooked ? getGuestIdentifier(slotGuest) : null;
                        const [sY, sM, sD] = slot.fullISO.split('-').map(Number);
                        const prevDateISO = new Date(Date.UTC(sY, sM - 1, sD - 1)).toISOString().split('T')[0];
                        const nextDateISO = new Date(Date.UTC(sY, sM - 1, sD + 1)).toISOString().split('T')[0];

                        const prevGuest = getDailyBooking(prevDateISO);
                        const nextGuest = getDailyBooking(nextDateISO);

                        const prevKey = prevGuest ? getGuestIdentifier(prevGuest) : null;
                        const nextKey = nextGuest ? getGuestIdentifier(nextGuest) : null;

                        const isSameAsPrev = isBooked && Boolean(prevGuest && currentKey && prevKey === currentKey);
                        const isSameAsNext = isBooked && Boolean(nextGuest && currentKey && nextKey === currentKey);

                        const isUserReqSelected = isUserRequestSelection && isSelected;
                        const isReqSameAsPrev = isUserReqSelected && (selectedISOSet.has(prevDateISO) || selectedSlotIndices.includes(slot.index - 1));
                        const isReqSameAsNext = isUserReqSelected && (selectedISOSet.has(nextDateISO) || selectedSlotIndices.includes(slot.index + 1));

                        const isBlinkingUserDay = Boolean(forceLight && (isThisSlotSelectedGuest || isGuestRangeHighlight || isUserReqSelected));
                        const isPrevRangeDay = Boolean(forceLight && selectedBookedGuest && isWithinSelectedRange(prevDateISO));
                        const isNextRangeDay = Boolean(forceLight && selectedBookedGuest && isWithinSelectedRange(nextDateISO));

                        const connectPrev = isUserReqSelected
                          ? isReqSameAsPrev
                          : isBlinkingUserDay && isGuestRangeHighlight && !isBooked
                          ? isPrevRangeDay
                          : isBooked
                          ? isSameAsPrev
                          : false;
                        const connectNext = isUserReqSelected
                          ? isReqSameAsNext
                          : isBlinkingUserDay && isGuestRangeHighlight && !isBooked
                          ? isNextRangeDay
                          : isBooked
                          ? isSameAsNext
                          : false;

                        const hasPrevInRow = dayOfWeek !== 0 && connectPrev;
                        const hasNextInRow = dayOfWeek !== 6 && connectNext;
                        const wrapsToNextRow = dayOfWeek === 6 && connectNext;
                        const wrapsFromPrevRow = dayOfWeek === 0 && connectPrev;

                        const isSeparatePrevBooking = (prevGuest && !isSameAsPrev) || (prevGuest && isUserReqSelected);
                        const isSeparateNextBooking = (nextGuest && !isSameAsNext) || (nextGuest && isUserReqSelected);

                        let boundaryGap = '';
                        if (isBooked || isUserReqSelected || isBlinkingUserDay) {
                          if (isSeparatePrevBooking && isSeparateNextBooking) boundaryGap = 'px-1';
                          else if (isSeparatePrevBooking && dayOfWeek !== 0) boundaryGap = 'pl-1';
                          else if (isSeparateNextBooking && dayOfWeek !== 6) boundaryGap = 'pr-1';
                        }

                        const lightBorderTone = isUserReqSelected
                          ? 'border-blue-600 animate-blue-border-blink z-10'
                          : isBlinkingUserDay
                          ? 'border-red-500 animate-red-white-border z-10'
                          : 'border-orange-500';

                        const capsuleTrack = (isBooked || isBlinkingUserDay)
                          ? buildCapsuleTrackClass(lightBorderTone, {
                              isRange: true,
                              hasPrev: hasPrevInRow || wrapsFromPrevRow,
                              hasNext: hasNextInRow || wrapsToNextRow,
                            })
                          : isUserReqSelected
                          ? buildCapsuleTrackClass('border-blue-600 animate-blue-border-blink z-10', {
                              isRange: true,
                              hasPrev: hasPrevInRow || wrapsFromPrevRow,
                              hasNext: hasNextInRow || wrapsToNextRow,
                            })
                          : buildCapsuleTrackClass('');

                        const capsuleBg = isBlinkingUserDay
                          ? 'bg-white text-slate-900 font-semibold'
                          : isThisSlotSelectedGuest
                          ? isSelectedGuestOnline
                            ? 'animate-slot-flash bg-[#E0F2FE] text-[#1f1b16] border-[#38BDF8] font-medium shadow-md'
                            : 'animate-booked-slot-flash bg-[#E0F2FE] text-[#1f1b16] border-[#38BDF8] font-medium shadow-md'
                          : isBooked
                          ? forceLight
                            ? 'bg-white text-slate-900 font-semibold'
                            : 'bg-orange-50 text-orange-700 font-semibold'
                          : isUserReqSelected
                          ? forceLight
                            ? 'bg-white text-slate-900'
                            : 'animate-slot-flash bg-[#E0F2FE] text-[#1f1b16] border-[#38BDF8] shadow-md'
                          : '';

                        const isCheckInDay = (isBooked && !isSameAsPrev) || (forceLight && isBlinkingUserDay && isGuestRangeHighlight && !connectPrev);
                        const gridCellIdx = leadingBlanks.length + dayIdx;
                        const hasRowDivider = gridCellIdx < lastRowStartIdx;

                        return (
                          <div key={slot.fullISO} className={`flex items-center justify-center ${rowCellHeightClass} relative w-full ${hasRowDivider ? rowDividerClass : ''} ${boundaryGap}`}>
                            <button
                              type="button"
                              disabled={!isBooked && (!isPropertyApproved || !isRoomSavedToDb || isUserRequestSelection)}
                              onClick={() => {
                                if (isBooked) {
                                  openOccupantWindow(() => setActiveDateModalISO(slot.fullISO));
                                } else if (!isUserRequestSelection) {
                                  handleToggleSlotDay(slot.index);
                                }
                              }}
                              className={`flex flex-col items-center justify-center select-none outline-none relative ${capsuleTrack} ${
                                isBooked || isBlinkingUserDay
                                  ? `${capsuleBg} cursor-pointer hover:brightness-105 active:scale-[0.98]`
                                  : isLocked
                                  ? 'border border-dashed border-white/20 text-white/40 cursor-not-allowed rounded-full font-normal'
                                  : isUserReqSelected
                                  ? `${capsuleBg} font-medium cursor-default pointer-events-none`
                                  : isUserRequestSelection
                                  ? `${forceLight ? 'text-slate-700 hover:bg-slate-100' : 'text-white hover:bg-white/10'} flex items-center justify-center font-normal transition-colors cursor-pointer rounded-full`
                                  : isSelected
                                  ? 'bg-emerald-600 text-white font-normal cursor-pointer border-2 border-emerald-600 rounded-full z-10 shadow-sm shadow-emerald-600/20 hover:bg-emerald-700 hover:border-emerald-700 transition-colors'
                                  : `${forceLight ? 'text-slate-700 hover:bg-slate-100' : 'text-white hover:bg-white/10'} flex items-center justify-center font-normal transition-colors cursor-pointer rounded-full`
                              }`}
                            >
                              <span className={`text-[23px] sm:text-[25px] font-normal leading-none tracking-normal select-none flex items-center justify-center ${
                                isSelected && !isUserRequestSelection
                                  ? 'text-white'
                                  : isBooked && !isBlinkingUserDay && !isThisSlotSelectedGuest && !forceLight
                                  ? 'text-orange-700'
                                  : forceLight
                                  ? 'text-slate-900'
                                  : 'max-xl:text-slate-900 text-white'
                              }`}>{slot.dayNum}</span>
                              {isCheckInDay ? (
                                <span
                                  className="absolute -bottom-3 left-1/2 -translate-x-1/2 z-10 px-2.5 py-0.5 rounded-full text-[12px] sm:text-[12.5px] leading-tight font-medium whitespace-nowrap shadow-xs bg-black text-white border border-black"
                                  title={slotGuest?.userName || slotGuest?.guestName || selectedBookedGuest?.userName || ''}
                                >
                                  {isBooked
                                    ? guestName
                                    : (selectedBookedGuest?.userName ? selectedBookedGuest.userName.split(' ')[0] : (selectedBookedGuest?.name ? selectedBookedGuest.name.split(' ')[0] : 'Booked'))}
                                </span>
                              ) : isUserReqSelected && !isReqSameAsPrev ? (
                                <span className={`absolute -bottom-3 left-1/2 -translate-x-1/2 z-10 px-2.5 py-0.5 rounded-full text-[12px] sm:text-[12.5px] leading-tight font-medium whitespace-nowrap shadow-xs ${
                                  forceLight
                                    ? 'bg-orange-50 border border-orange-200/80 text-orange-600'
                                    : 'bg-[#E0F2FE] border border-[#7DD3FC] text-[#0369A1] animate-badge-flash'
                                }`}>
                                  {requestedUserBooking?.userName ? requestedUserBooking.userName.split(' ')[0] : (requestedUserBooking?.fullName ? requestedUserBooking.fullName.split(' ')[0] : (requestedUserBooking?.guestName ? requestedUserBooking.guestName.split(' ')[0] : 'Requested'))}
                                </span>
                              ) : null}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default NightlyScheduleGrid;
