import { useCallback, useEffect, useRef, useState } from 'react';
import { compressImage } from '../utils/imageUtils';
import { bookingsAPI } from '../services/api';
import { toast } from '../context/ToastContext';

/**
 * Manages Aadhar photo selection, compression, preview state, and background pre-upload.
 */
export function useAadharUpload({
  photo,
  setPhoto,
  isUserLoggedIn,
  isReadOnly = false,
}) {
  const inputRef = useRef(null);
  const uploadSeqRef = useRef(0);
  const inFlightUploadRef = useRef(null);
  const startedForDataUrlRef = useRef('');

  const [compressing, setCompressing] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('idle');
  const [localPreview, setLocalPreview] = useState('');
  const [awaitingUpload, setAwaitingUpload] = useState(false);

  const isUploadedUrl = typeof photo === 'string' && /^https?:\/\//i.test(photo);

  const startBackgroundUpload = useCallback(
    (dataUrl) => {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        return null;
      }

      const seq = ++uploadSeqRef.current;
      if (inFlightUploadRef.current?.controller) {
        inFlightUploadRef.current.controller.abort();
      }

      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      startedForDataUrlRef.current = dataUrl;
      setUploadStatus('uploading');

      const uploadPromise = bookingsAPI
        .uploadAadharPhoto(dataUrl, controller ? { signal: controller.signal } : {})
        .then((res) => {
          const uploadedUrl = typeof res?.url === 'string' ? res.url.trim() : '';
          if (uploadSeqRef.current === seq) {
            inFlightUploadRef.current = null;
            if (uploadedUrl) {
              setPhoto?.((prev) => (prev === dataUrl ? uploadedUrl : prev));
              setUploadStatus('ready');
              return uploadedUrl;
            }
            setUploadStatus('fallback');
          }
          return uploadedUrl || dataUrl;
        })
        .catch((err) => {
          if (err?.name === 'AbortError') return null;
          if (uploadSeqRef.current === seq) {
            inFlightUploadRef.current = null;
            setUploadStatus('fallback');
          }
          return dataUrl;
        });

      inFlightUploadRef.current = { seq, dataUrl, promise: uploadPromise, controller };
      return uploadPromise;
    },
    [setPhoto]
  );

  useEffect(() => {
    if (
      !isUserLoggedIn ||
      isReadOnly ||
      typeof photo !== 'string' ||
      !photo.startsWith('data:image/') ||
      startedForDataUrlRef.current === photo ||
      inFlightUploadRef.current
    ) {
      return undefined;
    }

    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        startBackgroundUpload(photo);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isUserLoggedIn, isReadOnly, photo, startBackgroundUpload]);

  const removePhoto = useCallback(() => {
    uploadSeqRef.current += 1;
    if (inFlightUploadRef.current?.controller) {
      inFlightUploadRef.current.controller.abort();
      inFlightUploadRef.current = null;
    }
    startedForDataUrlRef.current = '';
    setLocalPreview('');
    setUploadStatus('idle');
    setPhoto?.('');
  }, [setPhoto]);

  const handleFileChange = useCallback(
    async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        toast.error('Please select a valid image file for Aadhar card.');
        return;
      }

      const pickSeq = ++uploadSeqRef.current;
      if (inFlightUploadRef.current?.controller) {
        inFlightUploadRef.current.controller.abort();
        inFlightUploadRef.current = null;
      }

      setCompressing(true);
      try {
        const compressed = await compressImage(file, { maxDim: 960, quality: 0.72 });
        if (uploadSeqRef.current !== pickSeq) return;
        setLocalPreview(compressed);
        setPhoto?.(compressed);
        if (isUserLoggedIn) {
          startBackgroundUpload(compressed);
        } else {
          startedForDataUrlRef.current = '';
          setUploadStatus('idle');
        }
      } catch (err) {
        toast.error(err?.message || 'Could not process Aadhar card photo.');
      } finally {
        setCompressing(false);
      }
    },
    [isUserLoggedIn, setPhoto, startBackgroundUpload]
  );

  const resolvePendingUpload = useCallback(async (fallbackPhoto) => {
    const activeUpload = inFlightUploadRef.current;
    if (!activeUpload?.promise) return fallbackPhoto;

    setAwaitingUpload(true);
    try {
      const result = await activeUpload.promise;
      return result || fallbackPhoto;
    } finally {
      setAwaitingUpload(false);
    }
  }, []);

  return {
    inputRef,
    compressing,
    uploadStatus,
    localPreview,
    awaitingUpload,
    isUploadedUrl,
    removePhoto,
    handleFileChange,
    resolvePendingUpload,
  };
}
