import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Image as ImageIcon, X } from 'lucide-react';
import { useModalDialog } from '../../hooks/useModalDialog';

function LightboxMedia({ previewUrl, errorMessage, stopPropagation = false }) {
  const stopIfNeeded = stopPropagation ? (e) => e.stopPropagation() : undefined;
  if (previewUrl === '__MISSING__') {
    return (
      <div
        onClick={stopIfNeeded}
        className="px-6 py-5 rounded-2xl bg-white text-slate-800 text-sm font-medium shadow-2xl border border-slate-200 cursor-default flex items-center gap-2.5"
      >
        <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
        <span>{errorMessage || 'No Aadhar photo uploaded.'}</span>
      </div>
    );
  }
  return (
    <img
      src={previewUrl}
      alt="Guest Aadhar Card Full View"
      onClick={stopIfNeeded}
      className={`${stopPropagation ? 'max-h-[82vh] max-w-[92vw]' : 'max-h-[78vh] max-w-[90vw]'} object-contain rounded-2xl shadow-2xl border border-white/20 bg-white ${stopPropagation ? 'cursor-default' : ''}`}
    />
  );
}

/**
 * Fullscreen lightbox displaying a guest's uploaded Aadhar card photo.
 * Uses native top-layer <dialog> stacking when opened over another modal dialog.
 */
export function AadharPhotoLightbox({ previewUrl, errorMessage, onClose, useTopLayer = false }) {
  const { dialogRef, requestClose } = useModalDialog({
    enabled: useTopLayer,
    isOpen: Boolean(previewUrl),
    onClose,
  });

  useEffect(() => {
    if (useTopLayer || !previewUrl) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewUrl, onClose, useTopLayer]);

  if (useTopLayer) {
    return (
      <dialog
        ref={dialogRef}
        closedby="any"
        aria-label="Aadhar photo preview"
        className="aadhar-lightbox-dialog m-auto max-w-[92vw] max-h-[90dvh] p-0 bg-transparent border-0 overflow-visible shadow-none"
      >
        {previewUrl && (
          <div className="relative flex flex-col items-center justify-center gap-3">
            <div className="flex items-center justify-end gap-2 self-end">
              {previewUrl !== '__MISSING__' && (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-semibold flex items-center gap-1.5 transition-all"
                  title="Open Aadhar photo in new tab"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Full</span>
                </a>
              )}
              <button
                type="button"
                autoFocus
                onClick={requestClose}
                aria-label="Close Aadhar photo preview"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center justify-center cursor-pointer transition-all"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <LightboxMedia previewUrl={previewUrl} errorMessage={errorMessage} />
          </div>
        )}
      </dialog>
    );
  }

  if (!previewUrl || typeof document === 'undefined') return null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[10000] bg-black/80 backdrop-blur-xs flex flex-col items-center justify-center p-4 sm:p-6 cursor-pointer"
    >
      <div className="absolute top-4 right-4 flex items-center gap-2">
        {previewUrl !== '__MISSING__' && (
          <a
            href={previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="h-10 px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-semibold flex items-center gap-1.5 transition-all"
            title="Open Aadhar photo in new tab"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Open Full</span>
          </a>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Aadhar photo preview"
          className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center justify-center cursor-pointer transition-all"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
      <LightboxMedia previewUrl={previewUrl} errorMessage={errorMessage} stopPropagation />
    </div>,
    document.body
  );
}
