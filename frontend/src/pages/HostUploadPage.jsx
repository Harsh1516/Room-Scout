import { getSocket } from '../services/socket';
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { ChevronLeft, ChevronRight, Check, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { adminAPI, staysAPI, paymentsAPI } from '../services/api';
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
import { validateHostStep, canAccessHostStep } from '../utils/hostUploadValidation';
import { useHostUploadWizard } from '../hooks/useHostUploadWizard';

const SCROLL_SECTION_THEMES = {
  host: {
    id: 'upload-section-1',
    badge: '01',
    title: 'Host Details',
    subtitle: 'Host contact info & optional property manager',
    shell: 'bg-white bg-gradient-to-b from-[#f0f9ff] via-white to-white border-sky-200',
    badgeClass: 'bg-sky-600 text-white',
    dotHex: '#0284c7',
    headerBorder: 'border-sky-100',
    zClass: 'z-[11]',
    isLast: false,
  },
  property: {
    id: 'upload-section-property',
    badge: '02',
    title: 'Property Overview',
    subtitle: 'Property name, category & gender policy',
    shell: 'bg-white bg-gradient-to-b from-[#eef2ff] via-white to-white border-indigo-200',
    badgeClass: 'bg-indigo-600 text-white',
    dotHex: '#4f46e5',
    headerBorder: 'border-indigo-100',
    zClass: 'z-[12] -mt-8 sm:-mt-10',
    isLast: false,
  },
  2: {
    id: 'upload-section-2',
    badge: '03',
    title: 'Location & Address',
    subtitle: 'Google Maps quick import, pin & address',
    shell: 'bg-white bg-gradient-to-b from-[#ecfdf5] via-white to-white border-emerald-200',
    badgeClass: 'bg-emerald-600 text-white',
    dotHex: '#059669',
    headerBorder: 'border-emerald-100',
    zClass: 'z-[13] -mt-8 sm:-mt-10',
    isLast: false,
  },
  3: {
    id: 'upload-section-3',
    badge: '04',
    title: 'Facilities & Amenities',
    subtitle: 'Amenities & perks available at your stay',
    shell: 'bg-white bg-gradient-to-b from-[#fffbeb] via-white to-white border-amber-200',
    badgeClass: 'bg-amber-600 text-white',
    dotHex: '#d97706',
    headerBorder: 'border-amber-100',
    zClass: 'z-[14] -mt-8 sm:-mt-10',
    isLast: false,
  },
  rules: {
    id: 'upload-section-rules',
    badge: '05',
    title: 'House Rules & Policies',
    subtitle: 'Guest guidelines & stay policies',
    shell: 'bg-white bg-gradient-to-b from-[#fff1f2] via-white to-white border-rose-200',
    badgeClass: 'bg-rose-600 text-white',
    dotHex: '#e11d48',
    headerBorder: 'border-rose-100',
    zClass: 'z-[15] -mt-8 sm:-mt-10',
    isLast: false,
  },
  4: {
    id: 'upload-section-4',
    badge: '06',
    title: 'Property Photos',
    subtitle: 'Upload cover & gallery photos',
    shell: 'bg-white bg-gradient-to-b from-[#f5f3ff] via-white to-white border-violet-200',
    badgeClass: 'bg-violet-600 text-white',
    dotHex: '#7c3aed',
    headerBorder: 'border-violet-100',
    zClass: 'z-[16] -mt-8 sm:-mt-10',
    isLast: false,
  },
  video: {
    id: 'upload-section-video',
    badge: '07',
    title: 'Video Link',
    subtitle: 'Optional video walkthrough link',
    shell: 'bg-white bg-gradient-to-b from-[#ecfeff] via-white to-white border-cyan-200',
    badgeClass: 'bg-cyan-600 text-white',
    dotHex: '#0891b2',
    headerBorder: 'border-cyan-100',
    zClass: 'z-[17] -mt-8 sm:-mt-10',
    isLast: false,
  },
  5: {
    id: 'upload-section-5',
    badge: '08',
    title: 'Rooms & Pricing',
    subtitle: 'Categories, room numbers & rates',
    shell: 'bg-white bg-gradient-to-b from-[#f0fdfa] via-white to-white border-teal-200',
    badgeClass: 'bg-teal-600 text-white',
    dotHex: '#0d9488',
    headerBorder: 'border-teal-100',
    zClass: 'z-[18] -mt-8 sm:-mt-10',
    isLast: true,
  },
};

const SCROLL_SECTION_ORDER = ['host', 'property', 2, 3, 'rules', 4, 'video', 5];

// Fixed-size rail metrics so the shared active pill glides along pure transforms
// without any layout reflow between dots.
const DOT_SLOT_SIZE = 16; // px (touch-friendly, invisible)
const DOT_RAIL_GAP = 2; // px
const DOT_RAIL_STEP = DOT_SLOT_SIZE + DOT_RAIL_GAP;
const DOT_PILL_WIDTH = 8; // px
const DOT_PILL_LEFT = (DOT_SLOT_SIZE - DOT_PILL_WIDTH) / 2; // centered on the dot column
const DOT_RAIL_HIDE_X = -56; // px: far enough left to pull the whole rail + shadow off-screen

function MobileSectionDots({ activeIndex, isScrolling, onSelectSection }) {
  const prefersReducedMotion = useReducedMotion();
  const safeIndex = Math.max(0, Math.min(SCROLL_SECTION_ORDER.length - 1, activeIndex));

  const pillSpring = prefersReducedMotion
    ? { duration: 0.18, ease: 'easeOut' }
    : { type: 'spring', stiffness: 300, damping: 28, mass: 0.85, restDelta: 0.001 };
  const scaleSpring = prefersReducedMotion
    ? { duration: 0.18, ease: 'easeOut' }
    : { type: 'spring', stiffness: 380, damping: 24, mass: 0.7 };
  const railVisibleSpring = prefersReducedMotion
    ? { duration: 0.16, ease: 'easeOut' }
    : { type: 'spring', stiffness: 300, damping: 30, mass: 0.85, restDelta: 0.001 };
  const dotSpring = prefersReducedMotion
    ? { duration: 0.16, ease: 'easeOut' }
    : { type: 'spring', stiffness: 460, damping: 26, mass: 0.6 };

  return (
    <div className="md:hidden fixed left-0 top-1/2 -translate-y-1/2 z-40 pointer-events-auto">
      <motion.div
        aria-label="Section progress"
        aria-hidden={!isScrolling}
        animate={{
          x: isScrolling ? 0 : DOT_RAIL_HIDE_X,
          scale: isScrolling ? 1.04 : 1,
        }}
        transition={{
          x: railVisibleSpring,
          scale: scaleSpring,
        }}
        style={{ transformOrigin: 'left center', willChange: 'transform' }}
        className={`flex flex-col items-center pl-0 pr-1.5 py-2.5 rounded-l-none rounded-r-full border border-l-0 backdrop-blur-xl transition-[background-color,border-color,box-shadow] duration-300 ${
          isScrolling
            ? 'bg-white/95 border-slate-300/90 shadow-[4px_10px_28px_-4px_rgba(15,23,42,0.22)]'
            : 'bg-white/80 border-slate-200/80 shadow-[2px_6px_18px_-4px_rgba(15,23,42,0.12)]'
        }`}
      >
        <div className="relative flex flex-col items-center" style={{ gap: DOT_RAIL_GAP }}>
          {/* Single shared active pill: centered on the dot column so the vertical line stays straight */}
          <motion.span
            aria-hidden="true"
            initial={false}
            animate={{
              y: safeIndex * DOT_RAIL_STEP,
              scale: isScrolling ? 1.12 : 1,
            }}
            transition={{
              y: pillSpring,
              scale: scaleSpring,
            }}
            style={{
              left: DOT_PILL_LEFT,
              transformOrigin: 'left center',
              willChange: 'transform',
            }}
            className="pointer-events-none absolute top-[2px] z-10 w-2 h-3 rounded-full bg-black shadow-[0_1px_5px_rgba(15,23,42,0.22)]"
          />

          {SCROLL_SECTION_ORDER.map((key, idx) => {
            const theme = SCROLL_SECTION_THEMES[key];
            const isActive = idx === safeIndex;
            return (
              <motion.button
                key={theme.id}
                type="button"
                onClick={() => onSelectSection(theme.id)}
                aria-label={`Jump to Section ${theme.badge}: ${theme.title}`}
                aria-current={isActive ? 'step' : undefined}
                title={`Section ${theme.badge}: ${theme.title}`}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.82 }}
                whileHover={prefersReducedMotion ? undefined : { scale: 1.1 }}
                transition={dotSpring}
                style={{ width: DOT_SLOT_SIZE, height: DOT_SLOT_SIZE }}
                className="relative flex items-center justify-center rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500"
              >
                <motion.span
                  aria-hidden="true"
                  initial={false}
                  animate={{
                    scale: isActive && isScrolling ? 0 : 1,
                    opacity: isActive && isScrolling ? 0 : 1,
                  }}
                  transition={dotSpring}
                  className="w-1.5 h-1.5 rounded-full bg-slate-300"
                />
              </motion.button>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}

function ScrollSectionCard({ sectionKey, children }) {
  const theme = SCROLL_SECTION_THEMES[sectionKey] || SCROLL_SECTION_THEMES.host;
  const isFirst = sectionKey === 'host';

  return (
    <section
      id={theme.id}
      className={`scroll-mt-24 sticky top-0 max-h-[100dvh] flex flex-col w-full rounded-t-[2.5rem] sm:rounded-t-[3rem] rounded-b-none border-t-2 border-x-0 border-b-0 shadow-[0_-18px_38px_-6px_rgba(15,23,42,0.24)] overflow-hidden transition-colors ${theme.zClass} ${theme.shell}`}
    >
      <div className={`shrink-0 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 ${isFirst ? 'pt-20 sm:pt-24' : 'pt-3.5'} pb-1 flex flex-col items-center justify-center gap-2.5`}>
        <span aria-hidden="true" className="w-10 h-1 rounded-full bg-slate-300/90" />
        <span className={`px-3 py-0.5 rounded-full text-[11px] font-extrabold tracking-wider uppercase shadow-xs ${theme.badgeClass}`}>
          Section {theme.badge}
        </span>
      </div>
      <div className={`flex-1 min-h-0 overflow-y-auto w-full`}>
        <div className={`max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-2 sm:pt-4 ${theme.isLast ? 'pb-32 sm:pb-36' : 'pb-16 sm:pb-20'}`}>
          {children}
        </div>
      </div>
    </section>
  );
}

export function HostUploadPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, updateUserSession } = useAuth();


  // Stepper state (1 to 6) initialized from navigation state or draft
  const [activeStep, setActiveStep] = useState(() => {
    if (location.state?.initialStep && Number(location.state.initialStep) >= 1 && Number(location.state.initialStep) <= 6) {
      return Number(location.state.initialStep);
    }
    const draft = loadDraftFromStorage(user);
    if (draft?.activeStep && Number(draft.activeStep) >= 1 && Number(draft.activeStep) <= 6) {
      return Number(draft.activeStep);
    }
    return 1;
  });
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

      saveDraftToStorage(hydrated, 1, '', user);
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
          return {
            ...prev,
            images: idbImages,
            image: prev.image || idbImages[0] || '',
          };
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
          setFormData((prev) => ({
            ...prev,
            upiId: prev.upiId || res.upiSettings.upiId || '',
            payeeName: prev.payeeName || res.upiSettings.payeeName || prev.propertyName || prev.name || user?.name || '',
          }));
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, [user?.email, user?._id]);

  // Synchronously auto-save draft whenever user enters any details or advances steps
  useEffect(() => {
    saveDraftToStorage(formData, activeStep, googleMapsUrl, user);
  }, [formData, activeStep, googleMapsUrl, user]);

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
    draggedPhotoIndex,
    dragOverIndex,
    handleFileUpload,
    handleSetCoverPhoto,
    handleRemovePhoto,
    handleReplacePhoto,
    handleSlotUpload,
    handlePhotoDragStart,
    handlePhotoDragOver,
    handlePhotoDragLeave,
    handlePhotoDrop,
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
    activeStep,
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
  });

  const {
    validateStep,
    canAccessStep,
    handleNextStep,
    handleSelectStep,
    handleSubmit,
    handleUploadModalComplete,
    handleCloseProgressModal,
  } = useHostUploadWizard({
    user,
    updateUserSession,
    navigate,
    location,
    activeStep,
    setActiveStep,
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

  const isUpiStep = activeStep === 6;
  const currentStepConfig = WIZARD_STEPS.find((s) => s.id === activeStep) || WIZARD_STEPS[0];
  const [activeScrollDot, setActiveScrollDot] = useState(0);
  const [isScrollingDots, setIsScrollingDots] = useState(false);
  const scrollDotsTimerRef = useRef(null);

  const triggerDotsScrollZoom = () => {
    setIsScrollingDots(true);
    if (scrollDotsTimerRef.current) {
      clearTimeout(scrollDotsTimerRef.current);
    }
    scrollDotsTimerRef.current = setTimeout(() => {
      setIsScrollingDots(false);
    }, 650);
  };

  useEffect(() => {
    if (isUpiStep) return undefined;

    const updateActiveDot = () => {
      const threshold = Math.min(180, (window.innerHeight || 800) * 0.3);
      let currentIdx = 0;
      for (let i = 0; i < SCROLL_SECTION_ORDER.length; i += 1) {
        const theme = SCROLL_SECTION_THEMES[SCROLL_SECTION_ORDER[i]];
        const el = document.getElementById(theme.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= threshold) {
          currentIdx = i;
        }
      }
      setActiveScrollDot((prev) => (prev === currentIdx ? prev : currentIdx));
    };

    const handleScrollActivity = () => {
      updateActiveDot();
      triggerDotsScrollZoom();
    };

    updateActiveDot();
    window.addEventListener('scroll', handleScrollActivity, { passive: true });
    window.addEventListener('resize', updateActiveDot);
    return () => {
      window.removeEventListener('scroll', handleScrollActivity);
      window.removeEventListener('resize', updateActiveDot);
      if (scrollDotsTimerRef.current) {
        clearTimeout(scrollDotsTimerRef.current);
      }
    };
  }, [isUpiStep]);

  const handleDotSelectSection = (sectionId) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };
  

  return (
    <div className="bg-[#ebedf0] text-slate-800 host-page-scope font-body-md antialiased min-h-screen flex flex-col justify-between relative selection:bg-[#006C4A] selection:text-white transition-colors duration-300">

      {/* ── Top Header Navigation Bar (Floating Liquid Glass Islands matching Host Dashboard / Pic 2) ── */}
      <header className={`relative w-full pointer-events-none select-none z-50 font-body-md antialiased ${isUpiStep ? 'h-[70px] sm:h-[88px]' : 'h-0 overflow-visible'}`}>
        {/* ── 1. LEFT FLOATING ISLAND: CIRCULAR BACK BUTTON ── */}
        {hasUploadedProperty && (
          <Left
            showBadge={false}
            onBack={() => {
              saveDraftToStorage(formData, activeStep, googleMapsUrl, user);
              navigate('/host/dashboard');
            }}
            fallbackUrl="/host/dashboard"
          />
        )}

        {/* ── 2. CENTER FLOATING ISLAND: NAVIGATION TABS (DESKTOP) & STEP COUNTER (MOBILE) ── */}
        <div className="hidden md:flex fixed top-2.5 sm:top-5 left-1/2 -translate-x-1/2 z-50 items-center pointer-events-auto select-none h-[54px] sm:h-[56px]">
          <HostUploadTabs
            steps={WIZARD_STEPS}
            activeStep={activeStep}
            onSelectStep={handleSelectStep}
            isStepCompleted={(stepId) => validateStep(stepId, false)}
            canAccessStep={canAccessStep}
          />
        </div>

        {/* ── 3. RIGHT FLOATING ISLAND: USER DASHBOARD BUTTON + PROFILE BUTTON ── */}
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

      {/* ── Mobile Left-Wall 8-Dot Section Indicator ── */}
      {!isUpiStep && (
        <MobileSectionDots
          activeIndex={activeScrollDot}
          isScrolling={isScrollingDots}
          onSelectSection={handleDotSelectSection}
        />
      )}

      {/* ── Main Viewport-Fitted Canvas (Full-Width Stacked Rounded-Top Sections) ── */}
      <main
        onScrollCapture={() => {
          if (!isUpiStep) triggerDotsScrollZoom();
        }}
        className={
          isUpiStep
            ? 'flex-1 w-full relative z-10 max-md:rounded-t-[2.5rem] sm:max-md:rounded-t-[3rem] max-md:bg-[#f4f6f9] max-md:border-t max-md:border-slate-200/80 max-md:shadow-[0_-12px_36px_rgba(0,0,0,0.06)] max-md:px-4 max-md:py-6 max-md:pb-32 md:max-w-6xl md:mx-auto md:px-4 md:sm:px-6 md:lg:px-8 md:py-1 md:pb-36'
            : 'flex-1 w-full relative z-10'
        }
      >
        <ErrorBoundary>
          {!isUpiStep ? (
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

              <ScrollSectionCard sectionKey={2}>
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
                  formData={formData}
                  setFormData={setFormData}
                  fileInputRef={fileInputRef}
                  onFileUpload={handleFileUpload}
                  onRemovePhoto={handleRemovePhoto}
                  onSetCoverPhoto={handleSetCoverPhoto}
                  onReplacePhoto={handleReplacePhoto}
                  onSlotUpload={handleSlotUpload}
                  draggedPhotoIndex={draggedPhotoIndex}
                  dragOverIndex={dragOverIndex}
                  onPhotoDragStart={handlePhotoDragStart}
                  onPhotoDragOver={handlePhotoDragOver}
                  onPhotoDragLeave={handlePhotoDragLeave}
                  onPhotoDrop={handlePhotoDrop}
                  maxPhotos={MAX_PHOTOS}
                  section="gallery"
                />
              </ScrollSectionCard>

              <ScrollSectionCard sectionKey="video">
                <UploadPhotosTab
                  formData={formData}
                  setFormData={setFormData}
                  section="video"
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
                  />
                </div>
              </ScrollSectionCard>
            </div>
          ) : (
            <UploadUpiTab
              formData={formData}
              setFormData={setFormData}
              fieldErrors={fieldErrors}
              setFieldErrors={setFieldErrors}
            />
          )}
        </ErrorBoundary>
      </main>

      {/* ── Fixed Bottom Progression Bar (Airbnb visual reference: screenshots 1 & 2) ── */}
      <footer
        className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 shadow-[0_-4px_25px_rgba(0,0,0,0.08)]"
      >
        {/* Hairline Continuous Progress Indicator Line */}
        <div className="w-full h-1 relative overflow-hidden max-md:bg-slate-200/60 md:bg-slate-100">
          <motion.div
            className="h-full bg-gradient-to-r from-[#0ea5e9] to-[#0284c7] rounded-r-full transition-all duration-300 shadow-[0_0_8px_rgba(14,165,233,0.4)]"
            style={{ width: `${isUpiStep ? 100 : 50}%` }}
          />
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 max-md:h-18 md:h-13.5 flex items-center justify-between">
          {/* Left Action: Back Button or Auto-save Draft Status */}
          <div className="flex items-center">
            {isUpiStep ? (
              <button
                type="button"
                onClick={() => {
                  setFieldErrors({});
                  setActiveStep(1);
                }}
                className="flex items-center gap-1.5 min-h-[44px] px-4 py-2.5 rounded-xl font-extrabold text-base underline underline-offset-4 cursor-pointer active:scale-95 transition-all max-md:text-sky-900 max-md:hover:text-sky-950 font-semibold md:text-slate-800 md:hover:text-black"
              >
                <ChevronLeft className="w-4 h-4 md:w-3.5 md:h-3.5" />
                <span>Back</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs sm:text-sm md:text-xs text-slate-500 font-medium pl-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="hidden sm:inline">Draft auto-saved securely</span>
                <span className="sm:hidden">Draft saved</span>
              </div>
            )}
          </div>

          {/* Center Info: Step overview badge (Desktop only) */}
          <div className="hidden md:flex items-center gap-2">
            <span className="text-xs font-bold text-slate-500">
              {isUpiStep ? currentStepConfig.title : 'Property Form (Sections 01–05)'}
            </span>
          </div>

          {/* Right Action: Next / Publish Button (Airbnb-inspired high-contrast pill button) */}
          <div className="flex items-center">
            {!isUpiStep ? (
              <button
                type="button"
                onClick={handleNextStep}
                className="min-h-[48px] sm:min-h-[52px] px-7 sm:px-8 rounded-full max-md:bg-gradient-to-r max-md:from-[#0ea5e9] max-md:to-[#0284c7] max-md:hover:from-[#0284c7] max-md:hover:to-[#0369a1] max-md:shadow-[0_4px_16px_rgba(14,165,233,0.32)] md:bg-[#006C4A] md:hover:bg-[#005a3e] md:active:bg-[#004d35] text-white font-bold text-sm md:text-xs shadow-sm md:shadow-[#006C4A]/30 flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                <span>Continue</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSubmit}
                className="min-h-[48px] sm:min-h-[52px] px-7 sm:px-8 rounded-full max-md:bg-gradient-to-r max-md:from-[#0ea5e9] max-md:to-[#0284c7] max-md:hover:from-[#0284c7] max-md:hover:to-[#0369a1] max-md:shadow-[0_4px_16px_rgba(14,165,233,0.32)] md:bg-[#006C4A] md:hover:bg-[#005a3e] md:active:bg-[#004d35] text-white font-bold text-sm md:text-xs shadow-md md:shadow-[#006C4A]/30 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 active:scale-95 transition-all"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : isEditing ? (
                  <>
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Update Listing</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>Request Upload</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </footer>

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

export default HostUploadPage;
