import { useStayShowcase } from '../../hooks/useStayShowcase';
import { useWishlist } from '../../context/WishlistContext';
import { WishlistHeartButton } from './WishlistHeartButton';

/**
 * StayCinematicShowcase Component:
 * Exact reproduction of OLAMOVIES layout:
 * 1. Dark Photo Hero Section:
 *    - Full-bleed photo with top blur & bottom dark gradient
 *    - Top-left 3x Index badge (5 / 10 ||)
 *    - Left & Right arrows (< and >)
 *    - Title: BACHELORS / PG 2026 (Huge bold font)
 *    - Subtitle: Hotel Living (2x size italic font)
 *    - Line 1: [ Hotel ] [ NEW ] (Inside dark section)
 *    - Line 2: [ Chocolate • Peanut • Veg Roll ] (Inside dark section)
 *    - Dark section curves at bottom with rounded-b-[32px] sm:rounded-b-[40px]
 * 2. White Page Section:
 *    - Left Poster Box: Positioned with -mt so upper 50% covers bottom left of photo,
 *      and lower 50% sits on the white page background (midpoint is the photo bottom border!)
 *    - Right of Poster (in white section):
 *      - Line 3: STAYS › BHIMTAL, UTTARAKHAND (slate text on white)
 *      - Line 4: [ ₹2,000 /month ] • Physically Audited (on white)
 *      - Line 5: 🚩 Add (on white)
 *    - Full-width Red CTA Button (Explore Stay + Price)
 *    - Secondary Controls Row 1 & Row 2
 *    - Other Room Configurations breakdown
 */
