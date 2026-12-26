import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { motion, AnimatePresence, useAnimationControls } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { WhatControl } from './controls/WhatControl';
import { WhereControl } from './controls/WhereControl';
import { WhoControl } from './controls/WhoControl';

export function Console({
 selectedType,
 setSelectedType,
 selectedLocation,
 setSelectedLocation,
 selectedWho,
 setSelectedWho,
 showWhatPicker,
 setShowWhatPicker,
 showWherePicker,
 setShowWherePicker,
 showWhoPicker,
 setShowWhoPicker,
 isFilterActive,
 handleSearch,
 handleClearFilters,
 onOpenMapModal,
 isSearching,
  onSearchActiveChange,
  onExpandedChange,
}) {
 const navigate = useNavigate();
 const consoleRef = useRef(null);
 const [isExpanded, setIsExpanded] = useState(false);
  const [isDrawerMounted, setIsDrawerMounted] = useState(false);
  const [dropdownPortalEl, setDropdownPortalEl] = useState(null);
  const isExpandedRef = useRef(false);
  const hasAnimatedOpenRef = useRef(false);
  const shiftXRef = useRef(0);
  const drawerInnerRef = useRef(null);
  const searchBtnRef = useRef(null);
  const navElRef = useRef(null);
  const navControls = useAnimationControls();

  useLayoutEffect(() => {
    if (!isDrawerMounted || !isExpanded) return;
    const btnW = searchBtnRef.current?.offsetWidth || 126;
    const drawerW = drawerInnerRef.current?.offsetWidth || 194;
    const expandedW = drawerW + 10 + btnW + 10;

    if (!hasAnimatedOpenRef.current) {
      hasAnimatedOpenRef.current = true;
      navControls.start({
        width: expandedW,
        x: 0,
        transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] },
      });
    } else {
      navControls.set({ width: expandedW, x: 0 });
    }
  }, [isDrawerMounted, isExpanded, selectedType, selectedLocation, selectedWho, navControls]);

  const openSearch = () => {
    const btnW = searchBtnRef.current?.offsetWidth || 126;
    const collapsedW = btnW + 10;
    const currentLeft = navElRef.current?.getBoundingClientRect().left;
    const centeredLeft = (window.innerWidth - collapsedW) / 2;
    const exactShiftX =
      typeof currentLeft === 'number' ? Math.round(currentLeft - centeredLeft) : 0;

    shiftXRef.current = exactShiftX;
    hasAnimatedOpenRef.current = false;
    isExpandedRef.current = true;
    navControls.set({ width: collapsedW, x: exactShiftX });
    setIsExpanded(true);
    setIsDrawerMounted(true);
    onExpandedChange?.(true);
  };

  const closeSearch = () => {
    if (!isExpandedRef.current) return;
    isExpandedRef.current = false;
    hasAnimatedOpenRef.current = false;
    setIsExpanded(false);
    setShowWhatPicker?.(false);
    setShowWherePicker?.(false);
    setShowWhoPicker?.(false);

    const btnW = searchBtnRef.current?.offsetWidth || 126;
    const collapsedW = btnW + 10;
    navControls
      .start({
        width: collapsedW,
        x: shiftXRef.current,
        transition: { duration: 0.4, ease: [0.22, 1, 0.36, 1] },
      })
      .then(() => {
        if (!isExpandedRef.current) {
          setIsDrawerMounted(false);
          onExpandedChange?.(false);
          navControls.set({ width: 'auto', x: 0 });
        }
      });
  };

 // Notify parent whenever search console active state changes
  useEffect(() => {
    const isAnyActive = isExpanded || Boolean(isFilterActive) || showWhatPicker || showWherePicker || showWhoPicker;
    onSearchActiveChange?.(isAnyActive);
  }, [isExpanded, isFilterActive, showWhatPicker, showWherePicker, showWhoPicker, onSearchActiveChange]);

  // Click outside to collapse smoothly
  useEffect(() => {
    function handleClickOutside(e) {
      if (e.target.closest('.fixed.inset-0') || e.target.closest('[role="dialog"]') || e.target.closest('dialog')) return;

      if (consoleRef.current && !consoleRef.current.contains(e.target)) {
        closeSearch();
      }
    }

    if (isExpanded || showWhatPicker || showWherePicker || showWhoPicker) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isExpanded, showWhatPicker, showWherePicker, showWhoPicker, setShowWhatPicker, setShowWherePicker, setShowWhoPicker]);

 const handleClearAndGoHome = (e) => {
 e.preventDefault();
 e.stopPropagation();
 if (handleClearFilters) {
 handleClearFilters();
 }
 closeSearch();
 window.scrollTo({ top: 0, behavior: 'smooth' });
 navigate('/explore');
 };

 const isWhatSelected = Boolean(selectedType && selectedType.trim() !== '' && selectedType !== 'All');
 const isWhereSelected = Boolean(
 selectedLocation &&
 selectedLocation !== 'Enter Location' &&
 selectedLocation !== 'All Locations' &&
 selectedLocation.trim() !== ''
 );
 const canSearch = isWhatSelected || isWhereSelected || Boolean(selectedWho);

 const activeSummary = [
 isWhatSelected ? selectedType : null,
 isWhereSelected ? selectedLocation : null,
 selectedWho && selectedWho !== 'Any' ? selectedWho : null,
 ].filter(Boolean).join(' • ');

 return (
 <div ref={consoleRef} className="relative select-none w-max">
 <motion.nav
        ref={navElRef}
        animate={navControls}
        initial={false}
        style={{ borderRadius: 9999 }}
        className="relative flex items-center p-1 rounded-full bg-white/50 border border-white/65 shadow-sm overflow-hidden select-none max-w-[calc(100vw-16px)] sm:max-w-none min-w-[130px] sm:min-w-[145px] h-[54px] sm:h-[56px] min-h-[54px] will-change-[transform,width] transform-gpu"
 >
 {/* 1. Expandable 3-Segment Controls (What, Where, Who) — static card uncovered by Search sliding right */}
 {isDrawerMounted && (
 <div
 ref={drawerInnerRef}
 className="absolute left-1 top-1 bottom-1 z-0 flex items-center bg-white rounded-full shrink-0 shadow-2xs"
 >
 {/* 1. What: Stay Type Selector */}
 <WhatControl
 selectedType={selectedType}
 setSelectedType={setSelectedType}
 isOpen={showWhatPicker}
 onToggle={() => {
 setShowWhatPicker(!showWhatPicker);
 setShowWherePicker(false);
 setShowWhoPicker(false);
 }}
 onClose={() => setShowWhatPicker(false)}
 dropdownPortal={dropdownPortalEl}
 />

 <span aria-hidden="true" className="w-px h-5 sm:h-6 bg-slate-200 shrink-0 pointer-events-none" />

 {/* 2. Where: Destination & Map Selector */}
 <WhereControl
 selectedLocation={selectedLocation}
 setSelectedLocation={setSelectedLocation}
 isOpen={showWherePicker}
 onToggle={() => {
 setShowWherePicker(!showWherePicker);
 setShowWhatPicker(false);
 setShowWhoPicker(false);
 }}
 onClose={() => setShowWherePicker(false)}
 onOpenMapModal={onOpenMapModal}
 dropdownPortal={dropdownPortalEl}
 />

 <span aria-hidden="true" className="w-px h-5 sm:h-6 bg-slate-200 shrink-0 pointer-events-none" />

 {/* 3. Who: Occupancy & Gender Selector */}
 <WhoControl
 selectedWho={selectedWho}
 setSelectedWho={setSelectedWho}
 isOpen={showWhoPicker}
 onToggle={() => {
 setShowWhoPicker(!showWhoPicker);
 setShowWhatPicker(false);
 setShowWherePicker(false);
 }}
 onClose={() => setShowWhoPicker(false)}
 dropdownPortal={dropdownPortalEl}
 />
 </div>
 )}

 {/* 2. Interactive Search Button — rides the right corner of the expanding console */}
        <button
          ref={searchBtnRef}
          type="button"
          disabled={isSearching}
          onClick={() => {
            if (!isExpanded) {
              openSearch();
            } else {
              handleSearch();
            }
          }}
          title={!isExpanded ? 'Click to expand search options' : (canSearch ? 'Search verified stays' : 'Select filters or search')}
          className={`${isDrawerMounted ? 'absolute right-1 top-1 bottom-1' : 'relative h-full'} z-10 font-bold min-w-[125px] sm:min-w-[140px] px-4 sm:px-5 bg-[#00A6FF] hover:bg-[#0095E8] active:bg-[#0084D1] text-white shadow-[0_6px_18px_-3px_rgba(0,166,255,0.45)] rounded-full shrink-0 select-none flex items-center justify-center gap-2 sm:gap-2.5 cursor-pointer active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00A6FF] focus-visible:ring-offset-2 transition-[background-color,color,box-shadow] duration-150 whitespace-nowrap`}
        >
          {/* Search Magnifying Glass or Spinner */}
          <svg
            className={`w-5 h-5 sm:w-[20px] sm:h-[20px] shrink-0 text-white stroke-[2.5] ${isSearching ? 'animate-spin' : ''}`}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {isSearching ? (
              <path d="M21 12a9 9 0 1 1-6.219-8.56" />
            ) : (
              <>
                <circle cx="11" cy="11" r="7.5" />
                <path d="m21 21-4.35-4.35" />
              </>
            )}
          </svg>

          {/* Label */}
          <span className="font-bold tracking-tight text-[14px] sm:text-[15px] text-white whitespace-nowrap leading-none">
            {isSearching ? '...' : 'Search'}
          </span>

          {/* Quick Active Filter Preview or Prompt */}
          {!isDrawerMounted && activeSummary ? (
            <span className="max-w-32 sm:max-w-44 truncate text-xs font-semibold bg-white text-[#1D4ED8] border border-white/80 px-2.5 py-0.5 rounded-full shadow-2xs">
              {activeSummary}
            </span>
          ) : !isDrawerMounted ? (
            <span className="hidden sm:inline text-xs font-medium text-white pl-0.5">
              Stays
            </span>
          ) : null}
        </button>
 </motion.nav>

 {/* Centered Dropdown Anchor aligned to the complete console width */}
 <div
   ref={setDropdownPortalEl}
   className="absolute top-full left-1/2 -translate-x-1/2 mt-2.5 sm:mt-3.5 z-50 flex justify-center"
 />

 {/* Premium Floating Cross Reset Button Centered Below the Console */}
 <AnimatePresence>
 {isFilterActive && !showWhatPicker && !showWherePicker && !showWhoPicker && (
 <motion.button
 type="button"
 initial={{ opacity: 0, scale: 0.7, y: -6 }}
 animate={{ opacity: 1, scale: 1, y: 0 }}
 exit={{ opacity: 0, scale: 0.7, y: -6 }}
 transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
 onClick={handleClearAndGoHome}
 className="absolute top-full left-1/2 -translate-x-1/2 mt-2 sm:mt-2.5 w-11 h-11 sm:w-12 sm:h-12 min-w-[44px] min-h-[44px] rounded-full bg-red-400 hover:bg-red-500 active:bg-red-600 text-white border-2 border-white shadow-md shadow-slate-900/10 flex items-center justify-center transition-all cursor-pointer active:scale-90 hover:scale-105 z-30"
 title="Reset all filters"
 aria-label="Reset all filters"
 >
 <svg
 className="w-5 h-5 sm:w-6 sm:h-6 text-white stroke-[2.8]"
 viewBox="0 0 24 24"
 fill="none"
 stroke="currentColor"
 strokeLinecap="round"
 strokeLinejoin="round"
 >
 <line x1="18" y1="6" x2="6" y2="18" />
 <line x1="6" y1="6" x2="18" y2="18" />
 </svg>
 </motion.button>
 )}
 </AnimatePresence>
 </div>
 );
}

export default Console;