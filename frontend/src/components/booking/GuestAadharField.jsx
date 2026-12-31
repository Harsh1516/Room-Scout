import { Plus, X } from 'lucide-react';

/**
 * Full-width Aadhar photo upload/preview field supporting image preview lightbox and background upload status.
 */
export function GuestAadharField({
  inputId,
  inputRef,
  photoUrl,
  isHost,
  isReadOnly,
  isPendingBooking,
  isUserRequestSelection,
  compressing,
  uploadStatus,
  isUploadedUrl,
  autoFocusTrigger = false,
  onFileChange,
  onRemove,
  onPreview,
}) {
  const subtitle = compressing
    ? isHost
      ? 'Compressing image'
      : 'Optimizing image'
    : isPendingBooking
    ? 'Attached to request'
    : isHost && isUserRequestSelection
    ? 'Tap photo to view'
    : isUploadedUrl
    ? 'Uploaded & ready • Tap to change'
    : 'Tap to change';

  return (
    <div className="relative w-full">
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={onFileChange}
        disabled={isReadOnly || compressing}
        className="hidden"
      />

      {photoUrl ? (
        <div
          className={`w-full min-h-[44px] sm:min-h-[46px] flex items-center gap-2.5 px-2.5 py-1 rounded-2xl transition-all text-left shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
            !isReadOnly ? 'pr-11' : 'pr-3.5'
          } ${
            isReadOnly || compressing
              ? 'bg-slate-100 border border-slate-200'
              : 'bg-[#f7f4ee]/85 border border-slate-200/90 hover:border-slate-300'
          }`}
        >
          <button
            type="button"
            autoFocus={autoFocusTrigger}
            onClick={() => onPreview(photoUrl)}
            aria-label="Preview Aadhar card photo"
            title="Tap to preview Aadhar photo"
            className="w-8 h-8 rounded-lg overflow-hidden border-[1.5px] border-emerald-500 shadow-2xs shrink-0 cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <img src={photoUrl} alt="Aadhar card preview" className="w-full h-full object-cover" />
          </button>

          <button
            type="button"
            disabled={compressing}
            onClick={() => (isReadOnly ? onPreview(photoUrl) : inputRef.current?.click())}
            className="min-w-0 flex-1 py-0 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 rounded-lg"
          >
            <span className="block text-[13px] sm:text-[13.5px] font-semibold leading-none truncate text-[#1f1b16]">
              {compressing ? 'Processing photo...' : 'Aadhar added'}
            </span>
            <span className="flex items-center gap-1.5 text-[11.5px] leading-none truncate mt-1 text-emerald-700 font-medium">
              {!compressing && uploadStatus === 'uploading' && !isUploadedUrl ? (
                <>
                  <span className="w-3 h-3 rounded-full border-[1.5px] border-emerald-600 border-t-transparent animate-spin shrink-0" />
                  <span className="truncate">Securing photo in background...</span>
                </>
              ) : (
                subtitle
              )}
            </span>
          </button>

          {!isReadOnly && (
            <button
              type="button"
              onClick={onRemove}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-500 hover:text-rose-600 flex items-center justify-center shadow-2xs transition-colors cursor-pointer"
              title="Remove Aadhar photo"
              aria-label="Remove Aadhar photo"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <button
          type="button"
          autoFocus={autoFocusTrigger}
          disabled={isReadOnly || compressing}
          onClick={() => inputRef.current?.click()}
          className={`w-full min-h-[44px] sm:min-h-[46px] flex items-center gap-2.5 px-2.5 py-1 pr-4 rounded-2xl transition-all text-left shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
            isReadOnly || compressing
              ? 'bg-slate-100 border border-slate-200 cursor-not-allowed select-none'
              : 'bg-[#f7f4ee]/85 hover:bg-[#f7f4ee] border border-slate-200/90 hover:border-slate-300 cursor-pointer active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900'
          }`}
        >
          <span
            aria-hidden="true"
            className={`w-8 h-8 rounded-lg border-[1.5px] border-dashed border-slate-400 bg-white flex items-center justify-center text-slate-700 shadow-2xs shrink-0 ${
              compressing ? 'animate-pulse' : ''
            }`}
          >
            <Plus className="w-4 h-4 stroke-[2.3]" />
          </span>

          <span className="min-w-0 flex-1">
            <span className="block text-[13px] sm:text-[13.5px] font-semibold leading-none truncate text-slate-700">
              {compressing ? 'Processing photo...' : isHost ? 'Aadhar Photo' : 'Aadhar Photo *'}
            </span>
            <span className="block text-[11.5px] leading-none truncate mt-1 text-slate-400">
              {compressing
                ? isHost
                  ? 'Compressing image'
                  : 'Optimizing image'
                : isHost && isUserRequestSelection
                ? 'Not uploaded'
                : isHost
                ? 'Optional upload'
                : 'Tap + to upload first'}
            </span>
          </span>
        </button>
      )}
    </div>
  );
}
