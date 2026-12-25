import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { staysAPI } from '../../../services/api';
import { getConsoleSegmentClassName } from './segmentButtonClass';

const ALL_TYPES = [
  { id: 'PG', label: 'PG', matchTypes: ['pg'] },
  { id: 'Flat', label: 'Flat', matchTypes: ['flat', 'apartment'] },
  { id: 'Hotel', label: 'Hotel', matchTypes: ['hotel'] },
  { id: 'HomeStay', label: 'HomeStay', matchTypes: ['homestay', 'home stay', 'home_stay'] },
  { id: 'Independent Room', label: 'Independent Room', matchTypes: ['independent room', 'independent_room', 'independent'] },
];

let cachedActiveTypes = null;

export function WhatControl({
  selectedType,
  setSelectedType,
  isOpen,
  onToggle,
  onClose,
  dropdownPortal = null,
}) {

  // Initialize with cached types (or ALL_TYPES) to prevent mid-animation re-renders
  const [activeTypes, setActiveTypes] = useState(() => cachedActiveTypes || ALL_TYPES);

  useEffect(() => {
    if (cachedActiveTypes) return;
    let mounted = true;
    const applyTypes = (staysData) => {
      const staysList = Array.isArray(staysData)
        ? staysData
        : (Array.isArray(staysData?.stays) ? staysData.stays : (Array.isArray(staysData?.data) ? staysData.data : []));

      const availableTypes = new Set(
        staysList.map((s) => (s.type || s.propertyType || '').toLowerCase().trim())
      );

      const filtered = ALL_TYPES.filter((t) =>
        t.matchTypes.some((m) => availableTypes.has(m))
      );
      const resolved = filtered.length > 0 ? filtered : ALL_TYPES;
      cachedActiveTypes = resolved;
      if (mounted) {
        setActiveTypes(resolved);
      }
    };

    const fetchTypes = async () => {
      try {
        const rawCache = sessionStorage.getItem('stayin_stays_cache');
        if (rawCache) {
          const cachedStays = JSON.parse(rawCache);
          if (Array.isArray(cachedStays) && cachedStays.length > 0) {
            applyTypes(cachedStays);
            return;
          }
        }
      } catch {
        // Ignore invalid cache and fetch from API
      }

      try {
        const stays = await staysAPI.getStays({ summary: 'true' });
        applyTypes(stays);
      } catch (err) {
        console.error('Error fetching what control types:', err);
        if (mounted) setActiveTypes(ALL_TYPES);
      }
    };
    fetchTypes();
    return () => {
      mounted = false;
    };
  }, []);

  const isTypeActive =
    selectedType &&
    selectedType.trim() !== '' &&
    selectedType !== 'All' &&
    selectedType !== 'All Types';

  const displayLabel = isTypeActive ? selectedType : 'What';

  const handleSelect = (typeId) => {
    if (selectedType?.toLowerCase() === typeId.toLowerCase()) {
      setSelectedType('');
    } else {
      setSelectedType(typeId);
    }
    onClose();
  };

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
        className={getConsoleSegmentClassName(isTypeActive, 'rounded-l-full rounded-r-none')}
        title="Filter by stay type"
      >
        <span className="max-w-20 sm:max-w-28 truncate text-center font-bold text-[14px] sm:text-[15px] tracking-tight leading-none">{displayLabel}</span>
      </button>

      {/* Minimal Pop-up Tab (No Heading) */}
      {isOpen && (() => {
        const dropdownContent = (
          <div
            onClick={(e) => e.stopPropagation()}
            className={`${dropdownPortal ? '' : 'absolute top-full mt-2.5 sm:mt-3.5 left-1/2 -translate-x-1/2 z-50 '}w-44 sm:w-48 max-w-[calc(100vw-32px)] p-2 rounded-2xl apple-liquid-dropdown text-[#1f1b16] space-y-1 animate-in fade-in duration-75 shadow-xl border border-slate-200/90 bg-white`}
          >
            <div className="space-y-1">
              {activeTypes.length === 0 ? (
                <div className="px-3 py-2 text-xs text-slate-500">No types available</div>
              ) : (
                activeTypes.map((t) => {
                  const isSelected = selectedType?.toLowerCase() === t.id.toLowerCase();
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelect(t.id)}
                      className={`w-full min-h-[44px] flex items-center justify-between px-4 py-2.5 text-sm rounded-xl font-semibold transition-all cursor-pointer text-left focus:outline-none focus:ring-0 active:scale-95 border ${
                        isSelected
                          ? 'bg-blue-50 border-[#0078d4]/40 text-[#005ba3] shadow-xs'
                          : 'bg-[#f7f4ee] hover:bg-slate-100 border-slate-200/80 text-slate-800'
                      }`}
                    >
                      <span className="tracking-tight">{t.label}</span>
                      {isSelected && (
                        <svg
                          className="w-3.5 h-3.5 text-[#0078d4] shrink-0"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        );
        return dropdownPortal ? createPortal(dropdownContent, dropdownPortal) : dropdownContent;
      })()}
    </div>
  );
}

export default WhatControl;
