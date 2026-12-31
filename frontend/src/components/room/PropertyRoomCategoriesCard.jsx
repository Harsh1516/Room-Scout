import { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { getSafeImgSrc } from '../../utils/imageUtils';
import { getGstInclusivePerNightDisplayPrice } from '../../utils/gstQuote';
import { bookingsAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { useRoomBookingData } from '../../hooks/useRoomBookingData';
import {
  isMonthlyRateUnit,
  isRoomMatchingCategory,
  getUpcoming12Months,
  getUpcoming30Days,
  getRoomBookedMonthsSet,
  getRoomBookedSlotsSet,
  calculateCategoryFreePercentage,
} from '../../utils/dateUtils';

/**
 * Component-level Pricing Card for Property Detail Page.
 * Displays room categories inside a single rounded glass-bordered list with horizontal dividers (`Circle | Category | Price | Eye icon`)
 * where the selected category has bright white text and a filled white start circle while unselected rows are dimmed with an empty glass circle,
 * followed by the Check room availability bottom CTA.
 */
function getCategoryPics(rateObj, stay) {
  if (!rateObj) return [];
  const list = [];

  // 1. Photos array on category
  if (Array.isArray(rateObj.photos)) {
    rateObj.photos.forEach((p, i) => {
      if (typeof p === 'string' && p.trim()) {
        list.push({ url: p.trim(), label: `Photo ${i + 1}` });
      } else if (p && typeof p === 'object' && p.url) {
        list.push({ url: p.url, label: p.label || `Photo ${i + 1}` });
      }
    });
  } else if (rateObj.photos && typeof rateObj.photos === 'object') {
    Object.entries(rateObj.photos).forEach(([k, u]) => {
      if (u && typeof u === 'string') {
        list.push({ url: u, label: k.charAt(0).toUpperCase() + k.slice(1) });
      }
    });
  }

  // 2. Images array on category
  if (Array.isArray(rateObj.images)) {
    rateObj.images.forEach((img) => {
      if (typeof img === 'string' && img.trim() && !list.some((item) => item.url === img.trim())) {
        list.push({ url: img.trim(), label: `Photo ${list.length + 1}` });
      }
    });
  }

  // 3. Fallback: check matching rooms in stay.rooms
  if (list.length === 0 && Array.isArray(stay?.rooms)) {
    const targetType = (rateObj.type || '').trim().toLowerCase();
    const matchingRoom = stay.rooms.find(
      (rm) => (rm.type || '').trim().toLowerCase() === targetType
    );
    if (matchingRoom && Array.isArray(matchingRoom.photos)) {
      matchingRoom.photos.forEach((p, i) => {
        if (typeof p === 'string' && p.trim()) list.push({ url: p.trim(), label: `Room Photo ${i + 1}` });
        else if (p && typeof p === 'object' && p.url) list.push({ url: p.url, label: p.label || `Room Photo ${i + 1}` });
      });
    }
  }

  // 4. Fallback to stay overview images if category has no specific images
  if (list.length === 0 && Array.isArray(stay?.images) && stay.images.length > 0) {
    stay.images.forEach((img, i) => {
      if (typeof img === 'string' && img.trim()) {
        list.push({ url: img.trim(), label: `Overview Photo ${i + 1}` });
      }
    });
  }

  return list;
}

export function PropertyRoomCategoriesCard({
  stay,
  selectedRateIdx = 0,
  onSelectRateIdx,
  onNavigateToRooms,
}) {
  const [showPicsModal, setShowPicsModal] = useState(false);
  const [picsRateIdx, setPicsRateIdx] = useState(null);
  const [activeCategoryPicIdx, setActiveCategoryPicIdx] = useState(0);
  const [stayBookings, setStayBookings] = useState([]);

  const stayId = stay?._id || stay?.id || '';

  const refreshStayBookings = useCallback(async () => {
    if (!stayId) return;
    try {
      const data = await bookingsAPI.getBookingsByStay(stayId);
      const list = Array.isArray(data) ? data : (data?.bookings || data?.data || []);
      if (Array.isArray(list)) {
        setStayBookings(list);
      }
    } catch {
      /* ignore transient fetch errors */
    }
  }, [stayId]);

  useEffect(() => {
    refreshStayBookings();
    if (!stayId) return;
    const socket = getSocket();
    const handleSync = (payload) => {
      if (payload?.stayId && String(payload.stayId) !== String(stayId)) return;
      refreshStayBookings();
    };
    socket.on('stay:availability_changed', handleSync);
    socket.on('stay:updated', handleSync);
    socket.on('booking:new', handleSync);
    socket.on('booking:updated', handleSync);
    socket.on('booking:status_changed', handleSync);
    socket.on('booking:confirmed', handleSync);
    socket.on('payment:verified', handleSync);
    socket.on('payment:rejected', handleSync);
    return () => {
      socket.off('stay:availability_changed', handleSync);
      socket.off('stay:updated', handleSync);
      socket.off('booking:new', handleSync);
      socket.off('booking:updated', handleSync);
      socket.off('booking:status_changed', handleSync);
      socket.off('booking:confirmed', handleSync);
      socket.off('payment:verified', handleSync);
      socket.off('payment:rejected', handleSync);
    };
  }, [stayId, refreshStayBookings]);

  const hasRoomRates = Array.isArray(stay?.roomRates) && stay.roomRates.length > 0;

  const displayRates = useMemo(() => {
    if (Array.isArray(stay?.roomRates) && stay.roomRates.length > 0) {
      return stay.roomRates;
    }
    return [
      {
        type: stay?.category || 'Standard Room',
        price: stay?.price || 3500,
        rateUnit: stay?.rateUnit || '/month',
      },
    ];
  }, [stay]);

  const roomGrid = useMemo(() => {
    if (!stay || !Array.isArray(stay.rooms)) return [];
    const ratesList = Array.isArray(stay.roomRates) ? stay.roomRates : [];
    return stay.rooms.map((rm, idx) => {
      const rmType = String(rm.type || '').trim().toLowerCase();
      const matchedRate = ratesList.find(
        (rr) =>
          (rm.rateId && rr._id && String(rr._id) === String(rm.rateId)) ||
          (rmType && rr.type && String(rr.type).trim().toLowerCase() === rmType)
      );
      return {
        _id: rm._id || rm.id || `room_${idx + 1}`,
        id: rm.id || rm._id || `room_${idx + 1}`,
        roomNumber: rm.roomNumber || `Room ${101 + idx}`,
        type: rm.type || matchedRate?.type || 'Standard Room',
        rateId: rm.rateId || matchedRate?._id || '',
        categoryIndex: rm.categoryIndex,
        rateUnit: rm.rateUnit || matchedRate?.rateUnit || stay.rateUnit || '/month',
        capacity: Math.max(1, Math.min(10, Number(rm.capacity || matchedRate?.capacity) || 1)),
      };
    });
  }, [stay]);

  const {
    allRoomsBookedSlots,
    allRoomsBookedMonths,
    allRoomsBookedMonthCounts,
  } = useRoomBookingData({
    id: stayId,
    stay,
    bookings: [],
    stayBookings,
    roomGrid,
  });

  const categoryAvailMap = useMemo(() => {
    const map = {};
    const todayISO = new Date().toISOString().split('T')[0];
    const upcomingMonths = getUpcoming12Months();
    const upcomingWeek = getUpcoming30Days();
    const currentMonthKey = upcomingMonths[0]?.monthKey;

    displayRates.forEach((rate, idx) => {
      const matchingRooms = roomGrid.filter((r) =>
        isRoomMatchingCategory(r, rate, idx, displayRates)
      );
      const totalCount = matchingRooms.length;
      const isCatMonthly = isMonthlyRateUnit(rate?.rateUnit || stay?.rateUnit);

      if (!isCatMonthly) {
        const { percentFree } = calculateCategoryFreePercentage({
          rooms: matchingRooms,
          rate,
          allRoomsBookedSlots,
          allRoomsBookedMonths,
          upcomingWeek,
          upcomingMonths,
        });
        const percentFull = Math.max(0, Math.min(100, 100 - percentFree));
        map[idx] = { isMonthly: false, percentFull, totalCount };
        return;
      }

      const availableCount = matchingRooms.filter((rm) => {
        const rmCap = Math.max(1, Number(rm.capacity) || rate?.capacity || 1);
        const occupiedThisMonth = Number(
          (currentMonthKey && allRoomsBookedMonthCounts && (
            allRoomsBookedMonthCounts[rm._id]?.[currentMonthKey] ??
            allRoomsBookedMonthCounts[rm.id]?.[currentMonthKey] ??
            allRoomsBookedMonthCounts[String(rm.roomNumber)?.trim()]?.[currentMonthKey]
          )) || 0
        );
        if (occupiedThisMonth > 0) {
          return occupiedThisMonth < rmCap;
        }
        const bookedMonthsSet = getRoomBookedMonthsSet(rm, allRoomsBookedMonths);
        return !(bookedMonthsSet && currentMonthKey && bookedMonthsSet.has(currentMonthKey));
      }).length;

      map[idx] = { isMonthly: true, availableCount, totalCount };
    });

    return map;
  }, [displayRates, roomGrid, stay?.rateUnit, allRoomsBookedMonthCounts, allRoomsBookedMonths, allRoomsBookedSlots]);

  const activeIndex =
    selectedRateIdx >= 0 && selectedRateIdx < displayRates.length ? selectedRateIdx : 0;
  const activeRateObj = displayRates[activeIndex] || displayRates[0] || null;

  const modalRateObj =
    picsRateIdx !== null && displayRates[picsRateIdx]
      ? displayRates[picsRateIdx]
      : activeRateObj;

  const displayRateName = modalRateObj
    ? (modalRateObj.type || 'Standard Rate')
    : 'Host Listed Rate';

  // Extract photos for the category whose View Pic was opened
  const categoryPics = useMemo(
    () => getCategoryPics(modalRateObj, stay),
    [modalRateObj, stay]
  );

  const handleOpenPics = (idx) => {
    setPicsRateIdx(idx);
    setActiveCategoryPicIdx(0);
    setShowPicsModal(true);
  };

  const handleClosePics = () => {
    setShowPicsModal(false);
    setPicsRateIdx(null);
  };

  // Keyboard navigation for photo viewer (Escape, ArrowLeft, ArrowRight)
  useEffect(() => {
    if (!showPicsModal) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleClosePics();
      } else if (e.key === 'ArrowLeft') {
        setActiveCategoryPicIdx((prev) => (prev === 0 ? Math.max(0, categoryPics.length - 1) : prev - 1));
      } else if (e.key === 'ArrowRight') {
        setActiveCategoryPicIdx((prev) => (prev >= categoryPics.length - 1 ? 0 : prev + 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showPicsModal, categoryPics.length]);

  const handleRadioKeyDown = (e, idx) => {
    if (displayRates.length <= 1) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      onSelectRateIdx?.((idx + 1) % displayRates.length);
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      onSelectRateIdx?.((idx - 1 + displayRates.length) % displayRates.length);
    }
  };

  return (
    <>
      <div
        className="relative overflow-hidden rounded-3xl p-5 sm:p-7 space-y-4 sm:space-y-5 shadow-[0_20px_44px_-10px_rgba(0,0,0,0.42),0_8px_18px_-6px_rgba(0,0,0,0.22)]"
        style={{
          background: 'linear-gradient(135deg, #050505 0%, #141416 48%, #3f3f46 78%, #d4d4d8 92%, #fafafa 100%)',
        }}
      >
        {/* Soft noise overlay for depth */}
        <div
          className="absolute inset-0 opacity-[0.04] pointer-events-none"
          style={{
            backgroundImage:
              'url("data:image/svg+xml,%3Csvg viewBox=\'0 0 200 200\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'0.9\' numOctaves=\'4\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\'/%3E%3C/svg%3E")',
          }}
        />

        {/* 1. Category selector list: single rounded glass border wrapping all categories */}
        <div className="relative space-y-3.5 sm:space-y-4">
          <h3 className="text-[22px] sm:text-[24px] font-bold tracking-tight text-white leading-none text-center drop-shadow-sm">
            {displayRates.length > 1 ? 'Select Room Type' : 'Room Type'}
          </h3>

          <ul
            role="radiogroup"
            aria-label="Room categories"
            className="rounded-3xl border-2 border-white/30 bg-white/10 backdrop-blur-md divide-y divide-white/15 overflow-hidden shadow-inner list-none m-0 p-0"
          >
            {displayRates.map((rate, idx) => {
              const isSelected = activeIndex === idx;
              const rateLabel = rate.type || `Type ${idx + 1}`;
              const rateUnit = rate.rateUnit || stay?.rateUnit || '/month';
              const isPerNight =
                String(rateUnit).toLowerCase().includes('night') ||
                String(rateUnit).toLowerCase().includes('day');
              const basePriceNum =
                typeof rate.price === 'number'
                  ? rate.price
                  : parseFloat(String(rate.price || 0).replace(/[^0-9.]/g, '')) || 0;
              const displayPriceNum = getGstInclusivePerNightDisplayPrice(stay, basePriceNum, isPerNight);
              const formattedPrice = `₹${Number(displayPriceNum || 0).toLocaleString('en-IN')}`;
              const stayTypeNorm = String(stay?.type || stay?.propertyType || '').trim().toLowerCase();
              const hasFoodIncluded = Boolean(stay?.foodIncluded) && !['hotel', 'homestay'].includes(stayTypeNorm);

              return (
                <li
                  key={`${rateLabel}-${idx}`}
                  className={`relative pl-4 pr-2.5 py-3.5 sm:pl-5 sm:pr-3 sm:py-4 flex items-center justify-between gap-2 sm:gap-3 transition-all duration-150 has-[button[role='radio']:focus-visible]:outline-2 has-[button[role='radio']:focus-visible]:outline-offset-[-2px] has-[button[role='radio']:focus-visible]:outline-white ${
                    isSelected ? 'bg-white/[0.18]' : 'bg-transparent hover:bg-white/10'
                  }`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onSelectRateIdx?.(idx)}
                    onKeyDown={(e) => handleRadioKeyDown(e, idx)}
                    className={`min-w-0 flex-1 flex items-center gap-2.5 sm:gap-3 text-left cursor-pointer select-none focus-visible:outline-none after:content-[''] after:absolute after:inset-0 transition-colors duration-150 ${
                      isSelected ? 'text-white' : 'text-white/50'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`w-4.5 h-4.5 sm:w-5 sm:h-5 rounded-full shrink-0 transition-all duration-150 ${
                        isSelected
                          ? 'bg-white border-2 border-white shadow-[0_0_10px_rgba(255,255,255,0.45)]'
                          : 'bg-white/10 border-2 border-white/35'
                      }`}
                    />

                    <div className="min-w-0 flex-1 flex flex-col items-start gap-1.5">
                      <span className="font-bold text-[15px] sm:text-[16px] tracking-tight truncate w-full">
                        {rateLabel}
                      </span>

                      <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
                        <span className="inline-flex items-baseline gap-0.5 whitespace-nowrap shrink-0">
                          <span className="font-extrabold text-[14px] sm:text-[15.5px] tracking-tight">
                            {formattedPrice}
                          </span>
                          <span
                            className={`text-[11px] sm:text-xs font-semibold transition-colors duration-150 ${
                              isSelected ? 'text-white/85' : 'text-white/40'
                            }`}
                          >
                            {rateUnit}
                          </span>
                          {hasFoodIncluded && (
                            <span
                              className={`ml-1 text-[11px] sm:text-xs font-bold transition-colors duration-150 ${
                                isSelected ? 'text-emerald-300' : 'text-emerald-300/55'
                              }`}
                            >
                              + Food
                            </span>
                          )}
                        </span>

                        {(() => {
                          const stats = categoryAvailMap[idx];
                          if (!stats || stats.totalCount <= 0) return null;
                          if (!stats.isMonthly) {
                            const pct = stats.percentFull ?? 0;
                            const isHigh = pct >= 80;
                            const isMid = pct > 0 && pct < 80;
                            return (
                              <>
                                <span
                                  aria-hidden="true"
                                  className={`w-px h-3.5 shrink-0 transition-colors duration-150 ${
                                    isSelected ? 'bg-white/30' : 'bg-white/15'
                                  }`}
                                />
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] sm:text-[11px] font-bold tracking-tight whitespace-nowrap border ${
                                    isHigh
                                      ? 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                                      : isMid
                                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                                      : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                                  }`}
                                >
                                  {pct}% Full
                                </span>
                              </>
                            );
                          }
                          const isFull = stats.availableCount === 0;
                          return (
                            <>
                              <span
                                aria-hidden="true"
                                className={`w-px h-3.5 shrink-0 transition-colors duration-150 ${
                                  isSelected ? 'bg-white/30' : 'bg-white/15'
                                }`}
                              />
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] sm:text-[11px] font-bold tracking-tight whitespace-nowrap border ${
                                  isFull
                                    ? 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                                    : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                                }`}
                              >
                                {isFull ? 'Full' : `${stats.availableCount} Available`}
                              </span>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenPics(idx)}
                    className={`relative z-10 shrink-0 h-11 sm:h-12 px-4 sm:px-5 rounded-full inline-flex items-center justify-center gap-2 transition-all duration-150 cursor-pointer active:scale-95 select-none shadow-sm ${
                      isSelected
                        ? 'bg-black/75 hover:bg-black text-white'
                        : 'bg-black/45 hover:bg-black/75 text-white/55 hover:text-white'
                    }`}
                    title={`View photos for ${rateLabel}`}
                    aria-label={`View photos for ${rateLabel}`}
                  >
                    <svg
                      aria-hidden="true"
                      className="w-5 h-5 sm:w-[22px] sm:h-[22px]"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                    <span className="text-[13px] sm:text-sm font-bold tracking-tight">Pic</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="pt-1.5 sm:pt-2">
          <button
            type="button"
            onClick={() => onNavigateToRooms?.(hasRoomRates ? activeRateObj?.type : undefined)}
            className="relative isolate overflow-hidden w-full flex items-center justify-between gap-3 bg-gradient-to-r from-[#0ea5e9] to-[#0284c7] hover:from-[#38bdf8] hover:to-[#0ea5e9] active:from-[#0284c7] active:to-[#0369a1] rounded-full pl-5 pr-1.5 py-1.5 sm:pl-6 sm:pr-2 sm:py-2 shadow-[0_8px_22px_rgba(14,165,233,0.38)] border-2 border-sky-300/85 hover:border-sky-200 cursor-pointer active:scale-[0.98] transition-all duration-200 group select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-200"
          >
            {/* Left-to-right flash sweep */}
            <span aria-hidden="true" className="button-flash-sweep pointer-events-none mix-blend-soft-light motion-reduce:animate-none" />

            {/* Left: label text */}
            <span className="relative z-10 text-[16px] sm:text-lg font-bold text-white select-none text-left leading-tight drop-shadow-2xs">
              Check room availability
            </span>

            {/* Right: crisp white circle icon button */}
            <span className="relative z-10 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white group-hover:bg-sky-50 transition-colors duration-200 flex items-center justify-center shadow-lg shrink-0">
              <svg
                aria-hidden="true"
                className="w-4.5 h-4.5 sm:w-5 sm:h-5 text-[#0284c7] group-hover:translate-x-1 transition-transform duration-200"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </span>
          </button>
        </div>
      </div>

            {/* ── ROOM PICS PHOTO VIEWER / DRAWER (Matching Upper "View Full" Lightbox Style) ── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showPicsModal && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-[99999] bg-[#121418] flex flex-col justify-between p-3 sm:p-6 select-none overflow-hidden cursor-pointer"
                onClick={handleClosePics}
              >
                {/* Top Bar with category badge, counter & close button */}
                <div className="w-full max-w-7xl mx-auto flex items-center justify-between px-2 pt-1 z-30">
                  <div className="flex items-center gap-2">
                    <span className="px-4 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-white font-bold text-xs sm:text-sm tracking-wide shadow-md">
                      {displayRateName}
                    </span>
                    {categoryPics.length > 0 && (
                      <span className="px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-white/90 font-semibold text-xs sm:text-sm tracking-wide shadow-md">
                        {activeCategoryPicIdx + 1} / {categoryPics.length}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleClosePics();
                    }}
                    className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white flex items-center justify-center border border-white/20 transition-all cursor-pointer shadow-md select-none"
                    aria-label="Close photo viewer"
                  >
                    <svg className="w-6 h-6 text-white stroke-[2.2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                      <line x1="18" y1="6" x2="6" y2="18" strokeLinecap="round" strokeLinejoin="round" />
                      <line x1="6" y1="6" x2="18" y2="18" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>

                {/* Main Stage Image */}
                <div className="flex-1 flex items-center justify-center p-2 sm:p-4 min-h-0 z-20">
                  <AnimatePresence mode="wait">
                    {categoryPics.length > 0 ? (
                      <motion.img
                        key={`${activeCategoryPicIdx}-${categoryPics[activeCategoryPicIdx]?.url}`}
                        src={getSafeImgSrc(categoryPics[activeCategoryPicIdx]?.url)}
                        alt={categoryPics[activeCategoryPicIdx]?.label || `${displayRateName} Photo ${activeCategoryPicIdx + 1}`}
                        initial={{ opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.96 }}
                        transition={{ duration: 0.15, ease: 'easeOut' }}
                        className="max-h-[62vh] sm:max-h-[68vh] max-w-[92vw] object-contain rounded-2xl sm:rounded-3xl shadow-2xl border border-white/15 cursor-default bg-black/40"
                      />
                    ) : (
                      <div className="text-white/80 text-sm font-semibold text-center py-10">
                        No photos available for {displayRateName}
                      </div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Bottom Thumbnail Strip */}
                {categoryPics.length > 1 && (
                  <div
                    className="w-full max-w-5xl mx-auto overflow-x-auto no-scrollbar py-3 sm:py-4 px-3 select-none z-30 flex justify-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-center gap-2.5 sm:gap-3.5 min-w-max mx-auto snap-x">
                      {categoryPics.map((pic, idx) => {
                        const imgUrl = getSafeImgSrc(pic.url);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveCategoryPicIdx(idx);
                            }}
                            className={`relative w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-2xl overflow-hidden shrink-0 border-2 transition-all duration-200 cursor-pointer snap-start ${
                              idx === activeCategoryPicIdx
                                ? 'border-2 border-white scale-105 shadow-2xl ring-2 ring-white/60'
                                : 'border border-white/20 opacity-60 hover:opacity-100 hover:border-white/50 hover:scale-100 shadow-md'
                            }`}
                          >
                            <img
                              decoding="async"
                              loading="lazy"
                              src={imgUrl}
                              alt={pic.label || `${displayRateName} Thumbnail ${idx + 1}`}
                              className="w-full h-full object-cover rounded-2xl"
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}

export default PropertyRoomCategoriesCard;
