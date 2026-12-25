import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { staysAPI } from '../../../services/api';
import { InstantDialog } from '../../common/InstantDialog';
import { getConsoleSegmentClassName } from './segmentButtonClass';

const POPULAR_DESTINATIONS = [
  'Nainital',
  'Bhimtal',
  'Bhowali',
  'Haldwani',
  'Mukteshwar',
  'Almora',
  'Dehradun',
  'Delhi',
  'Goa',
];

const DEFAULT_UNIVERSITIES = [
  { _id: 'gehu-bhimtal', name: 'Graphic Era Hill University Bhimtal Campus', city: 'Bhimtal' },
];

export function WhereControl({
  selectedLocation,
  setSelectedLocation,
  isOpen,
  onToggle,
  onClose,
  onOpenMapModal,
  dropdownPortal = null,
}) {
  const [searchInput, setSearchInput] = useState('');
  const [universitySearch, setUniversitySearch] = useState('');
  const [showUniversities, setShowUniversities] = useState(false);
  const [universities, setUniversities] = useState(DEFAULT_UNIVERSITIES);

  useEffect(() => {
    if (!isOpen) {
      setShowUniversities(false);
      setUniversitySearch('');
      return;
    }
    let mounted = true;
    staysAPI.getUniversities()
      .then((res) => {
        if (mounted && Array.isArray(res?.universities) && res.universities.length > 0) {
          setUniversities(res.universities);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isOpen]);

  const isLocationActive =
    selectedLocation &&
    selectedLocation !== 'Enter Location' &&
    selectedLocation !== 'All Locations' &&
    selectedLocation.trim() !== '';

  const displayLabel = isLocationActive ? selectedLocation : 'Where';

  const handleSelect = (locName) => {
    if (!locName) return;
    if (selectedLocation?.toLowerCase() === locName.toLowerCase()) {
      setSelectedLocation('');
    } else {
      setSelectedLocation(locName);
    }
    onClose();
  };

  const handleCustomInputSubmit = (e) => {
    e.preventDefault();
    if (searchInput.trim()) {
      handleSelect(searchInput.trim());
      setSearchInput('');
    }
  };

  const filteredDestinations = searchInput.trim()
    ? POPULAR_DESTINATIONS.filter((d) =>
        d.toLowerCase().includes(searchInput.toLowerCase())
      )
    : POPULAR_DESTINATIONS;

  return (
    <div className="z-20 h-full">
      {/* Trigger Pill */}
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        }}
        className={getConsoleSegmentClassName(isLocationActive, 'rounded-none')}
        title="Select destination or map location"
      >
        <span className="max-w-24 sm:max-w-32 truncate text-center font-bold text-[14px] sm:text-[15px] tracking-tight leading-none">{displayLabel}</span>
      </button>

      {/* Minimal Pop-up Tab (No Heading) */}
      {isOpen && (() => {
        const dropdownContent = (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${dropdownPortal ? '' : 'absolute top-full mt-2.5 sm:mt-3.5 left-1/2 -translate-x-1/2 z-50 '}w-[320px] sm:w-[380px] max-w-[calc(100vw-24px)] p-2.5 rounded-2xl apple-liquid-dropdown text-[#1f1b16] space-y-2 animate-in fade-in duration-75 shadow-xl border border-slate-200/90 bg-white`}
          >
            {/* Minimal Search Input */}
            <form onSubmit={handleCustomInputSubmit} className="relative">
              <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </div>
              <input
                type="text"
                placeholder="Search destination..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full min-h-[44px] pl-9 pr-3 py-2.5 text-sm rounded-xl bg-slate-100/80 border border-slate-200/80 text-slate-800 placeholder-slate-400 focus:outline-none focus-visible:!outline-none focus:border-[#0078d4] focus:bg-white focus:ring-0 focus-visible:ring-0 transition-all"
                style={{ outline: 'none' }}
                autoFocus
              />
            </form>

            {/* Near Campus Quick Button (Fully Rounded) + Circular Google Maps Pin Button */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowUniversities((prev) => !prev)}
                className={`flex-1 min-w-0 min-h-[44px] flex items-center justify-between gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all cursor-pointer focus:outline-none active:scale-98 shadow-xs ${
                  showUniversities
                    ? 'bg-emerald-700 text-white ring-2 ring-emerald-500/40'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M22 10v6M2 10l10-5 10 5-10 5z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 12v5c3 3 9 3 12 0v-5" />
                  </svg>
                  <span className="truncate">Near Campus / University</span>
                </span>
                <svg
                  className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${showUniversities ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onClose();
                  if (onOpenMapModal) {
                    onOpenMapModal();
                  }
                }}
                title="Open Interactive Map Pin"
                aria-label="See Map"
                className="min-h-[44px] px-3.5 py-2 rounded-full bg-white hover:bg-slate-50 border border-slate-200/90 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-800 transition-all cursor-pointer focus:outline-none active:scale-95 shadow-xs shrink-0 whitespace-nowrap"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" fill="#EA4335" />
                  <path d="M12 2a7 7 0 0 0-7 7c0 1.75.65 3.35 1.7 4.58L12 9V2z" fill="#4285F4" />
                  <path d="M6.7 13.58A6.96 6.96 0 0 0 12 16v6s-3.36-3.72-5.3-8.42z" fill="#FBBC04" />
                  <path d="M17.3 13.58C15.36 18.28 12 22 12 22v-6c1.98 0 3.77-.82 5.04-2.14l.26-.28z" fill="#34A853" />
                  <circle cx="12" cy="9" r="2.75" fill="#FFFFFF" />
                </svg>
                <span>See Map</span>
              </button>
            </div>

            {/* Dynamic Universities Window (Instant centered dialog with blur background) */}
            {showUniversities && (
              <InstantDialog
                label="Nearby Universities & Campuses"
                onDismiss={() => setShowUniversities(false)}
                className="w-[calc(100vw-32px)] max-w-md"
              >
                <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base sm:text-lg font-bold text-[#1f1b16]">
                        Nearby Universities &amp; Campuses
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Select a campus to find stays nearby
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowUniversities(false)}
                      aria-label="Close"
                      className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>

                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="11" cy="11" r="8" />
                        <path d="m21 21-4.3-4.3" />
                      </svg>
                    </div>
                    <input
                      type="text"
                      value={universitySearch}
                      onChange={(e) => setUniversitySearch(e.target.value)}
                      placeholder="Search university or campus..."
                      className="w-full min-h-[44px] pl-9 pr-3 py-2.5 text-sm rounded-xl bg-slate-100/80 border border-slate-200/80 text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0078d4] focus:bg-white transition-all"
                    />
                  </div>

                  <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-0.5">
                    {(() => {
                      const q = universitySearch.trim().toLowerCase();
                      const filteredUnis = q
                        ? universities.filter(
                            (u) =>
                              String(u.name || '').toLowerCase().includes(q) ||
                              String(u.city || '').toLowerCase().includes(q)
                          )
                        : universities;

                      if (filteredUnis.length === 0) {
                        return (
                          <p className="px-3 py-6 text-sm text-slate-500 text-center">
                            {q ? 'No matching universities found.' : 'No universities added yet.'}
                          </p>
                        );
                      }

                      return filteredUnis.map((uni) => {
                        const targetCity = uni.city || uni.name;
                        const isSelected = selectedLocation?.toLowerCase() === String(targetCity).toLowerCase();
                        return (
                          <button
                            key={uni._id || uni.name}
                            type="button"
                            onClick={() => {
                              setShowUniversities(false);
                              handleSelect(targetCity);
                            }}
                            className={`w-full min-h-[48px] flex items-center justify-between gap-3 px-4 py-3 rounded-2xl text-left text-sm font-semibold transition-all cursor-pointer active:scale-98 border ${
                              isSelected
                                ? 'bg-emerald-50 border-emerald-500/50 text-emerald-800 shadow-2xs'
                                : 'bg-slate-50 hover:bg-slate-100 border-slate-200/80 text-slate-800'
                            }`}
                          >
                            <span className="leading-snug">{uni.name}</span>
                            {uni.city && (
                              <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs font-bold text-slate-600 shrink-0">
                                {uni.city}
                              </span>
                            )}
                          </button>
                        );
                      });
                    })()}
                  </div>
                </div>
              </InstantDialog>
            )}

            {/* Destination Quick Chips */}
            <div className="pt-1 border-t border-slate-100">
              <div className="flex flex-wrap gap-1 max-h-36 overflow-y-auto no-scrollbar scrollbar-none">
                {filteredDestinations.map((city) => {
                  const isSelected = selectedLocation?.toLowerCase() === city.toLowerCase();
                  return (
                    <button
                      key={city}
                      type="button"
                      onClick={() => handleSelect(city)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl text-sm font-semibold cursor-pointer transition-all active:scale-95 border ${
                        isSelected
                          ? 'bg-blue-50 border-[#0078d4] text-[#005ba3] font-semibold shadow-2xs'
                          : 'bg-slate-50 hover:bg-slate-100 border-slate-200/80 text-slate-700'
                      }`}
                    >
                      {city}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
        return dropdownPortal ? createPortal(dropdownContent, dropdownPortal) : dropdownContent;
      })()}
    </div>
  );
}

export default WhereControl;
