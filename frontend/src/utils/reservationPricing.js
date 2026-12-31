import { calculateClientGstQuote } from './gstQuote';

function formatMonthLabel(monthObj) {
  if (!monthObj) return '';
  return (
    monthObj.monthYearShort ||
    (monthObj.monthShort && monthObj.year ? `${monthObj.monthShort} ${monthObj.year}` : '') ||
    monthObj.monthLong ||
    monthObj.monthName ||
    monthObj.label ||
    monthObj.monthKey ||
    ''
  );
}

function parsePriceAmount(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val === undefined || val === null || val === '') return 0;
  return Number(String(val).replace(/[^0-9]/g, '')) || 0;
}

function resolveNumericPrice(selectedRoom, stay, fallbackItem) {
  const roomPrice = parsePriceAmount(selectedRoom?.price);
  if (roomPrice > 0) return roomPrice;

  if (Array.isArray(stay?.roomRates) && stay.roomRates.length > 0 && selectedRoom) {
    const rmType = String(selectedRoom.type || '').trim().toLowerCase();
    const matchedRate = stay.roomRates.find(
      (rr) =>
        (selectedRoom.rateId && rr._id && String(rr._id) === String(selectedRoom.rateId)) ||
        (rmType && rr.type && String(rr.type).trim().toLowerCase() === rmType)
    );
    const ratePrice = parsePriceAmount(matchedRate?.price);
    if (ratePrice > 0) return ratePrice;
  }

  const fallbackPrice = parsePriceAmount(fallbackItem?.price);
  if (fallbackPrice > 0) return fallbackPrice;

  return parsePriceAmount(stay?.price);
}

