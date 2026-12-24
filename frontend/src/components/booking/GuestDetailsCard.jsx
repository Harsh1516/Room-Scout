import { useEffect, useId, useMemo, useState } from 'react';
import { Cloud, Minus, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isPerPersonPricing } from '../../utils/priceUtils';
import { computeReservationDetails } from '../../utils/reservationPricing';
import { useAadharUpload } from '../../hooks/useAadharUpload';
import { useModalDialog } from '../../hooks/useModalDialog';
import { AadharPhotoLightbox } from '../common/AadharPhotoModal';
import { GuestStatusBanners } from './GuestStatusBanners';
import { GuestAadharField } from './GuestAadharField';
import { GuestPayableCard } from './GuestPayableCard';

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

  const { dialogRef, requestClose } = useModalDialog({
    enabled: isModal,
    isOpen,
    onClose,
    pauseOutsideDismiss: Boolean(previewPhotoUrl),
  });

  const allDays = upcomingDays.length > 0 ? upcomingDays : upcomingWeek;
  const sortedSelected = useMemo(
    () => [...selectedSlotIndices].sort((a, b) => a - b),
    [selectedSlotIndices]
  );
  const sortedSelectedMonths = useMemo(
    () => [...selectedMonthIndices].sort((a, b) => a - b),
    [selectedMonthIndices]
  );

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
  ]);

  const isPendingBooking = !isHost && Boolean(computedReservationDetails?.isPending);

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
      requestClose();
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

  const canEditPaidAmount = isHost && !isUserRequestSelection && typeof setPaidAmount === 'function';
  const amountCardTitle = isHost
    ? isUserRequestSelection
      ? 'Total Payable'
      : 'Total Paid'
    : isPendingBooking
    ? 'Total Amount'
    : 'Total Payable';
  const rawDisplayAmount = isHost
    ? paidAmount !== '' && paidAmount !== undefined && paidAmount !== null
      ? Number(String(paidAmount).replace(/\D/g, '')) || 0
      : computedReservationDetails?.totalPrice || 0
    : computedReservationDetails?.totalPrice || 0;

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
    <div className="w-full flex flex-col items-center mb-2.5 px-1 select-none">
      <div className="relative w-full rounded-[24px] bg-white/95 backdrop-blur-md border border-sky-200/90 px-4 py-2.5 shadow-[0_12px_28px_-8px_rgba(14,116,144,0.22)] text-center">
        <span
          aria-hidden="true"
          className="absolute -top-2 left-8 w-6 h-4 rounded-full bg-white/95 border-t border-l border-r border-sky-200/90"
        />
        <span
          aria-hidden="true"
          className="absolute -top-2.5 left-12 w-8 h-5 rounded-full bg-white/95 border-t border-l border-r border-sky-200/90"
        />
        <p className="relative z-10 text-[12.5px] sm:text-[13px] leading-snug text-slate-700 font-medium">
          <span className="inline-flex items-center gap-1 font-semibold text-sky-700 mr-1">
            <Cloud className="w-3.5 h-3.5 fill-sky-100 text-sky-600 shrink-0" aria-hidden="true" />
            Tip:
          </span>
          Add your Aadhar photo to{' '}
          <span className="font-semibold text-[#1f1b16]">Menu &gt; Profile &gt; Account</span>{' '}
          so you don&apos;t need to add Aadhar photo again for future bookings.
        </p>
        <span
          aria-hidden="true"
          className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rotate-45 bg-white border-r border-b border-sky-200/90"
        />
      </div>
    </div>
  ) : null;

  const cardContent = (
    <section
      className={`w-full flex flex-col overflow-hidden transition-all select-none relative rounded-[28px] bg-white text-[#1f1b16] ${
        isModal
          ? `border border-slate-200/90 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.18)] ${
              showAccountAadharCloudHint ? 'max-h-[78dvh]' : 'max-h-[90dvh]'
            }`
          : 'border border-slate-200/80 shadow-xl'
      }`}
    >
      <div className="flex items-center justify-center px-4 py-3.5 sm:py-4 border-b border-slate-100 shrink-0 relative z-10 bg-white">
        <HeadingTag id={headingId} className="text-[24px] font-bold text-[#1f1b16] tracking-tight leading-none">
          {headerTitle}
        </HeadingTag>
      </div>

      <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-2.5 flex flex-col gap-2.5 relative z-10 bg-white overflow-y-auto flex-1 min-h-0">
        <div className="flex items-center justify-center w-full text-[15px] leading-tight font-semibold text-slate-500 text-center">
          <span className="font-medium text-[15px] text-slate-600 truncate">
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
              className={`relative flex items-center min-h-[48px] sm:min-h-[50px] px-4 rounded-2xl transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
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
                className={`w-full py-2.5 bg-transparent text-[15px] font-medium placeholder:font-normal placeholder:text-[15px] focus:outline-none text-[#1f1b16] placeholder:text-slate-400 ${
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
              className={`relative flex items-center min-h-[48px] sm:min-h-[50px] px-4 rounded-2xl transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
                isPhoneFieldReadOnly
                  ? 'bg-slate-100 border border-slate-200 cursor-not-allowed select-none'
                  : 'bg-slate-100/90 hover:bg-slate-100 focus-within:bg-white border border-slate-200/90 focus-within:border-slate-800 focus-within:ring-2 focus-within:ring-slate-900/5'
              }`}
            >
              <span className="text-[15px] font-semibold pr-3 mr-3 border-r select-none shrink-0 text-slate-700 border-slate-300">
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
                className={`w-full py-2.5 bg-transparent text-[15px] font-medium placeholder:font-normal placeholder:text-[15px] focus:outline-none text-[#1f1b16] placeholder:text-slate-400 ${
                  isPhoneFieldReadOnly ? 'cursor-not-allowed text-slate-600' : ''
                }`}
              />
            </div>

            <div className="flex items-center justify-between gap-2.5 w-full">
              <div
                className={`w-fit shrink-0 flex items-center gap-2 min-h-[48px] px-4 rounded-2xl transition-all shadow-[0_1px_2px_rgba(0,0,0,0.02)] ${
                  isPersonLocked
                    ? 'bg-slate-100 border border-slate-200 cursor-not-allowed select-none'
                    : 'bg-slate-100/90 border border-slate-200/90'
                }`}
              >
                <span className="text-[15px] font-semibold whitespace-nowrap select-none text-[#1f1b16]">
                  {displayPersonCount} {displayPersonCount === 1 ? 'Person' : 'Persons'}
                </span>
                <span className="text-[15px] font-medium shrink-0 select-none text-slate-400">
                  (Max {maxAllowedPersons})
                </span>
              </div>

              <div className="shrink-0 grid grid-cols-3 w-[140px] sm:w-[148px] min-h-[48px] rounded-full border overflow-hidden shadow-2xs select-none transition-all divide-x border-slate-300/90 divide-slate-300/90 bg-slate-100/90">
                <button
                  type="button"
                  onClick={() => setPersonCount?.((prev) => Math.max(1, prev - 1))}
                  disabled={isPersonLocked || personCount <= 1}
                  className="min-h-[48px] flex items-center justify-center cursor-pointer select-none transition-colors active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed bg-slate-200 hover:bg-slate-300/80 active:bg-slate-300 text-slate-700 hover:text-black"
                  title="Decrease person count"
                  aria-label="Decrease person count"
                >
                  <Minus className="w-[18px] h-[18px] stroke-[2.6]" aria-hidden="true" />
                </button>
                <div className="min-h-[48px] flex items-center justify-center text-[15px] sm:text-base font-bold font-mono select-none leading-none bg-slate-100 text-slate-800">
                  {displayPersonCount}
                </div>
                <button
                  type="button"
                  onClick={() => setPersonCount?.((prev) => Math.min(maxAllowedPersons, prev + 1))}
                  disabled={isPersonLocked || personCount >= maxAllowedPersons}
                  className="min-h-[48px] flex items-center justify-center cursor-pointer select-none transition-colors active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed bg-slate-200 hover:bg-slate-300/80 active:bg-slate-300 text-slate-700 hover:text-black"
                  title="Increase person count"
                  aria-label="Increase person count"
                >
                  <Plus className="w-[18px] h-[18px] stroke-[2.6]" aria-hidden="true" />
                </button>
              </div>
            </div>

            <GuestPayableCard
              inputId={paidInputId}
              title={amountCardTitle}
              breakdown={computedReservationDetails?.priceBreakdown}
              isMonthly={isMonthly}
              isEditable={canEditPaidAmount}
              paidAmount={paidAmount}
              onPaidAmountChange={setPaidAmount}
              displayAmount={rawDisplayAmount}
            />
          </fieldset>

          <div className="pt-3.5 sm:pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
            {isPendingBooking && onCancelPendingBooking ? (
              <>
                {isModal ? (
                  <button
                    type="button"
                    onClick={requestClose}
                    className="min-h-[48px] px-7 rounded-full text-[15px] font-semibold active:scale-95 transition-all cursor-pointer border bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200/90 shadow-2xs"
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
                  className="min-h-[48px] px-7 rounded-full font-semibold text-[15px] border border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100 transition-all cursor-pointer disabled:opacity-50"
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
                    className="min-h-[48px] px-7 rounded-full text-[15px] font-semibold border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 active:scale-95 transition-all cursor-pointer shadow-2xs"
                  >
                    Dismiss
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={isModal ? requestClose : handleClearEditableFields}
                    className="min-h-[48px] px-7 rounded-full text-[15px] font-semibold active:scale-95 transition-all cursor-pointer border bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200/90 shadow-2xs"
                  >
                    {isModal ? 'Close' : 'Clear'}
                  </button>
                )}

                <button
                  type="submit"
                  disabled={primaryBtnDisabled}
                  className={`w-auto shrink-0 min-h-[48px] px-8 rounded-full font-semibold text-[15px] shadow-md active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    !primaryBtnDisabled || isBusySubmitting
                      ? 'bg-[#0f766e] hover:bg-emerald-500 text-white shadow-emerald-700/25'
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
    </section>
  );

  if (isModal) {
    return (
      <dialog
        ref={dialogRef}
        closedby="any"
        aria-labelledby={headingId}
        className="guest-details-dialog m-auto w-[calc(100%-1.5rem)] max-w-[390px] sm:max-w-[405px] max-h-[94dvh] p-0 bg-transparent border-0 rounded-[28px] overflow-visible shadow-none"
      >
        {isOpen && (
          <div className="w-full flex flex-col items-center">
            {aadharCloudHint}
            {cardContent}
          </div>
        )}
      </dialog>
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
