import React, { useState, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { groupDaysByMonth } from '../../utils/dateUtils';
import { PersonOccupancyGrid } from '../common/PersonOccupancyGrid';
import { isPerPersonPricing } from '../../utils/priceUtils';

/**
 * UserMonthlySlotCard (Mid Tab)
 * Exact replica of HostScheduleCalendar (Pic 1) in aesthetic, dimensions,
 * header badges, month pills, date matrix, and capsule tracks.
 */
export function UserMonthlySlotCard({
  selectedRoom,
  roomGrid = [],
  formatRoomNo,
  isMonthly = false,
  // Nightly props
  upcomingWeek = [],
  bookedSlotsForRoom = new Set(),
  requestedSlotsForRoom = new Set(),
  userBookedSlotsForRoom = new Set(),
  userRequestedSlotsForRoom = new Set(),
  selectedSlotIndices = [],
  onToggleSlotDay,
  // Monthly props
  upcomingMonths = [],
  bookedMonthsForRoom = new Set(),
  bookedMonthCountsForRoom = {},
  requestedMonthsForRoom = new Set(),
  userBookedMonthsForRoom = new Set(),
  userRequestedMonthsForRoom = new Set(),
  selectedMonthIndices = [],
  onToggleSlotMonth,
  stay,
  WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
  selectedRoomFreeStat,
  personCount = 1,
}) {
  const monthGroups = useMemo(() => groupDaysByMonth(upcomingWeek), [upcomingWeek]);
  const [selectedMonthIdx, setSelectedMonthIdx] = useState(0);
  const swipeDirRef = useRef(1);
  const touchStartRef = useRef({ x: 0, y: 0 });

  const selectMonth = (nextIdx) => {
    if (nextIdx < 0 || nextIdx >= monthGroups.length || nextIdx === selectedMonthIdx) return;
    swipeDirRef.current = nextIdx > selectedMonthIdx ? 1 : -1;
    setSelectedMonthIdx(nextIdx);
  };

  const handleTouchStart = (e) => {
    if (isMonthly) return;
    const t = e.touches?.[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e) => {
    if (isMonthly) return;
    const t = e.changedTouches?.[0];
    if (!t) return;
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    if (dx < 0 && selectedMonthIdx < monthGroups.length - 1) {
      selectMonth(selectedMonthIdx + 1);
    } else if (dx > 0 && selectedMonthIdx > 0) {
      selectMonth(selectedMonthIdx - 1);
    }
  };

  const sortedSelected = useMemo(() => {
    return isMonthly
      ? [...selectedMonthIndices].sort((a, b) => a - b)
      : [...selectedSlotIndices].sort((a, b) => a - b);
  }, [isMonthly, selectedMonthIndices, selectedSlotIndices]);

  const activeRoom = useMemo(() => {
    if (selectedRoom) return selectedRoom;
    if (Array.isArray(roomGrid) && roomGrid.length > 0) return roomGrid[0];
    if (Array.isArray(stay?.rooms) && stay.rooms.length > 0) return stay.rooms[0];
    return null;
  }, [selectedRoom, roomGrid, stay]);

  const roomDisplay = typeof formatRoomNo === 'function' && activeRoom
    ? formatRoomNo(activeRoom.roomNumber)
    : activeRoom ? `Room-${activeRoom.roomNumber}` : 'Room';

  const cleanRoomNum = useMemo(() => {
    if (!activeRoom?.roomNumber) return '';
    return String(activeRoom.roomNumber).replace(/^room[- ]*/i, '').trim();
  }, [activeRoom?.roomNumber]);

  const roomHeading = cleanRoomNum ? `Room No. ${cleanRoomNum}` : (roomDisplay || 'Room');

  const roomTypeDisplay = activeRoom?.type || 'Standard Room';

  const priceDisplay = useMemo(() => {
    const rawPrice = activeRoom?.price || stay?.price || '';
    if (!rawPrice && rawPrice !== 0) return '';
    const num = typeof rawPrice === 'number'
      ? rawPrice
      : Number(String(rawPrice).replace(/[^0-9]/g, '')) || 0;
    if (!num) return '';
    const unit = isMonthly ? '/month' : '/night';
    return `₹${num.toLocaleString('en-IN')}${unit}`;
  }, [activeRoom?.price, stay?.price, isMonthly]);

  const todayISO = upcomingWeek[0]?.fullISO;

  // Reservation details banner (State A - Check-in / Check-out / Total Amount)
  const reservationDetails = useMemo(() => {
    if (isMonthly) {
      if (sortedSelected.length === 0) return null;
      const firstMonth = upcomingMonths[sortedSelected[0]];
      const lastMonth = upcomingMonths[sortedSelected[sortedSelected.length - 1]];
      if (!firstMonth || !lastMonth) return null;

      const durationMonths = sortedSelected.length;
      const rawPrice = activeRoom?.price || stay?.price || 0;
      const unitPrice = typeof rawPrice === 'number' ? rawPrice : Number(String(rawPrice).replace(/\D/g, '')) || 0;
      const safePersons = Math.max(1, Number(personCount) || 1);
      const isPerPerson = isPerPersonPricing(stay, activeRoom);
      const effectiveMultiplier = isPerPerson ? safePersons : 1;
      const totalPrice = unitPrice * durationMonths * effectiveMultiplier;

      return {
        isMonthly: true,
        durationLabel: `${durationMonths} ${durationMonths === 1 ? 'Month' : 'Months'}`,
        checkInDate: `1st ${firstMonth.monthShort} ${firstMonth.year}`,
        checkInTime: '12:00 AM',
        checkOutDate: `${lastMonth.daysInMonth} ${lastMonth.monthShort} ${lastMonth.year}`,
        checkOutTime: '11:59 PM',
        priceBreakdown: `₹${unitPrice.toLocaleString('en-IN')}/mo × ${durationMonths} mo${durationMonths > 1 ? 's' : ''}${isPerPerson && safePersons > 1 ? ` × ${safePersons} persons` : ''}`,
        unitPrice,
        totalPrice,
      };
    }

    if (sortedSelected.length === 0) return null;
    const firstSlot = upcomingWeek[sortedSelected[0]];
    const lastSlot = upcomingWeek[sortedSelected[sortedSelected.length - 1]];
    if (!firstSlot || !lastSlot) return null;

    const nextDateObj = lastSlot?.dateObj ? new Date(lastSlot.dateObj) : new Date();
    nextDateObj.setDate(nextDateObj.getDate() + 1);
    const checkoutDayName = nextDateObj.toLocaleDateString('en-US', { weekday: 'short' });
    const checkoutMonthDay = nextDateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const checkoutYear = nextDateObj.getFullYear();
    const durationNights = sortedSelected.length;

    const rawPrice = activeRoom?.price || stay?.price || 0;
    const nightlyPrice = typeof rawPrice === 'number' ? rawPrice : Number(String(rawPrice).replace(/\D/g, '')) || 0;
    const safePersons = Math.max(1, Number(personCount) || 1);
    const isPerPerson = isPerPersonPricing(stay, activeRoom);
    const effectiveMultiplier = isPerPerson ? safePersons : 1;
    const totalPrice = nightlyPrice * durationNights * effectiveMultiplier;

    return {
      isMonthly: false,
      firstSlot,
      lastSlot,
      nextDateObj,
      durationLabel: `${durationNights} ${durationNights === 1 ? 'Night' : 'Nights'}`,
      checkInDate: `${firstSlot?.dayName}, ${firstSlot?.monthDay}`,
      checkInTime: '12:00 PM',
      checkOutDate: `${checkoutDayName}, ${checkoutMonthDay} ${checkoutYear}`,
      checkOutTime: '11:59 AM',
      priceBreakdown: `₹${nightlyPrice.toLocaleString('en-IN')} × ${durationNights} night${durationNights > 1 ? 's' : ''}${isPerPerson && safePersons > 1 ? ` × ${safePersons} persons` : ''}`,
      unitPrice: nightlyPrice,
      totalPrice,
    };
  }, [isMonthly, sortedSelected, upcomingMonths, upcomingWeek, activeRoom, stay, personCount]);

  if (!activeRoom) {
    return (
      <div className="w-full flex flex-col rounded-[26px] bg-white border border-slate-200/90 shadow-none md:shadow-[0_8px_30px_rgb(0,0,0,0.06)] p-6 space-y-4 animate-pulse select-none">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-200" />
          <div className="space-y-1.5 flex-1">
            <div className="w-24 h-5 rounded-lg bg-slate-200" />
            <div className="w-40 h-3 rounded bg-slate-100" />
          </div>
        </div>
        <div className="h-48 rounded-xl bg-slate-100" />
      </div>
    );
  }


  return (
    <div
      className="w-full flex-1 flex flex-col bg-transparent border-0 rounded-none shadow-none overflow-visible select-none host-page-scope host-font-scope font-body-md antialiased"
    >
      {/* Desktop Occupancy Pill (when nightly) */}
      {!isMonthly && selectedRoomFreeStat && (() => {
        const pct = selectedRoomFreeStat.percentFull ?? Math.max(0, 100 - (selectedRoomFreeStat.percentFree ?? 0));
        return (
          <div className="hidden md:flex items-center justify-end px-2.5 sm:px-4 pt-3 sm:pt-3.5 pb-2 border-b border-slate-100 relative z-10 w-full">
            <span className="h-8 sm:h-9 px-3.5 sm:px-4 text-[13.5px] sm:text-[14.5px] rounded-full font-bold tracking-tight text-white bg-[#1a74e8] inline-flex items-center select-none shadow-sm shrink-0">
              {pct}% Full
            </span>
          </div>
        );
      })()}

      <div className="w-full flex-1 px-1 sm:px-3 pb-3 sm:pb-3.5 pt-2 sm:pt-2.5 flex flex-col gap-2 font-bold text-[#0b0b0b]">

        {/* Schedule Matrix */}
        {isMonthly ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                {(() => {
                  const roomCapacity = Math.max(1, Math.min(10, Number(activeRoom?.capacity) || 1));
                  return upcomingMonths.map((m) => {
                    const isBookedFull = bookedMonthsForRoom.has(m.monthKey);
                    const isUserMonth = userBookedMonthsForRoom.has(m.monthKey);
                    const rawOccupied = Number(bookedMonthCountsForRoom?.[m.monthKey] || 0);
                    const occupiedCount =
                      rawOccupied > 0
                        ? Math.min(roomCapacity, rawOccupied)
                        : isBookedFull || isUserMonth
                        ? roomCapacity
                        : 0;
                    const isFullyBooked = occupiedCount >= roomCapacity;
                    const isPartiallyBooked = occupiedCount > 0 && occupiedCount < roomCapacity;
                    const hasAnyBooked = occupiedCount > 0 || isBookedFull || isUserMonth;
                    const isUserMonthRequested = !hasAnyBooked && userRequestedMonthsForRoom.has(m.monthKey);
                    const isSelected = selectedMonthIndices.includes(m.index);
                    const isSlotDisabled = isFullyBooked || isUserMonthRequested;
                    const isHighlightedMonth = hasAnyBooked || isUserMonthRequested;

                    return (
                      <button
                        type="button"
                        key={m.monthKey}
                        disabled={isSlotDisabled}
                        onClick={() => onToggleSlotMonth && onToggleSlotMonth(m.index)}
                        className={`group relative aspect-square w-full p-2.5 sm:p-3 rounded-2xl select-none flex flex-col justify-between items-center text-center outline-none overflow-hidden bg-white ${
                          isSelected
                            ? 'border-2 border-black cursor-pointer'
                            : isUserMonthRequested
                            ? 'border-2 border-blue-600 animate-blue-border-blink cursor-not-allowed'
                            : isHighlightedMonth
                            ? `border border-orange-500 ${isSlotDisabled ? 'cursor-not-allowed opacity-90' : 'cursor-pointer'}`
                            : 'border border-slate-200 hover:border-slate-300 cursor-pointer'
                        }`}
                      >
                        <span className={`relative z-10 text-xs sm:text-sm font-bold px-3 py-1 rounded-full tracking-wide truncate max-w-[130px] leading-tight ${
                          isUserMonthRequested
                            ? 'bg-blue-50 text-blue-600 border border-blue-200/90 font-bold'
                            : isHighlightedMonth
                            ? 'bg-orange-50 text-orange-600 border border-orange-200/80 font-bold'
                            : 'bg-blue-50/70 text-blue-700 border border-blue-100 font-bold'
                        }`}>
                          {isUserMonth
                            ? '★ You'
                            : isFullyBooked
                            ? 'Booked'
                            : isPartiallyBooked
                            ? `${occupiedCount}/${roomCapacity} Booked`
                            : isUserMonthRequested
                            ? 'Requested'
                            : 'Available'}
                        </span>

                        <div className="relative z-10 my-auto flex flex-col items-center justify-center">
                          <span className={`text-[20px] sm:text-[23px] font-black leading-tight tracking-tight ${
                            isHighlightedMonth ? 'text-slate-800' : 'text-slate-900'
                          }`}>
                            {m.monthShort}
                          </span>
                          <span className={`text-sm sm:text-base font-bold leading-tight ${
                            isHighlightedMonth ? 'text-slate-400' : 'text-slate-500'
                          }`}>
                            {m.year}
                          </span>
                        </div>

                        {/* Person Occupancy Icons */}
                        <div className="relative z-10">
                          <PersonOccupancyGrid
                            capacity={roomCapacity}
                            occupiedCount={occupiedCount}
                            className="py-0.5"
                            iconClassName="w-4 h-4 sm:w-4.5 sm:h-4.5"
                            occupiedColor={
                              isHighlightedMonth ? 'text-orange-500' : 'text-slate-900'
                            }
                            vacantColor={
                              isHighlightedMonth ? 'text-orange-300' : 'text-slate-300'
                            }
                            customTitle={`${occupiedCount} of ${roomCapacity} slot${roomCapacity > 1 ? 's' : ''} occupied in ${m.monthShort} ${m.year}`}
                          />
                        </div>
                      </button>
                    );
                  });
                })()}
              </div>
          </div>
        ) : (
          <>
            {/* Single Segmented Month Console matching HostScheduleCalendar */}
            {monthGroups.length > 0 && (
              <div className="flex items-center justify-center pt-1 pb-2">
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
                        onClick={() => selectMonth(gIdx)}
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

            {/* Open Matrix Calendar matching HostScheduleCalendar */}
            <div
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              className="flex flex-col flex-1 w-full bg-transparent border-0 shadow-none p-0 pb-28 xl:pb-0 text-slate-900 touch-pan-y"
            >
              <div className="grid grid-cols-7 text-center text-[11px] sm:text-xs font-semibold pb-3.5 pt-1 select-none text-slate-500">
                {WEEKDAYS.map((wd) => (
                  <span key={wd}>{wd}</span>
                ))}
              </div>

              <div className="relative flex-1 w-full">
                <div className="w-full relative pb-2.5 sm:pb-3 min-h-[346px] sm:min-h-[380px] overflow-hidden">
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
                      const rowDividerClass = 'border-b border-slate-200/80';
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
                              const isBooked = bookedSlotsForRoom.has(slot.fullISO);
                              const isUserSlot = isBooked && userBookedSlotsForRoom.has(slot.fullISO);
                              const isUserRequested = !isBooked && userRequestedSlotsForRoom.has(slot.fullISO);
                              const isSelected = selectedSlotIndices.includes(slot.index);
                              const dayOfWeek = slot.dayOfWeek;

                              const [sY, sM, sD] = slot.fullISO.split('-').map(Number);
                              const prevDateISO = new Date(Date.UTC(sY, sM - 1, sD - 1)).toISOString().split('T')[0];
                              const nextDateISO = new Date(Date.UTC(sY, sM - 1, sD + 1)).toISOString().split('T')[0];

                              const prevBooked = bookedSlotsForRoom.has(prevDateISO);
                              const nextBooked = bookedSlotsForRoom.has(nextDateISO);
                              const prevIsUser = userBookedSlotsForRoom.has(prevDateISO);
                              const nextIsUser = userBookedSlotsForRoom.has(nextDateISO);
                              const prevRequested = !prevBooked && userRequestedSlotsForRoom.has(prevDateISO);
                              const nextRequested = !nextBooked && userRequestedSlotsForRoom.has(nextDateISO);

                              const isSameAsPrev = isBooked && prevBooked && (isUserSlot === prevIsUser);
                              const isSameAsNext = isBooked && nextBooked && (isUserSlot === nextIsUser);
                              const isReqSameAsPrev = isUserRequested && prevRequested;
                              const isReqSameAsNext = isUserRequested && nextRequested;

                              const connectPrev = isUserRequested ? isReqSameAsPrev : isBooked ? isSameAsPrev : false;
                              const connectNext = isUserRequested ? isReqSameAsNext : isBooked ? isSameAsNext : false;

                              const hasPrevInRow = dayOfWeek !== 0 && connectPrev;
                              const hasNextInRow = dayOfWeek !== 6 && connectNext;
                              const wrapsToNextRow = dayOfWeek === 6 && connectNext;
                              const wrapsFromPrevRow = dayOfWeek === 0 && connectPrev;

                              const prevOccupied = prevBooked || prevRequested;
                              const nextOccupied = nextBooked || nextRequested;
                              let boundaryGap = '';
                              if (isBooked || isUserRequested) {
                                if (prevOccupied && !connectPrev && dayOfWeek !== 0) boundaryGap += ' pl-1';
                                if (nextOccupied && !connectNext && dayOfWeek !== 6) boundaryGap += ' pr-1';
                              }

                              const slotBorderTone = isBooked
                                ? (isUserSlot ? 'border-[#38BDF8]' : 'border-orange-500')
                                : 'border-sky-400';

                              const capsuleTrack = isBooked || isUserRequested
                                ? buildCapsuleTrackClass(slotBorderTone, {
                                    isRange: true,
                                    hasPrev: hasPrevInRow || wrapsFromPrevRow,
                                    hasNext: hasNextInRow || wrapsToNextRow,
                                  })
                                : buildCapsuleTrackClass();

                              const capsuleBg = isBooked
                                ? isUserSlot
                                  ? 'bg-[#E0F2FE] text-[#1f1b16] font-semibold'
                                  : 'bg-orange-50 text-orange-700 font-semibold'
                                : isUserRequested
                                ? 'bg-[#E0F2FE] text-[#1f1b16] font-medium'
                                : '';

                              const isCheckInDay = isBooked && !isSameAsPrev;
                              const isReqStartDay = isUserRequested && !isReqSameAsPrev;
                              const gridCellIdx = leadingBlanks.length + dayIdx;
                              const hasRowDivider = gridCellIdx < lastRowStartIdx;

                              return (
                                <div key={slot.fullISO} className={`flex items-center justify-center ${rowCellHeightClass} relative w-full ${hasRowDivider ? rowDividerClass : ''} ${boundaryGap}`}>
                                  <button
                                    type="button"
                                    disabled={isBooked || isUserRequested}
                                    onClick={() => onToggleSlotDay && onToggleSlotDay(slot.index)}
                                    className={`flex flex-col items-center justify-center select-none outline-none relative ${capsuleTrack} ${
                                      isBooked
                                        ? `${capsuleBg} cursor-not-allowed`
                                        : isUserRequested
                                        ? `${capsuleBg} animate-blue-border-blink cursor-not-allowed`
                                        : isSelected
                                        ? 'bg-emerald-600 text-white font-normal cursor-pointer border-2 border-emerald-600 rounded-full z-10 shadow-sm shadow-emerald-600/20 hover:bg-emerald-700 hover:border-emerald-700 transition-colors'
                                        : 'text-slate-700 hover:bg-slate-100 flex items-center justify-center font-normal transition-colors cursor-pointer rounded-full'
                                    }`}
                                  >
                                    <span className={`text-[23px] sm:text-[25px] font-normal leading-none tracking-normal select-none flex items-center justify-center ${
                                      isSelected
                                        ? 'text-white'
                                        : isBooked
                                        ? (isUserSlot ? 'text-[#0369A1]' : 'text-orange-700')
                                        : isUserRequested
                                        ? 'text-[#0369A1]'
                                        : 'text-slate-900'
                                    }`}>{slot.dayNum}</span>
                                    {isCheckInDay ? (
                                      <span
                                        className={`absolute -bottom-3 left-1/2 -translate-x-1/2 z-10 px-2.5 py-0.5 rounded-full text-[12px] sm:text-[12.5px] leading-tight font-medium whitespace-nowrap shadow-xs ${
                                          isUserSlot
                                            ? 'bg-[#0369A1] text-white border border-[#0369A1]'
                                            : 'bg-black text-white border border-black'
                                        }`}
                                      >
                                        {isUserSlot ? 'You' : 'Booked'}
                                      </span>
                                    ) : isReqStartDay ? (
                                      <span
                                        className="absolute -bottom-3 left-1/2 -translate-x-1/2 z-10 px-2.5 py-0.5 rounded-full text-[12px] sm:text-[12.5px] leading-tight font-medium whitespace-nowrap shadow-xs bg-[#E0F2FE] border border-[#7DD3FC] text-[#0369A1]"
                                      >
                                        Requested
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
          </>
        )}
      </div>
    </div>
  );
}

export default UserMonthlySlotCard;
