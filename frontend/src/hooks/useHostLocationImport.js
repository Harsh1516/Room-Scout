import { useRef, useState } from 'react';
import { toast } from '../context/ToastContext';
import { fetchAddressFromCoords, parseGoogleMapsUrl } from '../utils/geoUtils';
import { staysAPI } from '../services/api';

export function useHostLocationImport({ formData, setFormData, googleMapsUrl, showToast = () => {} }) {
  const [isImportingGMap, setIsImportingGMap] = useState(false);

  const pinRevision = useRef(0);

  const handleMapLocationChange = (lat, lng) => {
    pinRevision.current += 1;
    setFormData((prev) => ({
      ...prev,
      latitude: lat,
      longitude: lng,
    }));
  };

  const handleAddressDetected = (detected) => {
    if (!detected) return;
    setFormData((prev) => ({
      ...prev,
      roadArea: detected.roadArea ? detected.roadArea.trim() : prev.roadArea,
      city: detected.city ? detected.city.trim() : prev.city,
      state: detected.state ? detected.state.trim() : prev.state,
      pincode: detected.pincode ? detected.pincode.trim() : prev.pincode,
    }));
    showToast('Address details updated from map location!', 'success');
  };

  const handleImportGoogleMaps = async () => {
    if (isImportingGMap) return;
    const rawUrl = (googleMapsUrl || '').trim();
    if (!rawUrl) {
      toast.error('Paste a map link or coordinates first.');
      return;
    }

    const revision = ++pinRevision.current;
    try {
      setIsImportingGMap(true);

      const point = parseGoogleMapsUrl(rawUrl) || await staysAPI.resolveMapLink(rawUrl);
      if (revision !== pinRevision.current) return;
      const { latitude: fixedLat, longitude: fixedLng, detectedPlace } = point || {};
      if (!Number.isFinite(fixedLat) || Math.abs(fixedLat) > 90 ||
          !Number.isFinite(fixedLng) || Math.abs(fixedLng) > 180) {
        toast.error('No exact pin found. Share a dropped pin or paste latitude and longitude.');
        return;
      }

      setFormData((prev) => ({
        ...prev,
        latitude: fixedLat,
        longitude: fixedLng,
      }));

      toast.success('Pin imported. Check the address before saving.');
      // Address lookup must never block the pin or overwrite a later selection.
      const initial = formData;
      fetchAddressFromCoords(fixedLat, fixedLng, { detectedPlace }).then((address) => {
        if (!address || revision !== pinRevision.current) return;
        setFormData((prev) => {
          if (prev.latitude !== fixedLat || prev.longitude !== fixedLng) return prev;
          const updated = { ...prev };
          for (const key of ['roadArea', 'city', 'state', 'pincode']) {
            if (address[key] && prev[key] === initial[key]) updated[key] = address[key];
          }
          return updated;
        });
      }).catch(() => { /* The user can still enter address details manually. */ });
    } catch (err) {
      if (revision !== pinRevision.current) return;
      const messages = {
        400: 'The server rejected this link. Paste the full share link or coordinates.',
        404: 'Map import endpoint missing. Check that the backend is up to date.',
        422: 'No exact pin found. Share a dropped pin or paste latitude and longitude.',
        429: 'Too many import requests. Please wait before retrying.',
        502: 'The server could not reach the map provider. Paste coordinates or try again.',
        503: 'Cannot reach the Stay In backend. Check that the server is running.',
        504: 'Map import timed out. Retry or paste the coordinates directly.',
      };
      const detail = err.data?.code === 'MAP_IMPORT' ? err.data.message : messages[err.status];
      toast.error(detail || 'Map import failed. Paste coordinates or try again.');
    } finally {
      setIsImportingGMap(false);
    }
  };

  return {
    isImportingGMap,
    handleMapLocationChange,
    handleAddressDetected,
    handleImportGoogleMaps,
  };
}
