import { memo } from 'react';
import {
  User,
  Calendar,
  CheckCircle2,
  Maximize2,
  Clock,
  ShieldCheck,
  Check,
  Key,
  LogOut,
  RefreshCw,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import { formatUtrNumber } from '../../../utils/bookingDetailsHelpers';
import {
  getCollectedPaidAmount,
  getRemainingBalance,
  isPaidGuest,
  isPartiallyPaidGuest,
} from '../../../utils/guestFilters';
import { LivePaymentTimer } from '../../common/LivePaymentTimer';
import {
  isOnlineRecord,
  resolveBookingLookupId,
  resolveDirectAadharPhoto,
} from '../../../utils/aadharPhotoUtils';

function resolveGuestEntryPassCode(guest) {
  if (!guest) return '';
  const isOffline =
    guest.bookingSource === 'OFFLINE_HOST' ||
    guest.paymentMethod === 'OFFLINE' ||
    guest.source === 'offline' ||
    guest.isOffline === true;
  if (isOffline) return '';
  let code = '';
  if (guest.checkInCode && String(guest.checkInCode).trim()) {
    code = String(guest.checkInCode).trim();
  } else {
    const digits = String(guest.bookingReferenceId || guest.bookingId || guest._id || '').replace(/\D/g, '');
    if (digits.length >= 8) {
      code = digits.slice(-8);
    } else if (digits) {
      code = (digits + '84920153').slice(0, 8);
    }
  }
  const cleanDigits = code.replace(/\s+/g, '');
  return cleanDigits.length === 8 ? `${cleanDigits.slice(0, 4)} ${cleanDigits.slice(4)}` : code;
}

function formatCleanDate(rawDate) {
  if (!rawDate) return '';
  try {
    const d = new Date(rawDate);
    if (!isNaN(d.getTime())) {
      const day = d.getDate();
      const month = d.toLocaleDateString('en-US', { month: 'short' });
      const year = d.getFullYear() < 2025 ? 2026 : d.getFullYear();
      return `${day} ${month} ${year}`;
    }
  } catch {
    // fallback
  }
  return String(rawDate).slice(0, 15);
}

function getStayDurationText(guest) {
  const isMonthly =
    (Array.isArray(guest?.bookedMonths) && guest.bookedMonths.length > 0) ||
    Number(guest?.durationMonths) > 0 ||
    String(guest?.durationDisplay || '').toLowerCase().includes('month') ||
    String(guest?.duration || '').toLowerCase().includes('month') ||
    String(guest?.rateUnit || '').toLowerCase().includes('month');

  if (isMonthly) {
    if (Array.isArray(guest?.bookedMonths) && guest.bookedMonths.length > 0) {
      const count = guest.bookedMonths.length;
      return `(${count} ${count === 1 ? 'Month' : 'Months'})`;
    }
    if (Number(guest?.durationMonths) > 0) {
      const count = Number(guest.durationMonths);
      return `(${count} ${count === 1 ? 'Month' : 'Months'})`;
    }
    const rawIn = guest?.checkInISO || guest?.checkIn;
    const rawOut = guest?.checkOutISO || guest?.checkOut;
    if (rawIn && rawOut) {
      const inD = new Date(rawIn);
      const outD = new Date(rawOut);
      if (!isNaN(inD.getTime()) && !isNaN(outD.getTime())) {
        const months = Math.max(
          1,
          (outD.getUTCFullYear() - inD.getUTCFullYear()) * 12 +
            (outD.getUTCMonth() - inD.getUTCMonth()) +
            1
        );
        return `(${months} ${months === 1 ? 'Month' : 'Months'})`;
      }
    }
    return '(1 Month)';
  }

  // Nightly
  if (guest?.durationDisplay && !String(guest.durationDisplay).includes('undefined')) {
    const d = String(guest.durationDisplay).trim();
    return d.startsWith('(') ? d : `(${d})`;
  }
  const rawIn = guest?.checkInISO || guest?.checkIn;
  const rawOut = guest?.checkOutISO || guest?.checkOut;
  if (rawIn && rawOut) {
    const inD = new Date(rawIn);
    const outD = new Date(rawOut);
    if (!isNaN(inD.getTime()) && !isNaN(outD.getTime())) {
      const nights = Math.max(1, Math.round((outD.getTime() - inD.getTime()) / (1000 * 60 * 60 * 24)));
      return `(${nights} ${nights === 1 ? 'Night' : 'Nights'})`;
    }
  }
  return '(1 Night)';
}

const CARD_ACTION_BTN_BASE =
  'h-[52px] sm:h-14 px-6 sm:px-7 rounded-full text-base sm:text-[17px] font-bold flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer whitespace-nowrap shrink-0';

const CARD_ICON_BTN_BASE =
  'w-[52px] h-[52px] sm:w-14 sm:h-14 rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0';

export const VisitedGuestCard = memo(function VisitedGuestCard({
  guest,
  subTab = 'requests',
  isLoading = false,
  onOpenModal,
  onSelectUserRequest,
  onSelectSlot,
  onOpenSlotModal,
  onApproveRequest,
  onAcceptUtr,
  onRejectRequest,
  onMarkCheckIn,
  onMarkCheckOut,
  onVerifyPayment,
  onSettleBalance,
  onOpenAadharPhoto,
  aadharLoadingId = '',
  isSlotSelected = false,
}) {
  if (!guest) return null;

  const directAadharPhoto = resolveDirectAadharPhoto(guest);
  const bookingLookupId = resolveBookingLookupId(guest);
  const canViewAadharPhoto = Boolean(onOpenAadharPhoto && (directAadharPhoto || isOnlineRecord(guest)));
  const isLoadingAadhar = Boolean(aadharLoadingId && String(aadharLoadingId) === String(bookingLookupId));

  const rawStatus = String(guest.status || '').toUpperCase();
  const isOnline = guest.bookingSource === 'ONLINE' || guest.isOnline === true;
  const isCancelled = rawStatus === 'CANCELLED';
  const isExtensionPending =
    !isCancelled && subTab === 'requests' && guest.activeExtension?.status === 'PENDING_VERIFICATION';
  const extInfo = isExtensionPending ? guest.activeExtension : null;
  const isCheckedOut = rawStatus === 'CHECKED_OUT' || rawStatus === 'COMPLETED';
  const isCheckedIn = !isCancelled && !isCheckedOut && (rawStatus === 'CHECKED_IN' || (!isOnline && rawStatus === 'CONFIRMED'));
  const isAwaitingPayment = !isCancelled && (rawStatus === 'AWAITING_PAYMENT' || rawStatus === 'PAYMENT_PENDING');
  const submittedUtr = isExtensionPending
    ? String(extInfo?.transactionRef || '').trim()
    : String(guest.upiPayment?.transactionRef || guest.transactionRef || '').trim();
  const isPendingVerification =
    !isCancelled && (isExtensionPending || guest.upiPayment?.verificationStatus === 'PENDING_VERIFICATION');
  const hasPendingUtr = isPendingVerification && Boolean(submittedUtr);
  const showPaymentTimer = Boolean(
    !isExtensionPending &&
    (isCancelled || (isOnline && isAwaitingPayment && !isPendingVerification && !hasPendingUtr)) &&
    !isCheckedIn &&
    !isCheckedOut &&
    guest.paymentDeadline
  );
  const isPending =
    (rawStatus.includes('PENDING') || guest.status === 'Pending Host Approval' || rawStatus === 'DRAFT') &&
    !isCheckedIn &&
    !isCheckedOut &&
    !isAwaitingPayment &&
    rawStatus !== 'CONFIRMED' &&
    rawStatus !== 'REJECTED';

  // 1. User Identity
  const displayName =
    guest.userName ||
    guest.fullName ||
    guest.guestName ||
    guest.name ||
    'Rohit Sharma';

  // 2. Room & Payment Info
  const roomType = (isExtensionPending ? extInfo?.targetRoomType : null) || guest.roomType || 'Deluxe Room';
  const rawRoomVal = (isExtensionPending ? extInfo?.targetRoomNumber : null) || guest.roomNumber;
  const roomNumber = rawRoomVal ? String(rawRoomVal).replace(/\D/g, '') : '';
  const roomTitle = roomNumber ? `Room ${roomNumber} • ${roomType}` : roomType;
  const totalBookingAmount = Number(guest.totalAmount ?? guest.paidAmount ?? guest.price ?? 0) || 0;
  const collectedPaidAmount = getCollectedPaidAmount(guest);
  const remainingBalance = getRemainingBalance(guest);
  const isPaid =
    !isExtensionPending &&
    (isPaidGuest(guest) ||
      guest.isPaid === true ||
      String(guest.paymentStatus || '').toUpperCase() === 'PAID');
  const isAdvancePartial = Boolean(!isExtensionPending && isPaid && isPartiallyPaidGuest(guest));
  const pendingUtrExpectedAmt = Number(guest.upiPayment?.expectedAmount || 0);
  const isPendingAdvanceUtr = Boolean(
    hasPendingUtr &&
      (guest.upiPayment?.paymentMode === 'ADVANCE_500' ||
        guest.paymentPlan === 'ADVANCE_500' ||
        (pendingUtrExpectedAmt > 0 && pendingUtrExpectedAmt < totalBookingAmount))
  );
  const pendingVerifyAmount = isPendingAdvanceUtr
    ? pendingUtrExpectedAmt > 0
      ? pendingUtrExpectedAmt
      : 500
    : totalBookingAmount;

  const amountValue = isExtensionPending
    ? Number(extInfo?.amount ?? 0)
    : hasPendingUtr
    ? pendingVerifyAmount
    : isPaid
    ? collectedPaidAmount
    : totalBookingAmount;
  const amountLabel = isExtensionPending
    ? 'Extend Payable'
    : hasPendingUtr
    ? isPendingAdvanceUtr
      ? 'Advance Paid'
      : 'Verify'
    : isAdvancePartial
    ? 'Advance Paid'
    : isPaid
    ? 'Paid'
    : 'Payable';
  const formattedAmount = `₹${amountValue.toLocaleString('en-IN')}`;

  // 3. Date & Duration Info
  let dateLabel = 'Check-in';
  let targetDate = guest.checkInISO || guest.checkIn || guest.createdAt || new Date();
  if (isExtensionPending) {
    dateLabel = 'Extending';
    targetDate = extInfo?.targetCheckIn || targetDate;
  } else if (subTab === 'checkout' || (subTab === 'paid' && isCheckedOut)) {
    dateLabel = 'Check-out';
    targetDate = guest.checkOutISO || guest.checkOut || guest.checkInISO || guest.checkIn || new Date();
  }
  const formattedDateStr =
    isExtensionPending && extInfo?.targetMonthLabel
      ? extInfo.targetMonthLabel
      : formatCleanDate(targetDate) || '25 Nov 2026';
  const durationStr = isExtensionPending ? '(1 Month)' : getStayDurationText(guest);

  const entryPassCode = subTab === 'checkin' ? resolveGuestEntryPassCode(guest) : '';

  // 4. Status Badge matching user mockup
  let cardBorderClass = 'border-[1.5px] border-[#8fd9a8]';
  let statusBadge = (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-[#eaf8ee] text-[#1e8346] border border-[#c7efd3] ${
        entryPassCode
          ? 'px-3.5 py-1.5'
          : 'px-3 py-1 text-xs font-semibold'
      }`}
    >
      <CheckCircle2 className="w-4 h-4 text-[#1e8346] fill-[#1e8346] text-white shrink-0" />
      {entryPassCode ? (
        <span className="inline-flex items-baseline gap-1.5">
          <span className="text-xs sm:text-sm font-bold">Pass:</span>
          <span className="font-mono font-black text-base sm:text-lg tracking-wider leading-none">
            {entryPassCode}
          </span>
        </span>
      ) : (
        <span>Room Booked</span>
      )}
    </span>
  );

  if (subTab === 'paid') {
    if (isCheckedOut) {
      cardBorderClass = 'border-[1.5px] border-purple-300';
      statusBadge = (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
          <CheckCircle2 className="w-4 h-4 text-purple-600" />
          <span>Checked Out</span>
        </span>
      );
    } else if (isCheckedIn) {
      cardBorderClass = 'border-[1.5px] border-[#8fd9a8]';
      statusBadge = (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#eaf8ee] text-[#1e8346] border border-[#c7efd3]">
          <CheckCircle2 className="w-4 h-4 text-[#1e8346] fill-[#1e8346] text-white" />
          <span>Checked In</span>
        </span>
      );
    } else if (isAdvancePartial) {
      cardBorderClass = 'border-[1.5px] border-amber-300';
      statusBadge = (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-300">
          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Advance • Due ₹{remainingBalance.toLocaleString('en-IN')}</span>
        </span>
      );
    } else {
      cardBorderClass = 'border-[1.5px] border-amber-300';
      statusBadge = (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          <Clock className="w-4 h-4 text-amber-600" />
          <span>Waiting for Check-in</span>
        </span>
      );
    }
  } else if (isCancelled) {
    cardBorderClass = 'border-[1.5px] border-rose-300';
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-300">
        <X className="w-3.5 h-3.5 text-rose-600 shrink-0" />
        <span>Cancelled</span>
      </span>
    );
  } else if (isExtensionPending) {
    cardBorderClass = 'border-[1.5px] border-indigo-300';
    const formattedUtr = formatUtrNumber(submittedUtr);
    statusBadge = (
      <div className="flex items-center gap-1.5 flex-wrap justify-end">
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
          <RefreshCw className="w-3 h-3 shrink-0" />
          <span>Extending Validity</span>
        </span>
        {submittedUtr && (
          <span
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#eaf8ee] text-[#1e8346] border border-[#c7efd3]"
            title={`Submitted 12-digit UTR: ${formattedUtr}`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#1e8346] shrink-0" />
            <span className="font-mono">UTR: {formattedUtr}</span>
          </span>
        )}
      </div>
    );
  } else if (hasPendingUtr) {
    cardBorderClass = 'border-[1.5px] border-[#8fd9a8]';
    const formattedUtr = formatUtrNumber(submittedUtr);
    statusBadge = (
      <span
        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#eaf8ee] text-[#1e8346] border border-[#c7efd3]"
        title={`Submitted 12-digit UTR: ${formattedUtr}`}
      >
        <ShieldCheck className="w-4 h-4 text-[#1e8346] shrink-0" />
        <span className="font-mono tracking-wide">UTR: {formattedUtr}</span>
      </span>
    );
  } else if (isOnline && (isAwaitingPayment || isPendingVerification)) {
    cardBorderClass = 'border-[1.5px] border-violet-300';
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-violet-50 text-violet-700 border border-violet-200">
        <ShieldCheck className="w-4 h-4 text-violet-600" />
        <span>UPI Pending</span>
      </span>
    );
  } else if (isAwaitingPayment) {
    cardBorderClass = 'border-[1.5px] border-amber-300';
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        <Clock className="w-4 h-4 text-amber-600" />
        <span>Awaiting Payment</span>
      </span>
    );
  } else if (subTab === 'requests' && isPending) {
    cardBorderClass = 'border-[1.5px] border-amber-300';
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        <Clock className="w-4 h-4 text-amber-600" />
        <span>Pending Approval</span>
      </span>
    );
  } else if (isCheckedOut) {
    cardBorderClass = 'border-[1.5px] border-purple-300';
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
        <CheckCircle2 className="w-4 h-4 text-purple-600" />
        <span>Checked Out</span>
      </span>
    );
  } else if (isCheckedIn) {
    cardBorderClass = 'border-[1.5px] border-[#8fd9a8]';
    statusBadge = (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full bg-[#eaf8ee] text-[#1e8346] border border-[#c7efd3] ${
          entryPassCode
            ? 'px-3.5 py-1.5'
            : 'px-3 py-1 text-xs font-semibold'
        }`}
      >
        <CheckCircle2 className="w-4 h-4 text-[#1e8346] fill-[#1e8346] text-white shrink-0" />
        {entryPassCode ? (
          <span className="inline-flex items-baseline gap-1.5">
            <span className="text-xs sm:text-sm font-bold">Pass:</span>
            <span className="font-mono font-black text-base sm:text-lg tracking-wider leading-none">
              {entryPassCode}
            </span>
          </span>
        ) : (
          <span>Room Booked</span>
        )}
      </span>
    );
  }

  const handleDetailsClick = (e) => {
    e.stopPropagation();
    if (isCancelled) return;
    if (typeof onOpenModal === 'function') {
      onOpenModal(guest);
    } else if (typeof onSelectUserRequest === 'function') {
      onSelectUserRequest(guest);
    }
  };

  return (
    <div
      aria-disabled={isCancelled || undefined}
      className={`relative overflow-hidden w-full flex flex-col justify-between p-4 sm:p-5 rounded-2xl bg-white shadow-xs transition-all duration-200 gap-3.5 sm:gap-4 select-none ${
        isCancelled
          ? 'border-[1.5px] border-rose-300 opacity-80 pointer-events-none cursor-not-allowed'
          : `${cardBorderClass} hover:shadow-md`
      } ${
        !isCancelled && isSlotSelected
          ? `ring-2 ring-blue-500/80 bg-blue-50/10 ${hasPendingUtr ? '' : 'border-blue-400'}`
          : ''
      }`}
    >
      {isCancelled && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full z-20"
          preserveAspectRatio="none"
        >
          <line x1="0" y1="0" x2="100%" y2="100%" stroke="rgba(225, 29, 72, 0.55)" strokeWidth="2.5" />
          <line x1="100%" y1="0" x2="0" y2="100%" stroke="rgba(225, 29, 72, 0.55)" strokeWidth="2.5" />
        </svg>
      )}
      {/* ── Top Row: User Avatar + Name & Room/Category on Left, Live Timer in Center, Status Badge on Right ── */}
      <div className="flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: User Identity */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-[#dbeafe] text-[#3b82f6] flex items-center justify-center shrink-0 shadow-2xs">
            <User className="w-5 h-5 sm:w-6 sm:h-6 text-[#3b82f6]" />
          </div>
          <div className="flex flex-col min-w-0">
            <h3 className="text-[15px] sm:text-[16.5px] font-bold text-slate-900 tracking-tight leading-tight truncate">
              {displayName}
            </h3>
            <span className="text-xs sm:text-[13px] text-slate-500 font-medium leading-tight mt-0.5 sm:mt-1 truncate">
              {roomTitle}
            </span>
          </div>
        </div>

        {/* Center: Live Payment Timer (heading center when awaiting online payment) */}
        {showPaymentTimer && (
          <div className="shrink-0 flex items-center justify-center">
            <LivePaymentTimer deadline={guest.paymentDeadline} />
          </div>
        )}

        {/* Right: Status Pill */}
        <div className="shrink-0">{statusBadge}</div>
      </div>

      {/* ── Middle Info Row: Check-in Dates & Aadhar Photo / Paid Amount ── */}
      <div className="space-y-1.5 pt-0.5">
        <div className="flex items-center justify-between gap-2.5 min-w-0">
          {/* Left: Calendar & Check-in info */}
          <div className="flex items-center gap-2 min-w-0">
            <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="text-xs sm:text-[13px] font-medium text-slate-800 leading-tight truncate">
              {dateLabel}: {formattedDateStr}{' '}
              <span className="text-slate-500 font-normal">{durationStr}</span>
            </span>
          </div>

          {/* Right: Text-only underlined Aadhar Photo link (when available) OR Paid Amount */}
          {canViewAadharPhoto && subTab !== 'requests' ? (
            <button
              type="button"
              disabled={isLoadingAadhar}
              onClick={(e) => {
                e.stopPropagation();
                onOpenAadharPhoto(guest);
              }}
              className="text-xs sm:text-[13px] font-semibold text-blue-600 hover:text-blue-700 underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              title="Open uploaded Aadhar photo"
            >
              {isLoadingAadhar ? 'Loading...' : 'Aadhar Photo'}
            </button>
          ) : (
            <div className="flex items-baseline gap-1.5 shrink-0 flex-wrap justify-end">
              <span className="text-[13px] sm:text-sm font-bold text-slate-600 leading-tight whitespace-nowrap">
                {amountLabel}:
              </span>
              <span
                className={`text-[19px] sm:text-[21px] font-black tabular-nums tracking-tight leading-none whitespace-nowrap ${
                  isPaid || (hasPendingUtr && isPendingAdvanceUtr) ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {formattedAmount}
              </span>
            </div>
          )}
        </div>

        {/* Paid / Advance Due line when Aadhar Photo is on the Check-in row */}
        {canViewAadharPhoto && subTab !== 'requests' && (
          <div className="flex items-baseline gap-1.5 flex-wrap">
            <span className="text-[13px] sm:text-sm font-bold text-slate-600 leading-tight whitespace-nowrap">
              {amountLabel}:
            </span>
            <span
              className={`text-[19px] sm:text-[21px] font-black tabular-nums tracking-tight leading-none whitespace-nowrap ${
                isPaid || (hasPendingUtr && isPendingAdvanceUtr) ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {formattedAmount}
            </span>
          </div>
        )}
      </div>

      {/* ── Bottom Row: Slot Button (Bottom Left) + Quick Actions (Bottom Right) ── */}
      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100/90 flex-wrap">
        {/* Bottom Left Corner: Slot Button */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
          <button
            type="button"
            disabled={isCancelled}
            onClick={(e) => {
              e.stopPropagation();
              if (isCancelled) return;
              if (typeof onOpenSlotModal === 'function') {
                onOpenSlotModal(guest);
              } else if (typeof onSelectSlot === 'function') {
                onSelectSlot(guest);
              } else if (typeof onSelectUserRequest === 'function') {
                onSelectUserRequest(guest);
              }
            }}
            className={`${CARD_ACTION_BTN_BASE} border transition-all disabled:opacity-50 ${
              isSlotSelected
                ? 'bg-gradient-to-r from-slate-900 to-slate-800 text-white border-slate-900 shadow-md shadow-slate-900/15'
                : 'bg-gradient-to-b from-white to-slate-50 hover:from-slate-50 hover:to-slate-100 text-slate-800 border-slate-300/80 shadow-[0_2px_8px_rgba(15,23,42,0.07)] ring-1 ring-inset ring-white'
            }`}
          >
            <Calendar className={`w-4 h-4 shrink-0 ${isSlotSelected ? 'text-white' : 'text-indigo-600'}`} />
            <span>Slot</span>
          </button>

          {/* Signature Detail View Icon Button on the right side of Slot */}
          <button
            type="button"
            disabled={isCancelled}
            onClick={handleDetailsClick}
            className={`${CARD_ICON_BTN_BASE} border border-blue-600 text-blue-600 hover:bg-blue-50/70 shadow-2xs disabled:opacity-50`}
            title="View booking details"
            aria-label="View booking details"
          >
            <Maximize2 className="w-5.5 h-5.5 stroke-[2.2] text-blue-600 shrink-0" />
          </button>
        </div>

        {/* Bottom Right Corner: Quick Action */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
          {/* Quick Action: Accept / Reject UTR (with confirmation modal) OR Approve Request */}
          {!isCancelled && subTab === 'requests' && (!isCheckedIn || isExtensionPending) && (
            hasPendingUtr && (typeof onVerifyPayment === 'function' || onAcceptUtr) ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (typeof onVerifyPayment === 'function') {
                      onVerifyPayment(guest, 'reject');
                    } else if (onRejectRequest) {
                      onRejectRequest(guest);
                    }
                  }}
                  className={`${CARD_ACTION_BTN_BASE} !px-4 sm:!px-5 border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 disabled:opacity-60`}
                  title="Reject submitted UTR payment"
                  aria-label="Reject submitted UTR payment"
                >
                  <X className="w-4.5 h-4.5 stroke-[2.5] shrink-0" />
                  <span>Reject</span>
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (typeof onVerifyPayment === 'function') {
                      onVerifyPayment(guest, 'verify');
                    } else if (onAcceptUtr) {
                      onAcceptUtr(guest);
                    }
                  }}
                  className={`${CARD_ACTION_BTN_BASE} !px-4 sm:!px-5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs disabled:opacity-60`}
                  title="Verify and accept submitted UTR payment"
                  aria-label="Accept submitted UTR payment"
                >
                  <Check className="w-4.5 h-4.5 stroke-[2.6] shrink-0" />
                  <span>{isLoading ? '...' : 'Accept'}</span>
                </button>
              </div>
            ) : isPending && !isAwaitingPayment && !isPendingVerification && onApproveRequest ? (
              <div className="flex items-center gap-6 sm:gap-7">
                {onRejectRequest && (
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRejectRequest(guest);
                    }}
                    className={`${CARD_ICON_BTN_BASE} border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 disabled:opacity-60`}
                    title="Reject booking request"
                    aria-label="Reject booking request"
                  >
                    <X className="w-6.5 h-6.5 stroke-[2.6]" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={(e) => {
                    e.stopPropagation();
                    onApproveRequest(guest);
                  }}
                  className={`${CARD_ICON_BTN_BASE} bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs disabled:opacity-60`}
                  title="Approve booking request"
                  aria-label="Approve booking request"
                >
                  <Check className="w-6.5 h-6.5 stroke-[2.7]" />
                </button>
              </div>
            ) : null
          )}

          {/* Quick Action: Check In */}
          {subTab === 'checkin' && !isCheckedIn && onMarkCheckIn && (
            <button
              type="button"
              disabled={isLoading}
              onClick={(e) => {
                e.stopPropagation();
                onMarkCheckIn(guest);
              }}
              className={`${CARD_ACTION_BTN_BASE} bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs disabled:opacity-60`}
            >
              <Key className="w-4 h-4 stroke-[2.5] shrink-0" />
              <span>{isLoading ? '...' : 'Check In'}</span>
            </button>
          )}

          {/* Quick Action: Settle Remaining Balance (only if not already handled by Check In button) */}
          {isAdvancePartial && remainingBalance > 0 && typeof onSettleBalance === 'function' && !(subTab === 'checkin' && !isCheckedIn && onMarkCheckIn) && (
            <button
              type="button"
              disabled={isLoading}
              onClick={(e) => {
                e.stopPropagation();
                onSettleBalance(guest);
              }}
              className={`${CARD_ACTION_BTN_BASE} bg-amber-600 hover:bg-amber-700 text-white shadow-xs disabled:opacity-60`}
              title={`Verify remaining ₹${remainingBalance.toLocaleString('en-IN')} balance`}
            >
              <ShieldCheck className="w-4 h-4 stroke-[2.3] shrink-0" />
              <span>{subTab === 'paid' ? 'Complete Pay' : 'Verify Rest'}</span>
            </button>
          )}

          {/* Quick Action: Check Out */}
          {subTab === 'checkout' && !isCheckedOut && onMarkCheckOut && (
            <button
              type="button"
              disabled={isLoading}
              onClick={(e) => {
                e.stopPropagation();
                onMarkCheckOut(guest);
              }}
              className={`${CARD_ACTION_BTN_BASE} bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs disabled:opacity-60`}
            >
              <LogOut className="w-4 h-4 stroke-[2.5] shrink-0" />
              <span>{isLoading ? '...' : 'Check Out'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
});

export default VisitedGuestCard;