export function StayCinematicShowcase({
  stays = [],
  onStayClick,
  onHover,
  onLeave,
  className = '',
  activeIndex: controlledIndex,
  onActiveIndexChange,
}) {
  const {
    internalIndex,
    setInternalIndex,
    activeIndex,
    prevStaysRef,
    canGoNext,
    canGoPrev,
    goToIndex,
    handleNext,
    handlePrev,
    touchStartXRef,
    touchStartYRef,
    handleTouchStart,
    handleTouchEnd,
    coverLoaded,
    setCoverLoaded,
    posterLoaded,
    setPosterLoaded,
    currentStay,
    pricing,
    otherPrices,
    totalRoomsCount,
    stayBookingsMap,
    setStayBookingsMap,
    upcomingMonths,
    upcomingWeek,
    bookedSchedule,
    getRoomTypeAvailability,
    overallStayOccupancy,
    genderLabel,
    hostDisplayName,
    rawJoinDate,
    formattedJoinedDate,
    formattedResponseTime,
    roomConfigurations,
    stayImages,
    coverImage,
    posterImage,
    isNewStay,
    computedRating,
  } = useStayShowcase({
    stays,
    controlledIndex,
    onActiveIndexChange,
  });

  const { isInWishlist, toggleWishlist } = useWishlist();

  if (!stays || stays.length === 0 || !currentStay) return null;

  const isSaved = isInWishlist(currentStay._id);

  const city = currentStay.city || currentStay.location || 'Bhimtal';
  const state = currentStay.state || 'Uttarakhand';

  // Title 2-line breakdown matching reference
  const fullTitle = currentStay.title || currentStay.propertyName || 'Verified Stay';
  const titleWords = fullTitle.split(' ');
  const titleLine1 = titleWords.length > 1 ? titleWords.slice(0, Math.ceil(titleWords.length / 2)).join(' ') : titleWords[0];
  const titleLine2 = titleWords.length > 1 ? titleWords.slice(Math.ceil(titleWords.length / 2)).join(' ') : '';

  return (
    <div
      className={`relative w-full flex flex-col items-center select-none ${className}`}
      onMouseEnter={() => onHover && onHover(currentStay._id)}
      onMouseLeave={() => onLeave && onLeave()}
    >
      {/* ── Sticky Stay Hero + Poster + CTA (stays pinned while Room Configurations slides over) ── */}
      <div className="sticky [@media(max-height:540px)]:relative [@media(max-height:540px)]:!top-auto top-[65px] sm:top-[77px] z-10 w-full flex flex-col items-center">
        {/* ══════════════════════════════════════════════════════════════
            1. DARK PHOTO HERO SECTION:
            - Original photo at top: 100% transparent and clear
            - Bottom blur portion: Starts right from bottom border of original photo
            - Stay name shown right from the start of the bottom blur area
           ══════════════════════════════════════════════════════════════ */}
        <div className="relative w-full max-w-full sm:max-w-xl md:max-w-2xl mx-auto bg-[#1c1d27] text-white rounded-t-none rounded-b-[36px] sm:rounded-b-[44px] overflow-hidden shadow-2xl">
        
        {/* 1. ORIGINAL PHOTO CONTAINER (Natural aspect, flat top edge, no zoom or flash) */}
        <div className="relative w-full rounded-t-none overflow-hidden group select-none" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
          <img
            src={coverImage}
            alt={fullTitle}
            decoding="async"
            className="w-full h-auto max-h-[450px] object-cover object-top block select-none"
            draggable={false}
          />

          {/* Smooth dark gradient at bottom of photo for title legibility */}
          <div className="absolute inset-x-0 bottom-0 h-32 sm:h-40 bg-gradient-to-t from-[#1c1d27] via-[#1c1d27]/75 to-transparent pointer-events-none z-10" />

          {/* Top-Left Stay Index Counter (matching < > button color & size) */}
          <div
            className="absolute top-[18px] left-4 sm:top-5 sm:left-5 z-20 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#181926]/95 backdrop-blur-md text-white border-2 border-white/40 shadow-[0_12px_36px_rgba(0,0,0,0.7)] flex items-center justify-center font-black text-base sm:text-lg tracking-wider select-none pointer-events-none"
            aria-label={`Stay ${activeIndex + 1} of ${stays.length}`}
          >
            {activeIndex + 1}/{stays.length}
          </div>

          {/* Top-Right Wishlist Toggle Button (matching > button size & style) */}
          <WishlistHeartButton
            isSaved={isSaved}
            onToggle={() => toggleWishlist(currentStay)}
            className="absolute top-[18px] right-3 sm:top-5 sm:right-5 z-20 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#181926]/95 hover:bg-[#181926] border-2 border-white/40 shadow-[0_12px_36px_rgba(0,0,0,0.7)]"
            iconClassName="w-8 h-8 sm:w-9 sm:h-9"
          />

          {/* Stay Title: completely inside the original photo area */}
          <div className="absolute bottom-3 sm:bottom-4 left-4 sm:left-6 right-4 sm:right-6 z-20 pointer-events-none text-left">
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-black text-white tracking-tight leading-[1.02] drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)]">
              <div>{titleLine1}</div>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <span>{titleLine2 || titleLine1}</span>
                <span className="text-slate-400 font-extrabold text-2xl sm:text-3xl md:text-4xl tracking-normal">
                  ({totalRoomsCount} {totalRoomsCount === 1 ? 'Room' : 'Rooms'} - {overallStayOccupancy})
                </span>
              </div>
            </h1>
          </div>

          {/* Navigation Arrows inside Photo */}
          <button
            type="button"
            onClick={handlePrev}
            disabled={!canGoPrev}
            className={`absolute left-3 sm:left-5 bottom-[72px] sm:bottom-[96px] z-20 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#181926]/95 hover:bg-[#181926] backdrop-blur-md text-white border-2 border-white/40 shadow-[0_12px_36px_rgba(0,0,0,0.7)] flex items-center justify-center transition-all ${
              !canGoPrev ? 'opacity-25 cursor-not-allowed' : 'cursor-pointer active:scale-90 hover:scale-105'
            }`}
            title={canGoPrev ? 'Previous Stay (←)' : 'First stay'}
            aria-label="Previous Stay"
          >
            <svg className="w-8 h-8 sm:w-10 sm:h-10 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          <button
            type="button"
            onClick={handleNext}
            disabled={!canGoNext}
            className={`absolute right-3 sm:right-5 bottom-[72px] sm:bottom-[96px] z-20 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#181926]/95 hover:bg-[#181926] backdrop-blur-md text-white border-2 border-white/40 shadow-[0_12px_36px_rgba(0,0,0,0.7)] flex items-center justify-center transition-all ${
              !canGoNext ? 'opacity-25 cursor-not-allowed' : 'cursor-pointer active:scale-90 hover:scale-105'
            }`}
            title={canGoNext ? 'Next Stay (→)' : 'Last stay'}
            aria-label="Next Stay"
          >
            <svg className="w-8 h-8 sm:w-10 sm:h-10 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>

        {/* 2. THE BOTTOM BLUR / DARK PORTION:
            - Starts right from the bottom border of original photo
            - Contains Hotel Living subtitle at top with comfortable breathing space
        */}
        <div className="relative w-full bg-[#1c1d27] px-4 sm:px-6 pt-0 pb-5 sm:pb-6 flex flex-col justify-between gap-1 z-20">
          
          {/* Subtitle: Hotel Living on left */}
          <div className="flex items-center justify-between gap-2 text-left -mt-2.5 sm:-mt-3 mb-1.5 sm:mb-2">
            <p className="italic text-lg sm:text-xl md:text-2xl font-semibold text-slate-200 tracking-wide drop-shadow-lg truncate">
              {currentStay.tagline || (currentStay.type ? `${currentStay.type} Living` : 'Hotel Living')}
            </p>
          </div>

          {/* Row with Left Spacer (for poster top half) and Right Line 1 & Line 2 (anchored to bottom border) */}
          <div className="relative mt-auto pt-4 sm:pt-5 pb-0 flex items-start gap-4 sm:gap-6">
            {/* Spacer for left poster top half */}
            <div className="w-48 sm:w-60 md:w-68 shrink-0 pointer-events-none" />

            {/* Right: Minimum Stay Price (no background), Location & Gender */}
            <div className="flex-1 min-w-0 flex flex-col gap-2.5 pt-4 sm:pt-5">
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-slate-300 font-bold text-lg sm:text-xl md:text-2xl">
                  Min :
                </span>
                <span className="text-emerald-400 font-black text-4xl sm:text-5xl md:text-6xl tracking-tight leading-none">
                  ₹{pricing.primaryPrice}
                </span>
                <span className="text-slate-300 font-semibold text-lg sm:text-xl md:text-2xl">
                  {pricing.primaryUnit}
                </span>
              </div>

              <div className="flex items-center gap-2 text-base sm:text-xl md:text-2xl font-bold tracking-normal text-slate-200 min-w-0">
                <svg className="w-4.5 h-4.5 sm:w-5.5 sm:h-5.5 text-sky-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
                <span className="truncate">{city.toUpperCase()}, {state.toUpperCase()}</span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-2 text-slate-100 font-bold text-base sm:text-lg md:text-xl tracking-tight select-none">
                  {genderLabel === 'Male only' ? (
                    <svg className="w-4.5 h-4.5 sm:w-5.5 sm:h-5.5 text-sky-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="10" cy="14" r="5" />
                      <line x1="19" y1="5" x2="13.6" y2="10.4" />
                      <polyline points="15 5 19 5 19 9" />
                    </svg>
                  ) : genderLabel === 'Female only' ? (
                    <svg className="w-4.5 h-4.5 sm:w-5.5 sm:h-5.5 text-pink-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="9" r="5" />
                      <line x1="12" y1="14" x2="12" y2="21" />
                      <line x1="9" y1="18" x2="15" y2="18" />
                    </svg>
                  ) : genderLabel === 'Family' ? (
                    <svg className="w-4.5 h-4.5 sm:w-5.5 sm:h-5.5 text-amber-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                      <polyline points="9 22 9 12 15 12 15 22" />
                    </svg>
                  ) : (
                    <svg className="w-4.5 h-4.5 sm:w-5.5 sm:h-5.5 text-emerald-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                  )}
                  <span>{genderLabel}</span>
                </span>
              </div>
            </div>
          </div>

        </div>

      </div>

      {/* ══════════════════════════════════════════════════════════════
          THE VERTICAL POSTER BOX:
          - Anchored exactly at the dark/white boundary line
          - Top sits safely BELOW Hotel Living
          - Bottom sits safely ABOVE Explore Stay button with generous gap
          - Vertical midpoint is the photo bottom border
         ══════════════════════════════════════════════════════════════ */}
      <div className="relative w-full max-w-full sm:max-w-xl md:max-w-2xl mx-auto px-4 sm:px-6 pointer-events-none z-30">
        <div className="absolute left-4 sm:left-6 top-0 -translate-y-1/2 pointer-events-auto">
          <div className="relative w-48 sm:w-60 md:w-68 h-72 sm:h-84 md:h-96 rounded-3xl overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.45)] border border-blue-950 bg-transparent">
            <img
              src={posterImage}
              alt="Poster"
              decoding="async"
              className="w-full h-full object-cover select-none"
              draggable={false}
            />
            {/* Top-Left Circular Yellow Rating Tag */}
            <div className="absolute top-3 left-3 sm:top-3.5 sm:left-3.5 z-20 pointer-events-none">
              <div className="w-11 h-11 sm:w-13 sm:h-13 rounded-full bg-amber-400 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center shadow-2xl border-2 border-white/90 select-none">
                {isNewStay ? (
                  <span className="text-xs sm:text-sm font-bold tracking-tight">NEW</span>
                ) : (
                  <div className="flex items-center gap-0.5 leading-none">
                    <span className="text-xs sm:text-sm">★</span>
                    <span className="text-xs sm:text-sm font-black">{computedRating}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════
          2. WHITE PAGE SECTION (OUTSIDE PHOTO BOTTOM):
          - Line 3: STAYS › BHIMTAL, UTTARAKHAND
          - Line 4: [ ₹2,000 /month ] • Physically Audited
          - All 4 lines spaced with perfectly equal gap (10px)
          - Add sign removed completely
          - Clear gap above Explore Stay button
         ══════════════════════════════════════════════════════════════ */}
      <div className="w-full max-w-full sm:max-w-xl md:max-w-2xl mx-auto px-4 sm:px-6 pt-0 pb-8 flex flex-col gap-3.5 bg-transparent">
        
        {/* Lower Half of Split Row (On White Page Background)
            - pt-5 sm:pt-6 provides EXACT same gap from the border as Joined Date (pb-5 sm:pb-6)
            - items-start ensures location starts immediately with exact symmetric gap
        */}
        <div className="relative flex items-start gap-4 sm:gap-6 pt-5 sm:pt-6 pb-10 sm:pb-12 z-20">
          {/* Spacer for left poster bottom half */}
          <div className="w-48 sm:w-60 md:w-68 shrink-0 pointer-events-none" />

          {/* Right: Host Name, Joined Date & Avg Response Pills (simple natural pills) */}
          <div className="flex-1 min-w-0 flex flex-col gap-2.5">
            {(() => {
              const naturalPillBase =
                'inline-flex items-center gap-2 px-4 py-1.5 sm:px-5 sm:py-2 rounded-full border font-bold text-base sm:text-lg md:text-xl truncate max-w-full shadow-2xs';

              return (
                <>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`${naturalPillBase} bg-[#E0F2FE] border-[#7DD3FC] text-slate-900`}>
                      <svg
                        aria-hidden="true"
                        className="w-4 h-4 shrink-0 text-sky-700"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                      </svg>
                      <span className="truncate">{hostDisplayName}</span>
                    </span>
                    <span className={`${naturalPillBase} bg-[#EDE9FE] border-[#C4B5FD] text-slate-900`}>
                      <svg
                        aria-hidden="true"
                        className="w-4 h-4 shrink-0 text-violet-700"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <rect width="18" height="18" x="3" y="4" rx="2" ry="2" />
                        <line x1="16" y1="2" x2="16" y2="6" />
                        <line x1="8" y1="2" x2="8" y2="6" />
                        <line x1="3" y1="10" x2="21" y2="10" />
                      </svg>
                      <span className="truncate">{formattedJoinedDate}</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`${naturalPillBase} bg-amber-100 border-amber-300 text-slate-900`}>
                      <svg
                        aria-hidden="true"
                        className="w-4 h-4 shrink-0 text-amber-700"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <circle cx="12" cy="12" r="10" />
                        <polyline points="12 6 12 12 16 14" />
                      </svg>
                      <span className="truncate">{formattedResponseTime.text}</span>
                    </span>
                  </div>
                </>
              );
            })()}
          </div>
        </div>

        {/* Clear Margin Container ensuring Open Detail button is completely below the poster box */}
        <div className="pt-4 sm:pt-6 flex flex-col gap-5 sm:gap-6">
          {/* ── Minimal Premium Black CTA Button (Full Rounded Border, Text Only) ── */}
          <button
            type="button"
            onClick={() => onStayClick && onStayClick(currentStay)}
            className="group relative overflow-hidden w-fit mx-auto py-3.5 sm:py-4 px-8 sm:px-10 rounded-full bg-black hover:bg-zinc-900 active:bg-zinc-800 text-white font-black text-base sm:text-xl md:text-2xl tracking-wide shadow-lg shadow-black/25 border-2 border-black flex items-center justify-center transition-all cursor-pointer active:scale-95 select-none mt-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
          >
            <span aria-hidden="true" className="button-flash-sweep button-flash-sweep-light" />
            <span className="relative z-10">Open Detail</span>
          </button>
        </div>
      </div>
      </div>

      {/* ── Full-Width White Room Configurations Sheet (Slides UP over sticky showcase) ── */}
      {roomConfigurations.length > 0 && (
        <div className="w-full relative z-20">
          <div
            aria-hidden="true"
            className="pointer-events-none relative w-full h-16 -mb-9 bg-gradient-to-t from-black/30 via-black/10 to-transparent z-0"
          />
          <section className="relative z-10 w-full bg-white rounded-t-[36px] sm:rounded-t-[48px] shadow-[0_-10px_28px_rgba(0,0,0,0.16)] px-4 sm:px-6 pt-6 sm:pt-7 pb-44 sm:pb-52">
            <div className="w-full max-w-full sm:max-w-xl md:max-w-2xl mx-auto flex flex-col gap-5">
              <div className="flex justify-center -mt-3 -mb-1" aria-hidden="true">
                <span className="w-11 h-1.5 rounded-full bg-slate-300/90" />
              </div>
              <h2 className="text-[24px] font-bold text-[#1f1b16] tracking-tight leading-none text-center">
                Room Configurations
              </h2>
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse border-spacing-0">
                <thead>
                  <tr className="border-b border-gray-200 text-[12px] sm:text-[13px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="pb-3 pr-4 font-bold">room type</th>
                    <th className="pb-3 pr-4 font-bold">price</th>
                    <th className="pb-3 font-bold text-right">availability</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {roomConfigurations.map((room, idx) => (
                    <tr key={idx} className="text-[15px] sm:text-[16px] font-semibold text-slate-800">
                      <td className="py-3.5 pr-4 text-slate-900">
                        <span className="text-[15px] sm:text-[16px] font-bold text-slate-900">{room.label || 'Standard Room'}</span>{' '}
                        <span className="text-slate-400 font-semibold text-[13px] sm:text-[14px]">({room.count || 1})</span>
                      </td>
                      <td className="py-3.5 pr-4 text-slate-700 whitespace-nowrap">
                        <span className="text-[15px] sm:text-[16px] font-extrabold text-slate-900">₹{room.price}</span>{' '}
                        <span className="text-slate-500 font-medium text-[13px] sm:text-[14px]">{room.unit}</span>
                      </td>
                      <td className="py-3.5 text-right whitespace-nowrap">
                        <span className="text-[15px] sm:text-[16px] font-black text-slate-800">
                          {room.percentFull}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default StayCinematicShowcase;

