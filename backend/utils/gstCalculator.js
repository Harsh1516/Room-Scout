/**
 * Authoritative Server-Side GST & Accommodation Price Calculator (Paise-Exact)
 *
 * Rules:
 * - Never trust frontend totals.
 * - All monetary math is performed in integer paise (1 INR = 100 paise) with consistent half-up rounding.
 * - Taxable accommodation (Hotel / HomeStay nightly stays):
 *     - Taxable nightly room rent <= ₹7,500 => 5% GST (Intra-state: CGST 2.5% + SGST 2.5%; Inter-state: IGST 5%)
 *     - Taxable nightly room rent > ₹7,500  => 18% GST (Intra-state: CGST 9% + SGST 9%; Inter-state: IGST 18%)
 * - Never use the entire booking subtotal to determine the GST slab; evaluate per room per night.
 * - Non-hotel/homestay categories (PG, Hostel, Flat, Independent Room) and monthly bookings are exempt
 *   unless explicitly configured via admin-approved GST rules.
 * - Unregistered hosts are NOT automatically treated as tax-exempt for platform bookings.
 * - Place of supply for immovable accommodation is the property's state, never the guest's home state.
 */

import crypto from 'crypto';

export const GST_ENGINE_VERSION = '2026.1';
export const DEFAULT_RULE_SET_ID = 'IN_ACCOMMODATION_GST_2026_V1';
export const NIGHTLY_SLAB_THRESHOLD_PAISE = 7500 * 100; // ₹7,500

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

export function toPaise(rupees) {
  const num = Number(rupees);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise) {
  const num = Number(paise);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num) / 100;
}

