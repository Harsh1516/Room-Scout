import { Plus } from 'lucide-react';
import HostRoomCategories from '../HostRoomCategories';
import { ErrorBoundary } from '../../common/ErrorBoundary';

export function UploadRoomsPricingTab({
 formData,
 setFormData,
 fieldErrors = {},
 maxDescriptionChars = 200,
 selectedCategoryIndex,
 onSelectCategoryIndex,
 onAddCategory,
 onRemoveCategory,
 onCommitCategory,
 onApplyCategoryEdit,
 onUpdateCategory,
 collapsedCategories,
 onToggleCollapseCategory,
 selectedRoomCardId,
 selectedRoomNumber,
 onSelectRoomCardId,
 onAddRoomCard,
 onRemoveRoomCard,
 onUpdateRoomNumber,
 onUpdateRoomCapacity,
 isRoomCountLocked = false,
}) {
 const descLength = (formData.description || '').length;
 const addRoomTypeBtnClass = 'min-h-[46px] sm:min-h-[48px] px-6 sm:px-7 py-2.5 rounded-full bg-[#1f1b16] hover:bg-black active:scale-95 text-white font-bold text-[14px] sm:text-[15px] tracking-tight border border-black/10 shadow-[0_6px_16px_rgba(31,27,22,0.22)] transition-all cursor-pointer inline-flex items-center justify-center gap-2 shrink-0 select-none';

 return (
 <div
 className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start"
 >
 {/* ── LEFT SIDE: Room Types & Inventory (7 cols on lg) ── */}
 <div className="lg:col-span-7 flex flex-col space-y-4 min-w-0">
 {/* Mobile-Only Heading (Outside, Centered with comfortable spacing) */}
 <div className="md:hidden text-center px-1 mb-3 sm:mb-4">
 <h2 className="text-[22px] font-bold text-slate-900 tracking-tight">
 Room Categories & Rates
 </h2>
 </div>

 {/* Card Body: Purple on Mobile, Clean White/Dark on Desktop */}
 <section className="rounded-2xl sm:rounded-3xl border shadow-lg transition-colors
 max-md:bg-white/85 max-md:backdrop-blur-xl max-md:border max-md:border-white/95 max-md:p-4.5 max-md:shadow-[0_12px_32px_-4px_rgba(14,116,144,0.07),0_2px_8px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)]
 md:bg-white md:border-slate-200/90 md:p-5 md:sm:p-5.5 md:shadow-black/5"
 >
 {/* Mobile Header Inside Card: + Add Room Type in Top Right Corner */}
 <div className="flex md:hidden items-center justify-end pb-3.5 mb-3 border-b border-slate-100">
 <button
 type="button"
 data-host-field="roomRates price rateUnit"
 onClick={onAddCategory}
 className={addRoomTypeBtnClass}
 >
 <Plus className="w-4.5 h-4.5 stroke-[2.6] shrink-0" />
 <span>Add Room Type</span>
 </button>
 </div>

 {/* Desktop-Only Header Inside Card */}
 <div className="hidden md:flex items-center justify-center min-h-[52px] pb-4 mb-4 border-b border-slate-100 text-center relative">
 <h2 className="text-lg sm:text-xl font-medium text-[#1f1b16] tracking-tight">
 Room Categories & Rates
 </h2>

 <button
 type="button"
 data-host-field="roomRates price rateUnit"
 onClick={onAddCategory}
 className={`${addRoomTypeBtnClass} absolute right-0 top-1/2 -translate-y-1/2`}
 title="Add a new room category"
 >
 <Plus className="w-4.5 h-4.5 stroke-[2.6] shrink-0" />
 <span>Add Room Type</span>
 </button>
 </div>

 {/* Render Room Categories Editor Component */}
 {fieldErrors.roomRates && !formData.roomRates?.some(rate => rate && !rate._isDraft && rate.type?.trim()) && (
   <p role="alert" className="mb-3 text-xs font-medium text-rose-600">{fieldErrors.roomRates}</p>
 )}
 {fieldErrors.rooms && !formData.rooms?.some(room => room?.roomNumber?.trim()) && (
   <p role="alert" className="mb-3 text-xs font-medium text-rose-600">Open a room category and add at least one room number.</p>
 )}
 <div className="w-full">
 <ErrorBoundary>
 <HostRoomCategories
 isUploadForm={true}
 showAvailability={false}
 propertyType={formData?.propertyType || formData?.type || 'PG'}
 roomRates={formData.roomRates || []}
 rooms={formData.rooms || []}
 selectedCategoryIndex={selectedCategoryIndex}
 onSelectCategoryIndex={onSelectCategoryIndex}
 onAddCategory={onAddCategory}
 onRemoveCategory={onRemoveCategory}
 onApplyCategoryEdit={onApplyCategoryEdit}
 onUpdateCategory={onUpdateCategory}
 onSaveCategory={(categoryIdx) => {
 const targetIdx = typeof categoryIdx === 'number' ? categoryIdx : selectedCategoryIndex;
 if (typeof onCommitCategory === 'function') {
 onCommitCategory(targetIdx);
 }
 if (typeof onToggleCollapseCategory === 'function') {
 onToggleCollapseCategory(targetIdx);
 }
 }}
 collapsedCategories={collapsedCategories}
 onToggleCollapseCategory={onToggleCollapseCategory}
 selectedRoomCardId={selectedRoomCardId}
 selectedRoomNumber={selectedRoomNumber}
 onSelectRoomCardId={onSelectRoomCardId}
 onAddRoomCard={onAddRoomCard}
 onRemoveRoomCard={onRemoveRoomCard}
 onUpdateRoomNumber={onUpdateRoomNumber}
 onUpdateRoomCapacity={onUpdateRoomCapacity}
 compact={true}
 isRoomCountLocked={isRoomCountLocked}
 />
 </ErrorBoundary>
 </div>
 </section>
 </div>

 {/* ── RIGHT SIDE: Property Description & Review (5 cols on lg) ── */}
 <div className="lg:col-span-5 flex flex-col space-y-4 lg:sticky lg:top-4 min-w-0">
 {/* Mobile-Only Heading (Outside, Centered with comfortable spacing) */}
 <div className="md:hidden text-center px-1 mb-3 sm:mb-4 mt-5 sm:mt-6">
 <h2 className="text-[22px] font-bold text-slate-900 tracking-tight">
 Property Description
 </h2>
 </div>

 {/* Card Body: Purple on Mobile, Clean White/Dark on Desktop */}
 <section className="rounded-2xl sm:rounded-3xl border shadow-lg space-y-4 transition-colors
 max-md:bg-white/85 max-md:backdrop-blur-xl max-md:border max-md:border-white/95 max-md:p-4.5 max-md:shadow-[0_12px_32px_-4px_rgba(14,116,144,0.07),0_2px_8px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)]
 md:bg-white md:border-slate-200/90 md:p-5 md:sm:p-5.5 md:shadow-black/5"
 >
 {/* Desktop-Only Heading Inside Card */}
 <div className="hidden md:block pb-3 border-b border-slate-100 text-center relative">
 <h3 className="text-base sm:text-lg font-medium text-[#1f1b16] tracking-tight">
 Property Description
 </h3>

 <span
 className={`hidden sm:inline-flex px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold absolute right-0 top-0 ${
 descLength >= maxDescriptionChars
 ? 'bg-rose-500/10 text-rose-600 font-medium border border-rose-500/20'
 : 'bg-slate-100 text-slate-600'
 }`}
 >
 {descLength} / {maxDescriptionChars}
 </span>
 </div>

 <div className="space-y-2">
 <textarea
   data-host-field="description"
 rows={4}
 maxLength={maxDescriptionChars}
 value={formData.description || ''}
 onChange={(e) => {
 const val = e.target.value.slice(0, maxDescriptionChars);
 setFormData({ ...formData, description: val });
 }}
 placeholder="Describe your stay (e.g. Spacious and quiet stay with high-speed Wi-Fi, attached washrooms, and hygienic home-cooked meals)..."
 className={`w-full p-4 rounded-xl border text-[14px] sm:text-base md:text-xs focus:outline-none transition-all resize-none leading-relaxed
 max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
 md:bg-[#f7f4ee]/70 md:text-[#1f1b16] md:placeholder-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 ${
 fieldErrors.description
 ? 'border-rose-400/60 focus:border-rose-400/60 ring-2 ring-rose-500/20 bg-rose-500/10'
 : 'border-slate-300/80 md:border-slate-200'
 }`}
 />
 {fieldErrors.description && (
 <p className="text-xs text-rose-500 font-medium pl-1">{fieldErrors.description}</p>
 )}
 <div className="flex justify-end pr-1 md:hidden">
 <span className="text-[11.5px] font-mono text-slate-400">
 {descLength} / {maxDescriptionChars}
 </span>
 </div>
 </div>
 </section>
 </div>
 </div>
 );
}

export default UploadRoomsPricingTab;
