import { useEffect, useLayoutEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Minus } from 'lucide-react';
import HostCategoryMediaFeatures from './HostCategoryMediaFeatures';
import { InstantDialog } from '../common/InstantDialog';
import { toast } from '../../context/ToastContext';
import { ROOM_COUNT_LOCKED_MESSAGE } from '../../utils/subscriptionLock';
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

const MAX_PRICE_DIGITS = 5;
const MAX_ROOM_PRICE = 99999;
const MAX_ROOM_PRICE_LABEL = `₹${MAX_ROOM_PRICE.toLocaleString('en-IN')}`;

export function HostRoomCategoryEditModal({
  safeRoomRates,
  activeModalCategoryIndex,
  setActiveModalCategoryIndex,
  onCloseModal,
  rooms,
  guests,
  todayISO,
  isPg,
  getCategorySignature,
  onSelectCategoryIndex,
  selectedRoomCardId,
  selectedRoomNumber,
  onSelectRoomCardId,
  onApplyCategoryEdit,
  currentMonthKey,
  compact,
  effectiveShowAvailability,
  isRoomCountLocked = false,
}) {
  const [formErrors, setFormErrors] = useState({});
  const [customPromptOpen, setCustomPromptOpen] = useState(false);
  const [customNameDraft, setCustomNameDraft] = useState('');
  const [customCapacityDraft, setCustomCapacityDraft] = useState(1);
  const [customPromptError, setCustomPromptError] = useState('');
  const [customModeOverride, setCustomModeOverride] = useState(null);
  const [editSession, setEditSession] = useState(null);
  const [hasLocalEdits, setHasLocalEdits] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Build an isolated working copy synchronously before paint so the dialog opens in 1 frame
  useLayoutEffect(() => {
    setFormErrors({});
    setCustomPromptOpen(false);
    setCustomNameDraft('');
    setCustomCapacityDraft(1);
    setCustomPromptError('');
    setCustomModeOverride(null);
    setHasLocalEdits(false);
    setIsSaving(false);

    if (activeModalCategoryIndex === null) {
      setEditSession(null);
      return;
    }
    const globalRate = Array.isArray(safeRoomRates) ? safeRoomRates[activeModalCategoryIndex] : null;
    if (!globalRate) {
      setEditSession(null);
      return;
    }
    const allRooms = Array.isArray(rooms) ? rooms : [];
    const matchingRooms = allRooms.filter((r) =>
      isRoomMatchingCategory(r, globalRate, activeModalCategoryIndex, safeRoomRates)
    );
    const otherRooms = allRooms.filter(
      (r) => !isRoomMatchingCategory(r, globalRate, activeModalCategoryIndex, safeRoomRates)
    );
    const clonedRate = { ...globalRate };
    if (Array.isArray(globalRate.photos)) {
      clonedRate.photos = globalRate.photos.map((p) =>
        p && typeof p === 'object' ? { ...p } : p
      );
    }
    if (Array.isArray(globalRate.images)) {
      clonedRate.images = [...globalRate.images];
    }
    setEditSession({
      index: activeModalCategoryIndex,
      rate: clonedRate,
      rooms: matchingRooms.map((r) => ({ ...r })),
      otherRooms,
      originalRate: globalRate,
      baselineSig:
        typeof getCategorySignature === 'function'
          ? getCategorySignature(globalRate, matchingRooms)
          : '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModalCategoryIndex]);

  const updateLocalCategory = (idx, fieldOrValue, maybeValue) => {
    setEditSession((prev) => {
      if (!prev) return prev;
      const patch =
        fieldOrValue && typeof fieldOrValue === 'object'
          ? fieldOrValue
          : { [fieldOrValue]: maybeValue };
      const nextRate = { ...prev.rate, ...patch };
      const nextRooms = prev.rooms.map((r) => {
        const next = { ...r };
        if (patch.type !== undefined) next.type = patch.type;
        if (patch.price !== undefined) next.price = patch.price;
        if (patch.rateUnit !== undefined) next.rateUnit = patch.rateUnit;
        if (patch.capacity !== undefined) next.capacity = Number(patch.capacity) || 1;
        next.rateId = nextRate._id || next.rateId;
        next.categoryIndex = prev.index;
        return next;
      });
      return { ...prev, rate: nextRate, rooms: nextRooms };
    });
    setHasLocalEdits(true);
  };

  // Close the custom-category prompt first on Escape without closing the main config modal behind it.
  useEffect(() => {
    if (!customPromptOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setCustomPromptOpen(false);
        setCustomPromptError('');
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [customPromptOpen]);

  if (
    activeModalCategoryIndex === null ||
    !editSession ||
    editSession.index !== activeModalCategoryIndex ||
    typeof document === 'undefined'
  ) {
    return null;
  }

  return (
    <>
      {(() => {
        const modalIndex = activeModalCategoryIndex;
        const activeRate = editSession.rate;
        if (!activeRate) return null;

        const isMonthly = isMonthlyRateUnit(activeRate?.rateUnit);
        const rawPrice = String(activeRate?.price || '').replace(/[^0-9]/g, '');
        const formattedDisplayPrice = rawPrice ? Number(rawPrice).toLocaleString('en-IN') : '';
        const pricePlaceholder = isPg && isMonthly ? 'Price/person' : 'Price';
        const normalizedType = String(activeRate?.type || '').trim();
        const matchedPreset = CATEGORY_NAME_PRESETS.find(
          (preset) => preset.toLowerCase() === normalizedType.toLowerCase()
        );
        const isPreset = Boolean(matchedPreset);
        const isCustom =
          customModeOverride !== null
            ? customModeOverride
            : (!isPreset && Boolean(normalizedType));

        let selectValue = '';
        if (isCustom) {
          selectValue = 'Custom';
        } else if (isPreset) {
          selectValue = matchedPreset;
        }

        const matchingRooms = editSession.rooms;
        const otherRooms = editSession.otherRooms;
        const currentSig =
          typeof getCategorySignature === 'function'
            ? getCategorySignature(activeRate, matchingRooms)
            : '';
        const baselineSig = editSession.baselineSig;
        const isCategoryDirty = Boolean(
          activeRate?._isDraft ||
            hasLocalEdits ||
            (baselineSig && baselineSig !== currentSig)
        );
        const isSavingCategory = isSaving;

        const clearFormError = (field) => {
          setFormErrors((prev) => {
            if (!prev[field]) return prev;
            const next = { ...prev };
            delete next[field];
            return next;
          });
        };

        const validateCategoryFields = () => {
          const errors = {};
          const cleanType = String(activeRate?.type || '').trim();
          if (cleanType.length < 2) {
            errors.type = 'Enter a category name (minimum 2 characters).';
          }

          const priceDigits = String(activeRate?.price || '').replace(/[^0-9]/g, '');
          const priceValue = priceDigits ? parseInt(priceDigits, 10) : NaN;
          if (!priceDigits || !Number.isFinite(priceValue) || priceValue < 1) {
            errors.price = 'Enter a valid price greater than 0.';
          } else if (priceValue > MAX_ROOM_PRICE) {
            errors.price = `Price cannot exceed ${MAX_ROOM_PRICE_LABEL}.`;
          }

          const unit = String(activeRate?.rateUnit || '').trim();
          if (unit !== '/month' && unit !== '/night') {
            errors.rateUnit = 'Select duration (Per Month or Per Night).';
          }

          const cap = Number(activeRate?.capacity);
          if (isCustom && (!Number.isFinite(cap) || cap < 1 || cap > 10)) {
            errors.capacity = 'Capacity must be between 1 and 10.';
          }

          if (matchingRooms.length === 0) {
            errors.rooms = 'Add at least one room card to this category.';
          } else {
            const roomNumbers = matchingRooms.map((rm) => String(rm.roomNumber || '').trim());
            const normalizedNumbers = roomNumbers.map((num) => num.toLowerCase());
            const otherCategoryNumbers = (Array.isArray(otherRooms) ? otherRooms : [])
              .map((rm) => String(rm.roomNumber || '').trim().toLowerCase())
              .filter(Boolean);

            if (roomNumbers.some((num) => !num)) {
              errors.rooms = 'Enter a room number for every room card.';
            } else if (new Set(normalizedNumbers).size !== normalizedNumbers.length) {
              errors.rooms = 'Room numbers must be unique within this category.';
            } else if (normalizedNumbers.some((num) => otherCategoryNumbers.includes(num))) {
              errors.rooms = 'Room number is already used by another category.';
            }
          }

          const rawPhotos = activeRate?.photos;
          let categoryPhotos = [];
          if (Array.isArray(rawPhotos)) {
            categoryPhotos = rawPhotos.filter((p) => p && typeof p === 'object' && p.url);
          } else if (rawPhotos && typeof rawPhotos === 'object') {
            categoryPhotos = Object.values(rawPhotos).filter(Boolean);
          } else if (Array.isArray(activeRate?.images)) {
            categoryPhotos = activeRate.images.filter(Boolean);
          }
          if (categoryPhotos.length === 0) {
            errors.photos = 'Add at least one category photo.';
          }

          return errors;
        };

        const handleSaveClick = async () => {
          const errors = validateCategoryFields();
          if (Object.keys(errors).length > 0) {
            setFormErrors(errors);
            toast.error(Object.values(errors)[0]);
            return;
          }
          setFormErrors({});
          if (typeof onApplyCategoryEdit !== 'function') return;
          setIsSaving(true);
          try {
            await onApplyCategoryEdit({
              index: modalIndex,
              rate: editSession.rate,
              rooms: editSession.rooms,
              originalRate: editSession.originalRate,
            });
            if (typeof onSelectCategoryIndex === 'function') {
              onSelectCategoryIndex(modalIndex);
            }
            setActiveModalCategoryIndex(null);
          } catch (err) {
            console.error('Failed to save category:', err);
            toast.error(err?.message || 'Failed to save category');
          } finally {
            setIsSaving(false);
          }
        };

        const handleLocalAddRoomCard = (targetCategory) => {
          if (isRoomCountLocked) {
            toast.error(ROOM_COUNT_LOCKED_MESSAGE);
            return;
          }
          const cat = targetCategory || activeRate;
          if (!cat || !String(cat.type || '').trim()) {
            toast.error('Please enter a room category name first.');
            return;
          }
          const rawPriceDigits = String(cat.price || '').replace(/[^0-9]/g, '');
          if (!rawPriceDigits || parseInt(rawPriceDigits, 10) <= 0) {
            toast.error('Please enter a valid room price first.');
            return;
          }
          if (!cat.rateUnit || !String(cat.rateUnit).trim()) {
            toast.error('Please select a room billing cycle/unit first.');
            return;
          }
          const cleanCatType = String(cat.type).trim();
          const allExistingNumbers = new Set(
            [...otherRooms, ...matchingRooms]
              .map((r) => parseInt(String(r.roomNumber || '').replace(/[^0-9]/g, ''), 10))
              .filter((n) => !isNaN(n))
          );
          let nextNumInt =
            allExistingNumbers.size > 0 ? Math.max(...Array.from(allExistingNumbers)) + 1 : 101;
          while (allExistingNumbers.has(nextNumInt)) nextNumInt++;
          const formattedPrice = `₹${parseInt(rawPriceDigits, 10).toLocaleString('en-IN')}`;
          const rateId = activeRate._id || `rate_${Date.now()}_${modalIndex}`;
          const roomUid = `room_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
          const newCard = {
            _id: roomUid,
            rateId,
            categoryIndex: modalIndex,
            roomNumber: String(nextNumInt),
            roomNumInt: nextNumInt,
            type: cleanCatType,
            price: formattedPrice,
            rateUnit: cat.rateUnit,
            capacity: Number(cat.capacity) || 1,
            status: 'Available',
            floor: nextNumInt < 100 ? 'Floor 1' : `Floor ${Math.floor(nextNumInt / 100)}`,
          };
          setEditSession((prev) => {
            if (!prev) return prev;
            const usedNumbers = new Set(
              [...prev.otherRooms, ...prev.rooms]
                .map((r) => parseInt(String(r.roomNumber || '').replace(/[^0-9]/g, ''), 10))
                .filter((n) => !isNaN(n))
            );
            let candidateInt = nextNumInt;
            while (usedNumbers.has(candidateInt)) candidateInt++;
            const candidateCard = {
              ...newCard,
              roomNumber: String(candidateInt),
              roomNumInt: candidateInt,
              floor:
                candidateInt < 100 ? 'Floor 1' : `Floor ${Math.floor(candidateInt / 100)}`,
            };
            return { ...prev, rooms: [...prev.rooms, candidateCard] };
          });
          setHasLocalEdits(true);
          clearFormError('rooms');
          if (typeof onSelectRoomCardId === 'function') {
            onSelectRoomCardId(roomUid, matchingRooms.length, newCard);
          }
        };

        const handleLocalRemoveRoomCard = (roomId, roomData) => {
          if (isRoomCountLocked) {
            toast.error(ROOM_COUNT_LOCKED_MESSAGE);
            return;
          }
          clearFormError('rooms');
          const card = roomData && typeof roomData === 'object' ? roomData : null;
          const targetId = card?._id || roomId;
          setEditSession((prev) => {
            if (!prev) return prev;
            const remainingRooms = prev.rooms.filter((r) => {
              if (targetId && r._id === targetId) return false;
              if (roomId && (r._id === roomId || roomId === `room_${r.roomNumber}`)) return false;
              if (
                card?.roomNumber &&
                String(r.roomNumber).trim() === String(card.roomNumber).trim() &&
                (!card.type ||
                  String(r.type || '').trim().toLowerCase() === String(card.type || '').trim().toLowerCase())
              ) {
                return false;
              }
              return true;
            });
            return { ...prev, rooms: remainingRooms };
          });
          setHasLocalEdits(true);
          if (selectedRoomCardId && (selectedRoomCardId === targetId || selectedRoomCardId === roomId)) {
            if (typeof onSelectRoomCardId === 'function') onSelectRoomCardId(null);
          }
        };

        const handleLocalUpdateRoomNumber = (roomId, newNumber, idx, roomData) => {
          clearFormError('rooms');
          const card = roomData && typeof roomData === 'object' ? roomData : null;
          const targetId = card?._id || roomId;
          setEditSession((prev) => {
            if (!prev) return prev;
            const nextRooms = prev.rooms.map((r) => {
              const isMatch =
                (targetId && r._id === targetId) ||
                (roomId && (r._id === roomId || roomId === `room_${r.roomNumber}`)) ||
                (card?.roomNumber &&
                  String(r.roomNumber).trim() === String(card.roomNumber).trim() &&
                  (!card.type ||
                    String(r.type || '').trim().toLowerCase() ===
                      String(card.type || '').trim().toLowerCase()));
              if (!isMatch) return r;
              const numInt = parseInt(String(newNumber).replace(/[^0-9]/g, ''), 10);
              return {
                ...r,
                roomNumber: String(newNumber),
                roomNumInt: isNaN(numInt) ? r.roomNumInt : numInt,
                floor: !isNaN(numInt)
                  ? numInt < 100
                    ? 'Floor 1'
                    : `Floor ${Math.floor(numInt / 100)}`
                  : r.floor,
              };
            });
            return { ...prev, rooms: nextRooms };
          });
          setHasLocalEdits(true);
        };

        const handleLocalUpdateRoomCapacity = (roomId, newCapacity, cIdx, roomData) => {
          const cap = Math.max(1, Math.min(10, Number(newCapacity) || 1));
          const card = roomData && typeof roomData === 'object' ? roomData : null;
          const targetId = card?._id || roomId;
          setEditSession((prev) => {
            if (!prev) return prev;
            const nextRooms = prev.rooms.map((r) => {
              const isMatch =
                (targetId && r._id === targetId) ||
                (roomId && (r._id === roomId || roomId === `room_${r.roomNumber}`)) ||
                (card?.roomNumber &&
                  String(r.roomNumber).trim() === String(card.roomNumber).trim() &&
                  (!card.type ||
                    String(r.type || '').trim().toLowerCase() ===
                      String(card.type || '').trim().toLowerCase()));
              return isMatch ? { ...r, capacity: cap } : r;
            });
            return { ...prev, rooms: nextRooms };
          });
          setHasLocalEdits(true);
        };

        const openCustomPrompt = () => {
          const existingCustomName = !isPreset && normalizedType && normalizedType.toLowerCase() !== 'custom'
            ? normalizedType
            : '';
          setCustomNameDraft(existingCustomName);
          setCustomCapacityDraft(
            existingCustomName ? Math.max(1, Math.min(10, Number(activeRate.capacity) || 1)) : 1
          );
          setCustomPromptError('');
          setCustomPromptOpen(true);
        };

        const handleCustomPromptSubmit = (e) => {
          e?.preventDefault?.();
          e?.stopPropagation?.();
          const cleanName = customNameDraft
            .replace(/[^a-zA-Z0-9\s-]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
          if (cleanName.length < 2) {
            setCustomPromptError('Enter a room category name (minimum 2 characters).');
            return;
          }
          const safeCapacity = Math.max(1, Math.min(10, Number(customCapacityDraft) || 1));
          setCustomModeOverride(true);
          updateLocalCategory(modalIndex, { type: cleanName, capacity: safeCapacity });
          clearFormError('type');
          clearFormError('capacity');
          clearFormError('rooms');
          setCustomPromptError('');
          setCustomPromptOpen(false);
        };

        return (
          <InstantDialog
            label={activeRate.type ? `${activeRate.type} Configuration` : 'Room Configuration'}
            busy={isSavingCategory || customPromptOpen}
            onDismiss={() => {
              if (typeof onCloseModal === 'function') {
                onCloseModal();
              } else {
                setActiveModalCategoryIndex(null);
              }
            }}
            className="w-[calc(100%-1.5rem)] max-w-xl sm:max-w-2xl"
            backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
          >
            <div
              className="relative w-full bg-black rounded-3xl sm:rounded-[32px] shadow-[0_25px_60px_rgba(0,0,0,0.5)] border border-white/20 overflow-hidden flex flex-col max-h-[75vh] sm:max-h-[78vh] cursor-default select-none"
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
                          openCustomPrompt();
                        } else {
                          clearFormError('type');
                          clearFormError('rooms');
                          setCustomModeOverride(false);
                          updateLocalCategory(modalIndex, 'type', selectedVal);
                          if (PRESET_CAPACITY_MAP[selectedVal]) {
                            updateLocalCategory(modalIndex, 'capacity', PRESET_CAPACITY_MAP[selectedVal]);
                          }
                        }
                      }}
                      className={`w-full h-11 sm:h-11.5 rounded-xl pl-3.5 pr-10 text-[13.5px] sm:text-[14.5px] font-semibold text-slate-900 bg-white border transition-all shadow-sm focus:outline-none appearance-none cursor-pointer ${
                        formErrors.type ? 'border-rose-400 ring-2 ring-rose-300/70' : 'border-white/40'
                      }`}
                    >
                      <option value="" disabled className="text-slate-400">
                        Select Room Category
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
                          clearFormError('type');
                          clearFormError('rooms');
                          updateLocalCategory(modalIndex, 'type', textOnly);
                        }}
                        placeholder="Enter Custom Category Name (e.g. Deluxe Suite)"
                        className={`w-full h-11 sm:h-11.5 rounded-xl px-3.5 text-[13.5px] sm:text-[14.5px] font-semibold text-slate-900 bg-white/95 backdrop-blur-md border transition-all shadow-sm focus:outline-none ${
                          formErrors.type ? 'border-rose-400 ring-2 ring-rose-300/70' : 'border-white/40'
                        }`}
                        autoFocus
                      />
                    </motion.div>
                  )}

                  {formErrors.type && (
                    <p className="text-[11.5px] font-semibold text-rose-700 bg-rose-50/95 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      {formErrors.type}
                    </p>
                  )}
                </div>

                {/* 2. Price, Billing Cycle, and (Custom-only) Capacity in ONE ROW */}
                <div
                  className={`grid ${
                    isCustom ? 'grid-cols-3' : 'grid-cols-2'
                  } gap-2 sm:gap-2.5 items-center pb-2.5 border-b border-white/15`}
                >
                  {/* Price */}
                  <div
                    className={`w-full h-11 sm:h-11.5 flex items-center justify-center rounded-xl bg-white/95 backdrop-blur-md border shadow-sm transition-all overflow-hidden ${
                      formErrors.price
                        ? 'border-rose-400 ring-2 ring-rose-300/70'
                        : 'border-white/40 focus-within:ring-2 focus-within:ring-sky-300/70'
                    }`}
                  >
                    <span className="text-[14px] sm:text-[15px] font-bold text-emerald-700 select-none shrink-0">
                      ₹
                    </span>
                    <span className="relative inline-flex items-center min-w-0 max-w-full">
                      {/* Invisible sizer keeps ₹ right next to the entered price / placeholder */}
                      <span
                        aria-hidden="true"
                        className="invisible whitespace-pre text-[13.5px] sm:text-[15px] font-bold pointer-events-none select-none"
                      >
                        {formattedDisplayPrice || pricePlaceholder}
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={formattedDisplayPrice}
                        onChange={(e) => {
                          const digitsOnly = e.target.value.replace(/[^0-9]/g, '').replace(/^0+/, '');
                          const cappedDigits = digitsOnly.slice(0, MAX_PRICE_DIGITS);
                          const limitExceeded = digitsOnly.length > MAX_PRICE_DIGITS;
                          clearFormError('price');
                          if (limitExceeded) {
                            setFormErrors((prev) => ({
                              ...prev,
                              price: `Price cannot exceed ${MAX_ROOM_PRICE_LABEL}.`,
                            }));
                          }
                          updateLocalCategory(modalIndex, 'price', cappedDigits ? `₹${cappedDigits}` : '');
                        }}
                        placeholder={pricePlaceholder}
                        className="absolute inset-0 w-full h-full bg-transparent border-none outline-none p-0 text-[13.5px] sm:text-[15px] font-bold text-center text-emerald-700 placeholder:text-slate-400"
                      />
                    </span>
                  </div>

                  {/* Billing Cycle */}
                  <div className="relative flex items-center">
                    <select
                      value={activeRate.rateUnit || ''}
                      onChange={(e) => {
                        clearFormError('rateUnit');
                        updateLocalCategory(modalIndex, 'rateUnit', e.target.value);
                      }}
                      className={`w-full h-11 sm:h-11.5 rounded-xl pl-2.5 pr-7 text-[12.5px] sm:text-[13px] font-semibold bg-white/95 backdrop-blur-md border text-slate-900 shadow-sm focus:outline-none transition-all appearance-none cursor-pointer truncate ${
                        formErrors.rateUnit ? 'border-rose-400 ring-2 ring-rose-300/70' : 'border-white/40'
                      } ${!activeRate.rateUnit ? 'text-slate-400' : ''}`}
                    >
                      <option value="" disabled className="text-slate-400">
                        Select Duration
                      </option>
                      <option value="/month">Per Month</option>
                      <option value="/night">Per Night</option>
                    </select>
                    <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-[20px] text-slate-400 pointer-events-none select-none">
                      keyboard_arrow_down
                    </span>
                  </div>

                  {/* Capacity Stepper — only needed for Custom category entry */}
                  {isCustom && (
                    <div
                      className={`w-full h-11 sm:h-11.5 rounded-xl px-1 sm:px-1.5 flex items-center justify-between bg-white border shadow-sm ${
                        formErrors.capacity ? 'border-rose-400 ring-2 ring-rose-300/70' : 'border-white/40'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={Number(activeRate.capacity || 1) <= 1}
                        onClick={() => {
                          const currentCap = Math.max(1, Number(activeRate.capacity) || 1);
                          if (currentCap > 1) {
                            clearFormError('capacity');
                            updateLocalCategory(modalIndex, 'capacity', currentCap - 1);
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
                            clearFormError('capacity');
                            updateLocalCategory(modalIndex, 'capacity', currentCap + 1);
                          }
                        }}
                        className="w-9 h-9 sm:w-9.5 sm:h-9.5 flex items-center justify-center rounded-full bg-transparent text-slate-800 hover:text-black hover:bg-slate-100 transition-transform duration-100 cursor-pointer active:scale-90 touch-manipulation disabled:opacity-20 disabled:cursor-not-allowed shrink-0"
                        title="Increase capacity"
                      >
                        <Plus className="w-5 h-5 sm:w-5.5 sm:h-5.5 stroke-[2.8]" />
                      </button>
                    </div>
                  )}
                </div>

                {(formErrors.price || formErrors.rateUnit || formErrors.capacity) && (
                  <div className="flex flex-col gap-1 -mt-1.5 pb-1">
                    {formErrors.price && (
                      <p className="text-[11.5px] font-semibold text-rose-700 bg-rose-50/95 border border-rose-200 rounded-lg px-2.5 py-1.5">
                        {formErrors.price}
                      </p>
                    )}
                    {formErrors.rateUnit && (
                      <p className="text-[11.5px] font-semibold text-rose-700 bg-rose-50/95 border border-rose-200 rounded-lg px-2.5 py-1.5">
                        {formErrors.rateUnit}
                      </p>
                    )}
                    {formErrors.capacity && (
                      <p className="text-[11.5px] font-semibold text-rose-700 bg-rose-50/95 border border-rose-200 rounded-lg px-2.5 py-1.5">
                        {formErrors.capacity}
                      </p>
                    )}
                  </div>
                )}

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
                    onRemoveRoomCard={handleLocalRemoveRoomCard}
                    onUpdateRoomNumber={handleLocalUpdateRoomNumber}
                    onUpdateRoomCapacity={handleLocalUpdateRoomCapacity}
                    todayISO={todayISO}
                    guests={guests}
                    currentMonthKey={currentMonthKey}
                    isMonthly={isMonthly}
                    compact={compact}
                    onAddRoomCard={handleLocalAddRoomCard}
                    markCategoryDirty={() => setHasLocalEdits(true)}
                    showAvailability={effectiveShowAvailability}
                  />

                  {formErrors.rooms && (
                    <p className="text-[11.5px] font-semibold text-rose-700 bg-rose-50/95 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      {formErrors.rooms}
                    </p>
                  )}
                </div>

                </div>

                {/* Lower Section: Clean White (Category Photos) */}
                <div className="p-3.5 sm:p-4 pt-2.5 space-y-3 bg-white w-full">
                  {/* 4. Category Media Photos (16:9 only, Max 3) */}
                  <HostCategoryMediaFeatures
                    rate={activeRate}
                    categoryIndex={modalIndex}
                    onUpdateCategory={(idx, fieldOrValue, maybeValue) => {
                      if (
                        fieldOrValue &&
                        typeof fieldOrValue === 'object' &&
                        ('photos' in fieldOrValue || 'images' in fieldOrValue)
                      ) {
                        clearFormError('photos');
                      }
                      updateLocalCategory(idx, fieldOrValue, maybeValue);
                    }}
                    markCategoryDirty={() => setHasLocalEdits(true)}
                  />
                  {formErrors.photos && (
                    <p className="text-[11.5px] font-semibold text-rose-700 bg-rose-50/95 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      {formErrors.photos}
                    </p>
                  )}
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

                <button
                  type="button"
                  disabled={isSavingCategory}
                  onClick={handleSaveClick}
                  className="h-11 sm:h-12 px-8 sm:px-9 rounded-full bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold text-[14.5px] sm:text-[15.5px] transition-all cursor-pointer shadow-md whitespace-nowrap leading-none shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSavingCategory ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>

          {customPromptOpen && (
            <InstantDialog
              label="Custom Room Category"
              onDismiss={() => {
                setCustomPromptOpen(false);
                setCustomPromptError('');
              }}
              className="w-[calc(100%-2rem)] max-w-sm"
              backdrop="backdrop:bg-[#121418]/65 backdrop:backdrop-blur-xs"
            >
              <form
                onSubmit={handleCustomPromptSubmit}
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-white rounded-3xl shadow-[0_25px_60px_rgba(0,0,0,0.45)] border border-white/30 overflow-hidden"
              >
                <div
                  style={{
                    background: 'linear-gradient(180deg, #5b9fe3 0%, #3ca0ea 100%)',
                  }}
                  className="px-4 py-3 sm:py-3.5 border-b border-white/20 flex items-center justify-center"
                >
                  <h3 className="text-[17px] sm:text-[18px] font-bold text-white tracking-tight leading-none text-center drop-shadow-xs">
                    Custom Room Category
                  </h3>
                </div>

                <div className="p-4 sm:p-5 space-y-3.5 bg-white">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="custom-room-category-name"
                      className="block text-[12.5px] font-bold text-slate-700 tracking-tight"
                    >
                      Room Category Name
                    </label>
                    <input
                      id="custom-room-category-name"
                      type="text"
                      value={customNameDraft}
                      onChange={(e) => {
                        const textOnly = e.target.value.replace(/[^a-zA-Z0-9\s-]/g, '');
                        setCustomNameDraft(textOnly);
                        if (customPromptError) setCustomPromptError('');
                      }}
                      placeholder="Enter category name (e.g. Deluxe Suite)"
                      maxLength={40}
                      autoFocus
                      className={`w-full h-11 sm:h-11.5 rounded-xl px-3.5 text-[13.5px] sm:text-[14.5px] font-semibold text-slate-900 bg-white border transition-all shadow-sm focus:outline-none ${
                        customPromptError
                          ? 'border-rose-400 ring-2 ring-rose-200'
                          : 'border-slate-200 focus:border-sky-400 focus:ring-2 focus:ring-sky-100'
                      }`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[12.5px] font-bold text-slate-700 tracking-tight">
                      Capacity
                    </span>
                    <div className="w-full h-11 sm:h-11.5 rounded-xl px-1.5 flex items-center justify-between bg-slate-50 border border-slate-200 shadow-inner">
                      <button
                        type="button"
                        disabled={customCapacityDraft <= 1}
                        onClick={() => setCustomCapacityDraft((c) => Math.max(1, (Number(c) || 1) - 1))}
                        className="w-9 h-9 sm:w-9.5 sm:h-9.5 flex items-center justify-center rounded-full bg-transparent text-slate-800 hover:text-black hover:bg-white transition-transform duration-100 cursor-pointer active:scale-90 touch-manipulation disabled:opacity-25 disabled:cursor-not-allowed shrink-0"
                        title="Decrease capacity"
                      >
                        <Minus className="w-5 h-5 sm:w-5.5 sm:h-5.5 stroke-[2.8]" />
                      </button>
                      <span className="text-[17px] sm:text-[18px] font-extrabold text-slate-900 text-center select-none min-w-[20px] leading-none">
                        {customCapacityDraft}
                      </span>
                      <button
                        type="button"
                        disabled={customCapacityDraft >= 10}
                        onClick={() => setCustomCapacityDraft((c) => Math.min(10, (Number(c) || 1) + 1))}
                        className="w-9 h-9 sm:w-9.5 sm:h-9.5 flex items-center justify-center rounded-full bg-transparent text-slate-800 hover:text-black hover:bg-white transition-transform duration-100 cursor-pointer active:scale-90 touch-manipulation disabled:opacity-25 disabled:cursor-not-allowed shrink-0"
                        title="Increase capacity"
                      >
                        <Plus className="w-5 h-5 sm:w-5.5 sm:h-5.5 stroke-[2.8]" />
                      </button>
                    </div>
                  </div>

                  {customPromptError && (
                    <p className="text-[11.5px] font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                      {customPromptError}
                    </p>
                  )}
                </div>

                <div className="px-4 sm:px-5 pb-4 sm:pb-5 bg-white flex justify-end">
                  <button
                    type="submit"
                    className="h-11 sm:h-11.5 px-8 rounded-full bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold text-[14px] sm:text-[14.5px] transition-all cursor-pointer shadow-md whitespace-nowrap leading-none shrink-0"
                  >
                    Enter
                  </button>
                </div>
              </form>
            </InstantDialog>
          )}
          </InstantDialog>
        );
      })()}
    </>
  );
}
