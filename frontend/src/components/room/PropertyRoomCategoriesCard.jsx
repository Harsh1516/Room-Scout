import { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { getSafeImgSrc } from '../../utils/imageUtils';

/**
 * Component-level Pricing Card for Property Detail Page.
 * Displays room categories inside a single rounded glass-bordered list container (`Category | Price | Eye icon`)
 * where the selected category has a white background and unselected rows stay in the glass theme,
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
        className="relative overflow-hidden rounded-3xl p-5 sm:p-7 space-y-4 sm:space-y-5 shadow-2xl"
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
            className="rounded-3xl border-2 border-white/30 bg-white/10 backdrop-blur-md p-1.5 sm:p-2 space-y-1.5 shadow-inner list-none m-0"
          >
            {displayRates.map((rate, idx) => {
              const isSelected = activeIndex === idx;
              const rateLabel = rate.type || `Type ${idx + 1}`;
              const formattedPrice = String(rate.price).startsWith('₹')
                ? rate.price
                : `₹${Number(rate.price || 0).toLocaleString('en-IN')}`;
              const rateUnit = rate.rateUnit || stay?.rateUnit || '/month';

              return (
                <li
                  key={`${rateLabel}-${idx}`}
                  className={`relative rounded-2xl pl-3.5 pr-2 py-2 sm:pl-4 sm:pr-2.5 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3 transition-all duration-150 has-[button[role='radio']:focus-visible]:outline-2 has-[button[role='radio']:focus-visible]:outline-offset-2 has-[button[role='radio']:focus-visible]:outline-white ${
                    isSelected
                      ? 'bg-white text-zinc-900 shadow-md'
                      : 'bg-transparent hover:bg-white/10 text-white'
                  }`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onSelectRateIdx?.(idx)}
                    onKeyDown={(e) => handleRadioKeyDown(e, idx)}
                    className="min-w-0 flex-1 flex items-center gap-2.5 sm:gap-3 text-left cursor-pointer select-none focus-visible:outline-none after:content-[''] after:absolute after:inset-0 after:rounded-2xl"
                  >
                    <span className="font-bold text-[14px] sm:text-[15.5px] tracking-tight truncate">
                      {rateLabel}
                    </span>

                    <span
                      aria-hidden="true"
                      className={`w-px h-4 sm:h-5 shrink-0 ${
                        isSelected ? 'bg-zinc-300' : 'bg-white/30'
                      }`}
                    />

                    <span className="inline-flex items-baseline gap-0.5 whitespace-nowrap shrink-0">
                      <span className="font-extrabold text-[14px] sm:text-[16px] tracking-tight">
                        {formattedPrice}
                      </span>
                      <span
                        className={`text-[11px] sm:text-xs font-semibold ${
                          isSelected ? 'text-zinc-600' : 'text-white/80'
                        }`}
                      >
                        {rateUnit}
                      </span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenPics(idx)}
                    className={`relative z-10 shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-full inline-flex items-center justify-center transition-all duration-150 cursor-pointer active:scale-95 select-none ${
                      isSelected
                        ? 'bg-zinc-900 hover:bg-black text-white shadow-sm'
                        : 'bg-black/65 hover:bg-black text-white shadow-sm'
                    }`}
                    title={`View photos for ${rateLabel}`}
                    aria-label={`View photos for ${rateLabel}`}
                  >
                    <svg
                      aria-hidden="true"
                      className="w-4 h-4 sm:w-[18px] sm:h-[18px]"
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
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* 2. A little gap and compact Check room availability capsule matched to Location size */}
        <div className="pt-1 sm:pt-2 flex justify-center">
          <button
            type="button"
            onClick={() => onNavigateToRooms?.(hasRoomRates ? activeRateObj?.type : undefined)}
            className="relative overflow-hidden w-fit max-w-full inline-flex items-center justify-center gap-4 sm:gap-5 h-[40px] sm:h-[42px] md:h-[44px] min-h-[40px] pl-4.5 pr-[3px] sm:pl-5 sm:pr-[3px] rounded-full bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 bg-clip-padding border-2 border-white/55 hover:border-white/75 backdrop-blur-md shadow-lg shadow-black/25 cursor-pointer active:scale-95 transition-all duration-200 group select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {/* Left-to-right flash sweep */}
            <span aria-hidden="true" className="button-flash-sweep button-flash-sweep-light pointer-events-none" />

            {/* Left: label text matched to Location capsule */}
            <span className="relative z-10 min-w-0 truncate text-[15px] sm:text-base md:text-lg font-bold tracking-tight text-white whitespace-nowrap select-none">
              Check room availability
            </span>

            {/* Right: concentric white circle icon matching capsule roundness */}
            <span className="relative z-10 w-[30px] h-[30px] sm:w-8 sm:h-8 md:w-[34px] md:h-[34px] rounded-full bg-white group-hover:bg-emerald-50 transition-colors duration-200 flex items-center justify-center shadow-sm shrink-0">
              <svg
                aria-hidden="true"
                className="w-4 h-4 text-emerald-700 group-hover:translate-x-0.5 transition-transform duration-200"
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
