import { motion } from 'framer-motion';
import { User, Phone, Mail, Building, Building2, Home, DoorOpen, BedDouble } from 'lucide-react';
import { FoodIncludedToggle } from './FoodIncludedToggle';

const PROPERTY_TYPES = [
  {
    label: 'PG',
    desc: 'Paying Guest / Student co-living stay',
    icon: Home,
  },
  {
    label: 'Hotel',
    desc: 'Private hospitality suites & rooms',
    icon: Building2,
  },
  {
    label: 'HomeStay',
    desc: 'Private homestay rooms & hosted stays',
    icon: BedDouble,
  },
  {
    label: 'Flat',
    desc: 'Independent apartment or studio unit',
    icon: Building,
  },
  {
    label: 'Independent Room',
    desc: 'Private individual room rental',
    icon: DoorOpen,
  },
];

const GENDER_OPTIONS = [
  {
    label: 'Male',
    value: 'Male',
    sub: 'Boys / Men only',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="10" cy="14" r="5" />
        <line x1="19" y1="5" x2="13.6" y2="10.4" />
        <polyline points="15 5 19 5 19 9" />
      </svg>
    ),
  },
  {
    label: 'Female',
    value: 'Female',
    sub: 'Girls / Women only',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="10" r="5" />
        <line x1="12" y1="15" x2="12" y2="21" />
        <line x1="9" y1="18" x2="15" y2="18" />
      </svg>
    ),
  },
  {
    label: 'Male & Female',
    value: 'Both',
    sub: 'Co-ed / Families welcome',
    icon: (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
];

export function UploadBasicsTab({
  formData,
  setFormData,
  fieldErrors = {},
  setFieldErrors,
  section = 'all',
}) {
  const showHost = section === 'all' || section === 'host';
  const showProperty = section === 'all' || section === 'property';
  // Swipe pan gesture handlers for sliding window toggles
  const handleCategoryPanEnd = (e, info) => {
    const enabledTypes = PROPERTY_TYPES;
    const currentIndex = enabledTypes.findIndex((pt) => pt.label === formData.propertyType);
    const isSwipeLeft = info.offset.x < -20 || info.velocity.x < -200;
    const isSwipeRight = info.offset.x > 20 || info.velocity.x > 200;
    if (isSwipeLeft && currentIndex >= 0 && currentIndex < enabledTypes.length - 1) {
      const nextType = enabledTypes[currentIndex + 1].label;
      setFormData((prev) => ({ ...prev, propertyType: nextType }));
      if (fieldErrors.propertyType && setFieldErrors) {
        setFieldErrors((prev) => {
          const next = { ...prev };
          delete next.propertyType;
          return next;
        });
      }
    } else if (isSwipeRight && currentIndex > 0) {
      const prevType = enabledTypes[currentIndex - 1].label;
      setFormData((prev) => ({ ...prev, propertyType: prevType }));
      if (fieldErrors.propertyType && setFieldErrors) {
        setFieldErrors((prev) => {
          const next = { ...prev };
          delete next.propertyType;
          return next;
        });
      }
    }
  };

  const getNormalizedGender = (val) => {
    if (val === 'Boys') return 'Male';
    if (val === 'Girls') return 'Female';
    if (val === 'Unisex' || val === 'Family') return 'Both';
    return val || 'Male';
  };

  const handleGenderPanEnd = (e, info) => {
    const currentVal = getNormalizedGender(formData.genderType);
    const currentIndex = GENDER_OPTIONS.findIndex((g) => g.value === currentVal);
    const isSwipeLeft = info.offset.x < -20 || info.velocity.x < -200;
    const isSwipeRight = info.offset.x > 20 || info.velocity.x > 200;
    if (isSwipeLeft && currentIndex >= 0 && currentIndex < GENDER_OPTIONS.length - 1) {
      const nextGender = GENDER_OPTIONS[currentIndex + 1].value;
      setFormData((prev) => ({ ...prev, genderType: nextGender }));
      if (fieldErrors.genderType && setFieldErrors) {
        setFieldErrors((prev) => {
          const next = { ...prev };
          delete next.genderType;
          return next;
        });
      }
    } else if (isSwipeRight && currentIndex > 0) {
      const prevGender = GENDER_OPTIONS[currentIndex - 1].value;
      setFormData((prev) => ({ ...prev, genderType: prevGender }));
      if (fieldErrors.genderType && setFieldErrors) {
        setFieldErrors((prev) => {
          const next = { ...prev };
          delete next.genderType;
          return next;
        });
      }
    }
  };
  return (
    <div
      className="max-w-3xl md:max-w-2xl w-full mx-auto space-y-5 sm:space-y-6 md:space-y-3.5"
    >
      {/* ── CARD 1: Host Contact Information ── */}
      {showHost && (
      <div className="space-y-2.5 sm:space-y-3">
        {/* Mobile-Only Heading (Outside, Centered with Email Badge Below) */}
        <div className="md:hidden flex flex-col items-center justify-center text-center gap-1.5 px-1 mb-2">
          <h2 className="text-[22px] font-bold text-slate-900 tracking-tight">
            Host Details
          </h2>
          {formData.email && (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-white/90 backdrop-blur-md text-slate-800 border border-slate-200/80 shadow-xs"
              title={formData.email}
            >
              <Mail className="w-3.5 h-3.5 text-slate-700 shrink-0" />
              <span className="truncate max-w-[260px]">{formData.email}</span>
            </span>
          )}
        </div>

        {/* Card Body */}
        <section className="rounded-2xl sm:rounded-3xl border shadow-lg transition-colors
          max-md:bg-white/85 max-md:backdrop-blur-xl max-md:border max-md:border-white/95 max-md:shadow-[0_12px_32px_-4px_rgba(14,116,144,0.07),0_2px_8px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)] max-md:p-4.5
          md:bg-white md:border-slate-200/90 md:p-3.5 md:sm:p-4 md:shadow-black/5"
        >
          {/* Desktop-Only Heading Inside Card */}
          <div className="hidden md:flex flex-col items-center justify-center gap-1 pb-2 border-b border-slate-100 text-center">
            <h2 className="text-xl sm:text-2xl md:text-base font-black text-slate-900 tracking-tight leading-tight">
              Host Details
            </h2>

            {formData.email && (
              <span
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200/80"
                title={formData.email}
              >
                <Mail className="w-3 h-3 text-emerald-600 shrink-0" />
                <span className="truncate max-w-[260px]">{formData.email}</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-5 md:gap-3 md:pt-3.5">
            {fieldErrors.email && (
              <p role="alert" tabIndex={-1} data-host-field="email" className="col-span-full text-xs font-medium text-rose-600">
                Check your account email before submitting this listing.
              </p>
            )}
            {/* Host Full Name */}
            <div className="space-y-1.5">
              <div className="relative flex items-center">
                <span className="absolute left-3.5 z-10 text-slate-600 pointer-events-none flex items-center">
                  <User className="w-4.5 h-4.5 text-slate-500 stroke-[2]" />
                </span>
                <input
                  data-host-field="name"
                  type="text"
                  required
                  value={formData.name || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormData({ ...formData, name: val });
                    if (fieldErrors.name && setFieldErrors && val.trim().length >= 2) {
                      setFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.name;
                        return next;
                      });
                    }
                  }}
                  placeholder="Host Name *"
                  className={`w-full min-h-[50px] sm:min-h-[52px] pl-11 md:pl-10 pr-4 rounded-xl border text-base focus:outline-none transition-all
                    max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
                    md:bg-slate-50/70 md:text-slate-900 md:placeholder:text-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 md:focus:bg-white ${
                    fieldErrors.name
                      ? 'border-rose-400/60 focus:border-rose-400/60 ring-2 ring-rose-500/20 bg-rose-500/10'
                      : 'border-slate-300/80 md:border-slate-200'
                  }`}
                />
              </div>
              {fieldErrors.name && (
                <p className="text-xs sm:text-sm text-rose-500 font-medium pl-1">{fieldErrors.name}</p>
              )}
            </div>

            {/* Host Mobile Number */}
            <div className="space-y-1.5">
              <div className="relative flex items-center">
                <div className="absolute left-3.5 z-10 flex items-center gap-1.5 pointer-events-none text-slate-600">
                  <Phone className="w-4 h-4 text-slate-500 stroke-[2]" />
                  <span className="text-xs sm:text-sm font-medium pr-2 border-r max-md:text-slate-700 max-md:border-slate-200 md:text-slate-700 md:border-slate-300">
                    +91
                  </span>
                </div>
                <input
                  data-host-field="phone"
                  type="tel"
                  maxLength={10}
                  required
                  value={(formData.phone || '').replace(/\D/g, '').slice(-10)}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                    setFormData({ ...formData, phone: digits });
                    if (fieldErrors.phone && setFieldErrors && digits.length === 10) {
                      setFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.phone;
                        return next;
                      });
                    }
                  }}
                  placeholder="Mobile Number *"
                  className={`w-full min-h-[50px] sm:min-h-[52px] pl-19 md:pl-17 pr-4 rounded-xl border text-base focus:outline-none transition-all
                    max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
                    md:bg-slate-50/70 md:text-slate-900 md:placeholder:text-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 md:focus:bg-white ${
                    fieldErrors.phone
                      ? 'border-rose-400/60 focus:border-rose-400/60 ring-2 ring-rose-500/20 bg-rose-500/10'
                      : 'border-slate-300/80 md:border-slate-200'
                  }`}
                />
              </div>
              {fieldErrors.phone && (
                <p className="text-xs sm:text-sm text-rose-500 font-medium pl-1">{fieldErrors.phone}</p>
              )}
            </div>
          </div>

          {/* Optional Property Manager Details */}
          <div className="pt-4 mt-3 border-t border-slate-100 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">Property Manager Details</h3>
                <p className="text-xs sm:text-sm text-slate-500">
                  Optional: Assign an operational manager for this property.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={Boolean(formData.hasManager)}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setFormData((prev) => ({ ...prev, hasManager: checked }));
                    if (!checked && setFieldErrors) {
                      setFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next.managerName;
                        delete next.managerPhone;
                        delete next.managerEmail;
                        return next;
                      });
                    }
                  }}
                  className="w-4 h-4 rounded border-slate-300 text-[#006C4A] focus:ring-[#006C4A]"
                />
                <span className="text-xs sm:text-sm font-semibold text-slate-700">
                  This property is managed by a manager.
                </span>
              </label>
            </div>

            {formData.hasManager && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="space-y-1">
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 z-10 text-slate-500 pointer-events-none flex items-center">
                      <User className="w-4.5 h-4.5 stroke-[2]" />
                    </span>
                    <input
                      data-host-field="managerName"
                      type="text"
                      value={formData.managerName || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData((prev) => ({ ...prev, managerName: val }));
                        if (fieldErrors.managerName && setFieldErrors && val.trim().length >= 2) {
                          setFieldErrors((prev) => {
                            const next = { ...prev };
                            delete next.managerName;
                            return next;
                          });
                        }
                      }}
                      placeholder="Manager Name *"
                      className={`w-full min-h-[50px] sm:min-h-[52px] pl-11 md:pl-10 pr-4 rounded-xl border text-base focus:outline-none transition-all
                        max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
                        md:bg-slate-50/70 md:text-slate-900 md:placeholder:text-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 md:focus:bg-white ${
                        fieldErrors.managerName ? 'border-rose-400 ring-2 ring-rose-500/20' : 'border-slate-300/80 md:border-slate-200'
                      }`}
                    />
                  </div>
                  {fieldErrors.managerName && (
                    <p className="text-xs sm:text-sm text-rose-500 font-medium pl-1">{fieldErrors.managerName}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="relative flex items-center">
                    <div className="absolute left-3.5 z-10 flex items-center gap-1.5 pointer-events-none text-slate-600">
                      <Phone className="w-4 h-4 text-slate-500 stroke-[2]" />
                      <span className="text-xs sm:text-sm font-medium pr-2 border-r max-md:text-slate-700 max-md:border-slate-200 md:text-slate-700 md:border-slate-300">+91</span>
                    </div>
                    <input
                      data-host-field="managerPhone"
                      type="tel"
                      maxLength={10}
                      value={(formData.managerPhone || '').replace(/\D/g, '').slice(-10)}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setFormData((prev) => ({ ...prev, managerPhone: digits }));
                        if (fieldErrors.managerPhone && setFieldErrors && digits.length === 10) {
                          setFieldErrors((prev) => {
                            const next = { ...prev };
                            delete next.managerPhone;
                            return next;
                          });
                        }
                      }}
                      placeholder="Manager Mobile *"
                      className={`w-full min-h-[50px] sm:min-h-[52px] pl-19 md:pl-17 pr-4 rounded-xl border text-base focus:outline-none transition-all
                        max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
                        md:bg-slate-50/70 md:text-slate-900 md:placeholder:text-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 md:focus:bg-white ${
                        fieldErrors.managerPhone ? 'border-rose-400 ring-2 ring-rose-500/20' : 'border-slate-300/80 md:border-slate-200'
                      }`}
                    />
                  </div>
                  {fieldErrors.managerPhone && (
                    <p className="text-xs sm:text-sm text-rose-500 font-medium pl-1">{fieldErrors.managerPhone}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 z-10 text-slate-500 pointer-events-none flex items-center">
                      <Mail className="w-4.5 h-4.5 stroke-[2]" />
                    </span>
                    <input
                      data-host-field="managerEmail"
                      type="email"
                      value={formData.managerEmail || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData((prev) => ({ ...prev, managerEmail: val }));
                        if (fieldErrors.managerEmail && setFieldErrors && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim())) {
                          setFieldErrors((prev) => {
                            const next = { ...prev };
                            delete next.managerEmail;
                            return next;
                          });
                        }
                      }}
                      placeholder="Manager Email *"
                      className={`w-full min-h-[50px] sm:min-h-[52px] pl-11 md:pl-10 pr-4 rounded-xl border text-base focus:outline-none transition-all
                        max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
                        md:bg-slate-50/70 md:text-slate-900 md:placeholder:text-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 md:focus:bg-white ${
                        fieldErrors.managerEmail ? 'border-rose-400 ring-2 ring-rose-500/20' : 'border-slate-300/80 md:border-slate-200'
                      }`}
                    />
                  </div>
                  {fieldErrors.managerEmail && (
                    <p className="text-xs sm:text-sm text-rose-500 font-medium pl-1">{fieldErrors.managerEmail}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
      )}

      {/* ── CARD 2: Property Identity & Type ── */}
      {showProperty && (
      <div className="space-y-2.5 sm:space-y-3 md:pt-1">
        {/* Mobile-Only Heading (Outside, Centered) */}
        <div className="md:hidden text-center px-1 mb-2 mt-4">
          <h2 className="text-[22px] font-bold text-slate-900 tracking-tight">
            Property Overview
          </h2>
        </div>

        {/* Card Body */}
        <section className="rounded-2xl sm:rounded-3xl border shadow-lg transition-colors space-y-5 sm:space-y-6 md:space-y-2.5
          max-md:bg-white/85 max-md:backdrop-blur-xl max-md:border max-md:border-white/95 max-md:shadow-[0_12px_32px_-4px_rgba(14,116,144,0.07),0_2px_8px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)] max-md:p-4.5
          md:bg-white md:border-slate-200/90 md:p-3.5 md:sm:p-4 md:shadow-black/5"
        >
          {/* Desktop-Only Heading Inside Card */}
          <div className="hidden md:block pb-2 sm:pb-2.5 border-b border-slate-100 text-center">
            <h2 className="text-xl sm:text-2xl md:text-base font-black text-slate-900 tracking-tight">
              Property Overview
            </h2>
          </div>

          {/* Property Name Input */}
          <div className="space-y-1.5">
            <input
              data-host-field="propertyName"
              type="text"
              required
              value={formData.propertyName || ''}
              onChange={(e) => {
                const val = e.target.value;
                setFormData({ ...formData, propertyName: val });
                if (fieldErrors.propertyName && setFieldErrors && val.trim().length >= 3) {
                  setFieldErrors((prev) => {
                    const next = { ...prev };
                    delete next.propertyName;
                    return next;
                  });
                }
              }}
              placeholder="Property Name *"
              className={`w-full h-11 sm:h-11.5 md:h-10 px-4 md:px-3.5 rounded-xl border text-[14px] sm:text-base md:text-xs focus:outline-none transition-all
                max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
                md:bg-slate-50/70 md:text-slate-900 md:placeholder:text-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 md:focus:bg-white ${
                fieldErrors.propertyName
                  ? 'border-rose-400/60 focus:border-rose-400/60 ring-2 ring-rose-500/20 bg-rose-500/10'
                  : 'border-slate-300/80 md:border-slate-200'
              }`}
            />
            {fieldErrors.propertyName && (
              <p className="text-xs sm:text-sm text-rose-500 font-medium pl-1">{fieldErrors.propertyName}</p>
            )}
          </div>

          {/* Property Category Sliding Window */}
          <div className="space-y-2">
            <label className="block text-xs sm:text-sm md:text-[11px] font-bold uppercase tracking-wider max-md:text-slate-800 md:text-slate-700">
              Property Category <span className="text-rose-500">*</span>
            </label>
            <motion.div
              data-host-field="propertyType"
              tabIndex={-1}
              onPanEnd={handleCategoryPanEnd}
              className={`relative w-full rounded-[28px] sm:rounded-3xl md:rounded-2xl p-1.5 border grid grid-cols-6 sm:grid-cols-5 gap-0 select-none overflow-hidden touch-pan-y transition-colors ${
                fieldErrors.propertyType
                  ? 'bg-rose-50/50 border-rose-300/80 ring-2 ring-rose-500/10'
                  : 'max-md:bg-slate-200/50 max-md:backdrop-blur-sm max-md:border-slate-300/60 md:bg-slate-100/80 md:border-slate-200/90 shadow-inner md:shadow-xs'
              }`}
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              {PROPERTY_TYPES.map((pt, idx) => {
                const isSelected = formData.propertyType === pt.label;
                const IconComp = pt.icon;
                const mobileSpanClass = idx >= 3 ? 'col-span-3 sm:col-span-1' : 'col-span-2 sm:col-span-1';

                return (
                  <button
                    key={pt.label}
                    type="button"
                    title={pt.label}
                    onClick={() => {
                      setFormData((prev) => ({ ...prev, propertyType: pt.label }));
                      if (fieldErrors.propertyType && setFieldErrors) {
                        setFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next.propertyType;
                          return next;
                        });
                      }
                    }}
                    className={`relative min-h-[84px] sm:min-h-0 sm:aspect-auto sm:py-4 md:py-2.5 p-1 sm:p-2 md:p-2 flex flex-col items-center justify-center text-center gap-1.5 sm:gap-2 md:gap-1.5 rounded-[22px] sm:rounded-[22px] md:rounded-xl select-none transition-colors group z-10 outline-none focus:outline-none cursor-pointer ${mobileSpanClass}`}
                    style={{ WebkitTapHighlightColor: 'transparent' }}
                  >
                    {/* Sliding Window Highlight Pill/Card */}
                    {isSelected && (
                      <motion.div
                        layoutId="activePropertyCategorySlidingWindow"
                        transition={{
                          type: 'spring',
                          stiffness: 380,
                          damping: 30,
                          mass: 0.6,
                        }}
                        className="absolute inset-0 rounded-[22px] sm:rounded-[22px] md:rounded-xl max-md:bg-gradient-to-br max-md:from-[#0ea5e9] max-md:to-[#0284c7] max-md:shadow-[0_8px_20px_rgba(14,165,233,0.32),inset_0_1px_1px_rgba(255,255,255,0.4)] md:bg-white md:border-2 md:border-[#006C4A] md:shadow-sm z-0 pointer-events-none transform-gpu will-change-transform"
                      />
                    )}

                    <span
                      className={`relative z-10 w-9.5 h-9.5 sm:w-14 sm:h-14 md:w-8 md:h-8 rounded-xl sm:rounded-2xl md:rounded-lg flex items-center justify-center transition-colors duration-150 transform-gpu ${
                        isSelected
                          ? 'max-md:bg-white max-md:text-[#0284c7] max-md:shadow-xs md:bg-[#006C4A] md:text-white shadow-xs'
                          : 'max-md:bg-white/85 max-md:text-slate-800 max-md:border max-md:border-slate-200/80 max-md:shadow-2xs md:bg-white md:text-slate-700 md:border md:border-slate-200/80 group-hover:bg-white'
                      }`}
                    >
                      <IconComp className="w-5 h-5 sm:w-7 sm:h-7 md:w-4 md:h-4" />
                    </span>

                    <span
                      className={`relative z-10 text-[10.5px] sm:text-base md:text-xs leading-tight tracking-tight text-center px-0.5 transition-colors duration-150 ${
                        isSelected
                          ? 'max-md:text-white font-bold md:text-slate-900 md:font-bold'
                          : 'max-md:text-slate-900 font-bold md:text-slate-900'
                      }`}
                    >
                      {pt.label}
                    </span>
                  </button>
                );
              })}
            </motion.div>
            {fieldErrors.propertyType && (
              <p className="text-xs sm:text-sm text-rose-500 font-medium pl-1">{fieldErrors.propertyType}</p>
            )}
          </div>

          {/* Available For Gender Preference Sliding Window */}
          <div className="space-y-2">
            <label className="block text-xs sm:text-sm md:text-[11px] font-bold uppercase tracking-wider max-md:text-slate-800 md:text-slate-700">
              Available For (Gender Policy) <span className="text-rose-500">*</span>
            </label>
            <motion.div
              data-host-field="genderType"
              tabIndex={-1}
              onPanEnd={handleGenderPanEnd}
              className={`relative w-full rounded-[28px] sm:rounded-3xl md:rounded-2xl p-1.5 border grid grid-cols-3 gap-0 select-none overflow-hidden touch-pan-y transition-colors ${
                fieldErrors.genderType
                  ? 'bg-rose-50/50 border-rose-300/80 ring-2 ring-rose-500/10'
                  : 'max-md:bg-slate-200/50 max-md:backdrop-blur-sm max-md:border-slate-300/60 md:bg-slate-100/80 md:border-slate-200/90 shadow-inner md:shadow-xs'
              }`}
              style={{ WebkitTapHighlightColor: 'transparent' }}
            >
              {GENDER_OPTIONS.map((g) => {
                const isSelected =
                  formData.genderType === g.value ||
                  (g.value === 'Male' && formData.genderType === 'Boys') ||
                  (g.value === 'Female' && formData.genderType === 'Girls') ||
                  (g.value === 'Both' && (formData.genderType === 'Unisex' || formData.genderType === 'Family'));

                return (
                  <button
                    key={g.value}
                    type="button"
                    onClick={() => {
                      setFormData((prev) => ({ ...prev, genderType: g.value }));
                      if (fieldErrors.genderType && setFieldErrors) {
                        setFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next.genderType;
                          return next;
                        });
                      }
                    }}
                    className="relative min-h-[84px] sm:min-h-0 sm:aspect-auto sm:py-4 md:py-2.5 p-1 sm:p-2 md:p-2 flex flex-col items-center justify-center text-center gap-1.5 sm:gap-2 md:gap-1.5 rounded-[22px] sm:rounded-[22px] md:rounded-xl cursor-pointer select-none transition-colors group z-10 outline-none focus:outline-none"
                    style={{ WebkitTapHighlightColor: 'transparent' }}
                  >
                    {/* Sliding Window Highlight Pill/Card */}
                    {isSelected && (
                      <motion.div
                        layoutId="activeGenderPolicySlidingWindow"
                        transition={{
                          type: 'spring',
                          stiffness: 380,
                          damping: 30,
                          mass: 0.6,
                        }}
                        className="absolute inset-0 rounded-[22px] sm:rounded-[22px] md:rounded-xl max-md:bg-gradient-to-br max-md:from-[#0ea5e9] max-md:to-[#0284c7] max-md:shadow-[0_8px_20px_rgba(14,165,233,0.32),inset_0_1px_1px_rgba(255,255,255,0.4)] md:bg-white md:border-2 md:border-[#006C4A] md:shadow-sm z-0 pointer-events-none transform-gpu will-change-transform"
                      />
                    )}

                    <span
                      className={`relative z-10 w-9.5 h-9.5 sm:w-14 sm:h-14 md:w-8 md:h-8 rounded-xl sm:rounded-2xl md:rounded-lg flex items-center justify-center transition-colors duration-150 transform-gpu ${
                        isSelected
                          ? 'max-md:bg-white max-md:text-[#0284c7] max-md:shadow-xs md:bg-[#006C4A] md:text-white shadow-xs'
                          : 'max-md:bg-white/85 max-md:text-slate-800 max-md:border max-md:border-slate-200/80 max-md:shadow-2xs md:bg-white md:text-slate-700 md:border md:border-slate-200/80 group-hover:bg-white'
                      }`}
                    >
                      {g.icon}
                    </span>

                    <span
                      className={`relative z-10 text-[11px] sm:text-base md:text-xs leading-tight tracking-tight transition-colors duration-150 ${
                        isSelected
                          ? 'max-md:text-white font-bold md:text-slate-900 md:font-bold'
                          : 'max-md:text-slate-900 font-bold md:text-slate-900'
                      }`}
                    >
                      {g.label}
                    </span>
                  </button>
                );
              })}
            </motion.div>
            {fieldErrors.genderType && (
              <p className="text-xs sm:text-sm text-rose-500 font-medium pl-1">{fieldErrors.genderType}</p>
            )}
          </div>

          <FoodIncludedToggle
            propertyType={formData.propertyType}
            foodIncluded={Boolean(formData.foodIncluded)}
            foodPlans={formData.foodPlans || []}
            foodMenuPhoto={formData.foodMenuPhoto || ''}
            foodMenuPhotos={
              Array.isArray(formData.foodMenuPhotos) && formData.foodMenuPhotos.length > 0
                ? formData.foodMenuPhotos
                : (formData.foodMenuPhoto ? [formData.foodMenuPhoto] : [])
            }
            fieldErrors={fieldErrors}
            setFieldErrors={setFieldErrors}
            onChange={(val) => setFormData((prev) => ({ ...prev, foodIncluded: val }))}
            onFoodPlansChange={(plans) => setFormData((prev) => ({ ...prev, foodPlans: plans }))}
            onFoodMenuPhotoChange={(photo) =>
              setFormData((prev) => ({
                ...prev,
                foodMenuPhoto: photo,
                foodMenuPhotos: photo ? [photo] : [],
              }))
            }
            onFoodMenuPhotosChange={(photos) =>
              setFormData((prev) => ({
                ...prev,
                foodMenuPhotos: photos,
                foodMenuPhoto: photos[0] || '',
              }))
            }
          />
        </section>
      </div>
      )}
    </div>
  );
}

export default UploadBasicsTab;
