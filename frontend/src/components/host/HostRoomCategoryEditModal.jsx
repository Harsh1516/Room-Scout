import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Plus, Minus } from 'lucide-react';
import HostCategoryMediaFeatures from './HostCategoryMediaFeatures';
import {
  isMonthlyRateUnit,
  isRoomMatchingCategory,
} from '../../utils/dateUtils';
import { CategoryRoomCarousel } from './CategoryRoomCarousel';

const CATEGORY_NAME_PRESETS = [
  'Single Bed',
  'Double Bed',
  'Tripple Bed',
  'Four Bed',
  'Five Bed',
];

const PRESET_CAPACITY_MAP = {
  'Single Bed': 1,
  'Double Bed': 2,
  'Tripple Bed': 3,
  'Four Bed': 4,
  'Five Bed': 5,
};

export function HostRoomCategoryEditModal({
  safeRoomRates,
  activeModalCategoryIndex,
  setActiveModalCategoryIndex,
  rooms,
  guests,
  todayISO,
  isPg,
  customModeMap,
  setCustomModeMap,
  getCategorySignature,
  savedSnapshots,
  dirtyCategories,
  markCategoryDirty,
  onUpdateCategory,
  onSelectCategoryIndex,
  selectedRoomCardId,
  selectedRoomNumber,
  onSelectRoomCardId,
  onAddRoomCard,
  onRemoveRoomCard,
  onUpdateRoomNumber,
  onUpdateRoomCapacity,
  onSaveCategory,
  updatingCategoryIdx,
  handleUpdateCategoryClick,
  currentMonthKey,
  compact,
  effectiveShowAvailability,
}) {
  if (activeModalCategoryIndex === null || !safeRoomRates[activeModalCategoryIndex] || typeof document === 'undefined') {
    return null;
  }

  return (
    <>
      {(() => {
        const modalIndex = activeModalCategoryIndex;
        const activeRate = safeRoomRates[modalIndex];
        if (!activeRate) return null;

        const isMonthly = isMonthlyRateUnit(activeRate?.rateUnit);
        const rawPrice = String(activeRate?.price || '').replace(/[^0-9]/g, '');
        const rowKey = activeRate._id || `rate_${modalIndex}`;
        const categoryIdKey = activeRate?._id ? String(activeRate._id) : `cat_${modalIndex}`;
        const normalizedType = String(activeRate?.type || '').trim();
        const matchedPreset = CATEGORY_NAME_PRESETS.find(
          (preset) => preset.toLowerCase() === normalizedType.toLowerCase()
        );
        const isPreset = Boolean(matchedPreset);
        const isCustom = customModeMap[categoryIdKey] ?? customModeMap[modalIndex] ?? (!isPreset && Boolean(normalizedType));

        let selectValue = '';
        if (isCustom) {
          selectValue = 'Custom';
        } else if (isPreset) {
          selectValue = matchedPreset;
        }

        const matchingRooms = (Array.isArray(rooms) ? rooms : []).filter((r) =>
          isRoomMatchingCategory(r, activeRate, modalIndex, safeRoomRates)
        );
        const currentSig = getCategorySignature(activeRate, matchingRooms);
        const baselineSig = savedSnapshots[rowKey] || savedSnapshots[modalIndex];
        const isCategoryDirty = Boolean(dirtyCategories[modalIndex] || (baselineSig && baselineSig !== currentSig));

        return createPortal(
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-5 bg-[#121418]/60 backdrop-blur-xs cursor-pointer animate-in fade-in duration-200"
            onClick={() => setActiveModalCategoryIndex(null)}
          >
            <div
              className="relative w-full max-w-xl sm:max-w-2xl bg-black rounded-3xl sm:rounded-[32px] shadow-[0_25px_60px_rgba(0,0,0,0.5)] border border-white/20 overflow-hidden flex flex-col max-h-[75vh] sm:max-h-[78vh] animate-in fade-in zoom-in-95 duration-150 cursor-default select-none"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Minimal Modal Header (matching LeftPropertiesPanel) */}
              <div
                style={{
                  background: 'linear-gradient(180deg, #5b9fe3 0%, #3ca0ea 100%)',
                }}
                className="relative flex items-center justify-center px-4 py-3 sm:py-3.5 border-b border-white/20 shrink-0"
              >
                <h2 className="text-[18px] sm:text-[20px] font-bold text-white tracking-tight leading-none text-center drop-shadow-xs">
                  {activeRate.type ? `${activeRate.type} Configuration` : 'Room Configuration'}
                </h2>
              </div>

              {/* Modal Body (Scrollable) */}
              <div
                className="overflow-y-auto overflow-x-hidden flex-1 overscroll-contain flex flex-col bg-white touch-pan-y transform-gpu scrollbar-thin scrollbar-thumb-slate-300"
                style={{
                  WebkitOverflowScrolling: 'touch',
                  overscrollBehaviorY: 'contain',
                  transform: 'translateZ(0)',
                  willChange: 'scroll-position',
                }}
              >
                {/* Upper Section: Blue gradient expanding from top down through room carousel */}
                <div
                  style={{
                    background:
                      'linear-gradient(180deg, #3ca0ea 0%, #2578d6 22%, #1d6bc7 50%, #4696e5 75%, #8ec5f8 90%, #d8ecfd 100%)',
                  }}
                  className="p-3.5 sm:p-4 pb-2.5 space-y-3 w-full"
                >
                {/* 1. Category Name Preset Dropdown & Custom Input */}
                <div className="flex flex-col gap-2">
                  <div className="relative flex items-center w-full">
                    <select
                      value={selectValue}
                      onChange={(e) => {
                        const selectedVal = e.target.value;
                        if (selectedVal === 'Custom') {
                          setCustomModeMap((prev) => ({ ...prev, [categoryIdKey]: true, [modalIndex]: true }));
                          if (isPreset) {
                            onUpdateCategory(modalIndex, 'type', '');
                          }
                          markCategoryDirty(modalIndex);
                        } else {
                          setCustomModeMap((prev) => ({ ...prev, [categoryIdKey]: false, [modalIndex]: false }));
                          markCategoryDirty(modalIndex);
                          onUpdateCategory(modalIndex, 'type', selectedVal);
                          if (PRESET_CAPACITY_MAP[selectedVal]) {
                            onUpdateCategory(modalIndex, 'capacity', PRESET_CAPACITY_MAP[selectedVal]);
                          }
                        }
                      }}
                      className="w-full h-11 sm:h-11.5 rounded-xl pl-3.5 pr-10 text-[13.5px] sm:text-[14.5px] font-semibold text-slate-900 bg-white border border-white/40 transition-all shadow-sm focus:outline-none appearance-none cursor-pointer"
                    >
                      <option value="" disabled className="text-slate-400">
                        Select Category (e.g. Single Bed, Double Bed...)
                      </option>
                      {CATEGORY_NAME_PRESETS.map((preset) => (
                        <option key={preset} value={preset} className="text-slate-900 bg-white font-medium">
                          {preset}
                        </option>
                      ))}
                      <option value="Custom" className="text-slate-900 bg-white font-medium">
                        Custom
                      </option>
                    </select>
                    <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-[22px] text-slate-400 pointer-events-none select-none">
                      keyboard_arrow_down
                    </span>
                  </div>

                  {isCustom && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      className="relative flex items-center w-full"
                    >
                      <input
                        type="text"
                        value={activeRate.type || ''}
                        onChange={(e) => {
                          const textOnly = e.target.value.replace(/[^a-zA-Z0-9\s-]/g, '');
                          markCategoryDirty(modalIndex);
                          onUpdateCategory(modalIndex, 'type', textOnly);
                        }}
                        placeholder="Enter Custom Category Name (e.g. Deluxe Suite)"
                        className="w-full h-11 sm:h-11.5 rounded-xl px-3.5 text-[13.5px] sm:text-[14.5px] font-semibold text-slate-900 bg-white/95 backdrop-blur-md border border-white/40 transition-all shadow-sm focus:outline-none"
                        autoFocus
                      />
                    </motion.div>
                  )}
                </div>

                {/* 2. Price, Billing Cycle, and Capacity in ONE ROW */}
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5 items-center pb-2.5 border-b border-white/15">
                  {/* Price */}
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      value={rawPrice}
                      onChange={(e) => {
                        const numOnly = e.target.value.replace(/[^0-9]/g, '');
                        markCategoryDirty(modalIndex);
                        onUpdateCategory(modalIndex, 'price', numOnly ? `₹${numOnly}` : '');
                      }}
                      placeholder={isPg && isMonthly ? "₹ Price/person" : "₹ Price"}
                      className="w-full h-11 sm:h-11.5 rounded-xl px-2.5 text-[13.5px] sm:text-[15px] font-bold text-center text-emerald-700 bg-white/95 backdrop-blur-md border border-white/40 shadow-sm focus:outline-none transition-all placeholder:text-slate-400"
                    />
                  </div>

                  {/* Billing Cycle */}
                  <div className="relative flex items-center">
                    <select
                      value={activeRate.rateUnit || '/night'}
                      onChange={(e) => {
                        markCategoryDirty(modalIndex);
                        onUpdateCategory(modalIndex, 'rateUnit', e.target.value);
                      }}
                      className="w-full h-11 sm:h-11.5 rounded-xl pl-2.5 pr-7 text-[12.5px] sm:text-[13px] font-semibold bg-white/95 backdrop-blur-md border border-white/40 text-slate-900 shadow-sm focus:outline-none transition-all appearance-none cursor-pointer truncate"
                    >
                      <option value="/month">Per Month</option>
                      <option value="/night">Per Night</option>
                    </select>
                    <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-[20px] text-slate-400 pointer-events-none select-none">
                      keyboard_arrow_down
                    </span>
                  </div>

                  {/* Capacity Stepper */}
                  <div className="w-full h-11 sm:h-11.5 rounded-xl px-1 sm:px-1.5 flex items-center justify-between bg-white border border-white/40 shadow-sm">
                    <button
                      type="button"
                      disabled={Number(activeRate.capacity || 1) <= 1}
                      onClick={() => {
                        const currentCap = Math.max(1, Number(activeRate.capacity) || 1);
                        if (currentCap > 1) {
                          markCategoryDirty(modalIndex);
                          onUpdateCategory(modalIndex, 'capacity', currentCap - 1);
                        }
                      }}
                      className="w-9 h-9 sm:w-9.5 sm:h-9.5 flex items-center justify-center rounded-full bg-transparent text-slate-800 hover:text-black hover:bg-slate-100 transition-transform duration-100 cursor-pointer active:scale-90 touch-manipulation disabled:opacity-20 disabled:cursor-not-allowed shrink-0"
                      title="Decrease capacity"
                    >
                      <Minus className="w-5 h-5 sm:w-5.5 sm:h-5.5 stroke-[2.8]" />
                    </button>
                    <span className="text-[17px] sm:text-[18px] font-extrabold text-slate-900 text-center select-none min-w-[20px] leading-none">
                      {activeRate.capacity || 1}
                    </span>
                    <button
                      type="button"
                      disabled={Number(activeRate.capacity || 1) >= 10}
                      onClick={() => {
                        const currentCap = Math.max(1, Number(activeRate.capacity) || 1);
                        if (currentCap < 10) {
                          markCategoryDirty(modalIndex);
                          onUpdateCategory(modalIndex, 'capacity', currentCap + 1);
                        }
                      }}
                      className="w-9 h-9 sm:w-9.5 sm:h-9.5 flex items-center justify-center rounded-full bg-transparent text-slate-800 hover:text-black hover:bg-slate-100 transition-transform duration-100 cursor-pointer active:scale-90 touch-manipulation disabled:opacity-20 disabled:cursor-not-allowed shrink-0"
                      title="Increase capacity"
                    >
                      <Plus className="w-5 h-5 sm:w-5.5 sm:h-5.5 stroke-[2.8]" />
                    </button>
                  </div>
                </div>

                {/* 3. Rooms Carousel (Add Room Card + List) */}
                <div className="w-full max-w-full overflow-hidden">
                  <CategoryRoomCarousel
                    matchingRooms={matchingRooms}
                    rate={activeRate}
                    categoryIndex={modalIndex}
                    selectedRoomCardId={selectedRoomCardId}
                    selectedRoomNumber={selectedRoomNumber}
                    onSelectRoomCardId={onSelectRoomCardId}
                    onSelectCategoryIndex={onSelectCategoryIndex}
                    onRemoveRoomCard={onRemoveRoomCard}
                    onUpdateRoomNumber={onUpdateRoomNumber}
                    onUpdateRoomCapacity={onUpdateRoomCapacity}
                    todayISO={todayISO}
                    guests={guests}
                    currentMonthKey={currentMonthKey}
                    isMonthly={isMonthly}
                    compact={compact}
                    onAddRoomCard={onAddRoomCard}
                    onSaveCategory={onSaveCategory}
                    markCategoryDirty={markCategoryDirty}
                    showAvailability={effectiveShowAvailability}
                  />
                </div>

                </div>

                {/* Lower Section: Clean White (Category Photos) */}
                <div className="p-3.5 sm:p-4 pt-2.5 space-y-3 bg-white w-full">
                  {/* 4. Category Media Photos (16:9 only, Max 3) */}
                  <HostCategoryMediaFeatures
                    rate={activeRate}
                    categoryIndex={modalIndex}
                    onUpdateCategory={onUpdateCategory}
                    markCategoryDirty={markCategoryDirty}
                  />
                </div>
              </div>

              {/* Modal Footer (Clean White) */}
              <div className="p-3.5 sm:p-4 px-5 sm:px-6 border-t border-slate-200 bg-white flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2.5 shrink-0">
                  {isCategoryDirty ? (
                    <div className="flex items-center gap-2.5 text-amber-600 font-bold">
                      <span className="w-3 h-3 rounded-full bg-amber-500 shrink-0" />
                      <span className="text-[14.5px] sm:text-[16px] tracking-tight">Unsaved changes</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 text-emerald-600 font-bold">
                      <span className="material-symbols-outlined text-[24px] sm:text-[26px] text-emerald-600">check_circle</span>
                      <span className="text-[14.5px] sm:text-[16px] tracking-tight">Saved</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  {isCategoryDirty && (
                    <button
                      type="button"
                      disabled={updatingCategoryIdx === modalIndex}
                      onClick={async () => {
                        await handleUpdateCategoryClick(modalIndex);
                      }}
                      className="h-10 sm:h-11 px-5 sm:px-6 rounded-full bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold text-[13.5px] sm:text-[14.5px] transition-all cursor-pointer shadow-md whitespace-nowrap leading-none shrink-0"
                    >
                      {updatingCategoryIdx === modalIndex ? 'Saving...' : 'Save'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setActiveModalCategoryIndex(null)}
                    className="h-11 sm:h-12 px-7 sm:px-8 rounded-full bg-[#1f1b16] hover:bg-black active:scale-95 text-white font-bold text-[14.5px] sm:text-[15.5px] transition-transform duration-100 cursor-pointer shadow-md touch-manipulation"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}
    </>
  );
}
