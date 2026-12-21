import { getSocket } from '../services/socket';
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate, useLocation } from 'react-router-dom';
import { z } from 'zod';
import { ChevronLeft, ChevronRight, Check, X, ChevronDown } from 'lucide-react';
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

  const currentStepConfig = WIZARD_STEPS.find((s) => s.id === activeStep) || WIZARD_STEPS[0];
  

  return (
    <div className="bg-[#ebedf0] text-slate-800 host-page-scope font-body-md antialiased min-h-screen flex flex-col justify-between relative selection:bg-[#006C4A] selection:text-white transition-colors duration-300">

      {/* ── Top Header Navigation Bar (Floating Liquid Glass Islands matching Host Dashboard / Pic 2) ── */}
      <header className="relative w-full h-[70px] sm:h-[88px] pointer-events-none select-none z-50 font-body-md antialiased">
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

        {/* Mobile Center Step Count Badge (Tappable to open step drawer) */}
        <div className="md:hidden fixed top-2.5 sm:top-5 left-1/2 -translate-x-1/2 z-50 pointer-events-auto select-none h-[54px] sm:h-[56px] flex items-center justify-center">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            className="px-3.5 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-slate-200/90 shadow-xs text-slate-800 text-xs sm:text-sm font-extrabold tracking-wider uppercase leading-none flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            title="Open Steps Navigation"
            aria-label="Open Steps Navigation"
          >
            <span>Step {activeStep} of {WIZARD_STEPS.length}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-600 stroke-[2.5]" />
          </button>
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

      {/* ── Fixed Step Editorial Header (Airbnb-style bold & calm typography with smooth tab transition) ── */}
      <section className="w-full shrink-0 px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 md:pt-1 pb-3 sm:pb-4 md:pb-1.5 select-none">
        <AnimatePresence mode="wait">
          <motion.div
            key={`step-heading-${activeStep}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-4xl mx-auto text-center space-y-1 sm:space-y-2 md:space-y-0.5"
          >
            {/* Main Step Headline - Large & Balanced for Mobile */}
            <h1 className="text-[26px] sm:text-3xl md:text-xl font-black text-slate-900 tracking-tight">
              {currentStepConfig.sub || currentStepConfig.title}
            </h1>

            {/* Step Subtitle / Description - Easy to Read on Mobile */}
            {/* Step Subtitle / Description - Kept on Mobile, Hidden on Desktop */}
            <p className="md:hidden text-[14px] sm:text-sm text-slate-600 max-w-2xl mx-auto leading-relaxed font-medium">
              {currentStepConfig.desc}
            </p>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* ── Main Viewport-Fitted Canvas (Natural Smooth Scroll, Generous Bottom Padding) ── */}
      <main
        className="flex-1 w-full relative z-10 max-md:rounded-t-[2.5rem] sm:max-md:rounded-t-[3rem] max-md:bg-[#f4f6f9] max-md:border-t max-md:border-slate-200/80 max-md:shadow-[0_-12px_36px_rgba(0,0,0,0.06)] max-md:px-4 max-md:py-6 max-md:pb-32 md:max-w-6xl md:mx-auto md:px-4 md:sm:px-6 md:lg:px-8 md:py-1 md:pb-36"
      >
        <ErrorBoundary>
          <AnimatePresence mode="wait">
            {activeStep === 1 && (
              <UploadBasicsTab
                formData={formData}
                setFormData={setFormData}
                fieldErrors={fieldErrors}
                setFieldErrors={setFieldErrors}
              />
            )}

            {activeStep === 2 && (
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
            )}

            {activeStep === 3 && (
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
              />
            )}

            {activeStep === 4 && (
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
              />
            )}

            {activeStep === 5 && (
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
            )}

            {activeStep === 6 && (
              <UploadUpiTab
                formData={formData}
                setFormData={setFormData}
                fieldErrors={fieldErrors}
                setFieldErrors={setFieldErrors}
              />
            )}
          </AnimatePresence>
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
            style={{ width: `${(activeStep / WIZARD_STEPS.length) * 100}%` }}
          />
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 max-md:h-18 md:h-13.5 flex items-center justify-between">
          {/* Left Action: Back Button or Auto-save Draft Status */}
          <div className="flex items-center">
            {activeStep > 1 ? (
              <button
                type="button"
                onClick={() => {
                  setFieldErrors({});
                  setActiveStep((prev) => Math.max(1, prev - 1));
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
              {currentStepConfig.title}
            </span>
          </div>

          {/* Right Action: Next / Publish Button (Airbnb-inspired high-contrast pill button) */}
          <div className="flex items-center">
            {activeStep < WIZARD_STEPS.length ? (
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
