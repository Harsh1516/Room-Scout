import { useEffect, useRef } from 'react';
import { getSocket } from '../services/socket';
import { adminAPI, staysAPI, paymentsAPI } from '../services/api';
import { toast } from '../context/ToastContext';
import { getHostStepError, validateHostStep, canAccessHostStep } from '../utils/hostUploadValidation';
import { isRoomMatchingCategory } from '../utils/dateUtils';
import { computeStayRating } from '../utils/ratingUtils';
import { saveImagesToIndexedDB } from '../utils/draftStorage';
import {
  MAX_PHOTOS,
  WIZARD_STEPS,
  hostPropertySchema,
  DEFAULT_HOST_FORM_DATA,
  loadDraftFromStorage,
  saveDraftToStorage,
  clearDraftFromStorage,
  reconcileRoomsWithRates,
} from '../utils/hostDraftStorage';

// Match the visual order, including cards that share a wizard step.
const uploadSections = [
  [1, 1, ['email', 'name', 'phone', 'managerName', 'managerPhone', 'managerEmail']],
  [1, 'property', ['propertyName', 'propertyType', 'genderType', 'foodMenuPhoto', 'foodPlans']],
  [2, 2, ['latitude', 'longitude', 'roadArea', 'city', 'state', 'pincode']],
  [3, 3, ['facilities']],
  [3, 'rules', ['rules']],
  [4, 4, ['images', 'instagramVideoUrl']],
  [5, 5, ['roomRates', 'price', 'rateUnit', 'rooms', 'totalRooms', 'availableRooms', 'description']],
  [6, 6, ['upiId', 'payeeName']],
];

function revealHostField(section, field) {
  const controller = new AbortController();
  const { signal } = controller;
  const stop = () => controller.abort();
  // Let the host take over immediately, including on a second submission.
  for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
    window.addEventListener(event, stop, { passive: true, signal });
  }

  requestAnimationFrame((start) => {
    if (signal.aborted) return;
    const id = `upload-section-${section}`;
    const card = document.getElementById(id);
    const body = card?.querySelector('[data-host-scroll]');
    if (!body) return stop();
    // Some controls (e.g. Add Room Type) have separate phone and desktop versions.
    const targets = body.querySelectorAll(`[data-host-field~="${field}"]`);
    const target = Array.from(targets).find(el => el.getClientRects().length) || body;
    const anchor = document.getElementById(`${id}-anchor`) || card;
    const pageStart = window.scrollY;
    const bodyStart = body.scrollTop;
    const targetRect = target.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    const cardStart = pageStart + anchor.getBoundingClientRect().top;
    const pageMax = document.documentElement.scrollHeight - window.innerHeight;
    const pageOnly = getComputedStyle(body).overflowY === 'visible';
    let pageEnd = cardStart;
    let bodyEnd = bodyStart;

    if (pageOnly) {
      // The card may be pinned behind a later one. Measure relative to its
      // normal anchor, and don't pull the next card over short sections.
      const fieldOffset = targetRect.top - cardRect.top;
      const focusTop = Math.max(96, (window.innerHeight - targetRect.height) / 3);
      const overflow = Math.max(0, cardRect.height - window.innerHeight);
      pageEnd += Math.min(overflow, Math.max(0, fieldOffset - focusTop));
    } else {
      const offset = targetRect.top - body.getBoundingClientRect().top;
      bodyEnd = target === body ? 0 : Math.max(0, Math.min(bodyStart + offset - 80,
        body.scrollHeight - body.clientHeight));
    }
    pageEnd = Math.max(0, Math.min(pageEnd, pageMax));
    const distance = Math.max(Math.abs(pageEnd - pageStart), Math.abs(bodyEnd - bodyStart));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reduced || distance < 2 ? 0 : Math.min(950, 320 + 9 * Math.sqrt(distance));

    // One interruptible easing curve for the page and any desktop inner scroll.
    // All layout measurements stay outside the animation loop.
    const frame = (now) => {
      if (signal.aborted) return;
      if (!target.isConnected) return stop();
      const t = duration ? Math.min(1, (now - start) / duration) : 1;
      const progress = t * t * (3 - 2 * t);
      if (pageEnd !== pageStart) {
        window.scrollTo({ top: pageStart + (pageEnd - pageStart) * progress, behavior: 'instant' });
      }
      if (bodyEnd !== bodyStart) {
        body.scrollTo({ top: bodyStart + (bodyEnd - bodyStart) * progress, behavior: 'instant' });
      }
      if (t < 1) {
        requestAnimationFrame(frame);
        return;
      }
      stop();
      target.focus({ preventScroll: true });
      if (!reduced) {
        target.animate?.([{ boxShadow: 'inset 0 0 0 3px #f43f5e' }, { boxShadow: 'none' }], { duration: 1500 });
      }
    };
    frame(start);
  });
  return stop;
}

