import { useMemo, useRef } from 'react';
import {
  X,
  Star,
  CheckCircle2,
  ExternalLink,
  Building2,
  Camera,
  Home,
  Car,
  RefreshCw,
} from 'lucide-react';
import {
  getSafeImgSrc,
  formatMemorySize,
  getImageSize,
} from '../../../utils/imageUtils';

const SHOWCASE_PHOTO_CONFIG = [
  { key: 'front', label: 'Front View', icon: Building2, desc: 'Property facade (Cover Photo)' },
  { key: 'side', label: 'Side View', icon: Camera, desc: 'Side angle or elevation' },
  { key: 'balcony', label: 'Balcony', icon: Home, desc: 'Balcony or outdoor terrace' },
  { key: 'parking', label: 'Parking', icon: Car, desc: 'Parking area or driveway' },
];

export function UploadPhotosTab({
  formData,
  fieldErrors = {},
  setFormData,
  fileInputRef,
  onFileUpload,
  onRemovePhoto,
  onSetCoverPhoto,
  onReplacePhoto,
  onSlotUpload,
  draggedPhotoIndex,
  dragOverIndex,
  onPhotoDragStart,
  onPhotoDragOver,
  onPhotoDragLeave,
  onPhotoDrop,
  maxPhotos = 4,
  section = 'all',
}) {
  const showGallery = section === 'all' || section === 'gallery';
  const showVideo = section === 'all' || section === 'video';
  const replaceInputRefs = useRef({});
  const slotInputRefs = useRef({});

  const imagesList = useMemo(() => {
    return Array.isArray(formData.images) ? formData.images.slice(0, maxPhotos) : [];
  }, [formData.images, maxPhotos]);

  const totalMemoryBytes = useMemo(() => {
    return imagesList.reduce((acc, imgUrl) => acc + getImageSize(imgUrl), 0);
  }, [imagesList]);

  const totalMemoryFormatted = useMemo(() => {
    return formatMemorySize(totalMemoryBytes);
  }, [totalMemoryBytes]);

  return (
    <div
      className={`w-full mx-auto ${
        section === 'all'
          ? 'max-w-6xl space-y-5 md:space-y-0 md:grid md:grid-cols-12 md:gap-5 lg:gap-6 md:items-start'
          : 'max-w-3xl space-y-5'
      }`}
    >
      {/* Master multi-file input */}
      {showGallery && (
      <input
        type="file"
        ref={fileInputRef}
        multiple
        accept="image/*"
        onChange={onFileUpload}
        className="hidden"
      />
      )}

      {/* ── CARD 1: Gallery Manager Header & Grid (Left Side on Desktop) ── */}
      {showGallery && (
      <div className={`${section === 'all' ? 'md:col-span-7' : ''} flex flex-col space-y-2.5 sm:space-y-3 min-w-0`}>
        {/* Mobile-Only Heading (Outside, Centered) */}
        <div className="md:hidden text-center px-1 mb-2">
          <h2 className="text-[22px] font-bold text-slate-900 tracking-tight">
            Property Showcase Gallery
          </h2>
        </div>

        {/* Card Body */}
        <section
          className="rounded-2xl sm:rounded-3xl border shadow-lg space-y-3 sm:space-y-4 transition-colors
          max-md:bg-white/85 max-md:backdrop-blur-xl max-md:border max-md:border-white/95 max-md:p-4.5 max-md:shadow-[0_12px_32px_-4px_rgba(14,116,144,0.07),0_2px_8px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)]
          md:bg-white md:border-slate-200/90 md:p-4 md:shadow-black/5"
        >
          {/* Mobile Top Bar */}
          <div className="flex md:hidden items-center justify-end pb-2.5 border-b border-slate-100">
            <div className="flex items-center gap-2 ml-auto">
              {imagesList.length > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold font-mono tracking-tight bg-slate-100/90 text-slate-800 border border-slate-200 shadow-2xs">
                  {totalMemoryFormatted}
                </span>
              )}
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-tight bg-sky-50 text-sky-800 border border-sky-200 shadow-2xs">
                {imagesList.length} / {maxPhotos} Photos
              </span>
            </div>
          </div>

          {/* Desktop Gallery Header Inside Card */}
          <div className="hidden md:flex items-center justify-end pb-2.5 border-b border-slate-100">
            {/* Right Pills: Memory Size & Photo Count */}
            <div className="flex items-center gap-2 shrink-0 select-none">
              {imagesList.length > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-[11.5px] font-bold font-mono tracking-tight bg-slate-100/90 text-slate-800 border border-slate-200 shadow-2xs">
                  {totalMemoryFormatted}
                </span>
              )}
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-bold tracking-tight bg-sky-50 text-sky-800 border border-sky-200 shadow-2xs">
                {imagesList.length} / {maxPhotos} Photos
              </span>
            </div>
          </div>

          {fieldErrors.images && !imagesList.length && (
            <p role="alert" className="text-xs font-medium text-rose-600">{fieldErrors.images}</p>
          )}

          {/* ── PHOTO GRID: 1 Full-Width Cover + 3 Specific View Slots in One Row ── */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {SHOWCASE_PHOTO_CONFIG.map((config, i) => {
              const imgUrl = imagesList[i];
              const hasPhoto = Boolean(imgUrl);
              const isCover = i === 0;
              const isBeingDragged = draggedPhotoIndex === i;
              const isDragTarget = dragOverIndex === i;
              const size = hasPhoto ? getImageSize(imgUrl) : 0;
              const Icon = config.icon;

              if (hasPhoto) {
                return (
                  <div
                    key={`photo-slot-${i}`}
                    draggable
                    onDragStart={(e) => onPhotoDragStart?.(e, i)}
                    onDragOver={(e) => onPhotoDragOver?.(e, i)}
                    onDragLeave={(e) => onPhotoDragLeave?.(e, i)}
                    onDrop={(e) => onPhotoDrop?.(e, i)}
                    className={`relative rounded-xl sm:rounded-2xl overflow-hidden w-full group/card bg-slate-900 shadow-xs cursor-grab active:cursor-grabbing transition-all select-none border-2 ${
                      i === 0
                        ? 'col-span-3 aspect-[16/9] border-[#006C4A] ring-2 ring-[#006C4A]/20'
                        : 'col-span-1 max-md:aspect-square md:aspect-[16/10] border-slate-200 hover:border-slate-400'
                    } ${
                      isDragTarget ? 'border-emerald-400 scale-[1.02] shadow-lg ring-2 ring-emerald-400/40' : ''
                    } ${isBeingDragged ? 'opacity-40 scale-95' : 'opacity-100'}`}
                  >
                    {/* Hidden Replace Input */}
                    <input
                      type="file"
                      ref={(el) => (replaceInputRefs.current[i] = el)}
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && typeof onReplacePhoto === 'function') {
                          onReplacePhoto(i, file);
                        }
                        if (replaceInputRefs.current[i]) {
                          replaceInputRefs.current[i].value = '';
                        }
                      }}
                      className="hidden"
                    />

                    <img
                      src={getSafeImgSrc(imgUrl)}
                      alt={config.label}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover pointer-events-none group-hover/card:scale-105 transition-transform duration-300"
                    />

                    {/* Gradient Overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/40 pointer-events-none" />

                    {/* Top Action Bar */}
                    <div className="absolute top-2 left-2 right-2 sm:top-3 sm:left-3 sm:right-3 flex items-center justify-between z-10 pointer-events-none">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {size > 0 && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-black/65 backdrop-blur-md text-emerald-300 text-[10px] font-mono font-medium border border-emerald-400/30">
                            {formatMemorySize(size)}
                          </span>
                        )}
                      </div>

                      {/* Top Right Cross Button matching room card cross button size */}
                      <button
                        type="button"
                        onClick={(e) => onRemovePhoto(imgUrl, e)}
                        className="pointer-events-auto z-20 w-[27px] h-[27px] sm:w-[29px] sm:h-[29px] rounded-full flex items-center justify-center bg-rose-500 hover:bg-rose-600 active:bg-rose-700 text-white border border-white/40 shadow-md shadow-rose-950/30 transition-all duration-150 active:scale-90 cursor-pointer"
                        title="Remove photo"
                      >
                        <span className="material-symbols-outlined text-[15px] sm:text-[16px] font-bold leading-none">close</span>
                      </button>
                    </div>

                    {/* Bottom Action Bar */}
                    <div className="absolute bottom-2 left-2 right-2 sm:bottom-3 sm:left-3 sm:right-3 flex items-center justify-between z-10 pointer-events-none">
                      {isCover ? (
                        <span className="text-[10px] sm:text-xs font-semibold text-emerald-300 flex items-center gap-1 drop-shadow-sm">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                          <span>Front View • Shown first</span>
                        </span>
                      ) : <div />}

                      <span className="text-[10px] text-white/70 font-medium hidden sm:inline-block drop-shadow-sm">
                        Drag to reorder
                      </span>
                    </div>
                  </div>
                );
              }

              // Empty Slot Upload Placeholder for config.label
              return (
                <div
                  key={`empty-slot-${i}`}
                  className={`flex flex-col ${i === 0 ? 'col-span-3' : 'col-span-1'}`}
                >
                  <input
                    type="file"
                    ref={(el) => (slotInputRefs.current[i] = el)}
                    accept="image/*"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        if (typeof onSlotUpload === 'function') {
                          onSlotUpload(i, e.target.files);
                        } else if (typeof onFileUpload === 'function') {
                          onFileUpload(e);
                        }
                      }
                      if (slotInputRefs.current[i]) {
                        slotInputRefs.current[i].value = '';
                      }
                    }}
                    className="hidden"
                  />

                  <button
                    type="button"
                    data-host-field={isCover ? 'images' : undefined}
                    onClick={() => slotInputRefs.current[i]?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                        if (typeof onSlotUpload === 'function') {
                          onSlotUpload(i, e.dataTransfer.files);
                        } else if (typeof onFileUpload === 'function') {
                          onFileUpload({ target: { files: e.dataTransfer.files } });
                        }
                      }
                    }}
                    className={`rounded-xl sm:rounded-2xl border-2 border-dashed w-full flex flex-col items-center justify-center ${
                      i === 0 ? 'p-3 sm:p-5' : 'p-2 sm:p-4'
                    } text-center cursor-pointer transition-all duration-200 group
                    max-md:bg-sky-50/50 max-md:border-sky-300 max-md:hover:bg-sky-50/80
                    md:bg-[#f7f4ee]/50 md:border-slate-300 md:hover:bg-emerald-50/30 md:hover:border-[#006C4A] ${
                      i === 0
                        ? 'aspect-[16/9]'
                        : 'max-md:aspect-square md:aspect-[16/10]'
                    }`}
                  >
                    <div
                      className={`${i === 0 ? 'w-9 h-9 sm:w-11 sm:h-11' : 'w-8 h-8 sm:w-10 sm:h-10'} rounded-xl sm:rounded-2xl flex items-center justify-center transition-all mb-1 sm:mb-2 shadow-2xs group-hover:scale-110
                      max-md:bg-white max-md:text-[#0284c7]
                      md:bg-slate-100 md:group-hover:bg-[#006C4A] md:text-slate-500 md:group-hover:text-white`}
                    >
                      <Icon className={i === 0 ? 'w-5 h-5' : 'w-4 h-4 sm:w-5 sm:h-5'} />
                    </div>

                    <div className="flex items-center gap-1 flex-wrap justify-center">
                      <span
                        className={`${i === 0 ? 'text-xs sm:text-sm' : 'text-[11px] sm:text-xs'} font-semibold transition-colors leading-tight
                        max-md:text-slate-800 md:text-slate-800 md:group-hover:text-[#006C4A]`}
                      >
                        + Add {config.label}
                      </span>
                      {isCover && (
                        <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100/70 px-1.5 py-0.2 rounded">
                          Cover
                        </span>
                      )}
                    </div>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>
      )}

      {/* ── CARD 2: Video Walkthrough Tour (Optional - Right Side on Desktop) ── */}
      {showVideo && (
      <div className={`${section === 'all' ? 'md:col-span-5' : ''} flex flex-col space-y-2.5 sm:space-y-3 min-w-0`}>
        {/* Mobile-Only Heading (Outside, Centered) */}
        <div className="md:hidden text-center px-1 mb-2 mt-4">
          <h2 className="text-[22px] font-bold text-slate-900 tracking-tight">
            Video Link
          </h2>
        </div>

        {/* Card Body */}
        <section
          className="rounded-2xl sm:rounded-3xl border shadow-lg space-y-3 sm:space-y-3.5 transition-colors
          max-md:bg-white/85 max-md:backdrop-blur-xl max-md:border max-md:border-white/95 max-md:p-4.5 max-md:shadow-[0_12px_32px_-4px_rgba(14,116,144,0.07),0_2px_8px_rgba(0,0,0,0.02),inset_0_1px_0_rgba(255,255,255,1)]
          md:bg-white md:border-slate-200/90 md:p-4 md:shadow-black/5"
        >
          {/* Mobile Top Bar */}
          <div className="flex md:hidden items-center justify-between min-h-[26px] pb-2.5 border-b border-slate-100">
            <span className="text-[15px] font-semibold text-slate-500 tracking-tight">
              Optional
            </span>
            {formData.instagramVideoUrl?.trim() ? (
              <a
                href={
                  formData.instagramVideoUrl.startsWith('http')
                    ? formData.instagramVideoUrl
                    : `https://${formData.instagramVideoUrl}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-sky-50 hover:bg-sky-100 active:scale-95 text-[#0284c7] border border-sky-200 transition-all cursor-pointer shadow-xs"
                title="Open video walkthrough link in new tab"
              >
                <span>Open Link</span>
                <ExternalLink className="w-3 h-3 opacity-90" />
              </a>
            ) : null}
          </div>

          {/* Desktop-Only Heading Inside Card */}
          <div className="hidden md:block pb-2.5 border-b border-slate-100 text-center relative">
            <h3 className="text-base font-medium text-[#1f1b16] tracking-tight">
              Video Link
            </h3>
            <span className="text-[11px] font-medium text-slate-400 block">
              Optional listing walkthrough
            </span>

            {formData.instagramVideoUrl?.trim() && (
              <a
                href={
                  formData.instagramVideoUrl.startsWith('http')
                    ? formData.instagramVideoUrl
                    : `https://${formData.instagramVideoUrl}`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold transition-all shadow-xs absolute right-0 top-1/2 -translate-y-1/2 cursor-pointer active:scale-95"
                title="Open video walkthrough link in new tab"
              >
                <span>Open Link</span>
                <ExternalLink className="w-3 h-3 opacity-80" />
              </a>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="relative flex items-center">
              <input
                type="url"
                data-host-field="instagramVideoUrl"
                value={formData.instagramVideoUrl || ''}
                onChange={(e) => setFormData({ ...formData, instagramVideoUrl: e.target.value })}
                placeholder="Instagram Reel or YouTube video walkthrough link..."
                className="w-full h-11 sm:h-12 md:h-10 px-4 pr-10 md:px-3 md:pr-10 rounded-xl border text-[14px] sm:text-base md:text-xs focus:outline-none transition-all
                max-md:bg-white/90 max-md:backdrop-blur-sm max-md:border-slate-300/80 max-md:text-slate-800 max-md:font-normal max-md:placeholder:text-slate-400 max-md:shadow-[0_1px_3px_rgba(0,0,0,0.04)] max-md:focus:bg-white max-md:focus:ring-2 max-md:focus:ring-sky-400/20
                md:bg-[#f7f4ee]/70 md:border-slate-200 md:text-[#1f1b16] md:placeholder-slate-400 md:focus:border-[#006C4A] md:focus:ring-2 md:focus:ring-[#006C4A]/15"
              />
              {formData.instagramVideoUrl?.trim() && (
                <a
                  href={
                    formData.instagramVideoUrl.startsWith('http')
                      ? formData.instagramVideoUrl
                      : `https://${formData.instagramVideoUrl}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="absolute right-2.5 p-1.5 rounded-lg max-md:text-sky-600 max-md:hover:text-sky-800 md:text-slate-400 md:hover:text-[#1f1b16] md:hover:bg-slate-100 transition-colors"
                  title="Open video link"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </section>
      </div>
      )}
    </div>
  );
}

export default UploadPhotosTab;
