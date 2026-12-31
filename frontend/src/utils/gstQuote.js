/**
 * Client-side preview mirror of backend/utils/gstCalculator.js.
 * Authoritative totals always come from POST /api/bookings/quote and POST /api/bookings.
 */

const TAXABLE_HOTEL_TYPES = new Set(['hotel', 'homestay', 'home stay', 'home_stay']);
const NON_TAXABLE_RESIDENTIAL_TYPES = new Set([
  'pg',
  'hostel',
  'flat',
  'apartment',
  'independent room',
  'independent_room',
  'independent',
]);

function toPaise(rupees) {
  const num = Number(rupees);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

function fromPaise(paise) {
  const num = Number(paise);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num) / 100;
}

export function calculateClientGstQuote({
  stay = {},
  unitRentRupees = 0,
  roomsCount = 1,
  nightsCount = 1,
  foodAmountRupees = 0,
  isMonthly = false,
} = {}) {
  const propType = String(stay?.type || stay?.propertyType || stay?.category || '').trim().toLowerCase();
  const cfg = stay?.gstConfig || {};
  const isHotelOrHomestay = TAXABLE_HOTEL_TYPES.has(propType);
  const isResidentialExempt = NON_TAXABLE_RESIDENTIAL_TYPES.has(propType);

  let isTaxable = isHotelOrHomestay && !isMonthly;
  let exemptReason = '';
  if (cfg.isExempt === true) {
    isTaxable = false;
    exemptReason = cfg.exemptReason || 'ADMIN_EXEMPT';
  } else if (isMonthly) {
    isTaxable = false;
    exemptReason = 'MONTHLY_RESIDENTIAL_EXEMPT';
  } else if (isResidentialExempt) {
    isTaxable = false;
    exemptReason = 'CATEGORY_EXEMPT';
  } else if (cfg.enabled === false) {
    isTaxable = false;
    exemptReason = cfg.exemptReason || 'TAX_DISABLED_BY_ADMIN';
  }

  const safeRooms = Math.max(1, Number(roomsCount) || 1);
  const safeNights = Math.max(1, Number(nightsCount) || 1);
  const rentPaise = toPaise(unitRentRupees);
  const foodPaise = toPaise(foodAmountRupees);
  const supplyType = String(cfg.supplyType || 'INTRA_STATE').toUpperCase() === 'INTER_STATE'
    ? 'INTER_STATE'
    : 'INTRA_STATE';

  const lineCount = safeRooms * safeNights;
  const roomSubtotalPaise = rentPaise * lineCount;

  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;
  let gstRate = 0;

  if (isTaxable && rentPaise > 0) {
    const slabBps = rentPaise <= 750000 ? 500 : 1800;
    gstRate = slabBps / 100;
    if (supplyType === 'INTER_STATE') {
      igstPaise = Math.round((rentPaise * slabBps) / 10000) * lineCount;
    } else {
      const perLineHalf = Math.round((rentPaise * (slabBps / 2)) / 10000);
      cgstPaise = perLineHalf * lineCount;
      sgstPaise = perLineHalf * lineCount;
    }
  }

  const totalGstPaise = cgstPaise + sgstPaise + igstPaise;
  const finalPaise = roomSubtotalPaise + foodPaise + totalGstPaise;

  return {
    isMonthly: Boolean(isMonthly),
    isTaxable,
    exemptReason,
    supplyType,
    roomsCount: safeRooms,
    nightsCount: safeNights,
    roomRentPerNight: fromPaise(rentPaise),
    roomSubtotal: fromPaise(roomSubtotalPaise),
    foodAmount: fromPaise(foodPaise),
    gstRate,
    effectiveGstRate: gstRate,
    cgstRate: isTaxable && supplyType !== 'INTER_STATE' ? gstRate / 2 : 0,
    cgstAmount: fromPaise(cgstPaise),
    sgstRate: isTaxable && supplyType !== 'INTER_STATE' ? gstRate / 2 : 0,
    sgstAmount: fromPaise(sgstPaise),
    igstRate: isTaxable && supplyType === 'INTER_STATE' ? gstRate : 0,
    igstAmount: fromPaise(igstPaise),
    totalGst: fromPaise(totalGstPaise),
    finalAmountPayable: fromPaise(finalPaise),
  };
}

/**
 * Returns the GST-inclusive per-night display price for Hotel/HomeStay per-night rooms.
 * Monthly rooms and exempt property types are returned unchanged.
 */
export function getGstInclusivePerNightDisplayPrice(stay, unitRentRupees, isPerNight) {
  const base = Number(unitRentRupees || 0);
  if (!isPerNight || !Number.isFinite(base) || base <= 0) return base;
  const quote = calculateClientGstQuote({
    stay,
    unitRentRupees: base,
    roomsCount: 1,
    nightsCount: 1,
    isMonthly: false,
  });
  return quote.isTaxable ? quote.finalAmountPayable : base;
}