export function parseRupeeValue(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
  if (val === undefined || val === null || val === '') return 0;
  const parsed = Number(String(val).replace(/[^0-9.]/g, ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function normalizePropertyType(typeStr) {
  return String(typeStr || '').trim().toLowerCase();
}

function normalizeSupplyType(rawSupplyType, supplierState, placeOfSupplyState) {
  const explicit = String(rawSupplyType || '').trim().toUpperCase();
  if (explicit === 'INTRA_STATE' || explicit === 'INTER_STATE') {
    return explicit;
  }
  if (explicit && explicit !== 'AUTO') {
    return 'UNKNOWN';
  }
  const sState = String(supplierState || '').trim().toLowerCase();
  const posState = String(placeOfSupplyState || supplierState || '').trim().toLowerCase();
  if (sState && posState && sState !== posState) {
    return 'INTER_STATE';
  }
  return 'INTRA_STATE';
}

export function getNightlyGstSlabBps(nightlyRentPaise) {
  if (!Number.isFinite(nightlyRentPaise) || nightlyRentPaise <= 0) return 0;
  return nightlyRentPaise <= NIGHTLY_SLAB_THRESHOLD_PAISE ? 500 : 1800; // 500 bps = 5%, 1800 bps = 18%
}

/**
 * Resolves admin-approved GST eligibility & configuration for a stay.
 */
export function resolveStayTaxPolicy({
  stay = {},
  isMonthly = false,
  checkInDate = null,
  platformGstPolicy = null,
  taxConfigOverride = null,
} = {}) {
  const stayCfg = stay?.gstConfig || {};
  const merged = {
    ...(platformGstPolicy || {}),
    ...(stayCfg || {}),
    ...(taxConfigOverride || {}),
  };

  const propType = normalizePropertyType(stay?.type || stay?.propertyType || stay?.category);
  const isHotelOrHomestay = TAXABLE_HOTEL_TYPES.has(propType);
  const isKnownResidentialExempt = NON_TAXABLE_RESIDENTIAL_TYPES.has(propType);

  // Explicit admin exemption
  if (merged.isExempt === true) {
    return {
      taxStatus: 'EXEMPT',
      isTaxable: false,
      exemptReason: merged.exemptReason || 'ADMIN_EXEMPT',
      supplyType: 'INTRA_STATE',
      placeOfSupplyState: String(stay?.state || merged.placeOfSupplyState || '').trim(),
      liabilityParty: merged.liabilityParty || 'EXEMPT',
      ruleSetId: merged.ruleSetId || DEFAULT_RULE_SET_ID,
      effectiveFrom: merged.effectiveFrom || null,
    };
  }

  // Monthly residential stays are exempt unless explicitly enabled
  if (isMonthly && merged.enableForMonthly !== true) {
    return {
      taxStatus: 'EXEMPT',
      isTaxable: false,
      exemptReason: 'MONTHLY_RESIDENTIAL_EXEMPT',
      supplyType: 'INTRA_STATE',
      placeOfSupplyState: String(stay?.state || '').trim(),
      liabilityParty: 'EXEMPT',
      ruleSetId: merged.ruleSetId || DEFAULT_RULE_SET_ID,
      effectiveFrom: merged.effectiveFrom || null,
    };
  }

  // Non-hotel categories (PG, Flat, Independent Room) are NOT auto-taxed
  if (isKnownResidentialExempt && merged.enableForResidential !== true) {
    return {
      taxStatus: 'EXEMPT',
      isTaxable: false,
      exemptReason: 'CATEGORY_EXEMPT',
      supplyType: 'INTRA_STATE',
      placeOfSupplyState: String(stay?.state || '').trim(),
      liabilityParty: 'EXEMPT',
      ruleSetId: merged.ruleSetId || DEFAULT_RULE_SET_ID,
      effectiveFrom: merged.effectiveFrom || null,
    };
  }

  // Unknown property category with no explicit tax config => fail safely as UNKNOWN_CONFIG (0 tax, flagged)
  if (!isHotelOrHomestay && !isKnownResidentialExempt && merged.enabled !== true) {
    return {
      taxStatus: 'UNKNOWN_CONFIG',
      isTaxable: false,
      exemptReason: 'UNKNOWN_CATEGORY_TAX_CONFIG',
      supplyType: 'INTRA_STATE',
      placeOfSupplyState: String(stay?.state || '').trim(),
      liabilityParty: 'UNCONFIGURED',
      ruleSetId: merged.ruleSetId || DEFAULT_RULE_SET_ID,
      effectiveFrom: merged.effectiveFrom || null,
    };
  }

  // Admin explicitly disabled GST for this stay/platform
  if (merged.enabled === false) {
    return {
      taxStatus: 'EXEMPT',
      isTaxable: false,
      exemptReason: merged.exemptReason || 'TAX_DISABLED_BY_ADMIN',
      supplyType: 'INTRA_STATE',
      placeOfSupplyState: String(stay?.state || '').trim(),
      liabilityParty: 'EXEMPT',
      ruleSetId: merged.ruleSetId || DEFAULT_RULE_SET_ID,
      effectiveFrom: merged.effectiveFrom || null,
    };
  }

  // Effective date check
  if (merged.effectiveFrom && checkInDate) {
    const eff = new Date(merged.effectiveFrom);
    const cin = new Date(checkInDate);
    if (!isNaN(eff.getTime()) && !isNaN(cin.getTime()) && cin < eff) {
      return {
        taxStatus: 'EXEMPT',
        isTaxable: false,
        exemptReason: 'BEFORE_EFFECTIVE_DATE',
        supplyType: 'INTRA_STATE',
        placeOfSupplyState: String(stay?.state || '').trim(),
        liabilityParty: 'EXEMPT',
        ruleSetId: merged.ruleSetId || DEFAULT_RULE_SET_ID,
        effectiveFrom: merged.effectiveFrom,
      };
    }
  }

  // Immovable property: place of supply is always property's state, never guest's home state
  const placeOfSupplyState = String(stay?.state || merged.placeOfSupplyState || '').trim();
  const supplierState = String(merged.supplierState || placeOfSupplyState).trim();
  const supplyType = normalizeSupplyType(merged.supplyType, supplierState, placeOfSupplyState);

  if (supplyType === 'UNKNOWN') {
    return {
      taxStatus: 'UNKNOWN_CONFIG',
      isTaxable: false,
      exemptReason: 'UNKNOWN_SUPPLY_TYPE',
      supplyType: 'UNKNOWN',
      placeOfSupplyState,
      liabilityParty: 'UNCONFIGURED',
      ruleSetId: merged.ruleSetId || DEFAULT_RULE_SET_ID,
      effectiveFrom: merged.effectiveFrom || null,
    };
  }

  // Unregistered hosts are NOT automatically exempt for platform bookings
  const hasGstin = Boolean(String(merged.gstin || '').trim());
  const liabilityParty =
    merged.liabilityParty || (hasGstin ? 'HOST' : 'PLATFORM_ECO');

  return {
    taxStatus: 'TAXABLE',
    isTaxable: true,
    exemptReason: '',
    supplyType,
    placeOfSupplyState,
    supplierState,
    hostRegistered: hasGstin,
    liabilityParty,
    ruleSetId: merged.ruleSetId || DEFAULT_RULE_SET_ID,
    effectiveFrom: merged.effectiveFrom || null,
  };
}

/**
 * Computes exact paise-based room subtotal, per-room-per-night GST, and final total.
 *
 * @param {Object} params
 * @param {Object} params.stay - Stay document (with type, state, gstConfig, etc.)
 * @param {Array}  params.roomNights - Array of { roomNumber, roomType, nightDate, rentRupees }
 *                                     OR omit and pass unitRentRupees + roomsCount + nightsCount.
 * @param {number} params.unitRentRupees - Uniform nightly/monthly rent if roomNights not provided
 * @param {number} params.roomsCount - Number of rooms (default 1)
 * @param {number} params.nightsCount - Number of nights/months (default 1)
 * @param {number} params.foodAmountRupees - Optional food plan total in rupees (default 0)
 * @param {boolean} params.isMonthly - Whether booking is monthly
 * @param {Date|string} params.checkInDate - Check-in date for effective-date checks
 * @param {Object} params.platformGstPolicy - Optional admin-configured platform GST policy
 * @param {Object} params.taxConfigOverride - Optional per-call tax rule override (for tests/admin)
 */
export function calculateStayGstQuote({
  stay = {},
  roomNights = null,
  unitRentRupees = 0,
  roomsCount = 1,
  nightsCount = 1,
  foodAmountRupees = 0,
  isMonthly = false,
  checkInDate = null,
  platformGstPolicy = null,
  taxConfigOverride = null,
} = {}) {
  const policy = resolveStayTaxPolicy({
    stay,
    isMonthly,
    checkInDate,
    platformGstPolicy,
    taxConfigOverride,
  });

  // Expand uniform inputs into (room, night) items if explicit roomNights not passed
  const safeRooms = Math.max(1, Number(roomsCount) || 1);
  const safeNights = Math.max(1, Number(nightsCount) || 1);
  const expandedItems = Array.isArray(roomNights) && roomNights.length > 0
    ? roomNights.map((item, idx) => ({
        roomNumber: String(item.roomNumber || `Room-${idx + 1}`),
        roomType: String(item.roomType || 'Standard'),
        nightDate: String(item.nightDate || ''),
        rentPaise: toPaise(parseRupeeValue(item.rentRupees ?? item.price ?? 0)),
      }))
    : (() => {
        const rentPaise = toPaise(parseRupeeValue(unitRentRupees));
        const items = [];
        for (let r = 0; r < safeRooms; r += 1) {
          for (let n = 0; n < safeNights; n += 1) {
            items.push({
              roomNumber: `Room-${r + 1}`,
              roomType: 'Standard',
              nightDate: '',
              rentPaise,
            });
          }
        }
        return items;
      })();

  let roomSubtotalPaise = 0;
  let totalCgstPaise = 0;
  let totalSgstPaise = 0;
  let totalIgstPaise = 0;
  let totalGstPaise = 0;
  const slabRatesUsed = new Set();

  const lineItems = expandedItems.map((item) => {
    roomSubtotalPaise += item.rentPaise;

    if (!policy.isTaxable || item.rentPaise <= 0) {
      return {
        roomNumber: item.roomNumber,
        roomType: item.roomType,
        nightDate: item.nightDate,
        roomRent: fromPaise(item.rentPaise),
        gstRate: 0,
        cgst: 0,
        sgst: 0,
        igst: 0,
        totalGst: 0,
      };
    }

    const slabBps = getNightlyGstSlabBps(item.rentPaise);
    slabRatesUsed.add(slabBps / 100);

    let cgstPaise = 0;
    let sgstPaise = 0;
    let igstPaise = 0;

    if (policy.supplyType === 'INTER_STATE') {
      igstPaise = Math.round((item.rentPaise * slabBps) / 10000);
    } else {
      const halfBps = slabBps / 2;
      cgstPaise = Math.round((item.rentPaise * halfBps) / 10000);
      sgstPaise = cgstPaise;
    }

    const lineGstPaise = cgstPaise + sgstPaise + igstPaise;
    totalCgstPaise += cgstPaise;
    totalSgstPaise += sgstPaise;
    totalIgstPaise += igstPaise;
    totalGstPaise += lineGstPaise;

    return {
      roomNumber: item.roomNumber,
      roomType: item.roomType,
      nightDate: item.nightDate,
      roomRent: fromPaise(item.rentPaise),
      gstRate: slabBps / 100,
      cgst: fromPaise(cgstPaise),
      sgst: fromPaise(sgstPaise),
      igst: fromPaise(igstPaise),
      totalGst: fromPaise(lineGstPaise),
    };
  });

  const foodAmountPaise = toPaise(parseRupeeValue(foodAmountRupees));
  const finalTotalPaise = roomSubtotalPaise + foodAmountPaise + totalGstPaise;

  const uniqueRates = Array.from(slabRatesUsed);
  const singleSlabRate = uniqueRates.length === 1 ? uniqueRates[0] : null;
  const effectiveGstRate =
    roomSubtotalPaise > 0
      ? Math.round((totalGstPaise / roomSubtotalPaise) * 10000) / 100
      : 0;

  const cgstRate =
    policy.isTaxable && policy.supplyType !== 'INTER_STATE' && singleSlabRate !== null
      ? singleSlabRate / 2
      : 0;
  const sgstRate =
    policy.isTaxable && policy.supplyType !== 'INTER_STATE' && singleSlabRate !== null
      ? singleSlabRate / 2
      : 0;
  const igstRate =
    policy.isTaxable && policy.supplyType === 'INTER_STATE' && singleSlabRate !== null
      ? singleSlabRate
      : 0;

  const resolvedRoomsCount =
    Array.isArray(roomNights) && roomNights.length > 0
      ? new Set(lineItems.map((i) => i.roomNumber)).size
      : safeRooms;
  const resolvedNightsCount =
    Array.isArray(roomNights) && roomNights.length > 0
      ? Math.max(1, Math.round(lineItems.length / Math.max(1, resolvedRoomsCount)))
      : safeNights;
  const avgRoomRentPerNight =
    lineItems.length > 0 ? fromPaise(Math.round(roomSubtotalPaise / lineItems.length)) : 0;

  const quotePayload = {
    version: GST_ENGINE_VERSION,
    ruleSetId: policy.ruleSetId,
    isMonthly: Boolean(isMonthly),
    isTaxable: policy.isTaxable,
    taxStatus: policy.taxStatus,
    exemptReason: policy.exemptReason,
    supplyType: policy.supplyType,
    placeOfSupplyState: policy.placeOfSupplyState,
    liabilityParty: policy.liabilityParty,
    roomsCount: resolvedRoomsCount,
    nightsCount: resolvedNightsCount,
    roomRentPerNight: avgRoomRentPerNight,
    hasMixedRates: uniqueRates.length > 1,
    roomSubtotal: fromPaise(roomSubtotalPaise),
    foodAmount: fromPaise(foodAmountPaise),
    gstRate: singleSlabRate !== null ? singleSlabRate : effectiveGstRate,
    effectiveGstRate,
    cgstRate,
    cgstAmount: fromPaise(totalCgstPaise),
    sgstRate,
    sgstAmount: fromPaise(totalSgstPaise),
    igstRate,
    igstAmount: fromPaise(totalIgstPaise),
    totalGst: fromPaise(totalGstPaise),
    finalAmountPayable: fromPaise(finalTotalPaise),
    paise: {
      roomSubtotal: roomSubtotalPaise,
      foodAmount: foodAmountPaise,
      cgst: totalCgstPaise,
      sgst: totalSgstPaise,
      igst: totalIgstPaise,
      totalGst: totalGstPaise,
      finalAmountPayable: finalTotalPaise,
    },
    lineItems,
  };

  const quoteHash = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        v: quotePayload.version,
        r: quotePayload.ruleSetId,
        sub: roomSubtotalPaise,
        food: foodAmountPaise,
        gst: totalGstPaise,
        tot: finalTotalPaise,
        st: policy.taxStatus,
        sup: policy.supplyType,
      })
    )
    .digest('hex')
    .slice(0, 16);

  return {
    ...quotePayload,
    quoteHash,
  };
}
