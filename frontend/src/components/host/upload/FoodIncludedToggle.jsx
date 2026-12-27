import { motion } from 'framer-motion';
import { Utensils, UtensilsCrossed, Plus, X, ImagePlus } from 'lucide-react';
import { compressImage, getImageSize, formatMemorySize } from '../../../utils/imageUtils';

const MEAL_PLAN_TYPES = new Set(['pg', 'independent room']);
const MENU_ONLY_TYPES = new Set(['hotel', 'homestay']);

const FOOD_OPTIONS = [
  { label: 'No', value: false, icon: UtensilsCrossed },
  { label: 'Yes', value: true, icon: Utensils },
];

const MEAL_TIME_OPTIONS = ['2 Time', '3 Time', '4 Time'];

export function FoodIncludedToggle({
  propertyType,
  foodIncluded = false,
  foodPlans = [],
  foodMenuPhoto = '',
  foodMenuPhotos = [],
  fieldErrors = {},
  setFieldErrors,
  onChange,
  onFoodPlansChange,
  onFoodMenuPhotoChange,
  onFoodMenuPhotosChange,
}) {
  const normType = String(propertyType || '').trim().toLowerCase();
  const isMealPlanType = MEAL_PLAN_TYPES.has(normType);
  const isMenuOnlyType = MENU_ONLY_TYPES.has(normType);
  if (!isMealPlanType && !isMenuOnlyType) {
    return null;
  }

  const plans = Array.isArray(foodPlans) && foodPlans.length > 0
    ? foodPlans
    : [{ times: '3 Time', price: '' }];

  const clearFoodError = (key) => {
    if (fieldErrors?.[key] && setFieldErrors) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleToggle = (val) => {
    onChange?.(val);
    if (!val) {
      clearFoodError('foodMenuPhoto');
      clearFoodError('foodPlans');
    } else if (isMenuOnlyType) {
      clearFoodError('foodPlans');
      if (Array.isArray(foodPlans) && foodPlans.length > 0) {
        onFoodPlansChange?.([]);
      }
    } else if (!Array.isArray(foodPlans) || foodPlans.length === 0) {
      onFoodPlansChange?.([{ times: '3 Time', price: '' }]);
    }
  };

  const handleUpdatePlan = (index, patch) => {
    const next = plans.map((plan, i) => (i === index ? { ...plan, ...patch } : plan));
    onFoodPlansChange?.(next);
    if (next.some((p) => Number(String(p.price || 0).replace(/[^0-9]/g, '')) > 0)) {
      clearFoodError('foodPlans');
    }
  };

  const handleAddPlan = () => {
    const usedTimes = new Set(plans.map((p) => p.times));
    const nextDefaultTime = MEAL_TIME_OPTIONS.find((t) => !usedTimes.has(t)) || '3 Time';
    onFoodPlansChange?.([...plans, { times: nextDefaultTime, price: '' }]);
  };

  const handleRemovePlan = (index) => {
    if (plans.length <= 1) return;
    onFoodPlansChange?.(plans.filter((_, i) => i !== index));
  };

  const menuPhotosList =
    Array.isArray(foodMenuPhotos) && foodMenuPhotos.length > 0
      ? foodMenuPhotos.slice(0, 4)
      : (foodMenuPhoto ? [foodMenuPhoto] : []);

  const readCompressedFile = async (file) => {
    try {
      const compressed = await compressImage(file, { maxDim: 1400, quality: 0.82 });
      if (compressed) return compressed;
    } catch {
      // fallback to FileReader below
    }
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  };

  const handleMenuFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const result = await readCompressedFile(file);
    if (result) {
      onFoodMenuPhotoChange?.(result);
      clearFoodError('foodMenuPhoto');
    }
  };

  const handleMultiMenuFilesChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    const remaining = Math.max(0, 4 - menuPhotosList.length);
    if (remaining <= 0) return;
    const selected = files.slice(0, remaining);
    const encoded = (await Promise.all(selected.map(readCompressedFile))).filter(Boolean);
    if (encoded.length > 0) {
      onFoodMenuPhotosChange?.([...menuPhotosList, ...encoded].slice(0, 4));
      clearFoodError('foodMenuPhoto');
    }
  };

  const handleRemoveMenuPhotoAt = (idx) => {
    const next = menuPhotosList.filter((_, i) => i !== idx);
    onFoodMenuPhotosChange?.(next);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-3">
        <div className="flex-1 min-w-0 space-y-2">
          <label className="block text-xs sm:text-sm md:text-[11px] font-bold uppercase tracking-wider max-md:text-slate-800 md:text-slate-700">
            {isMenuOnlyType ? 'Food Available' : 'Food Included'}
          </label>

          <div
            data-host-field="foodIncluded"
            className="relative w-full rounded-[28px] sm:rounded-3xl md:rounded-2xl p-1.5 border grid grid-cols-2 gap-0 select-none overflow-hidden transition-colors max-md:bg-slate-200/50 max-md:backdrop-blur-sm max-md:border-slate-300/60 md:bg-slate-100/80 md:border-slate-200/90 shadow-inner md:shadow-xs"
            style={{ WebkitTapHighlightColor: 'transparent' }}
          >
            {FOOD_OPTIONS.map((opt) => {
              const isSelected = Boolean(foodIncluded) === opt.value;
              const Icon = opt.icon;

              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => handleToggle(opt.value)}
                  className="relative min-h-[76px] sm:min-h-0 sm:py-3.5 md:py-2.5 p-1 sm:p-2 flex flex-col items-center justify-center text-center gap-1.5 sm:gap-2 md:gap-1.5 rounded-[22px] sm:rounded-[22px] md:rounded-xl cursor-pointer select-none transition-colors group z-10 outline-none focus:outline-none"
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                >
                  {isSelected && (
                    <motion.div
                      layoutId="activeFoodIncludedSlidingWindow"
                      transition={{
                        type: 'spring',
                        stiffness: 380,
                        damping: 30,
                        mass: 0.6,
                      }}
                      className={`absolute inset-0 rounded-[22px] sm:rounded-[22px] md:rounded-xl z-0 pointer-events-none transform-gpu will-change-transform ${
                        opt.value
                          ? 'max-md:bg-gradient-to-br max-md:from-emerald-500 max-md:to-emerald-600 max-md:shadow-[0_8px_20px_rgba(16,185,129,0.32),inset_0_1px_1px_rgba(255,255,255,0.4)] md:bg-white md:border-2 md:border-[#006C4A] md:shadow-sm'
                          : 'max-md:bg-gradient-to-br max-md:from-slate-700 max-md:to-slate-800 max-md:shadow-[0_8px_20px_rgba(15,23,42,0.22),inset_0_1px_1px_rgba(255,255,255,0.25)] md:bg-white md:border-2 md:border-slate-700 md:shadow-sm'
                      }`}
                    />
                  )}

                  <span
                    className={`relative z-10 w-9.5 h-9.5 sm:w-12 sm:h-12 md:w-8 md:h-8 rounded-xl sm:rounded-2xl md:rounded-lg flex items-center justify-center transition-colors duration-150 transform-gpu ${
                      isSelected
                        ? opt.value
                          ? 'max-md:bg-white max-md:text-emerald-600 max-md:shadow-xs md:bg-[#006C4A] md:text-white shadow-xs'
                          : 'max-md:bg-white max-md:text-slate-800 max-md:shadow-xs md:bg-slate-800 md:text-white shadow-xs'
                        : 'max-md:bg-white/85 max-md:text-slate-800 max-md:border max-md:border-slate-200/80 max-md:shadow-2xs md:bg-white md:text-slate-700 md:border md:border-slate-200/80 group-hover:bg-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>

                  <span
                    className={`relative z-10 text-[11px] sm:text-base md:text-xs leading-tight tracking-tight transition-colors duration-150 ${
                      isSelected
                        ? 'max-md:text-white font-bold md:text-slate-900 md:font-bold'
                        : 'max-md:text-slate-900 font-bold md:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Square Menu Photo Upload in Same Row for PG/Independent Room only */}
        {!isMenuOnlyType && (foodIncluded ? (
          <div data-host-field="foodMenuPhoto" tabIndex={-1} className="space-y-2 shrink-0 outline-none">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 text-center">
              Menu Photo <span className="text-rose-500">*</span>
            </span>
            {foodMenuPhoto ? (
              <div className="relative w-[90px] h-[90px] sm:w-[96px] sm:h-[96px] md:w-[76px] md:h-[76px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 shadow-xs">
                <label className="block w-full h-full cursor-pointer">
                  <img
                    src={foodMenuPhoto}
                    alt="Food menu"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/60 text-white text-[9px] font-semibold leading-none backdrop-blur-xs">
                    {formatMemorySize(getImageSize(foodMenuPhoto))}
                  </span>
                  <span className="absolute inset-x-0 bottom-0 bg-black/55 text-white text-[9px] font-semibold text-center py-0.5">
                    Change
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleMenuFileChange}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => onFoodMenuPhotoChange?.('')}
                  aria-label="Remove menu photo"
                  className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-white/95 hover:bg-rose-50 border border-slate-200 text-slate-700 hover:text-rose-600 flex items-center justify-center shadow-sm transition-colors cursor-pointer active:scale-95"
                >
                  <X className="w-4.5 h-4.5 stroke-[2.5]" />
                </button>
              </div>
            ) : (
              <label
                className={`w-[90px] h-[90px] sm:w-[96px] sm:h-[96px] md:w-[76px] md:h-[76px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 p-1.5 text-center cursor-pointer transition-colors ${
                  fieldErrors?.foodMenuPhoto
                    ? 'border-rose-400 bg-rose-50/70'
                    : 'border-slate-300 bg-slate-50/70 hover:bg-slate-100/80 hover:border-emerald-500/60'
                }`}
              >
                <ImagePlus className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="text-[10px] font-semibold text-slate-600 leading-tight">
                  Add Menu
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleMenuFileChange}
                  className="hidden"
                />
              </label>
            )}
          </div>
        ) : (
          <div
            aria-hidden="true"
            className="w-[90px] sm:w-[96px] md:w-[76px] shrink-0"
          />
        ))}
      </div>

      {/* Multi-photo Menu Upload (up to 4) placed directly below No/Yes for Hotel & HomeStay */}
      {Boolean(foodIncluded) && isMenuOnlyType && (
        <div data-host-field="foodMenuPhoto" tabIndex={-1} className="space-y-2 pt-1 outline-none">
          <div className="flex items-center justify-between gap-2">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-700">
              Menu Photos <span className="text-rose-500">*</span>
            </span>
            <span className="text-[11px] font-semibold text-slate-500">
              {menuPhotosList.length}/4 added
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {menuPhotosList.map((photo, idx) => (
              <div
                key={idx}
                className="relative aspect-square rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 shadow-xs"
              >
                <img
                  src={photo}
                  alt={`Menu ${idx + 1}`}
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/60 text-white text-[9px] font-semibold leading-none backdrop-blur-xs">
                  {formatMemorySize(getImageSize(photo))}
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveMenuPhotoAt(idx)}
                  aria-label={`Remove menu photo ${idx + 1}`}
                  className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-white/95 hover:bg-rose-50 border border-slate-200 text-slate-700 hover:text-rose-600 flex items-center justify-center shadow-sm transition-colors cursor-pointer active:scale-95"
                >
                  <X className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>
            ))}

            {menuPhotosList.length < 4 && (
              <label
                className={`aspect-square rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1.5 p-2 text-center cursor-pointer transition-colors ${
                  fieldErrors?.foodMenuPhoto
                    ? 'border-rose-400 bg-rose-50/70'
                    : 'border-slate-300 bg-slate-50/70 hover:bg-slate-100/80 hover:border-emerald-500/60'
                }`}
              >
                <ImagePlus className="w-6 h-6 text-emerald-600 shrink-0" />
                <span className="text-[11px] font-semibold text-slate-600 leading-tight">
                  Add Menu ({4 - menuPhotosList.length} left)
                </span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleMultiMenuFilesChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {fieldErrors?.foodMenuPhoto && (
            <p className="text-xs text-rose-500 font-medium">{fieldErrors.foodMenuPhoto}</p>
          )}
        </div>
      )}

      {Boolean(foodIncluded) && !isMenuOnlyType && (
        <div data-host-field="foodPlans" tabIndex={-1} className="space-y-2 pt-1 outline-none">
          {fieldErrors?.foodMenuPhoto && (
            <p className="text-xs text-rose-500 font-medium">{fieldErrors.foodMenuPhoto}</p>
          )}
          <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Meal Pricing <span className="text-rose-500">*</span>
          </span>

          <div className="space-y-2.5">
            {plans.map((plan, idx) => (
              <div key={idx} className="flex items-center gap-2.5">
                <div className="flex-1 min-w-0 h-12 rounded-xl border border-slate-200 bg-slate-50/80 focus-within:bg-white focus-within:border-emerald-600 flex items-center overflow-hidden transition-colors">
                  <select
                    value={plan.times || '3 Time'}
                    onChange={(e) => handleUpdatePlan(idx, { times: e.target.value })}
                    className="h-full px-3 bg-transparent border-0 focus:outline-none text-sm font-semibold text-slate-800 shrink-0 cursor-pointer"
                  >
                    {MEAL_TIME_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>

                  <span aria-hidden="true" className="w-px h-6 bg-slate-200 shrink-0" />

                  <div className="relative flex-1 min-w-0 h-full flex items-center">
                    <span className="pl-3 pr-1 text-sm font-semibold text-slate-500 pointer-events-none">
                      ₹
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={plan.price ?? ''}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^0-9]/g, '').slice(0, 5);
                        handleUpdatePlan(idx, { price: digits });
                      }}
                      placeholder="Price / month"
                      className="w-full h-full pr-3 bg-transparent border-0 focus:outline-none text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400"
                    />
                  </div>
                </div>

                {plans.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemovePlan(idx)}
                    aria-label="Remove food pricing option"
                    className="w-12 h-12 rounded-full bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer active:scale-95 shrink-0"
                  >
                    <X className="w-5 h-5 stroke-[2.2]" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={handleAddPlan}
              className="min-h-[44px] px-6 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 shadow-xs"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Add Meal</span>
            </button>
          </div>
          {fieldErrors?.foodPlans && (
            <p className="text-xs text-rose-500 font-medium">{fieldErrors.foodPlans}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default FoodIncludedToggle;
