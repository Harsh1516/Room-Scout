import { useState, useCallback } from 'react';
import { bookingsAPI } from '../services/api';

/**
 * Extracts a directly attached Aadhar photo URL/dataURI from a guest/booking object.
 */
export function resolveDirectAadharPhoto(record) {
  if (!record) return '';
  return (
    record.aadharPhoto ||
    record.guestAadharPhoto ||
    record.booking?.aadharPhoto ||
    record.booking?.guestAadharPhoto ||
    ''
  );
}

/**
 * Resolves a booking lookup ID from any host/admin guest record shape.
 */
export function resolveBookingLookupId(record) {
  if (!record) return '';
  return (
    record._id ||
    record.bookingId ||
    record.bookingReferenceId ||
    record.id ||
    ''
  );
}

/**
 * Determines whether a guest/booking record came from an online user flow.
 */
export function isOnlineRecord(record) {
  if (!record) return false;
  return Boolean(
    (record.isOnline === true ||
      record.bookingSource === 'ONLINE' ||
      record.bookingSource === 'ONLINE_USER' ||
      (record.source === 'booking' && record.bookingSource !== 'OFFLINE_HOST')) &&
      record.bookingSource !== 'OFFLINE_HOST' &&
      record.source !== 'offline' &&
      record.isOnline !== false
  );
}

/**
 * Hook that opens a guest's uploaded Aadhar photo in a fullscreen lightbox,
 * fetching the booking record on demand when the photo wasn't embedded in list state.
 */
export function useAadharPhotoViewer() {
  const [previewUrl, setPreviewUrl] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [loadingId, setLoadingId] = useState('');
  const [cachedById, setCachedById] = useState({});

  const close = useCallback(() => {
    setPreviewUrl('');
    setErrorMessage('');
  }, []);

  const openForRecord = useCallback(
    async (record) => {
      if (!record) return;
      setErrorMessage('');
      const direct = resolveDirectAadharPhoto(record);
      const lookupId = resolveBookingLookupId(record);
      const knownUrl = direct || (lookupId ? cachedById[lookupId] || '' : '');

      if (knownUrl) {
        setPreviewUrl(knownUrl);
        return;
      }

      if (!lookupId || !isOnlineRecord(record)) {
        setErrorMessage('No Aadhar photo uploaded by this user.');
        setPreviewUrl('__MISSING__');
        return;
      }

      setLoadingId(String(lookupId));
      try {
        const res = await bookingsAPI.getBookingById(lookupId);
        const url =
          res?.booking?.aadharPhoto ||
          res?.booking?.guestAadharPhoto ||
          res?.aadharPhoto ||
          '';
        setCachedById((prev) => ({ ...prev, [lookupId]: url }));
        if (url) {
          setPreviewUrl(url);
        } else {
          setErrorMessage('No Aadhar photo was uploaded for this booking.');
          setPreviewUrl('__MISSING__');
        }
      } catch {
        setErrorMessage('Unable to load Aadhar photo right now.');
        setPreviewUrl('__MISSING__');
      } finally {
        setLoadingId('');
      }
    },
    [cachedById]
  );

  return {
    previewUrl,
    errorMessage,
    loadingId,
    cachedById,
    setCachedById,
    openForRecord,
    close,
  };
}
