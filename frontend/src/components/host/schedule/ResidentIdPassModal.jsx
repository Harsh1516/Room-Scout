import { InstantDialog } from '../../common/InstantDialog';
import { ExternalLink, Image as ImageIcon } from 'lucide-react';
import { computeDuration, formatBookedMonths, formatEntryPassCode, formatUtrNumber } from '../../../utils/bookingDetailsHelpers';
import { getBookingPaymentLedger } from '../../../utils/bookingExtension';
import { getCollectedPaidAmount, getRemainingBalance } from '../../../utils/guestFilters';
import { AadharPhotoLightbox } from '../../common/AadharPhotoModal';
import {
  isOnlineRecord,
  resolveBookingLookupId,
  resolveDirectAadharPhoto,
  useAadharPhotoViewer,
} from '../../../utils/aadharPhotoUtils';

export function ResidentIdPassModal({
 selectedOccupantForModal,
 handleCloseOccupantModal,
 isModalEditing,
 handleSaveModalEdit,
 modalName,
 handleModalNameChange,
 modalPhone,
 handleModalPhoneChange,
 modalPaidAmount,
 setModalPaidAmount,
 modalEmail,
 setModalEmail,
 isMonthly,
 modalGender,
 setModalGender,
 handleCancelEditFromModal,
 isSavingModalOccupant,
 roomDisplay,
 roomTypeDisplay,
 modalStayInfo,
 confirmModalDelete,
 setConfirmModalDelete,
 isUpdatingSlot,
 handleRemoveOccupant,
 handleStartEditFromModal,
 hostProperty = null,
 selectedRoomCard = null,
}) {
 const {
 previewUrl,
 errorMessage,
 loadingId,
 openForRecord,
 close: closeAadharLightbox,
 } = useAadharPhotoViewer();

 if (!selectedOccupantForModal) return null;

 const occForLookup = selectedOccupantForModal || {};
 const bookingLookupId = resolveBookingLookupId(occForLookup);
 const directAadharPhoto = resolveDirectAadharPhoto(occForLookup);
 const isOnline = isOnlineRecord(occForLookup);
 const isLoadingAadharPhoto = Boolean(loadingId && String(loadingId) === String(bookingLookupId));

 const rawStatus = String(selectedOccupantForModal.status || '').toUpperCase();
 const rawPaymentStatus = String(selectedOccupantForModal.paymentStatus || '').toUpperCase();

 const isCheckedOut = rawStatus === 'CHECKED_OUT' || rawStatus === 'COMPLETED';
 const isCheckedIn = !isCheckedOut && (rawStatus === 'CHECKED_IN' || (!isOnline && rawStatus === 'CONFIRMED'));

 const isPendingApproval =
 (rawStatus.includes('PENDING') ||
 rawStatus.includes('APPROVAL') ||
 rawStatus === 'REQUESTED' ||
 rawStatus === 'DRAFT') &&
 !isCheckedIn &&
 !isCheckedOut &&
 rawStatus !== 'AWAITING_PAYMENT' &&
 rawStatus !== 'PAYMENT_PENDING';

 const isAwaitingPayment =
 rawStatus === 'AWAITING_PAYMENT' ||
 rawStatus === 'PAYMENT_PENDING' ||
 rawStatus === 'APPROVED - PAYMENT PENDING';

 const isUpiVerificationPending =
 selectedOccupantForModal.upiPayment?.verificationStatus === 'PENDING_VERIFICATION' ||
 rawPaymentStatus === 'PENDING_VERIFICATION';

 const isRejected = rawStatus === 'REJECTED' || rawStatus === 'CANCELLED';

 const isPaid =
 rawPaymentStatus === 'PAID' ||
 rawPaymentStatus === 'VERIFIED' ||
 rawPaymentStatus === 'COMPLETED' ||
 selectedOccupantForModal.isPaid === true ||
 isCheckedIn ||
 (!isOnline && !isPendingApproval && !isAwaitingPayment && !isRejected);

 // Clean phone digits for instant Call action
 const occupantRawPhone =
 selectedOccupantForModal.phone ||
 selectedOccupantForModal.userPhone ||
 selectedOccupantForModal.guestPhone ||
 modalPhone ||
 '';
 const cleanPhoneDigits = String(occupantRawPhone).replace(/\D/g, '').slice(-10);

 const occupantRawEmail =
 selectedOccupantForModal.email ||
 selectedOccupantForModal.userEmail ||
 selectedOccupantForModal.guestEmail ||
 modalEmail ||
 '';
 const cleanEmail =
 occupantRawEmail && !String(occupantRawEmail).toLowerCase().includes('@stayhub.local')
 ? String(occupantRawEmail).trim()
 : '';

 // Status badge styling
 let statusBadgeLabel = selectedOccupantForModal.status || 'CONFIRMED';
 let statusBadgeStyle =
 'bg-emerald-50 text-emerald-700 border-emerald-200/80';

 if (isPendingApproval) {
 statusBadgeLabel = 'PENDING APPROVAL';
 statusBadgeStyle =
 'bg-amber-50 text-amber-700 border-amber-200/80';
 } else if (isUpiVerificationPending) {
 statusBadgeLabel = 'UPI VERIFY PENDING';
 statusBadgeStyle =
 'bg-violet-50 text-violet-700 border-violet-200/80';
 } else if (isAwaitingPayment) {
 statusBadgeLabel = 'AWAITING PAYMENT';
 statusBadgeStyle =
 'bg-amber-50 text-amber-700 border-amber-200/80';
 } else if (isCheckedIn) {
 statusBadgeLabel = 'CHECKED IN';
 statusBadgeStyle =
 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
 } else if (isCheckedOut) {
 statusBadgeLabel = 'CHECKED OUT';
 statusBadgeStyle =
 'bg-slate-100 text-slate-700 border-slate-200/80';
 } else if (isRejected) {
 statusBadgeLabel = 'REJECTED';
 statusBadgeStyle =
 'bg-rose-50 text-rose-700 border-rose-200/80';
 }

 // Amount field label & badge
 const occCollectedPaid = getCollectedPaidAmount(selectedOccupantForModal);
 const occRemainingBal = getRemainingBalance(selectedOccupantForModal);
 const occTotalTariff = Math.max(0, Number(selectedOccupantForModal.totalAmount || occCollectedPaid || 0));
 const isAdvanceBooking = occRemainingBal > 0;

 let amountFieldLabel = 'PAID AMOUNT';
 let amountTextColor = 'text-emerald-600';
 let amountStatusPill = (
 <span className="text-[11px] sm:text-[11.5px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
 PAID
 </span>
 );

 if (isPendingApproval) {
 amountFieldLabel = 'TOTAL PAYABLE (PENDING APPROVAL)';
 amountTextColor = 'text-amber-600';
 amountStatusPill = null;
 } else if (isAwaitingPayment) {
 amountFieldLabel = 'AMOUNT DUE (UNPAID)';
 amountTextColor = 'text-amber-600';
 amountStatusPill = (
 <span className="text-[11px] sm:text-[11.5px] font-medium px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80">
 AWAITING PAYMENT
 </span>
 );
 } else if (isUpiVerificationPending) {
 amountFieldLabel =
 selectedOccupantForModal.upiPayment?.paymentMode === 'ADVANCE_500' ||
 selectedOccupantForModal.paymentPlan === 'ADVANCE_500'
 ? 'ADVANCE UPI SUBMITTED'
 : 'UPI PAYMENT SUBMITTED';
 amountTextColor = 'text-violet-600';
 amountStatusPill = (
 <span className="text-[11px] sm:text-[11.5px] font-medium px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-800 border border-violet-200/80">
 VERIFY UPI
 </span>
 );
 } else if (isRejected) {
 amountFieldLabel = 'BOOKING TARIFF';
 amountTextColor = 'text-slate-400 line-through';
 amountStatusPill = (
 <span className="text-[11px] sm:text-[11.5px] font-medium px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200/80">
 REJECTED
 </span>
 );
 } else if (isAdvanceBooking) {
 amountFieldLabel = 'ADVANCE PAID';
 amountTextColor = 'text-emerald-600';
 amountStatusPill = (
 <span className="text-[11px] sm:text-[11.5px] font-medium px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200/80">
 DUE ₹{occRemainingBal.toLocaleString('en-IN')}
 </span>
 );
 }

 const isMonthlyOcc =
 Boolean(isMonthly) ||
 String(selectedOccupantForModal.rateUnit || '').toLowerCase().includes('month') ||
 (Array.isArray(selectedOccupantForModal.bookedMonths) && selectedOccupantForModal.bookedMonths.length > 0) ||
 Number(selectedOccupantForModal.durationMonths) > 0;

 const bookedRangeOnly = (() => {
 const occ = selectedOccupantForModal;
 if (isMonthlyOcc) {
 let monthKeys = Array.isArray(occ.bookedMonths) && occ.bookedMonths.length > 0
 ? [...occ.bookedMonths].sort()
 : [];

 if (monthKeys.length === 0) {
 const rawIn = occ.checkInISO || occ.checkIn;
 const rawOut = occ.checkOutISO || occ.checkOut;
 if (rawIn) {
 const inD = new Date(rawIn);
 const outD = rawOut ? new Date(rawOut) : inD;
 if (!isNaN(inD.getTime())) {
 const endD = !isNaN(outD.getTime()) ? outD : inD;
 let curr = new Date(Date.UTC(inD.getUTCFullYear(), inD.getUTCMonth(), 1));
 const last = new Date(Date.UTC(endD.getUTCFullYear(), endD.getUTCMonth(), 1));
 while (curr <= last && monthKeys.length < 24) {
 monthKeys.push(`${curr.getUTCFullYear()}-${String(curr.getUTCMonth() + 1).padStart(2, '0')}`);
 curr.setUTCMonth(curr.getUTCMonth() + 1);
 }
 }
 }
 }

 if (monthKeys.length > 0) {
 const fmtM = (k) => {
 const [y, m] = String(k).split('-');
 const d = new Date(Date.UTC(Number(y), Number(m) - 1, 1));
 return isNaN(d.getTime())
 ? k
 : d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
 };
 return monthKeys.length === 1
 ? fmtM(monthKeys[0])
 : `${fmtM(monthKeys[0])} – ${fmtM(monthKeys[monthKeys.length - 1])}`;
 }
 }

 if (Array.isArray(occ.bookedDates) && occ.bookedDates.length > 0) {
 const sortedDays = [...occ.bookedDates]
 .map((dStr) => new Date(dStr))
 .filter((d) => !isNaN(d.getTime()))
 .sort((a, b) => a.getTime() - b.getTime());
 if (sortedDays.length > 0) {
 const fmtD = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
 return sortedDays.length === 1
 ? fmtD(sortedDays[0])
 : `${fmtD(sortedDays[0])} – ${fmtD(sortedDays[sortedDays.length - 1])}`;
 }
 }

 const rawIn = occ.checkInISO || occ.checkIn;
 const rawOut = occ.checkOutISO || occ.checkOut;
 if (rawIn) {
 const inD = new Date(rawIn);
 if (!isNaN(inD.getTime())) {
 const fmtD = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
 if (rawOut) {
 const outD = new Date(rawOut);
 if (!isNaN(outD.getTime()) && outD.getTime() > inD.getTime()) {
 return `${fmtD(inD)} – ${fmtD(outD)}`;
 }
 }
 return fmtD(inD);
 }
 }

 if (modalStayInfo?.datesList) {
 return modalStayInfo.datesList;
 }

 return '';
 })();

 const bookedSummaryText = (() => {
 const occ = selectedOccupantForModal;
 const durationText =
 modalStayInfo?.durationLabel ||
 computeDuration(occ) ||
 (isMonthlyOcc ? '1 Month' : '1 Night');

 if (bookedRangeOnly) {
 return durationText ? `${bookedRangeOnly} (${durationText})` : bookedRangeOnly;
 }
 return durationText || '—';
 })();

 if (typeof document === 'undefined') return null;

 return (
 <InstantDialog
 label={isPendingApproval ? 'Booking Request Pass' : 'Resident ID Pass'}
 onDismiss={handleCloseOccupantModal}
 busy={isUpdatingSlot || isSavingModalOccupant}
 className="w-[calc(100%_-_1.5rem)] max-w-[390px] sm:max-w-[405px]"
 >
 <div className="max-h-[90dvh] flex flex-col bg-white text-[#1f1b16] rounded-[28px] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.18)] border border-slate-200/90 overflow-hidden select-none">
 {/* Header matching GuestDetailsCard */}
 <div className="flex items-center justify-center px-4 py-3.5 sm:py-4 border-b border-slate-100 shrink-0 bg-white relative z-10">
 <h3 className="text-[24px] font-bold text-[#1f1b16] tracking-tight leading-none text-center">
 {isPendingApproval ? 'Booking Request Pass' : 'Resident ID Pass'}
 </h3>
 </div>

 {isModalEditing ? (
 <form onSubmit={handleSaveModalEdit} className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1 min-h-0">
 <div className="p-3 rounded-2xl bg-slate-100/90 border border-slate-200/90 text-slate-600 text-[15px] font-medium flex items-center gap-2.5">
 <span className="material-symbols-outlined text-[20px] text-slate-500 shrink-0">info</span>
 <span>Changes will immediately update database records.</span>
 </div>

 <div>
 <label className="block text-[15px] font-medium text-slate-700 mb-1.5">Full Name *</label>
 <input
 type="text"
 required
 value={modalName}
 onChange={handleModalNameChange}
 className="w-full min-h-[50px] px-4 rounded-2xl bg-slate-100/90 border border-slate-200/90 text-[15px] font-medium text-[#1f1b16] focus:outline-none focus:bg-white focus:border-slate-800 transition-colors shadow-2xs"
 />
 </div>

 <div>
 <label className="block text-[15px] font-medium text-slate-700 mb-1.5">Mobile Number *</label>
 <div className="flex items-center min-h-[50px] rounded-2xl bg-slate-100/90 border border-slate-200/90 overflow-hidden focus-within:border-slate-800 focus-within:bg-white transition-colors shadow-2xs">
 <div className="px-3.5 bg-slate-200/70 border-r border-slate-200 text-[15px] font-semibold text-slate-700 flex items-center self-stretch shrink-0">+91</div>
 <input
 type="tel"
 required
 maxLength={10}
 value={modalPhone}
 onChange={handleModalPhoneChange}
 className="w-full py-2.5 px-3.5 bg-transparent text-[15px] font-medium text-[#1f1b16] focus:outline-none"
 />
 </div>
 </div>

 <div>
 <label className="block text-[15px] font-medium text-slate-700 mb-1.5">
 {isPaid ? 'Paid Amount (₹)' : 'Booking / Payable Amount (₹)'}
 </label>
 <input
 type="text"
 value={modalPaidAmount}
 readOnly
 disabled
 aria-readonly="true"
 className="w-full min-h-[50px] px-4 rounded-2xl bg-slate-100/80 border border-slate-200/90 text-[15px] font-medium text-slate-500 cursor-not-allowed select-none shadow-2xs"
 />
 </div>

 <div className="flex items-center justify-end gap-2.5 pt-3.5 border-t border-slate-100">
 <button
 type="button"
 onClick={handleCancelEditFromModal}
 className="min-h-[48px] px-6 rounded-full border border-slate-200 bg-white text-[15px] font-semibold text-slate-700 hover:bg-[#f7f4ee] cursor-pointer shadow-2xs active:scale-95 transition-all"
 >
 Cancel
 </button>
 <button
 type="submit"
 disabled={isSavingModalOccupant}
 className="min-h-[48px] px-6 rounded-full bg-[#0f766e] hover:bg-emerald-500 text-white text-[15px] font-semibold cursor-pointer transition-all shadow-md active:scale-95"
 >
 {isSavingModalOccupant ? 'Updating...' : 'Update Database'}
 </button>
 </div>
 </form>
 ) : (
 <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-2.5 space-y-2.5 overflow-y-auto flex-1 min-h-0 custom-scrollbar bg-white">
 <div className="flex items-center justify-center w-full text-xs sm:text-[13px] leading-tight font-semibold text-slate-500 text-center">
 <span className="font-medium text-xs sm:text-[13px] text-slate-600 truncate">
 {roomDisplay}{roomTypeDisplay ? ` • ${roomTypeDisplay}` : ''}
 </span>
 </div>

 {/* Occupant Header Card */}
 <div className="p-3 rounded-2xl bg-slate-100/90 border border-slate-200/90 flex items-center justify-between gap-2.5">
 <div className="min-w-0">
 <h4 className="text-[15px] sm:text-base font-bold text-[#1f1b16] truncate leading-snug">
 {selectedOccupantForModal.name || 'Guest'}
 </h4>
 {cleanEmail && (
 <span className="text-xs sm:text-[13px] text-slate-500 block truncate mt-0.5">
 {cleanEmail}
 </span>
 )}
 </div>
 <span className={`text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 px-2.5 py-0.5 rounded-full ${
 isOnline ? 'bg-purple-50 text-purple-700 border border-purple-200/80' : 'bg-amber-50 text-[#9c6644] border border-amber-200/80'
 }`}>
 {isOnline ? 'Online' : 'Offline'}
 </span>
 </div>

 {/* Details Grid */}
 <div className="grid grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-100/90 border border-slate-200/90 text-[13px]">
 <div>
 <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
 Mobile Number
 </span>
 <span className="font-semibold text-[#1f1b16] mt-0.5 block text-[13px] sm:text-sm">
 {selectedOccupantForModal.phone ? `+91 ${selectedOccupantForModal.phone.replace(/\D/g, '').slice(-10)}` : 'N/A'}
 </span>
 </div>

 <div>
 <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
 Aadhar Proof
 </span>
 <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
 {(directAadharPhoto || isOnline) ? (
 <button
 type="button"
 disabled={isLoadingAadharPhoto}
 onClick={() => openForRecord(selectedOccupantForModal)}
 className="inline-flex items-center gap-1.5 text-[13px] sm:text-sm font-semibold text-blue-600 hover:text-blue-700 underline underline-offset-2 transition-colors cursor-pointer disabled:opacity-50"
 title="Open uploaded Aadhar photo"
 >
 {isLoadingAadharPhoto ? (
 <span className="w-3.5 h-3.5 border-[1.5px] border-blue-200 border-t-blue-600 rounded-full animate-spin shrink-0" />
 ) : (
 <ImageIcon className="w-3.5 h-3.5 shrink-0" />
 )}
 <span>View Photo</span>
 <ExternalLink className="w-3 h-3 shrink-0" />
 </button>
 ) : (
 <span className="font-medium text-slate-500 text-[13px] sm:text-sm">
 No photo uploaded
 </span>
 )}
 </div>
 </div>

 <div>
 <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
 Person Count
 </span>
 <span className="font-semibold text-[#1f1b16] mt-0.5 block text-[13px] sm:text-sm">
 {selectedOccupantForModal.personCount || 1} Person{(Number(selectedOccupantForModal.personCount) || 1) > 1 ? 's' : ''}
 </span>
 </div>

 <div>
 <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
 {amountFieldLabel}
 </span>
 <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
 <span className={`text-lg sm:text-xl font-extrabold tracking-tight tabular-nums leading-none block ${amountTextColor}`}>
 {`₹${(isPendingApproval
 ? occTotalTariff
 : isUpiVerificationPending
 ? Number(selectedOccupantForModal.upiPayment?.expectedAmount || occTotalTariff)
 : isAdvanceBooking
 ? occCollectedPaid
 : occTotalTariff
 ).toLocaleString('en-IN')}`}
 </span>
 {amountStatusPill}
 </div>
 {isAdvanceBooking && !isPendingApproval && (
 <span className="text-[11px] text-amber-700 font-medium block mt-0.5">
 Total: ₹{occTotalTariff.toLocaleString('en-IN')} • Rest at check-in
 </span>
 )}
 </div>
 </div>

 {/* Entry Pass Code Box for Check-In Verification (Online Guests Only) */}
 {isOnline && (() => {
 const code =
 selectedOccupantForModal.checkInCode ||
 selectedOccupantForModal.booking?.checkInCode ||
 selectedOccupantForModal.passCode;
 if (!code) return null;

 return (
 <div className="flex items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-xs">
 <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
 <span className="text-[11.5px] sm:text-xs font-medium text-emerald-800">
 Entry Pass Code:
 </span>
 <span className="text-[11.5px] sm:text-xs text-slate-500 whitespace-nowrap">
 (Verify face-)
 </span>
 </div>
 <span className="font-mono text-[17px] sm:text-[19px] font-bold tracking-wide text-emerald-900 select-all shrink-0 tabular-nums leading-none">
 {formatEntryPassCode(code)}
 </span>
 </div>
 );
 })()}

 {/* Booked Duration Info */}
 {(bookedSummaryText || modalStayInfo) && (
 <div className="p-3 rounded-2xl bg-slate-100/90 border border-slate-200/90 shadow-2xs">
 <div className="flex items-center justify-between gap-3">
 <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0">
 Booked:
 </span>
 <span className="text-[13px] sm:text-sm font-semibold text-[#1f1b16] text-right">
 {bookedSummaryText}
 </span>
 </div>
 </div>
 )}

 {/* Expanded Pricing Breakdown (Room + Food Plan + Total) */}
 {(() => {
   const rawFoodPlan = selectedOccupantForModal.foodPlan || selectedOccupantForModal.booking?.foodPlan;
   const snapshot = selectedOccupantForModal.pricingSnapshot || selectedOccupantForModal.booking?.pricingSnapshot;
   const persons = Math.max(1, Number(selectedOccupantForModal.personCount || 1));
   const rawMonths = Array.isArray(selectedOccupantForModal.bookedMonths) ? selectedOccupantForModal.bookedMonths.length : 0;
   const rawDates = Array.isArray(selectedOccupantForModal.bookedDates) ? selectedOccupantForModal.bookedDates.length : 0;
   const unitCount = Math.max(1, Number(snapshot?.unitCount) || (isMonthlyOcc ? rawMonths : rawDates) || 1);
   const unitLabel = isMonthlyOcc
     ? `${unitCount} ${unitCount === 1 ? 'Month' : 'Months'}`
     : `${unitCount} ${unitCount === 1 ? 'Night' : 'Nights'}`;

   let foodPlan = rawFoodPlan?.times && Number(rawFoodPlan?.price) > 0 ? rawFoodPlan : null;

   // Fallback: if booking was created before foodPlan was stored, infer from hostProperty room rate & foodPlans
   if (!foodPlan && hostProperty?.foodIncluded && Array.isArray(hostProperty?.foodPlans) && hostProperty.foodPlans.length > 0) {
     const occRoomNum = String(selectedOccupantForModal.roomNumber || '').replace(/[^0-9]/g, '');
     const occRoomType = String(selectedOccupantForModal.roomType || roomTypeDisplay || '').trim().toLowerCase();
     const matchedRoom =
       selectedRoomCard ||
       (Array.isArray(hostProperty.rooms)
         ? hostProperty.rooms.find((r) => String(r.roomNumber || '').replace(/[^0-9]/g, '') === occRoomNum)
         : null);
     const matchedRate = Array.isArray(hostProperty.roomRates)
       ? hostProperty.roomRates.find((rr) => String(rr.type || '').trim().toLowerCase() === occRoomType)
       : null;
     const inferredUnitRoomPrice =
       Number(snapshot?.basePrice) ||
       Number(String(matchedRoom?.price || matchedRate?.price || hostProperty?.price || 0).replace(/[^0-9]/g, '')) ||
       0;
     const inferredRoomBase =
       snapshot?.baseAmount !== undefined
         ? Number(snapshot.baseAmount)
         : inferredUnitRoomPrice * unitCount;
     const diff = occTotalTariff - inferredRoomBase;
     const foodMultiplier = (isMonthlyOcc ? unitCount : 1) * persons;
     if (diff > 0 && foodMultiplier > 0) {
       const perUnitFood = diff / foodMultiplier;
       const matchedPlan = hostProperty.foodPlans.find((fp) => Number(fp?.price || 0) === perUnitFood);
       if (matchedPlan) {
         foodPlan = matchedPlan;
       }
     }
   }

   const foodUnitPrice = Number(foodPlan?.price || 0);
   const hasFoodPlan = Boolean(foodPlan?.times) && foodUnitPrice > 0;
   const foodTotal = hasFoodPlan ? foodUnitPrice * (isMonthlyOcc ? unitCount : 1) * persons : 0;
   const roomTotal = snapshot?.baseAmount !== undefined
     ? Number(snapshot.baseAmount)
     : Math.max(0, occTotalTariff - foodTotal);
   const roomBasePrice = Number(snapshot?.basePrice) || (unitCount > 0 ? Math.round(roomTotal / unitCount) : roomTotal);

   if (occTotalTariff <= 0 && !hasFoodPlan) return null;

   return (
     <div className="p-3 rounded-2xl bg-slate-100/90 border border-slate-200/90 space-y-2 shadow-2xs">
       <div className="flex items-center justify-between">
         <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
           Pricing Details
         </span>
         <span className="text-[11px] font-semibold text-slate-500">
           {unitLabel}{persons > 1 ? ` • ${persons} Persons` : ''}
         </span>
       </div>
       <div className="space-y-1.5 text-[13px]">
         <div className="flex items-center justify-between gap-2 text-slate-700">
           <span>
             Room Rent{' '}
             <span className="text-xs text-slate-500">
               (₹{roomBasePrice.toLocaleString('en-IN')} × {unitLabel}
               {roomTotal > roomBasePrice * unitCount && persons > 1 ? ` × ${persons}` : ''})
             </span>
           </span>
           <span className="font-semibold text-[#1f1b16] tabular-nums shrink-0">
             ₹{roomTotal.toLocaleString('en-IN')}
           </span>
         </div>

         {hasFoodPlan && (
           <div className="flex items-center justify-between gap-2 text-emerald-800">
             <span>
               Food ({foodPlan.times}){' '}
               <span className="text-xs text-emerald-700/80">
                 (₹{foodUnitPrice.toLocaleString('en-IN')}
                 {isMonthlyOcc ? ` × ${unitLabel}` : ''}
                 {persons > 1 ? ` × ${persons}` : ''})
               </span>
             </span>
             <span className="font-semibold text-emerald-700 tabular-nums shrink-0">
               + ₹{foodTotal.toLocaleString('en-IN')}
             </span>
           </div>
         )}

         <div className="pt-1.5 border-t border-slate-200/90 flex items-center justify-between gap-2 font-bold text-[#1f1b16]">
           <span>Total Payable</span>
           <span className="text-sm font-extrabold tabular-nums">
             ₹{occTotalTariff.toLocaleString('en-IN')}
           </span>
         </div>
       </div>
     </div>
   );
 })()}

 {/* Payment Records Saved on Resident ID Pass */}
 {(() => {
   const paymentLedger = getBookingPaymentLedger(selectedOccupantForModal);
   if (!paymentLedger || paymentLedger.length === 0) return null;
   const nightlyDurationLabel = computeDuration(selectedOccupantForModal) || '1 Night';
   return (
     <div className="p-3 rounded-2xl bg-slate-100/90 border border-slate-200/90 space-y-2 shadow-2xs">
       <div className="flex items-center justify-between">
         <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
           Payment Records
         </span>
         <span className="text-xs sm:text-[13px] font-semibold text-slate-500">
           {isMonthlyOcc
             ? `${paymentLedger.length} ${paymentLedger.length === 1 ? 'Month' : 'Months'}`
             : nightlyDurationLabel}
         </span>
       </div>
       <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
         {paymentLedger.map((entry, idx) => (
           <div
             key={`${entry.monthKey || idx}-${entry.transactionRef || idx}`}
             className="px-3 py-2 rounded-xl bg-white border border-slate-200/80 flex items-center justify-between gap-2 text-[13px]"
           >
             <div className="min-w-0">
               <div className="flex items-center gap-1.5 flex-wrap font-semibold text-[#1f1b16]">
                 <span>Room {entry.roomNumber || selectedOccupantForModal.roomNumber}</span>
                 <span className="text-slate-300">•</span>
                 <span>{!isMonthlyOcc && !entry.isExtension ? (bookedRangeOnly || entry.monthLabel) : entry.monthLabel}</span>
                 {entry.isExtension && (
                   <span className="px-1.5 py-[1px] rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                     Extended
                   </span>
                 )}
               </div>
               {entry.transactionRef && (
                 <span className="text-[11px] font-mono text-slate-400 block mt-0.5">
                   UTR: {formatUtrNumber(entry.transactionRef)}
                 </span>
               )}
             </div>
             <span className="font-mono text-base sm:text-lg font-extrabold text-emerald-700 tracking-tight tabular-nums leading-none shrink-0">
               ₹{Number(entry.amount || 0).toLocaleString('en-IN')}
             </span>
           </div>
         ))}
       </div>
     </div>
   );
 })()}

 {/* Modal Actions */}
 <div className="pt-3 border-t border-slate-100">
 {confirmModalDelete ? (
 <div className="grid grid-cols-2 gap-2.5">
 <button
 type="button"
 disabled={isUpdatingSlot}
 onClick={() => setConfirmModalDelete(false)}
 className="min-h-[42px] sm:min-h-[44px] px-4 rounded-full border border-slate-200 bg-white text-slate-700 text-[13px] sm:text-sm font-semibold cursor-pointer shadow-2xs hover:bg-[#f7f4ee] disabled:opacity-50 disabled:cursor-not-allowed transition-all active:scale-95"
 >
 Cancel
 </button>
 <button
 type="button"
 disabled={isUpdatingSlot}
 onClick={() => handleRemoveOccupant(selectedOccupantForModal)}
 className="min-h-[42px] sm:min-h-[44px] px-4 rounded-full bg-rose-600 hover:bg-rose-700 disabled:bg-rose-600/80 text-white text-[13px] sm:text-sm font-semibold cursor-pointer shadow-md disabled:cursor-not-allowed flex items-center justify-center gap-1.5 transition-all active:scale-95"
 >
 {isUpdatingSlot ? (
 <>
 <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
 <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
 <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"></path>
 </svg>
                <span>Deleting...</span>
              </>
            ) : (
              'Confirm Delete'
            )}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={isUpdatingSlot}
            onClick={() => setConfirmModalDelete(true)}
            className="min-h-[42px] sm:min-h-[44px] px-2 rounded-full border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 text-[11px] sm:text-[12.5px] font-semibold cursor-pointer transition-all shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 whitespace-nowrap flex items-center justify-center"
          >
            Permanent Delete
          </button>

 {cleanPhoneDigits.length === 10 ? (
 <a
 href={`tel:+91${cleanPhoneDigits}`}
 className="min-h-[42px] sm:min-h-[44px] px-3 rounded-full border border-slate-200 bg-white text-slate-800 hover:bg-[#f7f4ee] text-[13px] sm:text-sm font-semibold cursor-pointer transition-all shadow-2xs flex items-center justify-center gap-1.5 active:scale-95 select-none whitespace-nowrap"
 title={`Call +91 ${cleanPhoneDigits}`}
 >
 <svg className="w-3.5 h-3.5 text-emerald-600 fill-current shrink-0" viewBox="0 0 24 24">
 <path d="M6.62 10.79a15.053 15.053 0 006.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
 </svg>
 <span>Call</span>
 </a>
 ) : (
 <button
 type="button"
 disabled
 className="min-h-[42px] sm:min-h-[44px] px-3 rounded-full border border-slate-200 bg-slate-100 text-slate-400 text-[13px] sm:text-sm font-semibold cursor-not-allowed flex items-center justify-center gap-1.5 whitespace-nowrap"
 title="No mobile number available"
 >
 <svg className="w-3.5 h-3.5 opacity-40 fill-current shrink-0" viewBox="0 0 24 24">
 <path d="M6.62 10.79a15.053 15.053 0 006.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
 </svg>
 <span>Call</span>
 </button>
 )}

 <button
 type="button"
 disabled={isUpdatingSlot}
 onClick={handleStartEditFromModal}
 className="min-h-[42px] sm:min-h-[44px] px-3 rounded-full bg-[#0f766e] hover:bg-emerald-500 text-white text-[13px] sm:text-sm font-semibold cursor-pointer shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 whitespace-nowrap flex items-center justify-center"
 >
 Edit
 </button>
 </div>
 )}
 </div>
 </div>
 )}
 </div>

 <AadharPhotoLightbox
 useTopLayer
 previewUrl={previewUrl}
 errorMessage={errorMessage}
 onClose={closeAadharLightbox}
 />
 </InstantDialog>
 );
}
