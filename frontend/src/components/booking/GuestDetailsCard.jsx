import { useEffect, useId, useMemo, useState } from 'react';
import { Cloud, Minus, Plus, Utensils } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isPerPersonPricing } from '../../utils/priceUtils';
import { computeReservationDetails } from '../../utils/reservationPricing';
import { useAadharUpload } from '../../hooks/useAadharUpload';
import { InstantDialog } from '../common/InstantDialog';
import { AadharPhotoLightbox } from '../common/AadharPhotoModal';
import { GuestStatusBanners } from './GuestStatusBanners';
import { GuestAadharField } from './GuestAadharField';
import { GuestPayableCard } from './GuestPayableCard';
import { PriceBreakdownModal } from './PriceBreakdownModal';
import { bookingsAPI } from '../../services/api';

function CloudTipBubble({ children }) {
  return (
    <div className="w-full flex flex-col items-center mb-3 px-2 -mt-2 select-none">
      <div className="relative w-full max-w-[368px] sm:max-w-[390px] aspect-[340/215] flex items-center justify-center text-center px-12 pt-5 pb-4">
        <svg
          aria-hidden="true"
          viewBox="0 0 340 215"
          className="pointer-events-none absolute inset-0 w-full h-full z-0 drop-shadow-[0_10px_22px_rgba(14,116,144,0.22)]"
        >
          {/* Exact 8-lobe circular-arc cloud matching the reference silhouette */}
          <path
            d="M 56 88
               A 46 46 0 0 1 124 48
               A 46 46 0 0 1 214 45
               A 46 46 0 0 1 280 86
               A 42 42 0 0 1 268 158
               A 42 42 0 0 1 196 178
               A 38 38 0 0 1 128 176
               A 38 38 0 0 1 64 158
               A 42 42 0 0 1 56 88 Z"
            fill="#ffffff"
            stroke="#93c5fd"
            strokeWidth="3.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {/* Inner crease/tuck & highlight arcs matching the reference */}
          <path
            d="M 214 45 A 30 30 0 0 0 198 60"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M 56 88 A 28 28 0 0 0 65 108"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M 64 158 A 26 26 0 0 0 82 157"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M 268 158 A 28 28 0 0 1 248 152"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M 70 84 A 34 34 0 0 1 108 58"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
        <div className="relative z-10 max-w-[205px] mx-auto">{children}</div>
      </div>
      {/* Trailing cloud thought bubbles */}
      <div className="flex flex-col items-center -mt-2 gap-1.5" aria-hidden="true">
        <span className="w-3.5 h-3.5 rounded-full bg-white border border-sky-300 shadow-xs" />
        <span className="w-2.5 h-2.5 rounded-full bg-white border border-sky-300 shadow-xs ml-3" />
      </div>
    </div>
  );
}

/**
 * Shared Guest Details window/card used across both User room booking and Host guest management.
 * Renders inline inside desktop panels and via native top-layer <dialog> when in modal mode.
 */
