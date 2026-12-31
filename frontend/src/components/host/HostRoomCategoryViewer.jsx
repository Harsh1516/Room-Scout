import { useRef, useState, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check } from 'lucide-react';
import {
  isMonthlyRateUnit,
  getRoomOccupiedCountInMonth,
  isSameRoom,
  isRoomMatchingCategory,
  getUpcoming30Days,
} from '../../utils/dateUtils';
import HostRoomCardItem from './HostRoomCardItem';
import { isRoomOccupiedOnDate } from './roomOccupancyUtils';
import { getGstInclusivePerNightDisplayPrice } from '../../utils/gstQuote';

export function HostRoomCategoryViewer({
  safeRoomRates,
  rooms,
  guests,
  todayISO,
  selectedCategoryIndex,
  activeModalCategoryIndex,
  setActiveModalCategoryIndex,
  onSelectCategoryIndex,
  selectedRoomCardId,
  selectedRoomNumber,
  onSelectRoomCardId,
  compact,
  roundedTop,
  isPg,
  propertyType = 'PG',
  subTab,
  getRoomRequestCount,
  getCategoryRequestTotal,
  effectiveShowAvailability,
  categoryStatsMap,
  currentMonthKey,
}) {
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState(false);
  const categoryDropdownRef = useRef(null);

  useEffect(() => {
    if (!isCategoryDropdownOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsCategoryDropdownOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCategoryDropdownOpen]);

  const compactScrollRef = useRef(null);
  const compactTrackRef = useRef(null);
  const compactTickingRef = useRef(false);
  const [compactScrollProgress, setCompactScrollProgress] = useState(0);
  const [compactThumbWidthPercent, setCompactThumbWidthPercent] = useState(50);
  const [isCompactScrollable, setIsCompactScrollable] = useState(false);

  const updateCompactScrollState = useCallback(() => {
    if (!compactScrollRef.current) return;
    const { scrollLeft, clientWidth, scrollWidth } = compactScrollRef.current;
    const maxScroll = scrollWidth - clientWidth;
    const overflow = maxScroll > 2;
    setIsCompactScrollable(overflow);
    if (overflow) {
      const progress = Math.min(1, Math.max(0, scrollLeft / maxScroll));
      setCompactScrollProgress(progress);
      const visibleRatio = Math.min(1, clientWidth / scrollWidth);
      setCompactThumbWidthPercent(Math.max(25, Math.min(75, visibleRatio * 100)));
    } else {
      setCompactScrollProgress(0);
      setCompactThumbWidthPercent(100);
    }
  }, []);

  const handleCompactScroll = () => {
    if (compactTickingRef.current) return;
    compactTickingRef.current = true;
    window.requestAnimationFrame(() => {
      updateCompactScrollState();
      compactTickingRef.current = false;
    });
  };

  const handleCompactTrackClick = (e) => {
    e.stopPropagation();
    if (!compactScrollRef.current || !compactTrackRef.current) return;
    const rect = compactTrackRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, clickX / rect.width));
    const maxScroll = compactScrollRef.current.scrollWidth - compactScrollRef.current.clientWidth;
    compactScrollRef.current.scrollTo({ left: ratio * maxScroll, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!compact) return;
    updateCompactScrollState();
    window.addEventListener('resize', updateCompactScrollState);
    return () => window.removeEventListener('resize', updateCompactScrollState);
  }, [compact, updateCompactScrollState, rooms.length, subTab, selectedCategoryIndex]);

  useEffect(() => {
    if (!compact) return;
    const el = compactScrollRef.current;
    if (!el) return;
    const handleWheel = (e) => {
      if (el.scrollWidth > el.clientWidth && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
        updateCompactScrollState();
      }
    };
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [compact, updateCompactScrollState]);

    if (safeRoomRates.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[160px] sm:min-h-[220px] rounded-2xl sm:rounded-3xl border border-dashed border-slate-300 bg-white/70 text-center p-5 sm:p-8 space-y-3 shadow-xs">
          <span className="material-symbols-outlined text-[36px] text-slate-400 mx-auto">bedroom_parent</span>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-slate-800">No Room Categories Yet</p>
            <p className="text-xs text-slate-500 max-w-xs mx-auto">
              Add room categories in property setup to view and manage rooms here.
            </p>
          </div>
        </div>
      );
    }

    const currentCatIdx =
      typeof activeModalCategoryIndex === 'number' &&
      activeModalCategoryIndex >= 0 &&
      activeModalCategoryIndex < safeRoomRates.length
        ? activeModalCategoryIndex
        : typeof selectedCategoryIndex === 'number' &&
          selectedCategoryIndex >= 0 &&
          selectedCategoryIndex < safeRoomRates.length
        ? selectedCategoryIndex
        : 0;

    const activeRate = safeRoomRates[currentCatIdx] || safeRoomRates[0];
    const isMonthly = isMonthlyRateUnit(activeRate?.rateUnit);
    const rawCategoryRooms = (Array.isArray(rooms) ? rooms : []).filter((r) =>
      isRoomMatchingCategory(r, activeRate, currentCatIdx, safeRoomRates)
    );
    const roomsWithActivity =
      subTab && typeof getRoomRequestCount === 'function'
        ? rawCategoryRooms.filter((r) => getRoomRequestCount(r.roomNumber, activeRate?.type) > 0)
        : [];
    const matchingRooms =
      subTab && typeof getRoomRequestCount === 'function'
        ? roomsWithActivity.length > 0
          ? roomsWithActivity
          : rawCategoryRooms
        : rawCategoryRooms;
    const rawPrice = String(activeRate?.price || '').replace(/\D/g, '');
    const displayPrice = rawPrice
      ? getGstInclusivePerNightDisplayPrice({ type: propertyType }, Number(rawPrice), !isMonthly)
      : 0;
    const formattedRawPrice = displayPrice ? Number(displayPrice).toLocaleString('en-IN') : '';
    const priceDisplay = activeRate?.price ? (
      <span className="text-[13px] sm:text-[14px] text-blue-200 font-semibold shrink-0">
        ₹{formattedRawPrice}
        {activeRate.rateUnit === '/month' ? (isPg ? '/person/month' : '/month') : activeRate.rateUnit || '/night'}
      </span>
    ) : null;

    const stats = categoryStatsMap[currentCatIdx] || {
      totalCount: matchingRooms.length,
      availableCount: matchingRooms.length,
      percentFull: 0,
    };

    return (
      <div className={`w-full flex flex-col overflow-hidden shadow-[0_10px_24px_-4px_rgba(0,0,0,0.22),0_4px_10px_-2px_rgba(0,0,0,0.12)] select-none bg-transparent border-0 ${
        compact
          ? roundedTop
            ? 'rounded-[36px] sm:rounded-[44px]'
            : 'rounded-t-none rounded-b-[36px] sm:rounded-b-[44px]'
          : 'max-md:rounded-t-none rounded-b-[36px] sm:rounded-b-[44px]'
      }`}>
        {/* Category Header Row (Same blue color, two-row heading, top-right category switcher dropdown) */}
        <div className="relative flex items-center justify-between px-4 sm:px-6 py-2.5 sm:py-3 bg-[#3ca0ea] gap-3">
          {/* Two-Row Heading */}
          <div className="flex flex-col min-w-0 justify-center">
            <h2 className="text-[16px] sm:text-[18px] font-black text-white truncate tracking-tight leading-snug drop-shadow-xs">
              {activeRate.type || 'Room Category'}
            </h2>
            {activeRate?.price && (
              <span className="text-[12px] sm:text-[13px] text-sky-100 font-semibold tracking-tight leading-tight drop-shadow-xs mt-0.5">
                ₹{formattedRawPrice}
                {activeRate.rateUnit === '/month' ? (isPg ? '/person/month' : '/month') : activeRate.rateUnit || '/night'}
              </span>
            )}
          </div>

          {/* Top Right Corner Actions: Availability / Requests Pill + Category Switcher Dropdown */}
          <div className="relative flex items-center gap-2.5 shrink-0" ref={categoryDropdownRef}>
            {/* Availability / Requests Pill */}
            {subTab ? (
              (() => {
                const catTotal =
                  typeof getCategoryRequestTotal === 'function'
                    ? getCategoryRequestTotal(activeRate?.type)
                    : 0;
                let pillLabel = '';
                if (subTab === 'checkout') {
                  pillLabel = catTotal === 1 ? '1 Check-out' : `${catTotal} Check-outs`;
                } else if (subTab === 'checkin') {
                  pillLabel = catTotal === 1 ? '1 Check-in' : `${catTotal} Check-ins`;
                } else {
                  pillLabel = catTotal === 1 ? '1 Request' : `${catTotal} Requests`;
                }
                return (
                  <span
                    className="h-9 sm:h-9.5 px-3.5 sm:px-4 text-[13px] sm:text-[13.5px] rounded-full bg-white/20 text-white font-semibold select-none flex items-center justify-center whitespace-nowrap shadow-sm"
                    title={`${catTotal} total ${pillLabel.toLowerCase()} in ${activeRate?.type || 'this category'}`}
                  >
                    {pillLabel}
                  </span>
                );
              })()
            ) : (
              <span
                className="h-9 sm:h-9.5 px-3.5 sm:px-4 text-[13px] sm:text-[13.5px] rounded-full bg-white/20 text-white font-semibold select-none flex items-center justify-center whitespace-nowrap"
                title={
                  isMonthly
                    ? `${stats.availableCount || 0} of ${stats.totalCount || 0} rooms are available this month`
                    : `${stats.percentFull ?? 0}% full over the next 30 days`
                }
              >
                {isMonthly
                  ? `${stats.availableCount || 0}/${stats.totalCount || 0} Avail.`
                  : `${stats.percentFull ?? 0}% Full.`}
              </span>
            )}

            {/* Category Switcher Dropdown Button */}
            <button
              type="button"
              onClick={() => setIsCategoryDropdownOpen((prev) => !prev)}
              className={`flex items-center gap-2 h-[42px] sm:h-[46px] px-4 sm:px-5 rounded-full text-[13.5px] sm:text-sm font-semibold transition-all cursor-pointer select-none active:scale-95 shadow-xs ${
                isCategoryDropdownOpen
                  ? 'bg-white text-sky-900 font-bold'
                  : 'bg-white/20 hover:bg-white/30 text-white'
              }`}
              title="Switch room category"
              aria-label="Switch room category"
              aria-expanded={isCategoryDropdownOpen}
            >
              <span className="truncate max-w-[115px] sm:max-w-none">
                {activeRate?.type || 'Category'}
              </span>
              {safeRoomRates.length > 1 && (
                <span
                  className={`min-w-[20px] h-[20px] sm:min-w-[22px] sm:h-[22px] px-1 rounded-full text-[11px] sm:text-xs font-mono font-bold flex items-center justify-center shrink-0 leading-none ${
                    isCategoryDropdownOpen ? 'bg-sky-600 text-white' : 'bg-white text-sky-800'
                  }`}
                >
                  {safeRoomRates.length}
                </span>
              )}
              <ChevronDown
                className={`w-5 h-5 stroke-[2.5] transition-transform duration-200 shrink-0 ${
                  isCategoryDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {/* Centered Modal Window Showing All Added Categories (matching GuestDetailsCard) */}
            {isCategoryDropdownOpen &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
                  onClick={() => setIsCategoryDropdownOpen(false)}
                >
                  <div
                    className="fixed inset-0 bg-black/20 transition-opacity"
                    style={{
                      backdropFilter: 'blur(4px)',
                      WebkitBackdropFilter: 'blur(4px)',
                    }}
                  />
                  <div
                    className="relative z-10 w-[calc(100%-1.5rem)] max-w-[390px] sm:max-w-[405px] max-h-[90dvh] flex flex-col overflow-hidden rounded-[28px] bg-white text-[#1f1b16] border border-slate-200/90 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.18)] my-auto"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-center gap-2 px-4 py-3.5 sm:py-4 border-b border-slate-100 shrink-0 bg-white">
                      <span className="text-[24px] font-bold text-[#1f1b16] tracking-tight leading-none">
                        Room Categories
                      </span>
                      <span className="min-w-[24px] h-[24px] px-2 rounded-full bg-slate-100 text-slate-700 text-xs font-mono font-semibold inline-flex items-center justify-center leading-none">
                        {safeRoomRates.length}
                      </span>
                    </div>
                    <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-3 bg-white overflow-y-auto flex-1 min-h-0 no-scrollbar space-y-1.5">
                  {safeRoomRates.map((rate, idx) => {
                    const isSelected = idx === currentCatIdx;
                    const catMatching = (Array.isArray(rooms) ? rooms : []).filter((r) =>
                      isRoomMatchingCategory(r, rate, idx, safeRoomRates)
                    );
                    const catRawPrice = String(rate.price || '').replace(/\D/g, '');
                    const isCatPerNight = !isMonthlyRateUnit(rate.rateUnit);
                    const catDisplayPrice = catRawPrice
                      ? getGstInclusivePerNightDisplayPrice({ type: propertyType }, Number(catRawPrice), isCatPerNight)
                      : 0;
                    const formattedCatPrice = catDisplayPrice ? Number(catDisplayPrice).toLocaleString('en-IN') : '';
                    return (
                      <button
                        key={rate._id || idx}
                        type="button"
                        onClick={() => {
                          setActiveModalCategoryIndex(idx);
                          if (typeof onSelectCategoryIndex === 'function') {
                            onSelectCategoryIndex(idx);
                          }
                          if (!subTab && catMatching.length > 0 && typeof onSelectRoomCardId === 'function') {
                            const firstRm = catMatching[0];
                            onSelectRoomCardId(firstRm._id || `room_${firstRm.roomNumber || 0}`, 0, firstRm);
                          }
                          setIsCategoryDropdownOpen(false);
                        }}
                        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-2xl text-left transition-all cursor-pointer active:scale-[0.99] ${
                          isSelected
                            ? 'bg-[#1f1b16] text-white shadow-[0_4px_12px_rgba(31,27,22,0.22)]'
                            : 'text-[#1f1b16] hover:bg-slate-100/90'
                        }`}
                      >
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold truncate text-[13.5px] leading-snug">
                            {rate.type || `Category ${idx + 1}`}
                          </span>
                          {formattedCatPrice && (
                            <span
                              className={`text-[11px] font-medium mt-0.5 ${
                                isSelected ? 'text-slate-300' : 'text-slate-500'
                              }`}
                            >
                              ₹{formattedCatPrice}
                              {rate.rateUnit === '/month' ? (isPg ? '/person/month' : '/month') : rate.rateUnit || '/night'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {subTab && typeof getCategoryRequestTotal === 'function' ? (
                            (() => {
                              const catReqCount = getCategoryRequestTotal(rate?.type);
                              return (
                                <span
                                  className={`min-w-[24px] h-[24px] px-2 rounded-full text-[11px] font-mono font-semibold inline-flex items-center justify-center leading-none ${
                                    isSelected
                                      ? 'bg-white/20 text-white'
                                      : catReqCount > 0
                                      ? 'bg-sky-50 text-sky-700 border border-sky-200/80'
                                      : 'bg-slate-100 text-slate-500 border border-slate-200/70'
                                  }`}
                                >
                                  {catReqCount > 0 ? catReqCount : `${catMatching.length} rm`}
                                </span>
                              );
                            })()
                          ) : (
                            <span
                              className={`h-[24px] px-2 rounded-full text-[11px] font-mono font-semibold inline-flex items-center justify-center leading-none ${
                                isSelected
                                  ? 'bg-white/20 text-white'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200/70'
                              }`}
                            >
                              {catMatching.length} rm
                            </span>
                          )}
                          {isSelected && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                    </div>
                  </div>
                </div>,
                document.body
              )}
          </div>
        </div>

        {/* Room Cards Row: Blue gradient track */}
        <div
          style={{
            background:
              'linear-gradient(180deg, #3ca0ea 0%, #2578d6 20%, #175bb8 45%, #0e4499 65%, #082d70 82%, #020f30 94%, #000000 100%)',
          }}
          className="p-3.5 sm:p-4 px-4 sm:px-6 w-full overflow-hidden flex flex-col items-center pb-4 sm:pb-5"
        >
          {matchingRooms.length > 0 ? (
            <>
              <div
                ref={compactScrollRef}
                onScroll={handleCompactScroll}
                className="flex items-center gap-3 sm:gap-3.5 overflow-x-auto overflow-y-hidden py-2 no-scrollbar overscroll-x-contain scroll-smooth touch-pan-x w-full"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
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

                  const capacity = Math.max(1, Math.min(10, Number(card.capacity) || Number(activeRate.capacity) || 1));
                  const occupiedCount = isMonthly
                    ? Math.min(capacity, getRoomOccupiedCountInMonth(card, currentMonthKey || new Date().toISOString().slice(0, 7), guests))
                    : 0;
                  const isCardOccupied = isMonthly
                    ? occupiedCount >= capacity
                    : isRoomOccupiedOnDate(card, todayISO, guests);
                  const isCardPartiallyOccupied = isMonthly && occupiedCount > 0 && occupiedCount < capacity;

                  const upcoming30Days = !isMonthly ? getUpcoming30Days() : [];
                  const roomBookedDays = !isMonthly
                    ? upcoming30Days.filter((d) => isRoomOccupiedOnDate(card, d.fullISO, guests)).length
                    : 0;
                  const roomPercentFull =
                    !isMonthly && upcoming30Days.length > 0
                      ? Math.round((roomBookedDays / upcoming30Days.length) * 100)
                      : 0;

                  const roomReqCount =
                    subTab && typeof getRoomRequestCount === 'function'
                      ? getRoomRequestCount(card.roomNumber, activeRate?.type)
                      : undefined;

                  return (
                    <HostRoomCardItem
                      key={cardId}
                      card={card}
                      cIdx={cIdx}
                      categoryIndex={currentCatIdx}
                      cardId={cardId}
                      isCardSelected={isCardSelected}
                      isCardOccupied={isCardOccupied}
                      isCardPartiallyOccupied={isCardPartiallyOccupied}
                      capacity={capacity}
                      occupiedCount={occupiedCount}
                      percentFull={roomPercentFull}
                      isMonthly={isMonthly}
                      compact={true}
                      allowDelete={false}
                      allowEdit={false}
                      subTab={subTab}
                      requestCount={roomReqCount}
                      showAvailability={effectiveShowAvailability}
                      onSelectCategoryIndex={(idx) => {
                        if (typeof onSelectCategoryIndex === 'function') {
                          onSelectCategoryIndex(idx);
                        }
                      }}
                      onSelectRoomCardId={(id, idx, cd) => {
                        if (typeof onSelectRoomCardId === 'function') {
                          onSelectRoomCardId(id, idx, cd);
                        }
                      }}
                    />
                  );
                })}
              </div>

              {/* Horizontal Scroll Indicator Bar (Normal size, matching Pic 2) */}
              {matchingRooms.length > 1 && (
                <div className="flex items-center justify-center pt-2.5 pb-0.5 select-none w-full">
                  <div
                    ref={compactTrackRef}
                    onClick={handleCompactTrackClick}
                    className="w-24 sm:w-28 h-2 sm:h-2.5 bg-white/20 hover:bg-white/30 rounded-full overflow-hidden cursor-pointer relative transition-colors"
                    title="Room cards scroll indicator"
                    role="progressbar"
                    aria-label="Room cards scroll progress"
                  >
                    <div
                      className="absolute top-0 bottom-0 rounded-full bg-white shadow-sm transition-all duration-100 ease-out"
                      style={{
                        width: `${compactThumbWidthPercent}%`,
                        left: `${compactScrollProgress * (100 - compactThumbWidthPercent)}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-6 text-center text-white/80">
              <p className="text-xs sm:text-sm font-medium">No room cards added for {activeRate.type || 'this category'} yet.</p>
            </div>
          )}
        </div>
      </div>
    );
  }