export function useHostUploadWizard({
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
}) {
  const loadedEmailRef = useRef(null);
  const wizardMountTimeRef = useRef(0);
  const stopReveal = useRef(null);
  useEffect(() => {
    wizardMountTimeRef.current = Date.now();
    return () => stopReveal.current?.();
  }, []);
  // Real-time socket sync for host approval/rejection state
  useEffect(() => {
    const socket = getSocket();
    const handleHostApproved = () => {
      setHasUploadedProperty(true);
      setFormData((prev) => ({ ...prev, status: 'Approved', isApproved: true }));
    };
    const handleHostStatus = (payload) => {
      if (payload?.status) {
        setFormData((prev) => ({
          ...prev,
          status: payload.status,
          isApproved: payload.status === 'Approved',
        }));
      }
    };
    socket.on('host:approved', handleHostApproved);
    socket.on('host:status_updated', handleHostStatus);
    socket.on('host:rejected', handleHostStatus);
    return () => {
      socket.off('host:approved', handleHostApproved);
      socket.off('host:status_updated', handleHostStatus);
      socket.off('host:rejected', handleHostStatus);
    };
  }, []);

  // Window unload listener to flush draft and prevent accidental loss on refresh
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      // Skip re-saving draft or prompting when leaving explicitly via navbar Back button
      if (typeof window !== 'undefined' && window.__stayinAllowUploadExit) {
        window.__stayinAllowUploadExit = false;
        return;
      }

      const activeStep = activeStepRef.current;
      const userKey = user?.email || user?._id || 'guest';
      const existingDraft = loadDraftFromStorage(user);
      saveDraftToStorage(formData, activeStep, googleMapsUrl, user, {
        isDirty: existingDraft?.isDirty !== false,
      });
      if (Array.isArray(formData.images) && formData.images.length > 0) {
        saveImagesToIndexedDB(formData.images, userKey);
      }

      // Prompt confirmation on refresh/tab close if on photos tab or any progress made
      const hasUnsavedWork = Boolean(
        activeStep === 4 ||
        (Array.isArray(formData.images) && formData.images.length > 0) ||
        formData.propertyName?.trim() ||
        formData.roadArea?.trim() ||
        activeStep > 1
      );

      if (hasUnsavedWork) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [formData, activeStepRef, googleMapsUrl, user]);  // Hydrate user profile defaults if user is loaded and ensure cross-tenant sanitization
  const lastHydratedUserIdRef = useRef(user?.email || '');
  useEffect(() => {
    const currentEmail = (user?.email || '').trim().toLowerCase();
    if (!currentEmail || lastHydratedUserIdRef.current === currentEmail) return;
    lastHydratedUserIdRef.current = currentEmail;

    queueMicrotask(() => {
      setFormData((prev) => {
        const prevEmail = (prev.email || '').trim().toLowerCase();
        if (prevEmail && currentEmail && prevEmail !== currentEmail) {
          return {
            ...DEFAULT_HOST_FORM_DATA,
            name: user.name || '',
            email: user.email || '',
            phone: user.phone || '',
            facilities: [],
            amenities: [],
            rules: [],
            rooms: [],
            roomRates: [],
          };
        }

        const needsName = !prev.name && user.name;
        const needsEmail = !prev.email && user.email;
        const needsPhone = !prev.phone && user.phone;
        if (needsName || needsEmail || needsPhone) {
          return {
            ...prev,
            name: prev.name || user.name || '',
            email: prev.email || user.email || '',
            phone: prev.phone || user.phone || '',
          };
        }
        return prev;
      });
    });
  }, [user]);

  // Load existing property details if already registered (strictly scoped to this host)
  useEffect(() => {
    let isMounted = true;
    async function loadExisting() {
      const targetEmail = (user?.email || '').trim().toLowerCase();
      if (!targetEmail || loadedEmailRef.current === targetEmail) return;

      try {
        const targetId = (user?._id || '').toString();

        const [hostRes, staysRes] = await Promise.all([
          adminAPI.getHostByEmail(targetEmail).catch(() => null),
          staysAPI.getHostProperties().catch(() => []),
        ]);

        if (!isMounted) return;

        // STRICT MULTI-TENANT FILTER: Stays must strictly match targetEmail or user._id
        const matchingStays = (Array.isArray(staysRes) ? staysRes : []).filter((s) => {
          const stayEmail = (s.email || s.hostEmail || '').trim().toLowerCase();
          const stayHostId = (s.hostId?._id || s.hostId || '').toString();
          if (stayEmail && targetEmail && stayEmail === targetEmail) return true;
          if (stayHostId && targetId && stayHostId === targetId) return true;
          return false;
        });

        const stayProp = matchingStays.length > 0 ? matchingStays[0] : null;

        // Check if host profile has a verified stay belonging to this host
        const hostHasStay = Boolean(
          hostRes?.hasProperty && (hostRes?.stay || hostRes?.host)
        );

        let prop = null;
        if (stayProp) {
          prop = {
            ...(hostRes?.host || {}),
            ...(hostRes?.stay || {}),
            ...stayProp,
            propertyName: stayProp.propertyName || stayProp.title || hostRes?.host?.propertyName || hostRes?.stay?.title || '',
            title: stayProp.title || stayProp.propertyName || hostRes?.stay?.title || hostRes?.host?.propertyName || '',
            roomRates: (Array.isArray(stayProp.roomRates) && stayProp.roomRates.length > 0)
              ? stayProp.roomRates
              : (hostRes?.stay?.roomRates || hostRes?.host?.roomRates || []),
            rooms: (Array.isArray(stayProp.rooms) && stayProp.rooms.length > 0)
              ? stayProp.rooms
              : (hostRes?.stay?.rooms || hostRes?.host?.rooms || []),
          };
        } else if (hostHasStay) {
          const hStay = hostRes.stay || {};
          const hHost = hostRes.host || {};
          prop = {
            ...hStay,
            ...hHost,
            propertyName: hHost.propertyName || hStay.title || hStay.propertyName || '',
            title: hStay.title || hHost.propertyName || '',
            roomRates: hStay.roomRates || hHost.roomRates || [],
            rooms: hStay.rooms || hHost.rooms || [],
          };
        }

        if (prop && (prop.propertyName || prop.title || (Array.isArray(prop.rooms) && prop.rooms.length > 0))) {
          loadedEmailRef.current = targetEmail;
          setIsEditing(true);
          setHasUploadedProperty(true);

          const { rates: loadedRates, rooms: loadedRooms } = reconcileRoomsWithRates(
            prop.rooms,
            prop.roomRates
          );

          const rawExistingImages = Array.isArray(prop.images) && prop.images.length > 0
            ? prop.images
            : (prop.image ? [prop.image] : []);
          const cleanExistingImages = rawExistingImages
            .map((img) => {
              const str = String(img || '').trim();
              if (!str.startsWith('http') && !str.startsWith('data:') && str.startsWith('image/')) {
                return `data:${str}`;
              }
              return str;
            })
            .filter(Boolean)
            .slice(0, MAX_PHOTOS);

          setFormData((prev) => {
            const currentDraft = loadDraftFromStorage(user);
            const draftFormData = currentDraft?.formData || {};
            const isDirtyDraft = Boolean(
              currentDraft &&
              currentDraft.formData &&
              (
                currentDraft.isDirty === true ||
                (currentDraft.isDirty === undefined && currentDraft.updatedAt && Number(currentDraft.updatedAt) > wizardMountTimeRef.current)
              )
            );

            // If the host has unsaved local edits (even clearing fields or deleting all
            // rules/facilities/photos/rooms), keep their exact draft values intact.
            if (isDirtyDraft) {
              const patched = {
                ...prev,
                rating: computeStayRating(prop).rating || prev.rating || 0,
                status: prop.status || prev.status || 'Pending Approval',
              };
              const preservedStep = (currentDraft?.activeStep && Number(currentDraft.activeStep) >= 1)
                ? Number(currentDraft.activeStep)
                : activeStepRef.current;
              saveDraftToStorage(patched, preservedStep, googleMapsUrl, user, { isDirty: true });
              return patched;
            }

            const mergedRules = (Array.isArray(prop.rules) && prop.rules.length > 0)
              ? prop.rules
              : (Array.isArray(prev.rules) && prev.rules.length > 0
                ? prev.rules
                : (Array.isArray(draftFormData.rules) ? draftFormData.rules : []));

            const mergedFacilities = (Array.isArray(prop.facilities) && prop.facilities.length > 0)
              ? prop.facilities
              : (Array.isArray(prop.amenities) && prop.amenities.length > 0
                ? prop.amenities
                : (Array.isArray(prev.facilities) && prev.facilities.length > 0
                  ? prev.facilities
                  : (Array.isArray(draftFormData.facilities) ? draftFormData.facilities : [])));

            const mergedImages = cleanExistingImages.length > 0
              ? cleanExistingImages
              : ((Array.isArray(prev.images) && prev.images.length > 0) ? prev.images : []);

            const mergedRooms = loadedRooms.length > 0
              ? loadedRooms
              : ((Array.isArray(prev.rooms) && prev.rooms.length > 0) ? prev.rooms : []);

            const mergedRates = loadedRates.length > 0
              ? loadedRates
              : ((Array.isArray(prev.roomRates) && prev.roomRates.length > 0) ? prev.roomRates : []);

            const updated = {
              ...prev,
              name: prop.name || user?.name || prev.name || '',
              email: prop.email || user?.email || prev.email || '',
              phone: prop.phone || user?.phone || prev.phone || '',
              propertyName: prop.propertyName || prop.title || prev.propertyName || '',
              propertyType: prop.propertyType || prop.type || prev.propertyType || 'PG',
              genderType: prop.genderType || prev.genderType || 'Both',
              foodIncluded: prop.foodIncluded !== undefined ? Boolean(prop.foodIncluded) : Boolean(prev.foodIncluded),
              foodPlans: Array.isArray(prop.foodPlans) && prop.foodPlans.length > 0 ? prop.foodPlans : (prev.foodPlans || []),
              foodMenuPhoto: prop.foodMenuPhoto || prev.foodMenuPhoto || '',
              foodMenuPhotos:
                Array.isArray(prop.foodMenuPhotos) && prop.foodMenuPhotos.length > 0
                  ? prop.foodMenuPhotos
                  : (prop.foodMenuPhoto ? [prop.foodMenuPhoto] : (prev.foodMenuPhotos || [])),
              hasManager: Boolean(prop.managerAssignment || prop.hasManager || prev.hasManager),
              managerName: prop.managerAssignment?.managerName || prev.managerName || '',
              managerPhone: prop.managerAssignment?.managerPhone || prev.managerPhone || '',
              managerEmail: prop.managerAssignment?.managerEmail || prev.managerEmail || '',
              price: prop.price ? String(prop.price).replace(/[^0-9]/g, '') : (mergedRates[0]?.price ? String(mergedRates[0].price).replace(/[^0-9]/g, '') : (prev.price || '')),
              rateUnit: prop.rateUnit || mergedRates[0]?.rateUnit || prev.rateUnit || '/month',
              roadArea: prop.roadArea || prev.roadArea || '',
              pincode: prop.pincode || prev.pincode || '',
              city: prop.city || prev.city || '',
              state: prop.state || prev.state || '',
              latitude: Number(prop.latitude) || ((prev.latitude && prev.latitude !== 29.3919) ? prev.latitude : 29.3919),
              longitude: Number(prop.longitude) || ((prev.longitude && prev.longitude !== 79.4542) ? prev.longitude : 79.4542),
              totalRooms: (mergedRooms && mergedRooms.length > 0) ? mergedRooms.length : (prop.totalRooms || loadedRooms.length || 0),
              availableRooms: (mergedRooms && mergedRooms.length > 0) ? mergedRooms.filter((r) => r.status === 'Available').length : (prop.availableRooms !== undefined ? prop.availableRooms : loadedRooms.filter((r) => r.status === 'Available').length),
              rating: computeStayRating(prop).rating || 0,
              image: mergedImages[0] || prop.image || prev.image || '',
              images: mergedImages,
              instagramVideoUrl: prop.instagramVideoUrl || prev.instagramVideoUrl || '',
              description: prop.description || prev.description || '',
              facilities: mergedFacilities,
              amenities: mergedFacilities,
              rules: mergedRules,
              roomRates: mergedRates,
              rooms: mergedRooms,
              status: prop.status || prev.status || 'Pending Approval',
            };

            const preservedStep = (currentDraft?.activeStep && Number(currentDraft.activeStep) >= 1)
              ? Number(currentDraft.activeStep)
              : activeStepRef.current;
            saveDraftToStorage(updated, preservedStep, googleMapsUrl, user, { isDirty: false });
            return updated;
          });
        } else if (hostRes && hostRes.hasProperty === false) {
          // THIS HOST HAS CONFIRMED NO REGISTERED PROPERTY YET
          loadedEmailRef.current = targetEmail;
          setIsEditing(false);
          setHasUploadedProperty(false);
          const currentDraft = loadDraftFromStorage(user);
          if (!currentDraft) {
            activeStepRef.current = 1;
            setFormData((prev) => {
              const prevEmail = (prev.email || '').trim().toLowerCase();
              if ((prevEmail && prevEmail !== targetEmail) || prev._id || prev.id || prev.propertyName) {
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
              }
              return {
                ...prev,
                name: user?.name || prev.name || '',
                email: user?.email || prev.email || '',
                phone: user?.phone || prev.phone || '',
              };
            });
          }
        } else {
          // API request may have suffered cold-start or temporary network failure:
          // Do not permanently lock loadedEmailRef so retry can succeed
          setTimeout(() => {
            if (isMounted && loadedEmailRef.current !== targetEmail) {
              loadExisting();
            }
          }, 3000);
        }
      } catch (err) {
        console.warn('Could not prefill host:', err);
        // On error, allow retry
        setTimeout(() => {
          if (isMounted && loadedEmailRef.current !== targetEmail) {
            loadExisting();
          }
        }, 3000);
      }
    }
    loadExisting();
    return () => {
      isMounted = false;
    };
  }, [user?.email, user?._id, user?.hasProperty, location.state, navigate, activeStepRef]);


  const validateStep = (stepNumber, shouldSetErrors = true) => {
    return validateHostStep(stepNumber, formData, setFieldErrors, shouldSetErrors);
  };

  const canAccessStep = (targetStepId) => {
    return canAccessHostStep(targetStepId, formData);
  };

  const scrollToUploadSection = (sectionId) => {
    requestAnimationFrame(() => {
      const anchor = document.getElementById(`upload-section-${sectionId}-anchor`);
      const instant = window.matchMedia('(width < 48rem), (prefers-reduced-motion: reduce)').matches;
      anchor?.scrollIntoView({ behavior: instant ? 'instant' : 'smooth', block: 'start' });
    });
  };

  const reportError = ({ field, message, summary }) => {
    const [step, section] = uploadSections.find(([, , fields]) => fields.includes(field)) || [1, 1];
    activeStepRef.current = step;
    setFieldErrors({ [field]: message });
    toast.error(summary || message, 'host-upload');
    stopReveal.current?.();
    stopReveal.current = revealHostField(section, field);
  };

  const handleSelectStep = (targetStepId) => {
    if (targetStepId <= 5) {
      setFieldErrors({});
      activeStepRef.current = targetStepId;
      scrollToUploadSection(targetStepId);
      return;
    }

    // Moving to Step 6 (UPI section): ensure Sections 1..5 are valid
    for (let s = 1; s <= 5; s++) {
      const error = getHostStepError(s, formData);
      if (error) {
        reportError(error);
        return;
      }
    }

    setFieldErrors({});
    activeStepRef.current = 6;
    scrollToUploadSection(6);
  };


  // Submit Host Property Upload Request
  const handleSubmit = async (e) => {
    stopReveal.current?.();
    if (e) e.preventDefault();
    setFieldErrors({});

    // Auto-commit any typed facility or rule that was not explicitly added with + Add
    let workingData = formData;
    const updatedFacilities = [...(formData.facilities || formData.amenities || [])];
    const updatedRules = [...(formData.rules || [])];
    let hasChanges = false;

    const cleanFac = (newFacilityInput || '').trim();
    if (cleanFac && !updatedFacilities.some((f) => f.toLowerCase() === cleanFac.toLowerCase())) {
      updatedFacilities.push(cleanFac);
      setNewFacilityInput('');
      hasChanges = true;
    }

    const cleanRule = (newRuleInput || '').trim();
    if (cleanRule && !updatedRules.some((r) => r.toLowerCase() === cleanRule.toLowerCase())) {
      updatedRules.push(cleanRule);
      setNewRuleInput('');
      hasChanges = true;
    }

    if (hasChanges) {
      workingData = {
        ...formData,
        facilities: updatedFacilities,
        amenities: updatedFacilities,
        rules: updatedRules,
      };
    }

    // Default payee display name from property/host name when left blank
    if (!workingData.payeeName) {
      const fallbackPayeeName = workingData.propertyName || workingData.name || user?.name || '';
      if (fallbackPayeeName) {
        workingData = { ...workingData, payeeName: fallbackPayeeName };
        hasChanges = true;
      }
    }

    if (hasChanges) {
      setFormData(workingData);
      saveDraftToStorage(workingData, activeStepRef.current, googleMapsUrl, user);
    }

    const cleanHostPhone = (workingData.phone || '').trim().replace(/\D/g, '');
    const raw10Phone = cleanHostPhone.length === 12 && cleanHostPhone.startsWith('91') ? cleanHostPhone.slice(2) : cleanHostPhone;

    const draftRateIds = new Set();
    const draftRateIndices = new Set();
    (workingData.roomRates || []).forEach((r, idx) => {
      if (r?._isDraft) {
        draftRateIndices.add(idx);
        if (r._id) draftRateIds.add(String(r._id));
      }
    });
    const cleanRooms = (workingData.rooms || []).filter((rm) => {
      if (!rm) return false;
      if (rm.rateId && draftRateIds.has(String(rm.rateId))) return false;
      if (typeof rm.categoryIndex === 'number' && draftRateIndices.has(rm.categoryIndex)) return false;
      return true;
    });

    const parsedTotalRooms = cleanRooms.length > 0
      ? cleanRooms.length
      : (Number(workingData.totalRooms) || 0);
    const parsedAvailableRooms = cleanRooms.length > 0
      ? cleanRooms.filter((r) => r.status === 'Available').length
      : (Number(workingData.availableRooms) || 0);

    const formattedHostPhone = raw10Phone ? `+91 ${raw10Phone}` : workingData.phone;

    const result = hostPropertySchema.safeParse({
      ...workingData,
      name: (workingData.name || '').trim(),
      email: (workingData.email || user?.email || '').trim().toLowerCase(),
      phone: formattedHostPhone,
      totalRooms: parsedTotalRooms,
      availableRooms: parsedAvailableRooms,
      latitude: Number(workingData.latitude),
      longitude: Number(workingData.longitude),
    });

    // Consider schema and wizard errors together so later steps never hide an earlier field.
    const issues = result.success ? [] : result.error.issues;
    const errors = new Map();
    for (const issue of issues) {
      const field = issue.path[0];
      if (!errors.has(field)) errors.set(field, { field, message: issue.message });
    }
    for (let s = 1; s <= WIZARD_STEPS.length; s++) {
      const error = getHostStepError(s, workingData);
      if (error) {
        errors.set(error.field, error);
        break;
      }
    }
    if (errors.size) {
      const first = uploadSections.flatMap(([, , fields]) => fields).find((field) => errors.has(field));
      reportError(errors.get(first) || errors.values().next().value);
      return;
    }

    const formattedLocation = `${workingData.city.trim()}, ${workingData.state.trim()}`;
    const fullAddress = `${workingData.roadArea.trim()}, ${workingData.city.trim()}, ${workingData.state.trim()} - ${workingData.pincode.trim()}`;
    const validRates = (workingData.roomRates || [])
      .filter((r) => r && !r._isDraft)
      .map((r, i) => ({
        _id: r._id || `rate_${Date.now()}_${i}`,
        type: (r.type || '').trim(),
        price: (r.price || '').trim(),
        rateUnit: r.rateUnit || '/month',
        capacity: Number(r.capacity) || 1,
        photos: Array.isArray(r.photos) ? r.photos : [],
        images: Array.isArray(r.images) ? r.images : [],
      }))
      .filter((r) => r.type !== '');

    const validRooms = cleanRooms
      .map((rm) => ({
        ...rm,
        roomNumber: (rm.roomNumber || '').trim(),
      }))
      .filter((rm) => rm.roomNumber !== '');

    const finalTotalRooms = validRooms.length > 0 ? validRooms.length : (Number(workingData.totalRooms) || 0);
    const finalAvailableRooms = validRooms.length > 0
      ? validRooms.filter((r) => r.status === 'Available').length
      : (Number(workingData.availableRooms) || 0);

    const primaryPrice = validRates[0]?.price ? String(validRates[0].price).replace(/[^0-9]/g, '') : workingData.price;
    const primaryUnit = validRates[0]?.rateUnit || workingData.rateUnit || '/month';

    const finalImages = (workingData.images || [])
      .map((img) => {
        const str = String(img || '').trim();
        if (!str.startsWith('http') && !str.startsWith('data:') && str.startsWith('image/')) {
          return `data:${str}`;
        }
        return str;
      })
      .filter(Boolean)
      .slice(0, MAX_PHOTOS);
    const finalPrimaryImage = finalImages[0] || '';

    const isAlreadyApproved = workingData.status === 'Approved';
    const targetStatus = isAlreadyApproved ? 'Approved' : 'Pending Approval';

    try {
      setIsSubmitting(true);
      setShowProgressModal(true);
      setIsUploadComplete(false);
      setUploadError(null);

      // Persist host UPI settings via dedicated payment settings endpoint
      if (workingData.upiId && workingData.payeeName) {
        try {
          await paymentsAPI.updateHostPaymentSettings({
            upiId: workingData.upiId.trim(),
            payeeName: workingData.payeeName.trim(),
          });
        } catch (upiErr) {
          console.warn('Could not update host payment settings via paymentsAPI:', upiErr);
        }
      }

      const submissionFormData = { ...workingData };
      delete submissionFormData.rating;
      const validFoodPlans = Boolean(workingData.foodIncluded) && Array.isArray(workingData.foodPlans)
        ? workingData.foodPlans
            .map((fp) => ({
              times: String(fp?.times || '').trim(),
              price: Number(String(fp?.price || 0).replace(/[^0-9]/g, '')) || 0,
            }))
            .filter((fp) => fp.times && fp.price > 0)
        : [];
      const res = await adminAPI.createHost({
        ...submissionFormData,
        foodPlans: validFoodPlans,
        name: (workingData.name || '').trim(),
        email: (workingData.email || user?.email || '').trim().toLowerCase(),
        phone: formattedHostPhone,
        upiId: (workingData.upiId || '').trim(),
        payeeName: (workingData.payeeName || '').trim(),
        upiSettings: {
          upiId: (workingData.upiId || '').trim(),
          payeeName: (workingData.payeeName || '').trim(),
          isConfigured: true,
        },
        facilities: (workingData.facilities?.length > 0 ? workingData.facilities : workingData.amenities) || [],
        amenities: (workingData.facilities?.length > 0 ? workingData.facilities : workingData.amenities) || [],
        rules: workingData.rules || [],
        description: workingData.description?.trim() || '',
        price: String(primaryPrice || '').trim(),
        rateUnit: primaryUnit,
        roomRates: validRates,
        rooms: validRooms,
        location: formattedLocation,
        address: fullAddress,
        totalRooms: finalTotalRooms,
        availableRooms: finalAvailableRooms,
        image: finalPrimaryImage,
        images: finalImages,
        status: targetStatus,
        isApproved: isAlreadyApproved,
      });

      if (res?.success) {
        try {
          window.dispatchEvent(new CustomEvent('stayhub_rooms_updated'));
          if (typeof BroadcastChannel !== 'undefined') {
            const bc = new BroadcastChannel('stayhub_live_channel');
            bc.postMessage({ type: 'STAY_UPDATED', stayId: res?.host?._id });
            bc.close();
          }
        } catch {
          /* ignore */
        }

        // Clear local draft from storage upon successful submission
        try {
          clearDraftFromStorage(user);
        } catch {
          /* ignore */
        }

        setIsEditing(true);
        setHasUploadedProperty(true);
        if (user && updateUserSession) {
          updateUserSession({
            ...user,
            role: 'host',
            hasProperty: true,
            phone: formattedHostPhone || user.phone,
          });
        }
        // Signal the showcase progress modal that backend upload succeeded
        setPendingNavigateHost(res.host || workingData);
        setIsUploadComplete(true);
      } else {
        const errMsg = res?.message || 'Error submitting property request.';
        setUploadError(errMsg);
        showToast(errMsg, 'error');
      }
    } catch (err) {
      console.error('Error submitting host upload request:', err);
      const errMsg = err?.message || 'Submission error occurred.';
      setUploadError(errMsg);
      showToast(`Submission error: ${errMsg}`, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUploadModalComplete = () => {
    setShowProgressModal(false);
    showToast('Property Saved');
    navigate('/host/dashboard', { state: { updatedHost: pendingNavigateHost || formData } });
  };

  const handleCloseProgressModal = () => {
    setShowProgressModal(false);
    setUploadError(null);
    setIsSubmitting(false);
  };

  // Allow a logged-in guest to become a host; backend converts the account role on submit.
  // (No hard block here — the upload flow handles the conversion.)


  return {
    validateStep,
    canAccessStep,
    handleSelectStep,
    handleSubmit,
    handleUploadModalComplete,
    handleCloseProgressModal,
  };
}
