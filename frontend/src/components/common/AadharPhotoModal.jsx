import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Image as ImageIcon, X } from 'lucide-react';

/**
 * Fullscreen portal lightbox displaying a guest's uploaded Aadhar card photo.
 */
export function AadharPhotoLightbox({ previewUrl, errorMessage, onClose }) {
  useEffect(() => {
    if (!previewUrl) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewUrl, onClose]);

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
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Full</span>
          </a>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Aadhar photo preview"
          className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white border border-white/25 flex items-center justify-center cursor-pointer transition-all"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {previewUrl === '__MISSING__' ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="px-6 py-5 rounded-2xl bg-white text-slate-800 text-sm font-medium shadow-2xl border border-slate-200 cursor-default flex items-center gap-2.5"
        >
          <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
          <span>{errorMessage || 'No Aadhar photo uploaded.'}</span>
        </div>
      ) : (
        <img
          src={previewUrl}
          alt="Guest Aadhar Card Full View"
          onClick={(e) => e.stopPropagation()}
          className="max-h-[82vh] max-w-[92vw] object-contain rounded-2xl shadow-2xl border border-white/20 bg-white cursor-default"
        />
      )}
    </div>,
    document.body
  );
}