function resolvePendingDateRange({ isMonthly, pendingBooking, requestedSet, upcomingMonths, allDays }) {
  const unitLabel = isMonthly ? 'Month' : 'Night';
  let count = 1;
  let checkInDate = '';
  let checkOutDate = '';

  if (pendingBooking) {
    const slots = isMonthly ? pendingBooking.bookedMonths : pendingBooking.bookedDates;
    const rawCount = isMonthly ? pendingBooking.durationMonths : pendingBooking.durationDays;
    count = Array.isArray(slots) && slots.length > 0 ? slots.length : Number(rawCount) || 1;

    checkInDate = pendingBooking.checkInDisplay || '';
    checkOutDate = pendingBooking.checkOutDisplay || '';

    const fmtOpts = isMonthly
      ? { month: 'short', year: 'numeric', timeZone: 'UTC' }
      : { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' };

    if (!checkInDate && pendingBooking.checkIn) {
      const inD = new Date(pendingBooking.checkIn);
      if (!isNaN(inD.getTime())) checkInDate = inD.toLocaleDateString('en-IN', fmtOpts);
    }
    if (!checkOutDate && pendingBooking.checkOut) {
      const outD = new Date(pendingBooking.checkOut);
      if (!isNaN(outD.getTime())) checkOutDate = outD.toLocaleDateString('en-IN', fmtOpts);
    }

    if (isMonthly && (!checkInDate || !checkOutDate) && Array.isArray(slots) && slots.length > 0) {
      const findMonth = (mStr) => {
        const match = upcomingMonths.find(
          (m) => m.monthKey === mStr || m.monthYearShort === mStr || m.monthShort === mStr
        );
        return formatMonthLabel(match) || mStr;
      };
      if (!checkInDate) checkInDate = findMonth(slots[0]);
      if (!checkOutDate) checkOutDate = findMonth(slots[slots.length - 1]);
    }
  } else if (requestedSet && requestedSet.size > 0) {
    const sorted = Array.from(requestedSet).sort();
    count = sorted.length;
    if (isMonthly) {
      const firstM = upcomingMonths.find((m) => m.monthKey === sorted[0]);
      const lastM = upcomingMonths.find((m) => m.monthKey === sorted[sorted.length - 1]);
      checkInDate = formatMonthLabel(firstM) || sorted[0];
      checkOutDate = formatMonthLabel(lastM) || sorted[sorted.length - 1];
    } else {
      const fSlot = allDays.find((d) => d.fullISO === sorted[0]);
      const lSlot = allDays.find((d) => d.fullISO === sorted[sorted.length - 1]);
      if (fSlot) checkInDate = `${fSlot.dayName}, ${fSlot.monthDay}`;
      if (lSlot) {
        const nextDateObj = lSlot?.dateObj ? new Date(lSlot.dateObj) : new Date();
        nextDateObj.setDate(nextDateObj.getDate() + 1);
        checkOutDate = `${nextDateObj.toLocaleDateString('en-US', { weekday: 'short' })}, ${nextDateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
      }
    }
  }

  return {
    count,
    durationLabel: `${count} ${count === 1 ? unitLabel : `${unitLabel}s`}`,
    checkInDate: checkInDate || (isMonthly ? 'Start Month' : 'Check-in'),
    checkOutDate: checkOutDate || (isMonthly ? 'End Month' : 'Check-out'),
  };
}

/**
 * Formats check-in -> check-out summary label for both monthly and nightly stays.
 */
export function formatRangeSummary(details, isMonthly) {
  if (!details) return '';
  const normalizePart = (val) => {
    if (!val) return '';
    const str = String(val).trim();
    if (isMonthly) {
      return str.replace(/^\d+(?:st|nd|rd|th)?\s+/i, '').trim();
    }
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    }
    const noWeekday = str.replace(/^[A-Za-z]{3},\s*/, '').replace(/\s+\d{4}$/, '').trim();
    const m = noWeekday.match(/^([A-Za-z]{3})\s+(\d{1,2})$/);
    return m ? `${m[2]} ${m[1]}` : noWeekday;
  };
  const startLabel = normalizePart(details.checkInDate);
  const endLabel = normalizePart(details.checkOutDate);
  if (startLabel && endLabel) {
    return startLabel === endLabel ? startLabel : `${startLabel} - ${endLabel}`;
  }
  return details.durationLabel || '';
}

/**
 * Computes active slot selection or pending reservation pricing & date details.
 */
export function computeReservationDetails({
  isMonthly = false,
  sortedSelectedMonths = [],
  upcomingMonths = [],
  sortedSelected = [],
  allDays = [],
  selectedRoom = null,
  stay = null,
  isHost = false,
  pendingBooking = null,
  userRequestedMonths,
  userRequestedSlots,
  personCount = 1,
  isPerPerson = false,
  selectedFoodPlan = null,
}) {
  if (isMonthly && sortedSelectedMonths.length > 0 && upcomingMonths.length > 0) {
    const firstM = upcomingMonths[sortedSelectedMonths[0]];
    const lastM = upcomingMonths[sortedSelectedMonths[sortedSelectedMonths.length - 1]];
    if (firstM && lastM) {
      const unitPrice = resolveNumericPrice(selectedRoom, stay);
      const count = sortedSelectedMonths.length;
      const safePersons = Math.max(1, Number(personCount) || 1);
      const roomTotal = unitPrice * count * (isPerPerson ? safePersons : 1);
      const foodUnitPrice = selectedFoodPlan?.times ? parsePriceAmount(selectedFoodPlan.price) : 0;
      const foodTotal = foodUnitPrice > 0 ? foodUnitPrice * count * safePersons : 0;
      const gstQuote = calculateClientGstQuote({
        stay,
        unitRentRupees: unitPrice * (isPerPerson ? safePersons : 1),
        roomsCount: 1,
        nightsCount: count,
        foodAmountRupees: foodTotal,
        isMonthly: true,
      });
      const totalPrice = gstQuote.finalAmountPayable;
      const personBreakdown = isPerPerson && safePersons > 1 ? ` × ${safePersons} persons` : '';
      const foodBreakdown = foodTotal > 0 ? ` + ₹${foodTotal.toLocaleString('en-IN')} Food (${selectedFoodPlan.times})` : '';
      return {
        isMonthly: true,
        isPending: false,
        durationLabel: `${count} ${count === 1 ? 'Month' : 'Months'}`,
        checkInDate: formatMonthLabel(firstM),
        checkInTime: '12:00 PM',
        checkOutDate: formatMonthLabel(lastM),
        checkOutTime: '11:59 AM',
        priceBreakdown: `₹${unitPrice.toLocaleString('en-IN')} × ${count} month${count > 1 ? 's' : ''}${personBreakdown}${foodBreakdown}`,
        unitPrice,
        totalPrice,
        gstQuote,
      };
    }
  }

  if (!isMonthly && sortedSelected.length > 0 && allDays.length > 0) {
    const firstSlot = allDays[sortedSelected[0]];
    const lastSlot = allDays[sortedSelected[sortedSelected.length - 1]];
    if (firstSlot && lastSlot) {
      const nextDateObj = lastSlot?.dateObj ? new Date(lastSlot.dateObj) : new Date();
      nextDateObj.setDate(nextDateObj.getDate() + 1);
      const nextDayName = nextDateObj.toLocaleDateString('en-US', { weekday: 'short' });
      const nextMonthDay = nextDateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const unitPrice = resolveNumericPrice(selectedRoom, stay);
      const count = sortedSelected.length;
      const safePersons = Math.max(1, Number(personCount) || 1);
      const roomTotal = unitPrice * count * (isPerPerson ? safePersons : 1);
      const foodUnitPrice = selectedFoodPlan?.times ? parsePriceAmount(selectedFoodPlan.price) : 0;
      const foodTotal = foodUnitPrice > 0 ? foodUnitPrice * safePersons : 0;
      const gstQuote = calculateClientGstQuote({
        stay,
        unitRentRupees: unitPrice * (isPerPerson ? safePersons : 1),
        roomsCount: 1,
        nightsCount: count,
        foodAmountRupees: foodTotal,
        isMonthly: false,
      });
      const totalPrice = gstQuote.finalAmountPayable;
      const personBreakdown = isPerPerson && safePersons > 1 ? ` × ${safePersons} persons` : '';
      const foodBreakdown = foodTotal > 0 ? ` + ₹${foodTotal.toLocaleString('en-IN')} Food (${selectedFoodPlan.times})` : '';

      return {
        isMonthly: false,
        isPending: false,
        durationLabel: `${count} ${count === 1 ? 'Night' : 'Nights'}`,
        checkInDate: `${firstSlot.dayName}, ${firstSlot.monthDay ? firstSlot.monthDay.replace('Sep', 'Sept') : ''}`,
        checkInTime: '12:00 PM',
        checkOutDate: `${nextDayName}, ${nextMonthDay ? nextMonthDay.replace('Sep', 'Sept') : ''}`,
        checkOutTime: '11:59 AM',
        priceBreakdown: `₹${unitPrice.toLocaleString('en-IN')} × ${count} night${count > 1 ? 's' : ''}${personBreakdown}${foodBreakdown}`,
        unitPrice,
        totalPrice,
        gstQuote,
      };
    }
  }

  const requestedSet = isMonthly ? userRequestedMonths : userRequestedSlots;
  if (!isHost && (pendingBooking || (requestedSet && requestedSet.size > 0))) {
    const unitPrice = resolveNumericPrice(selectedRoom, stay, pendingBooking);
    const { count, durationLabel, checkInDate, checkOutDate } = resolvePendingDateRange({
      isMonthly,
      pendingBooking,
      requestedSet,
      upcomingMonths,
      allDays,
    });

    const pendingPersons = Math.max(1, Number(pendingBooking?.personCount || personCount) || 1);
    const totalPrice = pendingBooking?.totalAmount
      ? Number(pendingBooking.totalAmount)
      : unitPrice * count * (isPerPerson ? pendingPersons : 1);
    const unitText = isMonthly ? 'month' : 'night';
    const personBreakdown = isPerPerson && pendingPersons > 1 ? ` × ${pendingPersons} persons` : '';

    return {
      isMonthly,
      isPending: true,
      durationLabel,
      checkInDate,
      checkInTime: '12:00 PM',
      checkOutDate,
      checkOutTime: '11:59 AM',
      priceBreakdown: `₹${unitPrice.toLocaleString('en-IN')} × ${count} ${unitText}${count > 1 ? 's' : ''}${personBreakdown}`,
      unitPrice,
      totalPrice,
      status: pendingBooking?.status || 'Pending Host Approval',
    };
  }

  return null;
}
