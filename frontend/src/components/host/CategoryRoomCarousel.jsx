import { useRef, useState, useCallback, useEffect } from 'react';
import { Plus } from 'lucide-react';
import {
  isMonthlyRateUnit,
  getRoomOccupiedCountInMonth,
  isRoomOccupiedInMonth,
  isSameRoom,
  getUpcoming30Days,
} from '../../utils/dateUtils';
import HostRoomCardItem from './HostRoomCardItem';
import { isRoomOccupiedOnDate } from './roomOccupancyUtils';

export function CategoryRoomCarousel({
 matchingRooms = [],
 rate,
 categoryIndex,
 selectedRoomCardId,
 selectedRoomNumber,
 onSelectRoomCardId,
 onSelectCategoryIndex,
 onRemoveRoomCard,
 onUpdateRoomNumber,
 onUpdateRoomCapacity,
 todayISO,
 guests,
 currentMonthKey,
 isMonthly,
 compact = false,
 onAddRoomCard,
 onSaveCategory,
 markCategoryDirty,
 showAvailability = true,
}) {
 const scrollRef = useRef(null);
 const tickingRef = useRef(false);
 const [activeDotIndex, setActiveDotIndex] = useState(0);
 const prevCountRef = useRef(matchingRooms.length);
 const [localCapacities, setLocalCapacities] = useState({});
 const [canScrollLeft, setCanScrollLeft] = useState(false);
 const [canScrollRight, setCanScrollRight] = useState(false);

 const [prevMatchingRooms, setPrevMatchingRooms] = useState(matchingRooms);
 if (prevMatchingRooms !== matchingRooms) {
 setPrevMatchingRooms(matchingRooms);
 setLocalCapacities((prev) => {
 const next = { ...prev };
 matchingRooms.forEach((rm, idx) => {
 const k = String(rm.roomNumber || rm._id || idx);
 if (rm.capacity !== undefined) {
 next[k] = Math.max(1, Math.min(10, Number(rm.capacity) || 1));
 }
 });
 return next;
 });
 }

 const updateScrollState = useCallback(() => {
 const el = scrollRef.current;
 if (!el) return;
 const atStart = el.scrollLeft <= 4;
 const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 4;
 setCanScrollLeft((prev) => (prev !== !atStart ? !atStart : prev));
 const canRight = !atEnd && el.scrollWidth > el.clientWidth;
 setCanScrollRight((prev) => (prev !== canRight ? canRight : prev));

 if (matchingRooms.length > 1) {
 const scrollLeft = el.scrollLeft;
 const firstChild = el.firstElementChild;
 const itemWidth = firstChild ? firstChild.offsetWidth + 12 : 180;
 const closestIdx = Math.max(0, Math.min(matchingRooms.length - 1, Math.round(scrollLeft / itemWidth)));
 setActiveDotIndex((prev) => (prev !== closestIdx ? closestIdx : prev));
 }
 }, [matchingRooms.length]);

 useEffect(() => {
 updateScrollState();
 }, [matchingRooms.length, updateScrollState]);

 useEffect(() => {
 if (matchingRooms.length > prevCountRef.current && scrollRef.current) {
 const timer = setTimeout(() => {
 if (scrollRef.current) {
 scrollRef.current.scrollTo({
 left: scrollRef.current.scrollWidth,
 behavior: 'smooth',
 });
 setActiveDotIndex(matchingRooms.length - 1);
 updateScrollState();
 }
 }, 60);
 return () => clearTimeout(timer);
 }
 prevCountRef.current = matchingRooms.length;
 }, [matchingRooms.length, updateScrollState]);

 const handleWheel = useCallback((e) => {
 const el = scrollRef.current;
 if (!el) return;
 if (el.scrollWidth > el.clientWidth && e.deltaY !== 0) {
 e.preventDefault();
 el.scrollLeft += e.deltaY;
 updateScrollState();
 }
 }, [updateScrollState]);

 const setScrollRef = useCallback(
 (node) => {
 if (scrollRef.current) {
 scrollRef.current.removeEventListener('wheel', handleWheel);
 }
 scrollRef.current = node;
 if (node) {
 node.addEventListener('wheel', handleWheel, { passive: false });
 updateScrollState();
 }
 },
 [handleWheel, updateScrollState]
 );

 const handleScroll = () => {
 if (tickingRef.current) return;
 tickingRef.current = true;
 window.requestAnimationFrame(() => {
 updateScrollState();
 tickingRef.current = false;
 });
 };

 const scrollToItem = (idx, e) => {
 if (e) e.stopPropagation();
 const el = scrollRef.current;
 if (!el) return;
 const child = el.children[idx];
 if (child) {
 const paddingLeft = parseFloat(window.getComputedStyle(el).paddingLeft) || 0;
 const targetScroll = Math.max(0, child.offsetLeft - el.offsetLeft - paddingLeft);
 el.scrollTo({ left: targetScroll, behavior: 'smooth' });
 setActiveDotIndex(idx);
 setTimeout(updateScrollState, 150);
 }
 };

 const handleScrollLeft = (e) => {
 e.stopPropagation();
 const el = scrollRef.current;
 if (!el) return;
 const cardWidth = el.firstElementChild ? el.firstElementChild.offsetWidth + 8 : 130;
 el.scrollBy({ left: -cardWidth, behavior: 'smooth' });
 setTimeout(updateScrollState, 150);
 };

 const handleScrollRight = (e) => {
 e.stopPropagation();
 const el = scrollRef.current;
 if (!el) return;
 const cardWidth = el.firstElementChild ? el.firstElementChild.offsetWidth + 8 : 130;
 el.scrollBy({ left: cardWidth, behavior: 'smooth' });
 setTimeout(updateScrollState, 150);
 };

 const handleRemoveCard = useCallback((cId, cData) => {
 markCategoryDirty?.(categoryIndex);
 return onRemoveRoomCard?.(cId, cData);
 }, [markCategoryDirty, categoryIndex, onRemoveRoomCard]);

 const handleUpdateNumber = useCallback((cId, newNum, idx, cData) => {
 markCategoryDirty?.(categoryIndex);
 return onUpdateRoomNumber?.(cId, newNum, idx, cData);
 }, [markCategoryDirty, categoryIndex, onUpdateRoomNumber]);

 const handleStepCapacity = useCallback((cardId, cIdx, card, delta) => {
 markCategoryDirty?.(categoryIndex);
 const roomKey = String(card.roomNumber || card._id || cIdx);
 const baseCapacity = Math.max(1, Math.min(10, Number(card.capacity) || Number(rate.capacity) || 1));
 const currentCap = localCapacities[roomKey] !== undefined ? localCapacities[roomKey] : baseCapacity;
 const nextCap = Math.max(1, Math.min(10, currentCap + delta));
 if (nextCap === currentCap) return;
 setLocalCapacities((prev) => ({ ...prev, [roomKey]: nextCap }));
 if (typeof onSelectRoomCardId === 'function') {
 onSelectRoomCardId(cardId, cIdx, card);
 }
 if (typeof onUpdateRoomCapacity === 'function') {
 onUpdateRoomCapacity(cardId, nextCap, cIdx, { ...card, capacity: nextCap });
 }
 }, [localCapacities, rate.capacity, onSelectRoomCardId, onUpdateRoomCapacity, markCategoryDirty, categoryIndex]);

 const hasName = Boolean(rate?.type && rate.type.trim().length > 0);
 const rawPriceDigits = String(rate?.price || '').replace(/[^0-9]/g, '');
 const hasPrice = Boolean(rawPriceDigits.length > 0 && parseInt(rawPriceDigits, 10) > 0);
 const effectiveRateUnit = rate?.rateUnit || '/night';
 const hasUnit = Boolean(
 effectiveRateUnit &&
 String(effectiveRateUnit).trim().length > 0 &&
 (effectiveRateUnit === '/night' || effectiveRateUnit === '/month' || isMonthlyRateUnit(effectiveRateUnit))
 );
 const isCategoryComplete = hasName && hasPrice && hasUnit;

 const missingFields = [];
 if (!hasName) missingFields.push('Category Name');
 if (!hasPrice) missingFields.push('Price');
 if (!hasUnit) missingFields.push('Select Unit');
 const disabledTooltip = `Please fill ${missingFields.join(', ')} before adding room cards`;

 return (
  <div
   className={`flex flex-col ${
     compact ? 'py-1 gap-2' : 'py-1.5 gap-2.5'
    } relative my-1 w-full max-w-full`}
  >
   <div className="relative flex items-center justify-between gap-2">
    <div className="flex items-center gap-1.5 min-w-0">
     <span className="text-[14px] sm:text-[15.5px] font-extrabold text-white tracking-tight truncate leading-none drop-shadow-xs">
      Rooms ({matchingRooms.length})
     </span>
     {matchingRooms.length > 0 && showAvailability && (
      <span className="h-5 px-2 text-[10.5px] rounded-full bg-white/20 border border-white/25 text-white font-bold select-none flex items-center justify-center leading-none">
       {isMonthly
         ? `${matchingRooms.filter((r) => !isRoomOccupiedInMonth(r, currentMonthKey || new Date().toISOString().slice(0, 7), guests)).length}/${matchingRooms.length} Avail.`
         : `${(() => {
             const u30 = getUpcoming30Days();
             const totalPossible = matchingRooms.length * u30.length;
             let bookedCount = 0;
             matchingRooms.forEach((r) => {
               bookedCount += u30.filter((d) => isRoomOccupiedOnDate(r, d.fullISO, guests)).length;
             });
             return totalPossible > 0 ? Math.round((bookedCount / totalPossible) * 100) : 0;
           })()}% Full.`}
      </span>
     )}
    </div>

    {/* Center: Left/Right Arrow Navigation with bigger size and full rounded corners */}
    {matchingRooms.length > 2 && (
     <div className="absolute left-1/2 -translate-x-1/2 hidden md:flex items-center z-10 pointer-events-auto">
      <div className="flex items-center gap-3 bg-white/20 backdrop-blur-md rounded-full p-1 px-2.5 border border-white/25 shadow-xs">
       <button
        type="button"
        onClick={handleScrollLeft}
        disabled={!canScrollLeft}
        className="w-6 h-6 sm:w-6.5 sm:h-6.5 rounded-full flex items-center justify-center text-white hover:text-white hover:bg-white/20 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
        title="Previous room"
       >
        <span className="material-symbols-outlined text-[15px] sm:text-[16px]">chevron_left</span>
       </button>
       <button
        type="button"
        onClick={handleScrollRight}
        disabled={!canScrollRight}
        className="w-6 h-6 sm:w-6.5 sm:h-6.5 rounded-full flex items-center justify-center text-white hover:text-white hover:bg-white/20 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
        title="Next room"
       >
        <span className="material-symbols-outlined text-[15px] sm:text-[16px]">chevron_right</span>
       </button>
      </div>
     </div>
    )}

    <div className="flex items-center shrink-0">
     <button
      type="button"
      disabled={!isCategoryComplete}
      onClick={(e) => {
       e.stopPropagation();
       if (!isCategoryComplete) return;
       onSelectCategoryIndex(categoryIndex);
       markCategoryDirty?.(categoryIndex);
       if (typeof onAddRoomCard === 'function') onAddRoomCard({ ...rate, rateUnit: effectiveRateUnit });
      }}
      className={`h-11 sm:h-12 px-6 sm:px-7 rounded-full font-bold text-[14px] sm:text-[15px] transition-transform duration-100 flex items-center gap-2 leading-none shrink-0 shadow-md shadow-white/10 touch-manipulation ${
       isCategoryComplete
        ? 'bg-white hover:bg-slate-100 text-slate-900 cursor-pointer active:scale-95'
        : 'bg-white/25 text-white/50 border border-white/20 cursor-not-allowed opacity-60'
      }`}
      title={!isCategoryComplete ? disabledTooltip : `Add new room to ${rate.type || 'this category'}`}
     >
      <Plus className="w-4 h-4 stroke-[3] shrink-0" />
      <span className="leading-none">Add Room</span>
     </button>
    </div>
   </div>

   {matchingRooms.length === 0 ? (
    <div className="p-3 sm:p-3.5 rounded-2xl text-center border border-dashed border-white/30 bg-white/10 backdrop-blur-md text-white/90 space-y-1.5 my-0.5">
     <p className="text-xs sm:text-sm">0 room cards added for <span className="text-white font-bold">{rate.type || 'this category'}</span> yet.</p>
     <button
      type="button"
      disabled={!isCategoryComplete}
      onClick={(e) => {
       e.stopPropagation();
       if (!isCategoryComplete) return;
       onSelectCategoryIndex(categoryIndex);
       markCategoryDirty?.(categoryIndex);
       if (typeof onAddRoomCard === 'function') onAddRoomCard({ ...rate, rateUnit: effectiveRateUnit });
      }}
      className={isCategoryComplete ? 'h-11 sm:h-12 px-7 rounded-full font-bold text-[14px] sm:text-[15px] text-slate-900 bg-white hover:bg-slate-100 transition-all shadow-md active:scale-95 cursor-pointer inline-flex items-center gap-2' : 'font-medium text-white/40 cursor-not-allowed text-xs'}
      title={!isCategoryComplete ? disabledTooltip : 'Add first room'}
     >
      <Plus className="w-4 h-4 stroke-[3] shrink-0" />
      <span>Add First Room</span>
     </button>
     {!isCategoryComplete && (
      <p className="text-[11px] text-amber-200 font-medium">
       Fill {missingFields.join(', ')} above to unlock room cards.
      </p>
     )}
    </div>
   ) : (
    <div className="space-y-1 w-full max-w-full overflow-hidden">
     <div
      ref={setScrollRef}
      onScroll={handleScroll}
      className={`flex items-center ${compact ? 'gap-2.5 py-2 px-1' : 'gap-3 py-2.5 px-1.5 pb-3.5'} overflow-x-auto overscroll-x-contain no-scrollbar snap-x snap-proximity w-full max-w-full touch-pan-x transform-gpu`}
      style={{
       scrollbarWidth: 'none',
       msOverflowStyle: 'none',
       WebkitOverflowScrolling: 'touch',
       overscrollBehaviorX: 'contain',
       transform: 'translateZ(0)',
       willChange: 'scroll-position',
      }}
     >
      {matchingRooms.map((card, cIdx) => {
       const cardId = card._id || `room_${card.roomNumber || cIdx}`;
       const isCardSelected = Boolean(
        (selectedRoomNumber && String(card.roomNumber || '').trim() === String(selectedRoomNumber).trim()) ||
        (selectedRoomCardId &&
         (isSameRoom(card, selectedRoomCardId) ||
          selectedRoomCardId === cardId ||
          (card._id && selectedRoomCardId === card._id) ||
          String(selectedRoomCardId) === String(card.roomNumber)))
       );

       const roomKey = String(card.roomNumber || card._id || cIdx);
       const baseCapacity = Math.max(1, Math.min(10, Number(card.capacity) || Number(rate.capacity) || 1));
       const capacity = localCapacities[roomKey] !== undefined ? localCapacities[roomKey] : baseCapacity;
       const occupiedCount = isMonthly
        ? Math.min(capacity, getRoomOccupiedCountInMonth(card, currentMonthKey || new Date().toISOString().slice(0, 7), guests))
        : 0;
       const isCardOccupied = isMonthly
        ? (occupiedCount >= capacity)
        : isRoomOccupiedOnDate(card, todayISO, guests);
       const isCardPartiallyOccupied = isMonthly && occupiedCount > 0 && occupiedCount < capacity;

       const upcoming30Days = !isMonthly ? getUpcoming30Days() : [];
       const roomBookedDays = !isMonthly
        ? upcoming30Days.filter((d) => isRoomOccupiedOnDate(card, d.fullISO, guests)).length
        : 0;
       const roomPercentFull = !isMonthly && upcoming30Days.length > 0
        ? Math.round((roomBookedDays / upcoming30Days.length) * 100)
        : 0;

       return (
        <HostRoomCardItem
         key={cardId}
         card={card}
         cIdx={cIdx}
         categoryIndex={categoryIndex}
         cardId={cardId}
         isCardSelected={isCardSelected}
         isCardOccupied={isCardOccupied}
         isCardPartiallyOccupied={isCardPartiallyOccupied}
         capacity={capacity}
         occupiedCount={occupiedCount}
         percentFull={roomPercentFull}
         isMonthly={isMonthly}
         compact={compact}
         showAvailability={showAvailability}
         onSelectCategoryIndex={onSelectCategoryIndex}
         onSelectRoomCardId={onSelectRoomCardId}
         setActiveDotIndex={setActiveDotIndex}
         onRemoveRoomCard={handleRemoveCard}
         onUpdateRoomNumber={handleUpdateNumber}
         onSaveCategory={onSaveCategory}
         onStepCapacity={handleStepCapacity}
        />
       );
      })}
     </div>

     {/* Pager Dots for carousel when more than 2 rooms */}
     {matchingRooms.length > 2 && (
      <div className={`flex items-center justify-center ${compact ? 'gap-1.5 py-1' : 'gap-2 py-1.5'} select-none`}>
       {matchingRooms.map((rm, dotIdx) => (
        <button
         key={rm._id || `dot_${dotIdx}`}
         type="button"
         onClick={(e) => scrollToItem(dotIdx, e)}
         className={`transition-all duration-300 rounded-full cursor-pointer ${
          activeDotIndex === dotIdx
           ? compact ? 'w-5 h-1.5 bg-[#c0c1ff] shadow-xs' : 'w-6 h-1.5 bg-[#c0c1ff] shadow-xs'
           : compact ? 'w-1.5 h-1.5 bg-white/35 hover:bg-white/60' : 'w-2 h-2 bg-white/35 hover:bg-white/60'
         }`}
         title={`Room ${rm.roomNumber || dotIdx + 1}`}
        />
       ))}
      </div>
     )}
    </div>
   )}
  </div>
 );
}

