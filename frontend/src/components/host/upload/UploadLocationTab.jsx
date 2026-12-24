import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Download, CheckCircle2, X, MapPin } from 'lucide-react';
import { MapLocationPicker } from '../../MapLocationPicker';
import { formatCoordinate } from '../../../utils/geoUtils';

export function UploadLocationTab({
 formData,
 setFormData,
 fieldErrors = {},
 onMapLocationChange,
 onAddressDetected,
 googleMapsUrl,
 setGoogleMapsUrl,
 handleImportGoogleMaps,
 isImportingGMap,
}) {
 const [activePulseStep, setActivePulseStep] = useState(1);
 const [showMap, setShowMap] = useState(false);
 const hasPin = [formData.latitude, formData.longitude].every(
   value => value != null && String(value).trim() && Number.isFinite(Number(value))
 );

 useEffect(() => {
   const timer = setInterval(() => {
     setActivePulseStep((prev) => (prev >= 3 ? 1 : prev + 1));
   }, 950);
   return () => clearInterval(timer);
 }, []);

 return (
 <motion.div
 key="step-2"
 initial={{ opacity: 0, y: 12 }}
 animate={{ opacity: 1, y: 0 }}
 exit={{ opacity: 0, y: -12 }}
 transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
 className="max-w-5xl md:max-w-4xl w-full mx-auto space-y-5 sm:space-y-6 md:space-y-3"
 >
 {/* ── CARD 1: Google Maps Fast Import Unified 1-Line Capsule ── */}
      {(() => {
        const circleActionSizeClass = 'w-12 h-12 sm:w-[52px] sm:h-[52px] min-w-[48px] min-h-[48px] rounded-full shrink-0 cursor-pointer flex items-center justify-center active:scale-95 transition-all';
        return setGoogleMapsUrl && (
 <section className="rounded-full border shadow-lg transition-colors
 max-md:bg-white/85 max-md:backdrop-blur-xl max-md:border max-md:border-white/95 max-md:p-1.5 max-md:shadow-[0_8px_24px_-4px_rgba(14,116,144,0.07)]
 md:bg-white md:border-slate-200/90 md:p-1.5 md:shadow-black/5"
 >
 <div className="flex items-center gap-1.5 sm:gap-2 w-full">
 {/* Open Google Maps Button (Circular with authentic Google Maps original icon in center) */}
 <div className="relative shrink-0">
 <span
   aria-hidden="true"
   className={`pointer-events-none absolute -top-1 -left-1 z-20 w-4.5 h-4.5 rounded-full text-[10px] font-bold flex items-center justify-center transition-all duration-300 shadow-xs ${
     activePulseStep === 1
       ? 'bg-emerald-600 text-white scale-115 ring-4 ring-emerald-400/35'
       : 'bg-slate-200 text-slate-600 scale-95 opacity-70'
   }`}
 >
   1
 </span>
 <a
 href="https://www.google.com/maps"
 target="_blank"
 rel="noopener noreferrer"
 className={`${circleActionSizeClass} bg-white hover:bg-slate-50 border border-slate-200/90 shadow-xs ${
   activePulseStep === 1 ? 'ring-2 ring-emerald-500/60' : ''
 }`}
 title="Open Google Maps to find your location"
 aria-label="Open Google Maps"
 >
 <svg
 viewBox="0 0 92.3 132.3"
 className="w-5.5 h-5.5 sm:w-6 sm:h-6 shrink-0"
 fill="none"
 >
 <path fill="#1a73e8" d="M60.2 2.2C55.8.8 51 0 46.1 0 32 0 19.3 6.4 10.8 16.5l21.8 18.3L60.2 2.2z"/>
 <path fill="#ea4335" d="M10.8 16.5C4.1 24.5 0 34.9 0 46.1c0 8.7 1.7 15.7 4.6 22l28-33.3-21.8-18.3z"/>
 <path fill="#4285f4" d="M46.2 28.5c9.8 0 17.7 7.9 17.7 17.7 0 4.3-1.6 8.3-4.2 11.4 0 0 13.9-16.6 27.5-32.7-5.6-10.8-15.3-19-27-22.7L32.6 34.8c3.3-3.8 8.1-6.3 13.6-6.3"/>
 <path fill="#fbbc04" d="M46.2 63.8c-9.8 0-17.7-7.9-17.7-17.7 0-4.3 1.5-8.3 4.1-11.3l-28 33.3c4.8 10.6 12.8 19.2 21 29.9l34.1-40.5c-3.3 3.9-8.1 6.3-13.5 6.3"/>
 <path fill="#34a853" d="M59.1 109.2c15.4-24.1 33.3-35 33.3-63 0-7.7-1.9-14.9-5.2-21.3L25.6 98c2.6 3.4 5.3 7.3 7.9 11.3 9.4 14.5 6.8 23.1 12.8 23.1s3.4-8.7 12.8-23.2"/>
 </svg>
 </a>
 </div>

 {/* Seamless URL Input Inside the Pill */}
 <div className="flex-1 relative flex items-center min-w-0">
 <span
   aria-hidden="true"
   className={`pointer-events-none absolute -top-1 left-1 z-20 w-4.5 h-4.5 rounded-full text-[10px] font-bold flex items-center justify-center transition-all duration-300 shadow-xs ${
     activePulseStep === 2
       ? 'bg-emerald-600 text-white scale-115 ring-4 ring-emerald-400/35'
       : 'bg-slate-200 text-slate-600 scale-95 opacity-70'
   }`}
 >
   2
 </span>
 <input
 type="text"
 value={googleMapsUrl || ''}
 onChange={(e) => setGoogleMapsUrl(e.target.value)}
 onKeyDown={(e) => {
 if (e.key === 'Enter') {
 e.preventDefault();
 handleImportGoogleMaps?.();
 }
 }}
 placeholder="Map link or coordinates"
 aria-label="Paste a map link or coordinates"
 className={`w-full min-h-[48px] sm:min-h-[52px] pl-3.5 sm:pl-4 ${googleMapsUrl ? 'pr-12' : 'pr-3.5'} rounded-full border text-base font-normal focus:outline-none transition-all
 max-md:bg-white/90 max-md:border-slate-300/80 max-md:text-slate-800 max-md:placeholder:text-slate-400 max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-emerald-400/20 max-md:shadow-xs
 md:bg-[#f7f4ee]/80 md:border-slate-200/90 md:text-[#1f1b16] md:placeholder:text-slate-400 md:focus:border-[#006C4A] ${
   activePulseStep === 2 ? 'ring-2 ring-emerald-500/45' : ''
 }`}
 />
 {googleMapsUrl && (
 <button
 type="button"
 onClick={() => setGoogleMapsUrl('')}
 aria-label="Clear location link"
 title="Clear location link"
 className="group absolute right-0 top-1/2 -translate-y-1/2 flex h-12 w-12 touch-manipulation items-center justify-center rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-600"
 >
   <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-slate-700 transition-colors group-hover:bg-slate-300 group-active:bg-slate-400">
     <X aria-hidden="true" className="h-5 w-5 stroke-[2.5]" />
   </span>
 </button>
 )}
 </div>

 {/* Import Button (Circular with icon in center) */}
 <div className="relative shrink-0">
 <span
   aria-hidden="true"
   className={`pointer-events-none absolute -top-1 -right-1 z-20 w-4.5 h-4.5 rounded-full text-[10px] font-bold flex items-center justify-center transition-all duration-300 shadow-xs ${
     activePulseStep === 3
       ? 'bg-emerald-600 text-white scale-115 ring-4 ring-emerald-400/35'
       : 'bg-slate-200 text-slate-600 scale-95 opacity-70'
   }`}
 >
   3
 </span>
 <button
 type="button"
 onClick={handleImportGoogleMaps}
 disabled={isImportingGMap || !googleMapsUrl?.trim()}
 className={`${circleActionSizeClass} max-md:bg-gradient-to-r max-md:from-[#0ea5e9] max-md:to-[#0284c7] max-md:text-white md:bg-[#006C4A] md:hover:bg-[#005a3e] md:text-white shadow-xs disabled:opacity-40 disabled:cursor-not-allowed ${
   activePulseStep === 3 ? 'ring-2 ring-emerald-500/60' : ''
 }`}
 title="Import location coordinates and address"
 aria-label="Import location"
 >
 {isImportingGMap ? (
 <div className="w-4.5 h-4.5 sm:w-5 sm:h-5 rounded-full border-2 border-white/30 border-t-white animate-spin shrink-0" />
 ) : (
 <Download className="w-5 h-5 sm:w-5.5 sm:h-5.5 shrink-0 stroke-[2.2]" />
 )}
 </button>
 </div>
 </div>
 </section>
        );
      })()}

 <p className="px-3 text-xs leading-5 text-slate-600">
   Share a pin from Google Maps or Apple Maps, or paste latitude, longitude. Waze and OpenStreetMap links with pin coordinates also work.
 </p>
 {/* ── CARD 2 & 3: Two-Column Map & Address Layout ── */}
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
 {/* LEFT: Satellite / Interactive Map (7 cols on lg) */}
 <div data-host-field="latitude longitude" tabIndex={-1} className="lg:col-span-7 flex flex-col">
 <section className={`flex-1 rounded-2xl sm:rounded-3xl border shadow-lg overflow-hidden flex flex-col transition-colors ${
   showMap ? 'min-h-[340px] sm:min-h-[400px] md:min-h-[280px]' : 'min-h-[140px]'
 } max-md:bg-white/85 max-md:backdrop-blur-xl max-md:border max-md:border-white/95 max-md:p-3 max-md:shadow-[0_12px_32px_-4px_rgba(14,116,144,0.07),0_2px_8px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)]
 md:bg-white md:border-slate-200/90 md:shadow-black/5`}
 >
 {showMap ? (
 <div className="w-full flex-1 relative min-h-[300px] sm:min-h-[360px] md:min-h-[250px] rounded-xl overflow-hidden">
 <button
   type="button"
   onClick={() => setShowMap(false)}
   className="absolute top-2.5 right-2.5 z-[1000] w-9 h-9 rounded-full bg-white/95 hover:bg-white text-slate-700 hover:text-slate-900 border border-slate-200 shadow-md flex items-center justify-center cursor-pointer active:scale-95 transition-all"
   title="Close Map"
   aria-label="Close Map"
 >
   <X className="w-4.5 h-4.5 stroke-[2.4]" />
 </button>
 <MapLocationPicker
 latitude={formData.latitude}
 longitude={formData.longitude}
 onLocationChange={onMapLocationChange}
 onAddressDetected={onAddressDetected}
 defaultCity={formData.city}
 defaultState={formData.state}
 />
 </div>
 ) : (
 <div className="w-full flex-1 flex flex-col items-center justify-center gap-3 py-5 px-4 text-center">
   <p className="text-xs sm:text-sm text-slate-500 font-medium">
     {hasPin
       ? `Pinned: ${formatCoordinate(formData.latitude)}, ${formatCoordinate(formData.longitude)}`
       : 'Open interactive map to pin your exact property location'}
   </p>
   <button
     type="button"
     onClick={() => setShowMap(true)}
     className="inline-flex items-center gap-2 min-h-[46px] px-6 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm cursor-pointer active:scale-95 transition-all"
   >
     <MapPin className="w-4 h-4 stroke-[2.2]" />
     <span>Show Map</span>
   </button>
 </div>
 )}
 </section>
 </div>

 {/* RIGHT: Address Input Form (5 cols on lg) */}
 <div className="lg:col-span-5 flex flex-col">
 {/* Mobile-Only Heading (Outside, Centered) */}
 <div className="md:hidden text-center px-1 mb-2">
 <h2 className="text-[22px] font-bold text-slate-900 tracking-tight">
 Address Details
 </h2>
 </div>

 <section className="flex-1 rounded-2xl sm:rounded-3xl border shadow-lg flex flex-col justify-between space-y-4 transition-colors
 max-md:bg-white/85 max-md:backdrop-blur-xl max-md:border max-md:border-white/95 max-md:p-4.5 max-md:shadow-[0_12px_32px_-4px_rgba(14,116,144,0.07),0_2px_8px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)]
 md:bg-white md:border-slate-200/90 md:p-3.5 md:sm:p-4 md:shadow-black/5"
 >
 <div>
 {/* Desktop-Only Heading Inside Card (With Subtitle) */}
 <div className="hidden md:block pb-3 mb-4 border-b border-slate-100 text-center">
 <h3 className="text-xl sm:text-2xl font-medium text-[#1f1b16] tracking-tight">
 Address Details
 </h3>
 
 </div>

 <div className="space-y-3.5 md:space-y-2.5">
 {/* Street / Road Area (Multi-line with auto-wrapping) */}
 <div className="space-y-1">
 <textarea
   data-host-field="roadArea"
 rows={2}
 required
 value={formData.roadArea || ''}
 onChange={(e) => setFormData({ ...formData, roadArea: e.target.value })}
 placeholder="Street / Area / Colony *"
 className={`w-full min-h-[58px] sm:min-h-[64px] md:min-h-[52px] py-2 px-3.5 md:px-3 rounded-xl border text-[14px] sm:text-base md:text-xs focus:outline-none transition-all resize-none leading-snug
 max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
 md:bg-[#f7f4ee]/70 md:text-[#1f1b16] md:placeholder:text-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 ${
 fieldErrors.roadArea
 ? 'border-rose-400/60 focus:border-rose-400/60 ring-2 ring-rose-500/20 bg-rose-50/10'
 : 'border-slate-300/80 md:border-slate-200'
 }`}
 />
 {fieldErrors.roadArea && (
 <p className="text-[11px] text-rose-500 font-medium pl-1">{fieldErrors.roadArea}</p>
 )}
 </div>

 {/* City & State (2 columns) */}
 <div className="grid grid-cols-2 gap-3">
 <div className="space-y-1">

 <input
   data-host-field="city"
 type="text"
 required
 value={formData.city || ''}
 onChange={(e) => setFormData({ ...formData, city: e.target.value })}
 placeholder="City *"
 className={`w-full h-11 sm:h-11.5 md:h-9.5 px-3.5 md:px-3 rounded-xl border text-[14px] sm:text-base md:text-xs focus:outline-none transition-all
 max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
 md:bg-[#f7f4ee]/70 md:text-[#1f1b16] md:placeholder:text-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 ${
 fieldErrors.city
 ? 'border-rose-400/60 focus:border-rose-400/60 ring-2 ring-rose-500/20 bg-rose-50/10'
 : 'border-slate-300/80 md:border-slate-200'
 }`}
 />
 {fieldErrors.city && (
 <p className="text-[11px] text-rose-500 font-medium pl-1">{fieldErrors.city}</p>
 )}
 </div>

 <div className="space-y-1">

 <input
   data-host-field="state"
 type="text"
 required
 value={formData.state || ''}
 onChange={(e) => setFormData({ ...formData, state: e.target.value })}
 placeholder="State *"
 className={`w-full h-11 sm:h-11.5 md:h-9.5 px-3.5 md:px-3 rounded-xl border text-[14px] sm:text-base md:text-xs focus:outline-none transition-all
 max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
 md:bg-[#f7f4ee]/70 md:text-[#1f1b16] md:placeholder:text-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 ${
 fieldErrors.state
 ? 'border-rose-400/60 focus:border-rose-400/60 ring-2 ring-rose-500/20 bg-rose-50/10'
 : 'border-slate-300/80 md:border-slate-200'
 }`}
 />
 {fieldErrors.state && (
 <p className="text-[11px] text-rose-500 font-medium pl-1">{fieldErrors.state}</p>
 )}
 </div>
 </div>

 {/* PIN Code & Country */}
 <div className="grid grid-cols-2 gap-3">
 <div className="space-y-1">

 <input
   data-host-field="pincode"
 type="text"
 required
 value={formData.pincode || ''}
 onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
 placeholder="PIN Code *"
 className={`w-full h-11 sm:h-11.5 md:h-9.5 px-3.5 md:px-3 rounded-xl border text-[14px] sm:text-base md:text-xs focus:outline-none transition-all
 max-md:bg-white/90 max-md:backdrop-blur-sm max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
 md:bg-[#f7f4ee]/70 md:text-[#1f1b16] md:placeholder:text-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15 ${
 fieldErrors.pincode
 ? 'border-rose-400/60 focus:border-rose-400/60 ring-2 ring-rose-500/20 bg-rose-50/10'
 : 'border-slate-300/80 md:border-slate-200'
 }`}
 />
 {fieldErrors.pincode && (
 <p className="text-[11px] text-rose-500 font-medium pl-1">{fieldErrors.pincode}</p>
 )}
 </div>

 <div className="space-y-1">

 <input
 type="text"
 disabled
 value="India"
 className="w-full h-11 sm:h-11.5 md:h-9.5 px-3.5 md:px-3 rounded-xl border text-[14px] sm:text-base md:text-xs cursor-not-allowed transition-all
 max-md:bg-white/60 max-md:border-slate-300/70 max-md:text-slate-700 font-medium
 md:bg-slate-100 md:border-slate-200 md:text-slate-500 "
 />
 </div>
 </div>
 </div>
 </div>

 {/* Auto-detected address preview summary (Desktop only) */}
 <div className="hidden md:flex p-3 rounded-xl bg-[#f7f4ee] border border-slate-200/80 items-start gap-2.5">
 <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
 <div className="min-w-0 text-xs text-slate-600 flex-1">
 <span className="font-semibold text-slate-800 block">
 Detected Location
 </span>
 <span className="text-[11px] text-slate-500 line-clamp-2">
 {[formData.roadArea, formData.city, formData.state].filter(Boolean).join(', ') || 'No address specified yet'}
 {formData.pincode ? ` - ${formData.pincode}` : ''}
 </span>
 {hasPin && (
 <div className="mt-1 text-[11px] font-mono text-emerald-700 font-medium select-all">
 Coords: {formatCoordinate(formData.latitude)}, {formatCoordinate(formData.longitude)}
 </div>
 )}
 </div>
 </div>
 </section>
 </div>
 </div>
 </motion.div>
 );
}

export default UploadLocationTab;
