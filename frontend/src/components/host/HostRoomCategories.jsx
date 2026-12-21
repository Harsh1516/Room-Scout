import { useMemo, useState, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';
import { toast } from '../../context/ToastContext';
import {
  isMonthlyRateUnit,
  isRoomMatchingCategory,
  isRoomOccupiedInMonth,
  getUpcoming30Days,
} from '../../utils/dateUtils';
import { isRoomOccupiedOnDate } from './roomOccupancyUtils';
import { HostRoomCategoryViewer } from './HostRoomCategoryViewer';
import { HostRoomCategoryEditModal } from './HostRoomCategoryEditModal';

export default function HostRoomCategories({
 roomRates = [],
 rooms = [],
 guests = [],
 todayISO,
 selectedCategoryIndex = 0,
 onSelectCategoryIndex,
 onAddCategory,
 onRemoveCategory,
 onUpdateCategory,
 onSaveCategory,
 selectedRoomCardId,
 selectedRoomNumber,
 onSelectRoomCardId,
 onAddRoomCard,
 onRemoveRoomCard,
 onUpdateRoomNumber,
 onUpdateRoomCapacity,
 compact = false,
 roundedTop = true,
 propertyType = 'PG',
  allowEdit = true,
  subTab = null,
  getRoomRequestCount = null,
  getCategoryRequestTotal = null,
  isUploadForm = false,
  showAvailability = true,
}) {
  const effectiveShowAvailability = !isUploadForm && showAvailability !== false;
 const normType = String(propertyType || 'PG').trim().toUpperCase();
 const isPg = normType === 'PG' || normType === 'HOSTEL';
 const [confirmDeleteCatIdx, setConfirmDeleteCatIdx] = useState(null);
	const [activeModalCategoryIndex, setActiveModalCategoryIndex] = useState(
		!allowEdit ? (selectedCategoryIndex ?? 0) : null
	);

  // Compact horizontal room cards scroll indicator state (Pic 2 indicator)
	useEffect(() => {
		if (!allowEdit && typeof selectedCategoryIndex === 'number' && selectedCategoryIndex >= 0) {
			setActiveModalCategoryIndex(selectedCategoryIndex);
		} else if (!allowEdit && activeModalCategoryIndex === null && (roomRates?.length || 0) > 0) {
			setActiveModalCategoryIndex(0);
		}
	}, [selectedCategoryIndex, allowEdit, roomRates]);

	// Automatically open the centered modal window whenever a new category is added
	const [prevRatesLength, setPrevRatesLength] = useState(roomRates.length);
	if (roomRates.length !== prevRatesLength) {
		const wasAdded = roomRates.length > prevRatesLength;
		setPrevRatesLength(roomRates.length);
		if (wasAdded) {
			setActiveModalCategoryIndex(roomRates.length - 1);
		} else if (activeModalCategoryIndex !== null && activeModalCategoryIndex >= roomRates.length) {
			setActiveModalCategoryIndex(null);
		}
	}

	// Close centered category tab modal on Escape key press
	useEffect(() => {
		if (activeModalCategoryIndex === null || !allowEdit) return;
		const handleKeyDown = (e) => {
			if (e.key === "Escape") {
				setActiveModalCategoryIndex(null);
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [activeModalCategoryIndex]);
 const [dirtyCategories, setDirtyCategories] = useState({});
 const [customModeMap, setCustomModeMap] = useState({});
 const [updatingCategoryIdx, setUpdatingCategoryIdx] = useState(null);
 const [savedSnapshots, setSavedSnapshots] = useState({});
 const currentMonthKey = useMemo(() => new Date().toISOString().slice(0, 7), []);

 // Helper to compute a signature of a category and its rooms (independent of temporary vs MongoDB IDs)
 const getCategorySignature = useCallback((r, mRooms) => {
 return JSON.stringify({
 type: String(r?.type || '').trim(),
 price: String(r?.price || '').replace(/[^0-9]/g, ''),
 rateUnit: String(r?.rateUnit || '').trim(),
 capacity: Number(r?.capacity) || 1,
 photos: Array.isArray(r?.photos) ? r.photos.map((p) => ({ label: p?.label, urlLen: p?.url?.length || 0 })) : 0,
 rooms: (mRooms || [])
 .map((rm) => ({
 roomNumber: String(rm.roomNumber || '').trim(),
 capacity: Number(rm.capacity) || 1,
 }))
 .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber)),
 });
 }, []);

 // Initialize baseline snapshots once when roomRates/rooms are loaded
 const [prevRoomRates, setPrevRoomRates] = useState(roomRates);
 const [prevRooms, setPrevRooms] = useState(rooms);
 if (prevRoomRates !== roomRates || prevRooms !== rooms) {
 setPrevRoomRates(roomRates);
 setPrevRooms(rooms);
 if (Array.isArray(roomRates) && roomRates.length > 0) {
 setSavedSnapshots((prev) => {
 let changed = false;
 const next = { ...prev };
 roomRates.forEach((r, idx) => {
 if (!r) return;
 const k = r._id || `rate_${idx}_${r.type || ''}`;
 // Only set baseline if it has NOT been set yet.
 if (!next[k] && !next[idx]) {
 const mRooms = (Array.isArray(rooms) ? rooms : []).filter((rm) =>
 isRoomMatchingCategory(rm, r, idx, roomRates)
 );
 const sig = getCategorySignature(r, mRooms);
 next[k] = sig;
 next[idx] = sig;
 changed = true;
 }
 });
 return changed ? next : prev;
 });
 }
 }

 const markCategoryDirty = useCallback((catIdx) => {
 setDirtyCategories((prev) => ({ ...prev, [catIdx]: true }));
 }, []);

 const handleUpdateCategoryClick = async (idx) => {
 const targetRate = roomRates[idx];
 if (!targetRate) return;
 const rowKey = targetRate._id || `rate_${idx}_${targetRate.type || ''}`;

 setUpdatingCategoryIdx(idx);
 try {
 let savedHost = null;
 if (typeof onSaveCategory === 'function') {
 savedHost = await onSaveCategory(idx);
 }

 const effectiveRate = savedHost?.roomRates?.[idx] || targetRate;
 const effectiveRooms = Array.isArray(savedHost?.rooms) ? savedHost.rooms : rooms;

 const currentRateRooms = effectiveRooms.filter((rm) =>
 isRoomMatchingCategory(rm, effectiveRate, idx, savedHost?.roomRates || roomRates)
 );

 const updatedSig = getCategorySignature(effectiveRate, currentRateRooms);
 setSavedSnapshots((prev) => ({
 ...prev,
 [rowKey]: updatedSig,
 [idx]: updatedSig,
 }));

 setDirtyCategories((prev) => {
 const next = { ...prev };
 delete next[idx];
 return next;
 });
 } catch (err) {
 console.error('Failed to update category:', err);
 toast.error('Failed to update category');
 } finally {
 setUpdatingCategoryIdx(null);
 }
 };

 useEffect(() => {
 if (confirmDeleteCatIdx === null) return;
 const handleKeyDown = (e) => {
 if (e.key === 'Escape') {
 setConfirmDeleteCatIdx(null);
 }
 };
 window.addEventListener('keydown', handleKeyDown);
 return () => window.removeEventListener('keydown', handleKeyDown);
 }, [confirmDeleteCatIdx]);

 const categoryStatsMap = useMemo(() => {
  const map = {};
  const safeRooms = Array.isArray(rooms) ? rooms : [];
  const safeRates = Array.isArray(roomRates) ? roomRates : [];
  const upcoming30Days = getUpcoming30Days();

  safeRates.forEach((rate, idx) => {
    if (!rate) return;
    const matchingRooms = safeRooms.filter((r) =>
      isRoomMatchingCategory(r, rate, idx, safeRates)
    );

    const isMonthly = isMonthlyRateUnit(rate.rateUnit);
    const totalCount = matchingRooms.length;

    if (isMonthly) {
      // Per month: availability based on current month only
      const availableCount = matchingRooms.filter((r) =>
        !isRoomOccupiedInMonth(r, currentMonthKey, guests)
      ).length;
      map[idx] = {
        totalCount,
        availableCount,
        occupiedCount: totalCount - availableCount,
        isMonthly: true,
      };
    } else {
      // Per night: availability based on next 30 days
      const totalSlots = matchingRooms.length * upcoming30Days.length;
      let totalBookedDays = 0;
      matchingRooms.forEach((r) => {
        totalBookedDays += upcoming30Days.filter((d) =>
          isRoomOccupiedOnDate(r, d.fullISO, guests)
        ).length;
      });
      const percentFull = totalSlots > 0 ? Math.round((totalBookedDays / totalSlots) * 100) : 0;
      map[idx] = {
        totalCount,
        percentFull,
        isMonthly: false,
      };
    }
  });

  return map;
 }, [roomRates, rooms, guests, currentMonthKey]);

   const safeRoomRates = Array.isArray(roomRates) ? roomRates.filter(Boolean) : [];

  if (!allowEdit) {
    return (
      <HostRoomCategoryViewer
        safeRoomRates={safeRoomRates}
        rooms={rooms}
        guests={guests}
        todayISO={todayISO}
        selectedCategoryIndex={selectedCategoryIndex}
        activeModalCategoryIndex={activeModalCategoryIndex}
        setActiveModalCategoryIndex={setActiveModalCategoryIndex}
        onSelectCategoryIndex={onSelectCategoryIndex}
        selectedRoomCardId={selectedRoomCardId}
        selectedRoomNumber={selectedRoomNumber}
        onSelectRoomCardId={onSelectRoomCardId}
        compact={compact}
        roundedTop={roundedTop}
        isPg={isPg}
        subTab={subTab}
        getRoomRequestCount={getRoomRequestCount}
        getCategoryRequestTotal={getCategoryRequestTotal}
        effectiveShowAvailability={effectiveShowAvailability}
        categoryStatsMap={categoryStatsMap}
        currentMonthKey={currentMonthKey}
      />
    );
  }

  const categoriesToRender = safeRoomRates.map((rate, idx) => ({ rate, originalIndex: idx }));

 return (
 <div className="w-full relative flex flex-col justify-center my-auto min-h-full">
 {safeRoomRates.length > 0 ? (
 <div className={`${compact ? 'space-y-2.5' : 'space-y-3.5'} w-full flex flex-col justify-center my-auto`}>
 {categoriesToRender.map(({ rate, originalIndex: index }) => {
					const rawPrice = String(rate?.price || '').replace(/[^0-9]/g, '');
					const rowKey = rate._id || `rate_${index}`;
					const stats = categoryStatsMap[index] || { totalCount: 0, availableCount: 0, occupiedCount: 0 };
					const matchingRooms = (Array.isArray(rooms) ? rooms : []).filter((r) =>
						isRoomMatchingCategory(r, rate, index, safeRoomRates)
					);
					const currentSig = getCategorySignature(rate, matchingRooms);
					const baselineSig = savedSnapshots[rowKey] || savedSnapshots[index];
					const isCategoryDirty = Boolean(dirtyCategories[index] || (baselineSig && baselineSig !== currentSig));

					return (
						<div
							key={rowKey}
							onClick={() => {
								if (confirmDeleteCatIdx !== null && confirmDeleteCatIdx !== index) setConfirmDeleteCatIdx(null);
								onSelectCategoryIndex(index);
								setActiveModalCategoryIndex(index);
							}}
							className="w-full flex flex-col rounded-2xl sm:rounded-3xl overflow-hidden transition-all border bg-sky-50/85 max-md:backdrop-blur-md border-sky-200/85 shadow-xs hover:bg-sky-100/70 hover:border-sky-300 hover:shadow-md cursor-pointer group select-none active:scale-[0.99]"
						>
							<div className="px-4 sm:px-5 py-3 sm:py-3.5 flex flex-col gap-2">
								{/* Row 1: Category Name on Left, Cross Button on Right */}
								<div className="flex items-center justify-between gap-3 w-full">
									<div className="flex items-center gap-2 min-w-0">
										<h2 className="text-[15.5px] sm:text-[16px] font-bold text-slate-900 truncate tracking-tight">
											{rate.type || 'Unnamed Category'}
										</h2>
										<span className="text-[11px] font-medium text-slate-500 group-hover:text-slate-700 transition-colors shrink-0">
											{allowEdit ? '(Click to edit)' : '(Click to view rooms)'}
										</span>
									</div>

									{allowEdit && (
									<button
										type="button"
										onClick={(e) => {
											e.stopPropagation();
											setConfirmDeleteCatIdx(index);
										}}
										className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer shrink-0 active:scale-95"
										title="Remove category"
									>
										<span className="material-symbols-outlined text-[18px]">close</span>
									</button>
									)}
								</div>

								{/* Row 2: Price on Left, Tags on Right */}
								<div className="flex items-center justify-between gap-2 w-full pt-0.5">
									<div className="flex items-center gap-1.5 min-w-0">
										{rate.price ? (
											<span className="text-[13px] font-bold text-emerald-700 truncate tracking-tight">
												₹{rawPrice} {rate.rateUnit === '/month' ? (isPg ? '/person/month' : '/month') : (rate.rateUnit || '/night')}
											</span>
										) : (
											<span className="text-[12px] font-medium text-slate-400 italic">
												No price set
											</span>
										)}
									</div>

									<div className="flex items-center gap-2 shrink-0">
										{isCategoryDirty && (
											<span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80 flex items-center gap-1 leading-normal">
												<span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
												<span>Unsaved</span>
											</span>
										)}

										<span
											className="h-6 px-2.5 text-[10.5px] rounded-full bg-white border border-sky-200/80 text-slate-700 font-medium shadow-2xs select-none flex items-center justify-center whitespace-nowrap"
											title={
												isMonthlyRateUnit(rate.rateUnit)
													? `${stats.availableCount || 0} of ${stats.totalCount || 0} rooms are available this month`
													: `${stats.percentFull ?? 0}% full over the next 30 days`
											}
										>
											{isMonthlyRateUnit(rate.rateUnit)
												? `${stats.availableCount || 0}/${stats.totalCount || 0} Avail.`
												: `${stats.percentFull ?? 0}% Full.`}
										</span>
									</div>
								</div>
							</div>
						</div>
					);
				})}
 </div>
 ) : (
 <div className="flex flex-col items-center justify-center min-h-[200px] sm:min-h-[320px] rounded-2xl sm:rounded-3xl border border-dashed border-slate-300 bg-white/70 text-center p-5 sm:p-8 space-y-3 sm:space-y-4 shadow-xl">
 <span className="material-symbols-outlined text-[36px] text-slate-400 mx-auto">bedroom_parent</span>
 <div className="space-y-1">
 <p className="text-sm font-semibold text-slate-800">No Room Categories Yet</p>
 <p className="text-xs text-slate-500 max-w-xs mx-auto">
 Click &quot;+ Add Room Type&quot; above or use the button below to create your first category.
 </p>
 </div>
 {allowEdit && (
          <button
 type="button"
 onClick={onAddCategory}
 className="min-h-[46px] sm:min-h-[48px] px-6 sm:px-7 py-2.5 rounded-full bg-[#1f1b16] hover:bg-black text-white text-[14px] sm:text-[15px] font-bold tracking-tight border border-black/10 transition-all cursor-pointer shadow-[0_6px_16px_rgba(31,27,22,0.22)] active:scale-95 inline-flex items-center justify-center gap-2 shrink-0 select-none"
 >
 <Plus className="w-4.5 h-4.5 stroke-[2.6] shrink-0" />
 <span>Add Room Type</span>
 </button>
          )}
 </div>
 )}

 
      {/* ── CENTERED TAB MODAL WINDOW: Opens in center of screen when adding or clicking a category ── */}
      {/* ── FULL CONFIGURATION MODAL WINDOW: For allowEdit === true (e.g. Upload wizard) ── */}
      <HostRoomCategoryEditModal
        safeRoomRates={safeRoomRates}
        activeModalCategoryIndex={activeModalCategoryIndex}
        setActiveModalCategoryIndex={setActiveModalCategoryIndex}
        rooms={rooms}
        guests={guests}
        todayISO={todayISO}
        isPg={isPg}
        customModeMap={customModeMap}
        setCustomModeMap={setCustomModeMap}
        getCategorySignature={getCategorySignature}
        savedSnapshots={savedSnapshots}
        dirtyCategories={dirtyCategories}
        markCategoryDirty={markCategoryDirty}
        onUpdateCategory={onUpdateCategory}
        onSelectCategoryIndex={onSelectCategoryIndex}
        selectedRoomCardId={selectedRoomCardId}
        selectedRoomNumber={selectedRoomNumber}
        onSelectRoomCardId={onSelectRoomCardId}
        onAddRoomCard={onAddRoomCard}
        onRemoveRoomCard={onRemoveRoomCard}
        onUpdateRoomNumber={onUpdateRoomNumber}
        onUpdateRoomCapacity={onUpdateRoomCapacity}
        onSaveCategory={onSaveCategory}
        updatingCategoryIdx={updatingCategoryIdx}
        handleUpdateCategoryClick={handleUpdateCategoryClick}
        currentMonthKey={currentMonthKey}
        compact={compact}
        effectiveShowAvailability={effectiveShowAvailability}
      />

      {confirmDeleteCatIdx !== null && roomRates[confirmDeleteCatIdx] && typeof document !== 'undefined' && createPortal(
 <div
 className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 animate-in fade-in duration-200"
 onClick={() => setConfirmDeleteCatIdx(null)}
 >
 <div
 className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150"
 onClick={(e) => e.stopPropagation()}
 >
 <div className="flex flex-col items-center text-center space-y-3">
 <svg className="w-10 h-10 text-rose-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75}>
 <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
 </svg>

 <div className="space-y-1">
 <h3 className="text-base sm:text-lg font-medium text-[#1f1b16]">
 Delete &quot;{roomRates[confirmDeleteCatIdx]?.type || 'Room Category'}&quot;?
 </h3>
 <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
 This will permanently delete this room category and all its data.
 </p>
 </div>

 {(() => {
 const targetRate = roomRates[confirmDeleteCatIdx];
 const matchingRooms = (rooms || []).filter((r) =>
 isRoomMatchingCategory(r, targetRate, confirmDeleteCatIdx, roomRates)
 );
 const roomNums = matchingRooms.map((r) => r.roomNumber).filter(Boolean);

 return (
 <div className="w-full text-left bg-rose-50 border border-rose-200 rounded-2xl p-3.5 space-y-2 text-xs text-rose-700">
 <div className="flex items-center gap-1.5 font-semibold">
 <svg className="w-4 h-4 text-rose-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
 <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
 </svg>
 Permanent Deletion Warning:
 </div>
 <ul className="list-disc list-inside space-y-1 text-[11.5px] leading-relaxed text-slate-600">
 <li>
 All <strong>{matchingRooms.length} room card{matchingRooms.length === 1 ? '' : 's'}</strong>
 {roomNums.length > 0 ? ` (Rooms: ${roomNums.join(', ')})` : ''} will be permanently removed.
 </li>
 <li>
 All associated bookings, calendar schedules, and guest reservations will be permanently deleted from the database.
 </li>
 </ul>
 </div>
 );
 })()}
 </div>

 <div className="flex items-center gap-3 pt-2 w-full">
 <button
 type="button"
 onClick={() => setConfirmDeleteCatIdx(null)}
 className="flex-1 min-h-[48px] px-5 py-3 rounded-full border border-slate-200 bg-slate-100 hover:bg-slate-200 text-slate-800 text-base font-semibold transition-all cursor-pointer active:scale-95 disabled:opacity-50"
 >
 Cancel
 </button>
 <button
 type="button"
 onClick={() => {
 const idx = confirmDeleteCatIdx;
 setConfirmDeleteCatIdx(null);
 onRemoveCategory(idx);
 }}
 className="flex-1 min-h-[48px] px-5 py-3 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-base font-semibold transition-all cursor-pointer shadow-lg shadow-rose-600/30 flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-75"
 >
 Delete
 </button>
 </div>
 </div>
 </div>,
 document.body
 )}
 </div>
 );
}