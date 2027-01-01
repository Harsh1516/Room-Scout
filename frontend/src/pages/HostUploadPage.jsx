import { getSocket } from '../services/socket';
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { ChevronLeft, Check, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { adminAPI, staysAPI, paymentsAPI, subscriptionsAPI } from '../services/api';
import { Left } from '../components/navbar/Left';
import { Login } from '../components/navbar/Login';
import { toast } from '../context/ToastContext';
import { HostUploadTabs } from '../components/host/HostUploadTabs';
import { UploadBasicsTab } from '../components/host/upload/UploadBasicsTab';
import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { fetchAddressFromCoords, parseGoogleMapsUrl } from '../utils/geoUtils';
import { isRoomMatchingCategory } from '../utils/dateUtils';
import { computeStayRating } from '../utils/ratingUtils';

import { UploadLocationTab } from '../components/host/upload/UploadLocationTab';
import { UploadPerksRulesTab } from '../components/host/upload/UploadPerksRulesTab';
import { UploadPhotosTab } from '../components/host/upload/UploadPhotosTab';
import { UploadRoomsPricingTab } from '../components/host/upload/UploadRoomsPricingTab';
import { UploadUpiTab } from '../components/host/upload/UploadUpiTab';
import UploadProgressModal from '../components/host/upload/UploadProgressModal';
import { saveImagesToIndexedDB, loadImagesFromIndexedDB, clearImagesFromIndexedDB } from '../utils/draftStorage';

import {
  MAX_PHOTOS,
  MAX_DESCRIPTION_CHARS,
  WIZARD_STEPS,
  hostPropertySchema,
  DEFAULT_HOST_FORM_DATA,
  CANONICAL_DRAFT_KEY,
  getDraftStorageKey,
  saveDraftToStorage,
  clearDraftFromStorage,
  loadDraftFromStorage,
  reconcileRoomsWithRates,
} from '../utils/hostDraftStorage';
import { useHostRoomForm } from '../hooks/useHostRoomForm';
import { useHostPerksRules } from '../hooks/useHostPerksRules';
import { useHostPhotoUpload } from '../hooks/useHostPhotoUpload';
import { useHostLocationImport } from '../hooks/useHostLocationImport';
import { useHostUploadWizard } from '../hooks/useHostUploadWizard';

const SCROLL_SECTION_THEMES = {
  host: {
    id: 'upload-section-1',
    badge: '01',
    title: 'Host Details',
    subtitle: 'Host contact info & optional property manager',
    shell: 'bg-white bg-gradient-to-b from-[#f0f9ff] via-white to-white border-sky-500',
    badgeClass: 'bg-sky-600 text-white',
    headerBorder: 'border-sky-100',
    zClass: 'z-[11]',
    isLast: false,
  },
  property: {
    id: 'upload-section-property',
    badge: '02',
    title: 'Property Overview',
    subtitle: 'Property name, category & gender policy',
    shell: 'bg-white bg-gradient-to-b from-[#eef2ff] via-white to-white border-indigo-500',
    badgeClass: 'bg-indigo-600 text-white',
    headerBorder: 'border-indigo-100',
    zClass: 'z-[12] md:-mt-10',
    isLast: false,
  },
  2: {
    id: 'upload-section-2',
    badge: '03',
    title: 'Location & Address',
    subtitle: 'Google Maps quick import, pin & address',
    shell: 'bg-white bg-gradient-to-b from-[#ecfdf5] via-white to-white border-emerald-500',
    badgeClass: 'bg-emerald-600 text-white',
    headerBorder: 'border-emerald-100',
    zClass: 'z-[13] md:-mt-10',
    isLast: false,
  },
  3: {
    id: 'upload-section-3',
    badge: '04',
    title: 'Facilities & Amenities',
    subtitle: 'Amenities & perks available at your stay',
    shell: 'bg-white bg-gradient-to-b from-[#fffbeb] via-white to-white border-amber-500',
    badgeClass: 'bg-amber-600 text-white',
    headerBorder: 'border-amber-100',
    zClass: 'z-[14] md:-mt-10',
    isLast: false,
  },
  rules: {
    id: 'upload-section-rules',
    badge: '05',
    title: 'House Rules & Policies',
    subtitle: 'Guest guidelines & stay policies',
    shell: 'bg-white bg-gradient-to-b from-[#fff1f2] via-white to-white border-rose-500',
    badgeClass: 'bg-rose-600 text-white',
    headerBorder: 'border-rose-100',
    zClass: 'z-[15] md:-mt-10',
    isLast: false,
  },
  4: {
    id: 'upload-section-4',
    badge: '06',
    title: 'Property Photos & Video',
    subtitle: 'Upload gallery photos & optional video link',
    shell: 'bg-white bg-gradient-to-b from-[#f5f3ff] via-white to-white border-violet-500',
    badgeClass: 'bg-violet-600 text-white',
    headerBorder: 'border-violet-100',
    zClass: 'z-[16] md:-mt-10',
    isLast: false,
  },
  5: {
    id: 'upload-section-5',
    badge: '07',
    title: 'Rooms & Pricing',
    subtitle: 'Categories, room numbers & rates',
    shell: 'bg-white bg-gradient-to-b from-[#f0fdfa] via-white to-white border-teal-500',
    badgeClass: 'bg-teal-600 text-white',
    headerBorder: 'border-teal-100',
    zClass: 'z-[17] md:-mt-10',
    isLast: false,
  },
  6: {
    id: 'upload-section-6',
    badge: '08',
    title: 'UPI & Payment Setup',
    subtitle: 'Direct UPI payment setup',
    shell: 'bg-white bg-gradient-to-b from-[#fdf4ff] via-white to-white border-fuchsia-500',
    badgeClass: 'bg-fuchsia-600 text-white',
    headerBorder: 'border-fuchsia-100',
    zClass: 'z-[18] md:-mt-10',
    isLast: true,
  },
};

const SCROLL_SECTION_ORDER = ['host', 'property', 2, 3, 'rules', 4, 5, 6];

// Maps each scroll section to the wizard step it belongs to (1..6)
const SCROLL_SECTION_TO_STEP = {
  host: 1,
  property: 1,
  2: 2,
  3: 3,
  rules: 3,
  4: 4,
  5: 5,
  6: 6,
};

function ScrollSectionCard({ sectionKey, children, title }) {
  const theme = SCROLL_SECTION_THEMES[sectionKey] || SCROLL_SECTION_THEMES.host;
  const isFirst = sectionKey === 'host';

  return (
    <>
      {/* A sticky card's visible position can differ from its document position. */}
      <div id={`${theme.id}-anchor`} aria-hidden="true" />
      <section
        id={theme.id}
        className={`scroll-mt-24 relative ${!isFirst ? '-mt-8 sm:-mt-10' : ''} min-h-svh flex flex-col w-full rounded-t-[2.5rem] sm:rounded-t-[3rem] rounded-b-none border-t-2 border-x-0 border-b-0 shadow-[0_-4px_12px_rgba(15,23,42,0.1)] md:shadow-[0_-18px_38px_-6px_rgba(15,23,42,0.24)] md:transition-colors ${theme.zClass} ${theme.shell}`}
      >
        <div className={`shrink-0 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 ${isFirst ? 'pt-20 sm:pt-24' : 'pt-3.5'} pb-1 flex flex-col items-center justify-center gap-2.5`}>
          <span aria-hidden="true" className="w-10 h-1 rounded-full bg-slate-300/90" />
          <span className={`px-3 py-0.5 rounded-full text-[11px] font-extrabold tracking-wider uppercase shadow-xs ${theme.badgeClass}`}>
            Section {theme.badge}
          </span>
          {title && (
            <h2 className="text-[22px] sm:text-2xl md:text-base font-bold md:font-black tracking-tight text-slate-900 leading-tight text-center pt-0.5">
              {title}
            </h2>
          )}
        </div>
        <div data-host-scroll tabIndex={-1} className="flex-1 w-full max-md:**:backdrop-filter-none!">
          <div className={`max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 sm:pt-4 ${theme.isLast ? 'pb-32 md:pb-80' : 'pb-44 md:pb-64'}`}>
            {children}
          </div>
        </div>
      </section>
    </>
  );
}

export function HostUploadPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, updateUserSession } = useAuth();


  // Start from the saved step until the browser reports the visible card.
  const [initialStep] = useState(() => {
    if (location.state?.initialStep && Number(location.state.initialStep) >= 1 && Number(location.state.initialStep) <= 6) {
      return Number(location.state.initialStep);
    }
    const draft = loadDraftFromStorage(user);
    if (draft?.activeStep && Number(draft.activeStep) >= 1 && Number(draft.activeStep) <= 6) {
      return Number(draft.activeStep);
    }
    return 1;
  });
  // Event handlers need the latest step, but scrolling must not re-render the form.
  const activeStepRef = useRef(initialStep);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [isUploadComplete, setIsUploadComplete] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [pendingNavigateHost, setPendingNavigateHost] = useState(null);
  const [isEditing, setIsEditing] = useState(() => {
    const passed = location.state?.hostProperty;
    return Boolean(
      location.state?.fromDashboard &&
      passed &&
      typeof passed === 'object' &&
      (passed.propertyName || passed.title)
    );
  });
  const [hostSubscription, setHostSubscription] = useState(() => {
    if (location.state?.hostProperty?.subscription) {
      return location.state.hostProperty.subscription;
    }
    try {
      const raw = localStorage.getItem('stayhub_host_subscription_cache');
      return raw ? JSON.parse(raw)?.subscription || null : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (!isEditing) return;
    let mounted = true;
    subscriptionsAPI.getMySubscription()
      .then((res) => {
        if (mounted && res?.success && res.subscription) {
          setHostSubscription(res.subscription);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isEditing]);
  const isRoomCountLocked = false;
  const [hasUploadedProperty, setHasUploadedProperty] = useState(() => {
    const passed = location.state?.hostProperty;
    return Boolean(
      location.state?.fromDashboard &&
      passed &&
      typeof passed === 'object' &&
      (passed.propertyName || passed.title)
    );
  });
  const [fieldErrors, setFieldErrors] = useState({});
  // Google Maps Import Link State initialized from draft if present
  const [googleMapsUrl, setGoogleMapsUrl] = useState(() => {
    try {
      const draft = loadDraftFromStorage(user);
      return draft?.googleMapsUrl || '';
    } catch {
      return '';
    }
  });

  // Form State initialized from draft (persists across reload), live dashboard navigation state, or default
  const [formData, setFormData] = useState(() => {
    // 1. Prioritize draft from localStorage strictly for THIS user
    const draft = loadDraftFromStorage(user);
    const passedProp = location.state?.hostProperty;

    const targetEmail = (user?.email || '').trim().toLowerCase();
    const targetId = (user?._id || '').toString();

    // Verify passedProp strictly belongs to this authenticated user
    const isPassedPropValid = Boolean(
      passedProp &&
      typeof passedProp === 'object' &&
      (
        (targetEmail && (
          (passedProp.email && passedProp.email.trim().toLowerCase() === targetEmail) ||
          (passedProp.hostEmail && passedProp.hostEmail.trim().toLowerCase() === targetEmail)
        )) ||
        (targetId && (
          (passedProp.hostId && String(passedProp.hostId?._id || passedProp.hostId) === targetId) ||
          (passedProp._id && String(passedProp._id) === targetId)
        ))
      )
    );
    const safePassedProp = isPassedPropValid ? passedProp : null;

    if (draft?.formData && typeof draft.formData === 'object') {
      const merged = {
        ...DEFAULT_HOST_FORM_DATA,
        ...(safePassedProp || {}),
        ...draft.formData,
      };

      if (!merged.name && user?.name) merged.name = user.name;
      if (!merged.email && user?.email) merged.email = user.email;
      if (!merged.phone && user?.phone) merged.phone = user.phone;

      const draftFacs = Array.isArray(draft.formData.facilities)
        ? draft.formData.facilities
        : (Array.isArray(draft.formData.amenities) ? draft.formData.amenities : []);
      merged.facilities = draftFacs;
      merged.amenities = draftFacs;
      merged.rules = Array.isArray(draft.formData.rules) ? draft.formData.rules : [];

      if (Array.isArray(merged.rooms) || Array.isArray(merged.roomRates)) {
        const { rates: hydratedRates, rooms: hydratedRooms } = reconcileRoomsWithRates(
          merged.rooms,
          merged.roomRates
        );
        merged.roomRates = hydratedRates;
        merged.rooms = hydratedRooms;
      } else {
        merged.rooms = [];
        merged.roomRates = [];
      }
      return merged;
    }

    // 2. If no draft exists yet, use verified safe hostProperty passed from dashboard navigation
    if (safePassedProp) {
      const { rates: loadedRates, rooms: loadedRooms } = reconcileRoomsWithRates(
        safePassedProp.rooms,
        safePassedProp.roomRates
      );

      const rawImgs = Array.isArray(safePassedProp.images) && safePassedProp.images.length > 0
        ? safePassedProp.images
        : (safePassedProp.image ? [safePassedProp.image] : []);
      const cleanImgs = rawImgs
        .map((img) => {
          const str = String(img || '').trim();
          if (!str.startsWith('http') && !str.startsWith('data:') && str.startsWith('image/')) {
            return `data:${str}`;
          }
          return str;
        })
        .filter(Boolean)
        .slice(0, MAX_PHOTOS);

      const hydrated = {
        ...DEFAULT_HOST_FORM_DATA,
        name: safePassedProp.name || user?.name || '',
        email: safePassedProp.email || user?.email || '',
        phone: safePassedProp.phone || user?.phone || '',
        propertyName: safePassedProp.propertyName || safePassedProp.title || '',
        propertyType: safePassedProp.propertyType || safePassedProp.type || 'PG',
        genderType: safePassedProp.genderType || 'Both',
        foodIncluded: Boolean(safePassedProp.foodIncluded),
        foodPlans: Array.isArray(safePassedProp.foodPlans) ? safePassedProp.foodPlans : [],
        foodMenuPhoto: safePassedProp.foodMenuPhoto || '',
        foodMenuPhotos:
          Array.isArray(safePassedProp.foodMenuPhotos) && safePassedProp.foodMenuPhotos.length > 0
            ? safePassedProp.foodMenuPhotos
            : (safePassedProp.foodMenuPhoto ? [safePassedProp.foodMenuPhoto] : []),
        price: safePassedProp.price ? String(safePassedProp.price).replace(/[^0-9]/g, '') : (loadedRates[0]?.price ? String(loadedRates[0].price).replace(/[^0-9]/g, '') : ''),
        rateUnit: safePassedProp.rateUnit || loadedRates[0]?.rateUnit || '/month',
        roadArea: safePassedProp.roadArea || '',
        pincode: safePassedProp.pincode || '',
        city: safePassedProp.city || '',
        state: safePassedProp.state || '',
        latitude: Number(safePassedProp.latitude) || 29.3919,
        longitude: Number(safePassedProp.longitude) || 79.4542,
        totalRooms: safePassedProp.totalRooms || loadedRooms.length || 0,
        availableRooms: safePassedProp.availableRooms !== undefined ? safePassedProp.availableRooms : loadedRooms.length,
        rating: computeStayRating(safePassedProp).rating,
        image: cleanImgs[0] || safePassedProp.image || '',
        images: cleanImgs,
        instagramVideoUrl: safePassedProp.instagramVideoUrl || '',
        description: safePassedProp.description || safePassedProp.bio || '',
        facilities: Array.isArray(safePassedProp.facilities) ? safePassedProp.facilities : (Array.isArray(safePassedProp.amenities) ? safePassedProp.amenities : []),
        amenities: Array.isArray(safePassedProp.amenities) ? safePassedProp.amenities : (Array.isArray(safePassedProp.facilities) ? safePassedProp.facilities : []),
        rules: Array.isArray(safePassedProp.rules) ? safePassedProp.rules : [],
        roomRates: loadedRates,
        rooms: loadedRooms,
        status: safePassedProp.status || 'Pending Approval',
      };

      saveDraftToStorage(hydrated, 1, '', user, { isDirty: false });
      return hydrated;
    }

    // 3. Default fresh state for this host
    return {
      ...DEFAULT_HOST_FORM_DATA,
      name: user?.name || '',
      email: user?.email || '',
      phone: user?.phone || '',
      facilities: [],
      amenities: [],
      rules: [],
      rooms: [],
      roomRates: [],
    };
  });

  const loadedEmailRef = useRef('');

  // Restore heavy photos from IndexedDB strictly scoped to this host
  useEffect(() => {
    let isMounted = true;
    const userKey = (user?.email || user?._id || 'guest');
    loadImagesFromIndexedDB(userKey).then((idbImages) => {
      if (isMounted && Array.isArray(idbImages) && idbImages.length > 0) {
        setFormData((prev) => {
          if (Array.isArray(prev.images) && prev.images.length > 0) return prev;
          const next = {
            ...prev,
            images: idbImages,
            image: prev.image || idbImages[0] || '',
          };
          const existingDraft = loadDraftFromStorage(user);
          saveDraftToStorage(next, activeStepRef.current, googleMapsUrl, user, {
            isDirty: existingDraft?.isDirty === true,
          });
          return next;
        });
      }
    });
    return () => {
      isMounted = false;
    };
  }, [user?.email, user?._id]);

  // Pre-hydrate host UPI account settings if available on backend
  useEffect(() => {
    let isMounted = true;
    paymentsAPI
      .getHostPaymentSettings()
      .then((res) => {
        if (!isMounted) return;
        if (res?.success && res?.upiSettings) {
          setFormData((prev) => {
            const nextUpiId = prev.upiId || res.upiSettings.upiId || '';
            const nextPayeeName = prev.payeeName || res.upiSettings.payeeName || prev.propertyName || prev.name || user?.name || '';
            if (nextUpiId === prev.upiId && nextPayeeName === prev.payeeName) return prev;
            const next = {
              ...prev,
              upiId: nextUpiId,
              payeeName: nextPayeeName,
            };
            const existingDraft = loadDraftFromStorage(user);
            saveDraftToStorage(next, activeStepRef.current, googleMapsUrl, user, {
              isDirty: existingDraft?.isDirty === true,
            });
            return next;
          });
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [user?.email, user?._id]);

  // Track initial baseline so opening or server-hydrating the form does not falsely mark the draft dirty
  const initialDraftSaveSkippedRef = useRef(false);
  const lastSavedSnapshotRef = useRef('');
  // Save edits immediately. Merely scrolling past a section must not rewrite photos.
  useEffect(() => {
    const snapshot = JSON.stringify({
      formData,
      googleMapsUrl,
    });
    if (!initialDraftSaveSkippedRef.current) {
      initialDraftSaveSkippedRef.current = true;
      lastSavedSnapshotRef.current = snapshot;
      return;
    }
    if (snapshot === lastSavedSnapshotRef.current) return;
    // Skip flipping isDirty=true when this render matches a clean server-hydrated draft
    const existingDraft = loadDraftFromStorage(user);
    if (
      existingDraft &&
      existingDraft.isDirty === false &&
      existingDraft.formData &&
      JSON.stringify(existingDraft.formData) === JSON.stringify(formData) &&
      (existingDraft.googleMapsUrl || '') === (googleMapsUrl || '')
    ) {
      lastSavedSnapshotRef.current = snapshot;
      return;
    }
    lastSavedSnapshotRef.current = snapshot;
    saveDraftToStorage(formData, activeStepRef.current, googleMapsUrl, user, { isDirty: true });
  }, [formData, googleMapsUrl, user]);

  const showToast = (msg, type = 'info') => {
    if (!msg) return;
    if (type === 'error') {
      toast.error(msg);
    } else if (type === 'warn') {
      toast.warn(msg);
    } else if (type === 'success' || msg.toLowerCase().includes('success') || msg.toLowerCase().includes('⭐')) {
      toast.success(msg);
    } else {
      toast.info(msg);
    }
  };

  const {
    isImportingGMap,
    handleMapLocationChange,
    handleAddressDetected,
    handleImportGoogleMaps,
  } = useHostLocationImport({
    formData,
    setFormData,
    googleMapsUrl,
    showToast,
  });

  const {
    fileInputRef,
    handleFileUpload,
    handleSetCoverPhoto,
    handleRemovePhoto,
    handleReplacePhoto,
    handleSlotUpload,
  } = useHostPhotoUpload({
    formData,
    setFormData,
    showToast,
  });

  const {
    newFacilityInput,
    setNewFacilityInput,
    newRuleInput,
    setNewRuleInput,
    handleAddFacility,
    handleRemoveFacility,
    handleUpdateFacility,
    handleAddRule,
    handleRemoveRule,
    handleUpdateRule,
  } = useHostPerksRules({
    formData,
    setFormData,
    activeStepRef,
    googleMapsUrl,
    user,
    showToast,
  });

  const {
    selectedCategoryIndex,
    setSelectedCategoryIndex,
    selectedRoomCardId,
    setSelectedRoomCardId,
    selectedRoomNumber,
    setSelectedRoomNumber,
    collapsedCategories,
    setCollapsedCategories,
    handleAddNewCategory,
    handleRemoveCategory,
    handleCommitCategory,
    handleApplyCategoryEdit,
    handleUpdateCategory,
    handleAddRoomCard,
    handleRemoveRoomCard,
    handleUpdateRoomNumber,
    handleUpdateRoomCapacity,
    toggleCollapseCategory,
  } = useHostRoomForm({
    formData,
    setFormData,
    showToast,
    isRoomCountLocked,
  });

  const {
    validateStep,
    canAccessStep,
    handleSelectStep,
    handleSubmit,
    handleUploadModalComplete,
    handleCloseProgressModal,
  } = useHostUploadWizard({
    user,
    updateUserSession,
    navigate,
    location,
    activeStepRef,
    formData,
    setFormData,
    googleMapsUrl,
    setGoogleMapsUrl,
    isEditing,
    setIsEditing,
    hasUploadedProperty,
    setHasUploadedProperty,
    setFieldErrors,
    isSubmitting,
    setIsSubmitting,
    setShowProgressModal,
    setIsUploadComplete,
    setUploadError,
    pendingNavigateHost,
    setPendingNavigateHost,
    newFacilityInput,
    setNewFacilityInput,
    newRuleInput,
    setNewRuleInput,
    showToast,
  });

  // Prevent browser/mobile-keypad auto-scrolling on input focus or viewport resize;
  // only user slide/scroll gestures (touchmove / wheel) disarm the lock so host scrolling is never blocked.
  useEffect(() => {
    let lockUntil = 0;
    let lockedY = window.scrollY;
    let userSliding = false;
    let slideTimer = null;
    let rafId = 0;

    const disarmOnSlide = () => {
      lockUntil = 0;
      userSliding = true;
      clearTimeout(slideTimer);
      slideTimer = setTimeout(() => {
        userSliding = false;
      }, 200);
    };

    const enforceLockedScroll = () => {
      if (userSliding || performance.now() >= lockUntil) return;
      if (Math.abs(window.scrollY - lockedY) > 1) {
        window.scrollTo({ top: lockedY, behavior: 'instant' });
      }
    };

    const handleFocusIn = (e) => {
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) {
        if (performance.now() >= lockUntil) {
          lockedY = window.scrollY;
        }
        lockUntil = performance.now() + 900;
        cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(enforceLockedScroll);
      }
    };

    const handleViewportResize = () => {
      if (userSliding) return;
      if (performance.now() >= lockUntil) {
        lockedY = window.scrollY;
        lockUntil = performance.now() + 650;
      }
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(enforceLockedScroll);
    };

    window.addEventListener('touchmove', disarmOnSlide, { passive: true });
    window.addEventListener('wheel', disarmOnSlide, { passive: true });
    document.addEventListener('focusin', handleFocusIn, true);
    window.addEventListener('scroll', enforceLockedScroll, { passive: true });
    const vv = window.visualViewport;
    vv?.addEventListener('resize', handleViewportResize, { passive: true });

    return () => {
      clearTimeout(slideTimer);
      cancelAnimationFrame(rafId);
      window.removeEventListener('touchmove', disarmOnSlide);
      window.removeEventListener('wheel', disarmOnSlide);
      document.removeEventListener('focusin', handleFocusIn, true);
      window.removeEventListener('scroll', enforceLockedScroll);
      vv?.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  return (
    <div className="bg-[#ebedf0] text-slate-800 host-page-scope font-body-md antialiased min-h-svh [overflow-anchor:none] flex flex-col relative selection:bg-[#006C4A] selection:text-white transition-colors duration-300">

      {/* ── Top Header Navigation Bar (Floating Liquid Glass Islands matching Host Dashboard / Pic 2) ── */}
      <header className="relative w-full pointer-events-none select-none z-50 font-body-md antialiased h-0 overflow-visible">
        {/* ── 1. LEFT FLOATING ISLAND: CIRCULAR BACK BUTTON ── */}
        {hasUploadedProperty && (
          <Left
            showBadge={false}
            onBack={async () => {
              // Explicitly allow reload/leave and clear draft so dashboard & future edits load fresh data
              if (typeof window !== 'undefined') {
                window.__stayinAllowUploadExit = true;
              }
              try {
                await Promise.race([
                  clearDraftFromStorage(user),
                  new Promise((resolve) => setTimeout(resolve, 150)),
                ]);
              } catch {
                /* ignore */
              }
              window.location.assign('/host/dashboard');
            }}
            fallbackUrl="/host/dashboard"
          />
        )}

        {/* ── 2. RIGHT FLOATING ISLAND: USER DASHBOARD BUTTON + PROFILE BUTTON ── */}
        <div className="fixed top-2.5 sm:top-5 right-2.5 sm:right-6 z-50 flex items-center gap-2 sm:gap-2.5 pointer-events-auto select-none h-[54px] sm:h-[56px]">
          <button
            type="button"
            onClick={() => navigate('/')}
            data-no-hover="true"
            className="w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] min-w-[54px] min-h-[54px] rounded-full bg-white text-slate-800 border border-slate-200/90 shadow-sm hover:bg-[#f7f4ee] flex items-center justify-center transition-all cursor-pointer select-none active:scale-95 shrink-0"
            title="Switch to User Dashboard"
            aria-label="User Dashboard"
          >
            <svg
              className="w-6 h-6 sm:w-6.5 sm:h-6.5 text-slate-700 stroke-[2.2] shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
          </button>
          <div className="relative flex items-center justify-center h-[54px] sm:h-[56px] shrink-0">
            <Login />
          </div>
        </div>
      </header>

      {/* ── Main Viewport-Fitted Canvas (Full-Width Stacked Rounded-Top Sections) ── */}
      <main className="flex-1 w-full relative z-10">
        <ErrorBoundary>
          <div className="w-full">
            <ScrollSectionCard sectionKey="host">
                <UploadBasicsTab
                  formData={formData}
                  setFormData={setFormData}
                  fieldErrors={fieldErrors}
                  setFieldErrors={setFieldErrors}
                  section="host"
                />
              </ScrollSectionCard>

              <ScrollSectionCard sectionKey="property">
                <UploadBasicsTab
                  formData={formData}
                  setFormData={setFormData}
                  fieldErrors={fieldErrors}
                  setFieldErrors={setFieldErrors}
                  section="property"
                />
              </ScrollSectionCard>

              <ScrollSectionCard sectionKey={2} title="Location">
                <UploadLocationTab
                  formData={formData}
                  setFormData={setFormData}
                  fieldErrors={fieldErrors}
                  onMapLocationChange={handleMapLocationChange}
                  onAddressDetected={handleAddressDetected}
                  googleMapsUrl={googleMapsUrl}
                  setGoogleMapsUrl={setGoogleMapsUrl}
                  handleImportGoogleMaps={handleImportGoogleMaps}
                  isImportingGMap={isImportingGMap}
                />
              </ScrollSectionCard>

              <ScrollSectionCard sectionKey={3}>
                <UploadPerksRulesTab
                  fieldErrors={fieldErrors}
                  formData={formData}
                  setFormData={setFormData}
                  newFacilityInput={newFacilityInput}
                  setNewFacilityInput={setNewFacilityInput}
                  onAddFacility={handleAddFacility}
                  onRemoveFacility={handleRemoveFacility}
                  onUpdateFacility={handleUpdateFacility}
                  newRuleInput={newRuleInput}
                  setNewRuleInput={setNewRuleInput}
                  onAddRule={handleAddRule}
                  onRemoveRule={handleRemoveRule}
                  onUpdateRule={handleUpdateRule}
                  section="facilities"
                />
              </ScrollSectionCard>

              <ScrollSectionCard sectionKey="rules">
                <UploadPerksRulesTab
                  fieldErrors={fieldErrors}
                  formData={formData}
                  setFormData={setFormData}
                  newFacilityInput={newFacilityInput}
                  setNewFacilityInput={setNewFacilityInput}
                  onAddFacility={handleAddFacility}
                  onRemoveFacility={handleRemoveFacility}
                  onUpdateFacility={handleUpdateFacility}
                  newRuleInput={newRuleInput}
                  setNewRuleInput={setNewRuleInput}
                  onAddRule={handleAddRule}
                  onRemoveRule={handleRemoveRule}
                  onUpdateRule={handleUpdateRule}
                  section="rules"
                />
              </ScrollSectionCard>

              <ScrollSectionCard sectionKey={4}>
                <UploadPhotosTab
                  fieldErrors={fieldErrors}
                  formData={formData}
                  setFormData={setFormData}
                  fileInputRef={fileInputRef}
                  onFileUpload={handleFileUpload}
                  onRemovePhoto={handleRemovePhoto}
                  onSetCoverPhoto={handleSetCoverPhoto}
                  onReplacePhoto={handleReplacePhoto}
                  onSlotUpload={handleSlotUpload}
                  maxPhotos={MAX_PHOTOS}
                  section="all"
                />
              </ScrollSectionCard>

              <ScrollSectionCard sectionKey={5}>
                <div className="max-w-6xl mx-auto">
                  <UploadRoomsPricingTab
                    formData={formData}
                    setFormData={setFormData}
                    fieldErrors={fieldErrors}
                    maxDescriptionChars={MAX_DESCRIPTION_CHARS}
                    selectedCategoryIndex={selectedCategoryIndex}
                    onSelectCategoryIndex={setSelectedCategoryIndex}
                    onAddCategory={handleAddNewCategory}
                    onRemoveCategory={handleRemoveCategory}
                    onCommitCategory={handleCommitCategory}
                    onApplyCategoryEdit={handleApplyCategoryEdit}
                    onUpdateCategory={handleUpdateCategory}
                    collapsedCategories={collapsedCategories}
                    onToggleCollapseCategory={toggleCollapseCategory}
                    selectedRoomCardId={selectedRoomCardId}
                    selectedRoomNumber={selectedRoomNumber}
                    onSelectRoomCardId={setSelectedRoomCardId}
                    onAddRoomCard={handleAddRoomCard}
                    onRemoveRoomCard={handleRemoveRoomCard}
                    onUpdateRoomNumber={handleUpdateRoomNumber}
                    onUpdateRoomCapacity={handleUpdateRoomCapacity}
                    isRoomCountLocked={isRoomCountLocked}
                  />
                </div>
              </ScrollSectionCard>

              <ScrollSectionCard sectionKey={6}>
                <UploadUpiTab
                  formData={formData}
                  setFormData={setFormData}
                  fieldErrors={fieldErrors}
                  setFieldErrors={setFieldErrors}
                />
              </ScrollSectionCard>
            </div>
        </ErrorBoundary>
      </main>

      <UploadNavigation
        activeStepRef={activeStepRef}
        handleSelectStep={handleSelectStep}
        validateStep={validateStep}
        canAccessStep={canAccessStep}
        handleSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        isEditing={isEditing}
      />

      {/* ── Upload & Publish Showcase Progress Modal ── */}
      <UploadProgressModal
        isOpen={showProgressModal}
        isComplete={isUploadComplete}
        error={uploadError}
        onComplete={handleUploadModalComplete}
        onClose={handleCloseProgressModal}
      />
    </div>
  );
}

function UploadNavigation({
  activeStepRef, handleSelectStep, validateStep, canAccessStep, handleSubmit, isSubmitting, isEditing,
}) {
  const [activeSectionIndex, setActiveSectionIndex] = useState(0);
  const activeStep = SCROLL_SECTION_TO_STEP[SCROLL_SECTION_ORDER[activeSectionIndex]];
  const isUpiSectionActive = activeSectionIndex === SCROLL_SECTION_ORDER.length - 1;
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 48rem)').matches);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Close steps navigation panel on Escape key press (matching LeftPropertiesPanel)
  useEffect(() => {
    if (!mobileNavOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileNavOpen]);

  useEffect(() => {
    const cards = SCROLL_SECTION_ORDER.map(key => document.getElementById(SCROLL_SECTION_THEMES[key].id));
    let observer;
    let previousIndex = -1;
    // Observe only the top band. Several cards can be pinned at once, so the
    // last intersecting card in document order is the one in front.
    const observeSections = () => {
      observer?.disconnect();
      setDesktop(window.matchMedia('(min-width: 48rem)').matches);
      const height = window.innerHeight;
      const band = Math.min(180, height * 0.3);
      const visible = new Set();
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        }
        const index = cards.findLastIndex(card => visible.has(card));
        if (index < 0 || index === previousIndex) return;
        previousIndex = index;
        // Pinned cards still intersect the viewport behind the front card.
        cards.forEach((card, i) => card?.toggleAttribute('data-covered', i < index));
        activeStepRef.current = SCROLL_SECTION_TO_STEP[SCROLL_SECTION_ORDER[index]];
        setActiveSectionIndex(index);
      }, { rootMargin: `0px 0px ${band - height}px 0px` });
      cards.forEach(card => { if (card) observer.observe(card); });
    };
    observeSections();
    window.addEventListener('resize', observeSections);
    return () => {
      window.removeEventListener('resize', observeSections);
      observer.disconnect();
    };
  }, [activeStepRef]);

  return (
    <>
      {desktop && (
        <div className="hidden md:flex fixed top-2.5 sm:top-5 left-1/2 -translate-x-1/2 z-50 items-center pointer-events-auto select-none h-[54px] sm:h-[56px]">
          <HostUploadTabs
            steps={WIZARD_STEPS}
            activeStep={activeStep}
            onSelectStep={handleSelectStep}
            isStepCompleted={(stepId) => validateStep(stepId, false)}
            canAccessStep={canAccessStep}
          />
        </div>
      )}

      {/* ── Left Side Upload Steps Panel (Styled matching LeftPropertiesPanel) ── */}
      <AnimatePresence>
        {mobileNavOpen && (
          <div className="fixed inset-0 z-[9999] overflow-hidden">
            {/* Backdrop */}
            <motion.div
              key="step-nav-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="absolute inset-0 bg-[#121418]/60 backdrop-blur-xs cursor-pointer"
              onClick={() => setMobileNavOpen(false)}
            />

            {/* Floating Panel positioned at top-left with height fitting steps list */}
            <div className="fixed top-2.5 sm:top-5 left-2.5 sm:left-6 pointer-events-none z-10 max-w-[calc(100vw-20px)]">
              <motion.div
                key="step-nav-drawer-panel"
                initial={{ opacity: 0, x: -28, scale: 0.98 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -28, scale: 0.98 }}
                transition={{
                  duration: 0.28,
                  ease: [0.16, 1, 0.3, 1],
                }}
                className="pointer-events-auto w-80 sm:w-88 max-w-[calc(100vw-24px)] flex flex-col bg-white border border-slate-200/90 shadow-[0_20px_50px_rgba(0,0,0,0.22)] max-h-[calc(100dvh-24px)] sm:max-h-[calc(100dvh-40px)] will-change-transform select-none rounded-[28px] sm:rounded-[32px] overflow-hidden"
              >
                {/* Header: Centered Upload Steps title */}
                <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-100 shrink-0">
                  <div className="w-7" />
                  <h2 className="text-lg sm:text-xl font-bold text-[#1f1b16] tracking-tight leading-none text-center">
                    Upload Steps
                  </h2>
                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                    aria-label="Close steps menu"
                  >
                    <X className="w-4 h-4 stroke-[2.2]" />
                  </button>
                </div>

                {/* Minimal Step Rows */}
                <div className="overflow-y-auto p-3 space-y-1.5 flex-1">
                  {WIZARD_STEPS.map((step) => {
                    const isActive = step.id === activeStep;
                    const isCompleted = validateStep(step.id, false);
                    const isAccessible = canAccessStep(step.id);

                    return (
                      <button
                        key={step.id}
                        type="button"
                        disabled={!isAccessible && !isActive}
                        onClick={() => {
                          if (isAccessible || isActive) {
                            handleSelectStep(step.id);
                            setMobileNavOpen(false);
                          }
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl border text-left transition-all duration-150 ${
                          isActive
                            ? 'border-[#1f1b16] bg-[#1f1b16] text-white shadow-sm cursor-pointer'
                            : isAccessible
                            ? 'border-slate-200/80 bg-white hover:bg-slate-50 text-[#1f1b16] cursor-pointer active:scale-[0.99]'
                            : 'border-slate-200/50 bg-slate-50/50 text-slate-400 opacity-60 cursor-not-allowed'
                        }`}
                      >
                        <div
                          className={`w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-xs font-bold ${
                            isActive
                              ? 'bg-white text-[#1f1b16]'
                              : isCompleted
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {isCompleted && !isActive ? (
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          ) : (
                            <span>{step.id}</span>
                          )}
                        </div>

                        <span className="flex-1 text-sm font-semibold tracking-tight truncate">
                          {step.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Fixed Bottom Progression Bar (Airbnb visual reference: screenshots 1 & 2) ── */}
      <footer
        className="fixed bottom-0 inset-x-0 z-40 bg-black border-t border-white/10 shadow-[0_-4px_25px_rgba(0,0,0,0.35)]"
      >
        {/* Hairline Continuous Progress Indicator Line */}
        <div className="w-full h-1 relative overflow-hidden max-md:bg-white/15 md:bg-white/10">
          <div
            className="h-full bg-gradient-to-r from-[#0ea5e9] to-[#0284c7] origin-left motion-safe:transition-transform duration-200 shadow-[0_0_8px_rgba(14,165,233,0.4)]"
            style={{ transform: `scaleX(${(activeSectionIndex + 1) / SCROLL_SECTION_ORDER.length})` }}
          />
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 max-md:h-18 md:h-13.5 flex items-center justify-between">
          {/* Left Action: Back Button or Auto-save Draft Status */}
          <div className="flex items-center">
            {isUpiSectionActive ? (
              <button
                type="button"
                onClick={() => handleSelectStep(5)}
                className="flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl font-extrabold text-base underline underline-offset-4 cursor-pointer active:scale-95 transition-all font-semibold text-white hover:text-slate-200"
              >
                <ChevronLeft className="w-4 h-4 md:w-3.5 md:h-3.5" />
                <span>Back</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs sm:text-sm md:text-xs text-slate-300 font-medium pl-1">
                <span className="w-2 h-2 rounded-full bg-sky-500 md:animate-pulse" />
                <span className="hidden sm:inline">Draft auto-saved securely</span>
                <span className="sm:hidden">Draft saved</span>
              </div>
            )}
          </div>

          {/* Center Info: Step overview badge (Desktop only) */}
          <div className="hidden md:flex items-center gap-2">
            <span className="text-xs font-bold text-slate-300">
              {isUpiSectionActive ? 'UPI & Payment Setup' : 'Property Form (Sections 01–08)'}
            </span>
          </div>

          {/* Right Action: Publish / Submit Button (validates all sections before saving) */}
          <div className="flex items-center">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmit}
              className="min-h-[48px] sm:min-h-[52px] px-7 sm:px-8 rounded-full bg-white text-black font-extrabold text-[15px] sm:text-base md:text-sm tracking-tight shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50 active:scale-95 transition-all"
              style={{ backgroundColor: '#ffffff', color: '#000000' }}
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 rounded-full border-2 border-black/20 border-t-black animate-spin" />
                  <span>Saving...</span>
                </>
              ) : isEditing ? (
                <>
                  <Check className="w-4.5 h-4.5 stroke-[3]" />
                  <span>Update Listing</span>
                </>
              ) : (
                <>
                  <Check className="w-4.5 h-4.5 stroke-[3]" />
                  <span>Request Upload</span>
                </>
              )}
            </button>
          </div>
        </div>
      </footer>
    </>
  );
}

export default HostUploadPage;