export function GuestDetailsCard({
  mode = 'user',
  isModal = false,
  isOpen = true,
  onClose = () => {},
  selectedRoom = null,
  formatRoomNo,
  roomDisplay: roomDisplayProp = '',
  roomTypeDisplay: roomTypeDisplayProp = '',
  upcomingWeek = [],
  upcomingDays = [],
  selectedSlotIndices = [],
  stay = null,
  propertyType = '',
  guestName = '',
  setGuestName = () => {},
  guestPhone = '',
  setGuestPhone = () => {},
  personCount = 1,
  setPersonCount = () => {},
  selectedFoodPlan = null,
  setSelectedFoodPlan = null,
  maxAllowedPersons = 1,
  guestAadharPhoto = '',
  setGuestAadharPhoto = () => {},
  paidAmount = '',
  setPaidAmount,
  submitting = false,
  onSubmit,
  onSubmitBooking,
  onClearForm,
  isMonthly = false,
  upcomingMonths = [],
  selectedMonthIndices = [],
  reservationDetails: reservationDetailsProp = null,
  user: propUser,
  pendingBooking = null,
  userRequestedMonths,
  userRequestedSlots,
  onCancelPendingBooking = null,
  cancelling = false,
  isPropertyApproved = true,
  isRoomSavedToDb = true,
  isUserRequestSelection = false,
  isExpiredRequest = false,
  requestedUserBooking = null,
  onClearRequestedBooking = null,
}) {
  const isHost = mode === 'host';
  const submitHandler = onSubmit || onSubmitBooking;

  const { user: authUser, isAuthenticated: authIsAuthenticated } = useAuth?.() || {};
  const user = propUser !== undefined ? propUser : authUser;
  const isUserLoggedIn = Boolean((user && (user._id || user.email)) || authIsAuthenticated);
  const isPerPerson = isPerPersonPricing(propertyType || stay, selectedRoom);

  const headingId = useId();
  const aadharInputId = useId();
  const nameInputId = useId();
  const phoneInputId = useId();
  const paidInputId = useId();

  const [previewPhotoUrl, setPreviewPhotoUrl] = useState('');
  const [serverQuote, setServerQuote] = useState(null);
  const [isPriceBreakdownOpen, setIsPriceBreakdownOpen] = useState(false);

  const allDays = upcomingDays.length > 0 ? upcomingDays : upcomingWeek;
  const sortedSelected = useMemo(
    () => [...selectedSlotIndices].sort((a, b) => a - b),
    [selectedSlotIndices]
  );
  const sortedSelectedMonths = useMemo(
    () => [...selectedMonthIndices].sort((a, b) => a - b),
    [selectedMonthIndices]
  );

  const effectiveFoodPlanForCalc = useMemo(() => {
    if (isHost && isUserRequestSelection && requestedUserBooking?.foodPlan?.times) {
      return requestedUserBooking.foodPlan;
    }
    if (stay?.foodIncluded && Array.isArray(stay?.foodPlans) && stay.foodPlans.length > 0) {
      return selectedFoodPlan?.times ? selectedFoodPlan : stay.foodPlans[0];
    }
    return null;
  }, [isHost, isUserRequestSelection, requestedUserBooking?.foodPlan, stay?.foodIncluded, stay?.foodPlans, selectedFoodPlan]);

  const computedReservationDetails = useMemo(() => {
    if (reservationDetailsProp) return reservationDetailsProp;
    return computeReservationDetails({
      isMonthly,
      sortedSelectedMonths,
      upcomingMonths,
      sortedSelected,
      allDays,
      selectedRoom,
      stay,
      isHost,
      pendingBooking,
      userRequestedMonths,
      userRequestedSlots,
      personCount,
      isPerPerson,
      selectedFoodPlan: effectiveFoodPlanForCalc,
    });
  }, [
    reservationDetailsProp,
    isMonthly,
    sortedSelectedMonths,
    upcomingMonths,
    sortedSelected,
    allDays,
    selectedRoom,
    stay,
    isHost,
    pendingBooking,
    userRequestedMonths,
    userRequestedSlots,
    personCount,
    isPerPerson,
    effectiveFoodPlanForCalc,
  ]);

  const isPendingBooking = !isHost && Boolean(computedReservationDetails?.isPending);

  // Fetch authoritative server-side GST quote when customer selects dates/months
  useEffect(() => {
    if (isHost || isPendingBooking || !stay?._id || !selectedRoom?.roomNumber) {
      setServerQuote(null);
      return;
    }
    const count = isMonthly ? sortedSelectedMonths.length : sortedSelected.length;
    if (count === 0) {
      setServerQuote(null);
      return;
    }

    let checkInISO = '';
    let checkOutISO = '';
    let bookedDates = [];
    let bookedMonths = [];

    if (isMonthly && upcomingMonths.length > 0) {
      const firstM = upcomingMonths[sortedSelectedMonths[0]];
      const lastM = upcomingMonths[sortedSelectedMonths[sortedSelectedMonths.length - 1]];
      if (!firstM || !lastM) return;
      const [sY, sM] = firstM.monthKey.split('-').map(Number);
      const [eY, eM] = lastM.monthKey.split('-').map(Number);
      checkInISO = new Date(Date.UTC(sY, sM - 1, 1, 0, 0, 0)).toISOString();
      checkOutISO = new Date(Date.UTC(eY, eM, 0, 23, 59, 59)).toISOString();
      bookedMonths = sortedSelectedMonths.map((idx) => upcomingMonths[idx]?.monthKey).filter(Boolean);
    } else if (!isMonthly && allDays.length > 0) {
      const firstS = allDays[sortedSelected[0]];
      const lastS = allDays[sortedSelected[sortedSelected.length - 1]];
      if (!firstS || !lastS) return;
      checkInISO = `${firstS.fullISO}T00:00:00.000Z`;
      const [eY, eM, eD] = lastS.fullISO.split('-').map(Number);
      checkOutISO = new Date(Date.UTC(eY, eM - 1, eD + 1, 0, 0, 0)).toISOString();
      bookedDates = sortedSelected.map((idx) => allDays[idx]?.fullISO).filter(Boolean);
    }

    if (!checkInISO || !checkOutISO) return;

    let cancelled = false;
    bookingsAPI
      .getQuote({
        stayId: stay._id,
        roomNumber: selectedRoom.roomNumber,
        checkIn: checkInISO,
        checkOut: checkOutISO,
        bookedDates,
        bookedMonths,
        personCount,
        foodPlan: effectiveFoodPlanForCalc,
      })
      .then((res) => {
        if (!cancelled && res?.success && res?.quote) {
          setServerQuote(res.quote);
        }
      })
      .catch(() => {
        if (!cancelled) setServerQuote(null);
      });

    return () => {
      cancelled = true;
    };
  }, [
    isHost,
    isPendingBooking,
    stay?._id,
    selectedRoom?.roomNumber,
    isMonthly,
    sortedSelected,
    sortedSelectedMonths,
    upcomingMonths,
    allDays,
    personCount,
    effectiveFoodPlanForCalc,
  ]);

  useEffect(() => {
    if (!isHost && isOpen && !isPendingBooking && !guestAadharPhoto && user?.aadharPhoto) {
      setGuestAadharPhoto(user.aadharPhoto);
    }
  }, [isHost, isOpen, isPendingBooking, user?.aadharPhoto]);

  const isNameFieldReadOnly = isHost
    ? isUserRequestSelection
    : isPendingBooking || Boolean(user?.name && /^[a-zA-Z\s.'()-]{2,80}$/.test(String(user.name).trim()));
  const isPhoneFieldReadOnly = isHost
    ? isUserRequestSelection
    : isPendingBooking || Boolean(user?.phone && /^[6-9]\d{9}$/.test(String(user.phone).replace(/\D/g, '').slice(-10)));
  const isAadharReadOnly = isHost ? isUserRequestSelection : isPendingBooking;
  const isPersonLocked = isHost ? isUserRequestSelection : isPendingBooking;

  const aadhar = useAadharUpload({
    photo: guestAadharPhoto,
    setPhoto: setGuestAadharPhoto,
    isUserLoggedIn,
    isReadOnly: isAadharReadOnly,
  });

  const displayGuestName = isPendingBooking
    ? pendingBooking?.fullName || pendingBooking?.guestName || guestName
    : guestName;
  const displayGuestPhone = isPendingBooking
    ? pendingBooking?.phone || pendingBooking?.guestPhone || guestPhone
    : guestPhone;
  const effectiveAadharPhoto = isPendingBooking
    ? pendingBooking?.aadharPhoto || pendingBooking?.guestAadharPhoto || guestAadharPhoto
    : guestAadharPhoto;
  const displayGuestAadharPhoto = isPendingBooking
    ? effectiveAadharPhoto
    : effectiveAadharPhoto
    ? aadhar.localPreview || effectiveAadharPhoto
    : '';
  const displayPersonCount = isPendingBooking ? Number(pendingBooking?.personCount) || personCount : personCount;

  const isBusySubmitting = submitting || aadhar.awaitingUpload;
  const isFieldsetDisabled = isHost && (!isPropertyApproved || !isRoomSavedToDb);
  const selectedCount = isHost ? sortedSelected.length : isMonthly ? sortedSelectedMonths.length : sortedSelected.length;

  const rawRoomDisplay =
    roomDisplayProp ||
    (typeof formatRoomNo === 'function' && selectedRoom
      ? formatRoomNo(selectedRoom.roomNumber)
      : selectedRoom
      ? `Room-${selectedRoom.roomNumber}`
      : 'Room');
  const cleanRoomTitle = rawRoomDisplay
    ? String(rawRoomDisplay).startsWith('Room')
      ? rawRoomDisplay
      : `Room ${rawRoomDisplay}`
    : 'Room';
  const resolvedRoomType =
    roomTypeDisplayProp ||
    selectedRoom?.type ||
    (isHost ? (isUserRequestSelection ? 'Online' : 'Offline Entry') : 'Online Request');

  const headerTitle = isHost
    ? isExpiredRequest
      ? 'Request Expired'
      : isUserRequestSelection
      ? 'Review Request'
      : 'Guest Details'
    : isPendingBooking
    ? 'Booking Request'
    : 'Guest Details';

  const handleFormSubmit = async (e) => {
    e?.preventDefault?.();
    if (isBusySubmitting) return;

    if (!isHost && !isUserLoggedIn) {
      onClose();
      window.dispatchEvent(
        new CustomEvent('auth:open_login', {
          detail: {
            role: 'user',
            prompt: 'Please sign in or register to request your booking slot.',
          },
        })
      );
      return;
    }

    const resolvedAadharPhoto = await aadhar.resolvePendingUpload(guestAadharPhoto);
    if (typeof submitHandler === 'function') {
      await submitHandler(e, resolvedAadharPhoto);
    }
  };

  const handleClearEditableFields = () => {
    if (typeof onClearForm === 'function') {
      aadhar.removePhoto();
      onClearForm();
      return;
    }
    if (!isNameFieldReadOnly) setGuestName('');
    if (!isPhoneFieldReadOnly) setGuestPhone('');
    if (!isAadharReadOnly) aadhar.removePhoto();
    if (!isPersonLocked) setPersonCount?.(1);
  };

  const activeGstQuote = useMemo(() => {
    if (isPendingBooking && pendingBooking?.pricingSnapshot) {
      const snap = pendingBooking.pricingSnapshot;
      return {
        isMonthly: String(snap.rateUnit || '').includes('month'),
        isTaxable: Boolean(snap.isTaxable || Number(snap.taxes) > 0),
        supplyType: snap.supplyType || 'INTRA_STATE',
        roomsCount: snap.roomsCount || 1,
        nightsCount: snap.nightsCount || snap.unitCount || 1,
        roomRentPerNight: snap.basePrice || computedReservationDetails?.unitPrice || 0,
        roomSubtotal: snap.baseAmount || snap.totalAmount || 0,
        foodAmount: snap.foodAmount || 0,
        gstRate: snap.gstRate || 0,
        cgstRate: snap.cgstRate || 0,
        cgstAmount: snap.cgstAmount || 0,
        sgstRate: snap.sgstRate || 0,
        sgstAmount: snap.sgstAmount || 0,
        igstRate: snap.igstRate || 0,
        igstAmount: snap.igstAmount || 0,
        totalGst: snap.taxes || 0,
        finalAmountPayable: snap.totalAmount || pendingBooking.totalAmount || 0,
        quoteHash: snap.quoteHash || '',
      };
    }
    return serverQuote || computedReservationDetails?.gstQuote || null;
  }, [isPendingBooking, pendingBooking, serverQuote, computedReservationDetails]);

  const canEditPaidAmount = isHost && !isUserRequestSelection && typeof setPaidAmount === 'function';
  const amountCardTitle = isHost
    ? isUserRequestSelection
      ? 'Total Payable'
      : 'Total Amount'
    : 'Total Amount';
  const rawDisplayAmount = isHost
    ? paidAmount !== '' && paidAmount !== undefined && paidAmount !== null
      ? Number(String(paidAmount).replace(/\D/g, '')) || 0
      : computedReservationDetails?.totalPrice || 0
    : activeGstQuote?.finalAmountPayable ?? computedReservationDetails?.totalPrice ?? 0;

  const primaryBtnDisabled = isHost
    ? !isPropertyApproved || !isRoomSavedToDb || isBusySubmitting || selectedCount === 0 || isExpiredRequest
    : isBusySubmitting || selectedCount === 0;
  const primaryBtnText = isHost
    ? !isPropertyApproved
      ? 'Slots Locked'
      : !isRoomSavedToDb
      ? 'Save Room to Book'
      : isBusySubmitting
      ? isUserRequestSelection
        ? 'Approving...'
        : 'Booking...'
      : isExpiredRequest
      ? 'Request Expired'
      : isUserRequestSelection
      ? 'Approve'
      : 'Book'
    : isBusySubmitting
    ? 'Processing...'
    : 'Request Slot';

  const HeadingTag = isModal ? 'h1' : 'h2';

  const showAccountAadharCloudHint =
    !isHost && !isPendingBooking && !String(user?.aadharPhoto || '').trim();

  const aadharCloudHint = showAccountAadharCloudHint ? (
    <CloudTipBubble>
      <p className="text-[12px] sm:text-[12.5px] leading-snug text-slate-700 font-medium">
        <span className="inline-flex items-center gap-1 font-semibold text-sky-700 mr-1">
          <Cloud className="w-3.5 h-3.5 fill-sky-100 text-sky-600 shrink-0" aria-hidden="true" />
          Tip:
        </span>
        Add your Aadhar photo to{' '}
        <span className="font-semibold text-[#1f1b16]">Profile &gt; Account</span>{' '}
        so you don&apos;t need to add Aadhar photo again for future bookings.
      </p>
    </CloudTipBubble>
  ) : null;

  const cardContent = (
    <section
      className={`w-full flex flex-col overflow-hidden select-none relative rounded-[28px] bg-white text-[#1f1b16] ${
        isModal
          ? `border border-slate-200/90 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.18)] ${
              showAccountAadharCloudHint ? 'max-h-[78dvh]' : 'max-h-[90dvh]'
            }`
          : 'border border-slate-200/80 shadow-xl'
      }`}
    >
      <div className="flex items-center justify-center px-4 py-3 sm:py-3.5 border-b border-slate-100 shrink-0 relative z-10 bg-white">
        <HeadingTag id={headingId} className="text-[20px] sm:text-[21px] font-bold text-[#1f1b16] tracking-tight leading-none">
          {headerTitle}
        </HeadingTag>
      </div>

      <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-2.5 flex flex-col gap-2.5 relative z-10 bg-white overflow-y-auto flex-1 min-h-0">
        <div className="flex items-center justify-center w-full text-[13px] sm:text-[13.5px] leading-tight font-semibold text-slate-500 text-center">
          <span className="font-medium text-[13px] sm:text-[13.5px] text-slate-600 truncate">
            {cleanRoomTitle} • {resolvedRoomType}
          </span>
        </div>

        <GuestStatusBanners
          isHost={isHost}
          isUserRequestSelection={isUserRequestSelection}
          isExpiredRequest={isExpiredRequest}
          requestedUserBooking={requestedUserBooking}
          cleanRoomTitle={cleanRoomTitle}
          resolvedRoomType={resolvedRoomType}
          onClearRequestedBooking={onClearRequestedBooking}
          isRoomSavedToDb={isRoomSavedToDb}
          isPendingBooking={isPendingBooking}
          reservationDetails={computedReservationDetails}
          selectedCount={selectedCount}
          isMonthly={isMonthly}
        />

        <form noValidate aria-labelledby={headingId} onSubmit={handleFormSubmit} className="space-y-2.5 sm:space-y-3">
          <fieldset disabled={isFieldsetDisabled} className="space-y-2.5 sm:space-y-3 disabled:opacity-50 border-0 p-0 m-0 min-w-0">
            <legend className="sr-only">{headerTitle}</legend>
            <GuestAadharField
              inputId={aadharInputId}
              inputRef={aadhar.inputRef}
              photoUrl={displayGuestAadharPhoto}
              isHost={isHost}
              isReadOnly={isAadharReadOnly}
              isPendingBooking={isPendingBooking}
              isUserRequestSelection={isUserRequestSelection}
              compressing={aadhar.compressing}
              uploadStatus={aadhar.uploadStatus}
              isUploadedUrl={aadhar.isUploadedUrl}
              autoFocusTrigger={isModal}
              onFileChange={aadhar.handleFileChange}
              onRemove={aadhar.removePhoto}
              onPreview={setPreviewPhotoUrl}
            />

            <div
              className={`relative flex items-center min-h-[44px] sm:min-h-[46px] px-3.5 rounded-2xl transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
                isNameFieldReadOnly
                  ? 'bg-slate-100 border border-slate-200 cursor-not-allowed select-none'
                  : 'bg-slate-100/90 hover:bg-slate-100 focus-within:bg-white border border-slate-200/90 focus-within:border-slate-800 focus-within:ring-2 focus-within:ring-slate-900/5'
              }`}
            >
              <label htmlFor={nameInputId} className="sr-only">
                Guest full name
              </label>
              <input
                id={nameInputId}
                name="guestName"
                type="text"
                required={isHost}
                autoComplete="name"
                enterKeyHint="next"
                readOnly={isNameFieldReadOnly}
                value={displayGuestName}
                onChange={(e) => {
                  if (isNameFieldReadOnly) return;
                  const sanitized = isHost
                    ? e.target.value.replace(/[^a-zA-Z\s]/g, '')
                    : e.target.value.replace(/[^a-zA-Z\s.'()-]/g, '');
                  setGuestName(sanitized);
                }}
                placeholder="Guest full name"
                className={`w-full py-2 bg-transparent text-[13.5px] sm:text-[14px] font-medium placeholder:font-normal placeholder:text-[13.5px] sm:placeholder:text-[14px] focus:outline-none text-[#1f1b16] placeholder:text-slate-400 ${
                  isNameFieldReadOnly ? 'cursor-not-allowed text-slate-600' : ''
                }`}
              />
              {isHost && isUserRequestSelection && (
                <span className="text-[10.5px] font-medium px-2.5 py-0.5 rounded-full bg-purple-500/15 text-purple-700 border border-purple-400/30 shrink-0">
                  Read-Only
                </span>
              )}
            </div>

            <div
              className={`relative flex items-center min-h-[44px] sm:min-h-[46px] px-3.5 rounded-2xl transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
                isPhoneFieldReadOnly
                  ? 'bg-slate-100 border border-slate-200 cursor-not-allowed select-none'
                  : 'bg-slate-100/90 hover:bg-slate-100 focus-within:bg-white border border-slate-200/90 focus-within:border-slate-800 focus-within:ring-2 focus-within:ring-slate-900/5'
              }`}
            >
              <span className="text-[13.5px] sm:text-[14px] font-semibold pr-2.5 mr-2.5 border-r select-none shrink-0 text-slate-700 border-slate-300">
                +91
              </span>
              <label htmlFor={phoneInputId} className="sr-only">
                10-digit mobile number
              </label>
              <input
                id={phoneInputId}
                name="guestPhone"
                type="tel"
                inputMode="numeric"
                pattern="[0-9]*"
                required={isHost}
                autoComplete="tel-national"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="done"
                maxLength={10}
                readOnly={isPhoneFieldReadOnly}
                value={displayGuestPhone}
                onChange={(e) => {
                  if (isPhoneFieldReadOnly) return;
                  setGuestPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                }}
                placeholder="10-digit mobile number"
                className={`w-full py-2 bg-transparent text-[13.5px] sm:text-[14px] font-medium placeholder:font-normal placeholder:text-[13.5px] sm:placeholder:text-[14px] focus:outline-none text-[#1f1b16] placeholder:text-slate-400 ${
                  isPhoneFieldReadOnly ? 'cursor-not-allowed text-slate-600' : ''
                }`}
              />
            </div>

            <div className="flex items-center justify-between gap-2.5 w-full">
              <div
                className={`w-fit shrink-0 flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-2xl transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
                  isPersonLocked
                    ? 'bg-slate-100 border border-slate-200 cursor-not-allowed select-none'
                    : 'bg-slate-100/90 border border-slate-200/90'
                }`}
              >
                <span className="text-[13.5px] sm:text-[14px] font-semibold whitespace-nowrap select-none text-[#1f1b16]">
                  {displayPersonCount} {displayPersonCount === 1 ? 'Person' : 'Persons'}
                </span>
                <span className="text-[12.5px] font-medium shrink-0 select-none text-slate-400">
                  (Max {maxAllowedPersons})
                </span>
              </div>

              <div className="shrink-0 grid grid-cols-3 w-[132px] sm:w-[140px] min-h-[44px] rounded-full border overflow-hidden shadow-2xs select-none transition-all divide-x border-slate-300/90 divide-slate-300/90 bg-slate-100/90">
                <button
                  type="button"
                  onClick={() => setPersonCount?.((prev) => Math.max(1, prev - 1))}
                  disabled={isPersonLocked || personCount <= 1}
                  className="min-h-[44px] flex items-center justify-center cursor-pointer select-none transition-colors active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed bg-slate-200 hover:bg-slate-300/80 active:bg-slate-300 text-slate-700 hover:text-black"
                  title="Decrease person count"
                  aria-label="Decrease person count"
                >
                  <Minus className="w-4 h-4 stroke-[2.6]" aria-hidden="true" />
                </button>
                <div className="min-h-[44px] flex items-center justify-center text-[14px] sm:text-[15px] font-bold font-mono select-none leading-none bg-slate-100 text-slate-800">
                  {displayPersonCount}
                </div>
                <button
                  type="button"
                  onClick={() => setPersonCount?.((prev) => Math.min(maxAllowedPersons, prev + 1))}
                  disabled={isPersonLocked || personCount >= maxAllowedPersons}
                  className="min-h-[44px] flex items-center justify-center cursor-pointer select-none transition-colors active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed bg-slate-200 hover:bg-slate-300/80 active:bg-slate-300 text-slate-700 hover:text-black"
                  title="Increase person count"
                  aria-label="Increase person count"
                >
                  <Plus className="w-4 h-4 stroke-[2.6]" aria-hidden="true" />
                </button>
              </div>
            </div>

            {!isHost &&
              !isPendingBooking &&
              Boolean(stay?.foodIncluded) &&
              Array.isArray(stay?.foodPlans) &&
              stay.foodPlans.length > 0 &&
              typeof setSelectedFoodPlan === 'function' && (() => {
                const activeFoodPlan = selectedFoodPlan?.times ? selectedFoodPlan : stay.foodPlans[0];
                return (
                <div className="rounded-2xl bg-slate-100/90 border border-slate-200/90 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-[#1f1b16]">
                      <Utensils className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                      Food Plan
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-700">
                      {activeFoodPlan.times} • ₹{Number(activeFoodPlan.price || 0).toLocaleString('en-IN')}
                      {isMonthly ? '/mo' : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {stay.foodPlans.map((plan, idx) => {
                      const isPlanSelected = activeFoodPlan?.times === plan.times;
                      return (
                        <button
                          key={`${plan.times}-${idx}`}
                          type="button"
                          onClick={() => setSelectedFoodPlan(plan)}
                          className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-xl text-[12.5px] font-semibold transition-all cursor-pointer active:scale-95 border ${
                            isPlanSelected
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/50'
                          }`}
                        >
                          <span>{plan.times}</span>
                          <span className={isPlanSelected ? 'text-emerald-100' : 'text-slate-500'}>
                            ₹{Number(plan.price || 0).toLocaleString('en-IN')}
                            {isMonthly ? '/mo' : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                );
              })()}

            <GuestPayableCard
              inputId={paidInputId}
              title={amountCardTitle}
              breakdown={computedReservationDetails?.priceBreakdown}
              isMonthly={isMonthly}
              isEditable={canEditPaidAmount}
              paidAmount={paidAmount}
              onPaidAmountChange={setPaidAmount}
              displayAmount={rawDisplayAmount}
              onOpenPriceBreakdown={
                !isHost && activeGstQuote && (selectedCount > 0 || isPendingBooking)
                  ? () => setIsPriceBreakdownOpen(true)
                  : null
              }
            />
          </fieldset>

          <div className="pt-3 sm:pt-3.5 border-t border-slate-100 flex items-center justify-between gap-3">
            {isPendingBooking && onCancelPendingBooking ? (
              <>
                {isModal ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-4 text-[14px] font-semibold active:scale-95 transition-all cursor-pointer bg-transparent border-0 shadow-none text-rose-600 hover:text-rose-700 underline underline-offset-4"
                  >
                    Close
                  </button>
                ) : (
                  <div />
                )}
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={onCancelPendingBooking}
                  className="min-h-[44px] px-6 rounded-full font-semibold text-[14px] border border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100 transition-all cursor-pointer disabled:opacity-50"
                >
                  {cancelling ? 'Cancelling...' : 'Cancel Request'}
                </button>
              </>
            ) : (
              <>
                {isHost && isUserRequestSelection && onClearRequestedBooking ? (
                  <button
                    type="button"
                    onClick={() => onClearRequestedBooking(requestedUserBooking)}
                    className="min-h-[44px] px-6 rounded-full text-[14px] font-semibold border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 active:scale-95 transition-all cursor-pointer shadow-2xs"
                  >
                    Dismiss
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={isModal ? onClose : handleClearEditableFields}
                    className="min-h-[44px] px-4 text-[14px] font-semibold active:scale-95 transition-all cursor-pointer bg-transparent border-0 shadow-none text-rose-600 hover:text-rose-700 underline underline-offset-4"
                  >
                    {isModal ? 'Close' : 'Clear'}
                  </button>
                )}

                <button
                  type="submit"
                  disabled={primaryBtnDisabled}
                  className={`w-auto shrink-0 min-h-[44px] px-7 rounded-full font-semibold text-[14px] shadow-md active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    !primaryBtnDisabled || isBusySubmitting
                      ? 'bg-[#111318] hover:bg-black text-white shadow-slate-900/25'
                      : 'bg-slate-200 text-slate-400 border border-slate-300/40 cursor-not-allowed'
                  }`}
                >
                  {isBusySubmitting && (
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth={4} />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                  )}
                  <span>{primaryBtnText}</span>
                </button>
              </>
            )}
          </div>
        </form>
      </div>

      <AadharPhotoLightbox
        previewUrl={previewPhotoUrl}
        errorMessage=""
        onClose={() => setPreviewPhotoUrl('')}
        useTopLayer={isModal}
      />

      <PriceBreakdownModal
        isOpen={isPriceBreakdownOpen}
        onClose={() => setIsPriceBreakdownOpen(false)}
        quote={activeGstQuote}
      />
    </section>
  );

  if (isModal) {
    if (!isOpen) return null;
    return (
      <InstantDialog
        label={headerTitle}
        onDismiss={onClose}
        busy={Boolean(previewPhotoUrl)}
        className="w-[calc(100%_-_1.5rem)] max-w-[390px] sm:max-w-[405px]"
      >
        <div className="w-full flex flex-col items-center">
          {aadharCloudHint}
          {cardContent}
        </div>
      </InstantDialog>
    );
  }

  return (
    <div className="w-full flex flex-col justify-center my-auto min-h-0">
      {aadharCloudHint}
      {cardContent}
    </div>
  );
}

export default GuestDetailsCard;
