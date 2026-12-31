import { emitToHost, emitToAdmin, emitToGlobal } from '../services/socketService.js';
import { invalidateStayCache } from '../utils/stayCache.js';
/**
 * Intelligently extracts the credited deposit amount from a bank statement line
 */
export function extractCreditAmountFromLine(line, utr) {
  if (!line || typeof line !== 'string') return null;

  // 1. Try CSV / TSV / Delimited splitting
  const delimiter = line.includes('\t') ? '\t' : ',';
  const parts = line.split(delimiter).map((p) => p.trim().replace(/^["']|["']$/g, ''));

  if (parts.length >= 3) {
    const descIdx = parts.findIndex((p) => p.includes(utr));
    const searchParts = descIdx >= 0 ? parts.slice(descIdx + 1) : parts;

    const candidates = [];
    for (let i = 0; i < searchParts.length; i++) {
      const col = searchParts[i];
      const clean = col.replace(/,/g, '');
      if (
        /^\d+(?:\.\d{1,2})?$/.test(clean) &&
        clean !== utr &&
        clean.length <= 10 &&
        !col.includes('/') &&
        !col.includes('-')
      ) {
        const val = parseFloat(clean);
        if (val > 0) candidates.push({ idx: i, val });
      }
    }

    if (candidates.length === 1) return candidates[0].val;
    if (candidates.length >= 2) {
      // Last column is closing balance; transaction credit is before it
      return candidates[candidates.length - 2].val;
    }
  }

  // 2. Strip UTR and dates so they are never mistaken for amounts
  let cleanedLine = line;
  if (utr) cleanedLine = cleanedLine.split(utr).join(' ');
  cleanedLine = cleanedLine
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{1,2}\s+[A-Za-z]{3}\s+\d{2,4}\b/g, ' ');

  // 3. Extract all decimal currency numbers (including glued table columns like NAME200.00 or +200.00)
  const decimalMatches = [...cleanedLine.matchAll(/(?<![\d.])(\d{1,3}(?:,\d{3})*\.\d{2}|\d+\.\d{2})(?![\d])/g)]
    .map((m) => parseFloat(m[1].replace(/,/g, '')))
    .filter((v) => !isNaN(v) && v > 0);

  // Typical bank row: [Amount(INR), Balance(INR)] -> Amount(INR) is the first amount
  if (decimalMatches.length >= 2) {
    return decimalMatches[0];
  }

  // 3b. If Amount(INR) has 0 or 1 decimal places (e.g. "20" or "20.0") while Balance has 2 decimals ("55.81"),
  // strip slash-separated narration tokens (UPI/...) and @ handles, then extract all amounts
  const strippedNarration = cleanedLine
    .replace(/\S*\/\S*/g, ' ')
    .replace(/\S*@\S*/g, ' ');
  const allAmounts = [...strippedNarration.matchAll(/(?<![\d.])(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(?![\d.])/g)]
    .map((m) => parseFloat(m[1].replace(/,/g, '')))
    .filter((v) => !isNaN(v) && v > 0 && v < 10000000);

  if (allAmounts.length >= 2) {
    return allAmounts[0];
  }

  if (decimalMatches.length === 1) {
    const onlyVal = decimalMatches[0];
    const hasCrBalanceSuffix = new RegExp(`${String(onlyVal).replace('.', '\\.')}\\s*(?:Cr|Dr)\\b`, 'i').test(cleanedLine);
    if (!hasCrBalanceSuffix) return onlyVal;
  }

  // 4. Fallback: explicit currency prefix (INR / Rs. / ₹)
  const currMatch = cleanedLine.match(/(?:INR|Rs\.?|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
  if (currMatch) {
    const num = parseFloat(currMatch[1].replace(/,/g, ''));
    if (!isNaN(num) && num > 0 && String(Math.floor(num)).length <= 8) return num;
  }

  return null;
}

export function extractDateFromLine(line) {
  if (!line || typeof line !== 'string') return '';
  const dateMatch = line.match(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/);
  return dateMatch ? dateMatch[1] : '';
}

import mongoose from 'mongoose';
import QRCode from 'qrcode';
import jwt from 'jsonwebtoken';
import { Host } from '../models/Host.js';
import { Stay } from '../models/Stay.js';
import { PlatformPaymentSettings } from '../models/PlatformPaymentSettings.js';
import { HostSubscriptionPayment } from '../models/HostSubscriptionPayment.js';
import { HostNightlyBilling } from '../models/HostNightlyBilling.js';
import { NightlyBillPayment } from '../models/NightlyBillPayment.js';
import {
  NIGHTLY_RATE_INR,
  getConfiguredNightlyRate,
  isNightlyBillingPropertyType,
  getBillingMonthKey,
  syncNightlyBillingHostActiveState,
} from '../services/nightlyBillingService.js';
import { uploadSecureImage } from '../utils/imageSecurity.js';
import {
  sendSubscriptionRequestToAdminEmail,
  sendSubscriptionActivatedToHostEmail,
  sendSubscriptionRejectedToHostEmail,
  getPublicClientBaseUrl,
} from '../services/emailService.js';

// Helper: Calculate dynamic room-based subscription plans based on property type and room count
export function calculateSubscriptionPlans({
  propertyType = 'PG',
  roomCount = 1,
  propertyPricing = {},
  discounts = {},
} = {}) {
  const normalizedType = String(propertyType || 'PG').trim();
  const validRates = {
    PG: 10,
    Hotel: 50,
    HomeStay: 50,
    Flat: 25,
    'Independent Room': 20,
    ...Object.fromEntries(
      Object.entries(propertyPricing || {}).filter(([, v]) => v !== undefined && v !== null)
    ),
  };

  // Find matching rate (case-insensitive fallback)
  let rate = validRates[normalizedType];
  if (rate === undefined || rate === null) {
    const matchKey = Object.keys(validRates).find(
      (k) => k.toLowerCase() === normalizedType.toLowerCase()
    );
    rate = matchKey ? validRates[matchKey] : validRates.PG ?? 10;
  }
  const cleanRate = Math.max(0, Number(rate) || 0);
  const rooms = Math.max(1, Number(roomCount) || 1);

  const monthlyBase = rooms * cleanRate;

  const dQuarterly = 0;
  const dHalfYearly = 0;

  const price1Mo = monthlyBase;
  const price3Mo = Math.round(monthlyBase * 3 * (1 - dQuarterly / 100));
  const price6Mo = Math.round(monthlyBase * 6 * (1 - dHalfYearly / 100));

  return {
    propertyType: normalizedType,
    roomCount: rooms,
    ratePerRoom: cleanRate,
    monthlyBase,
    discounts: {
      quarterly: dQuarterly,
      halfYearly: dHalfYearly,
    },
    plans: [
      {
        code: 'monthly',
        label: '1 Month',
        durationMonths: 1,
        price: price1Mo,
        discountPercent: 0,
        originalPrice: price1Mo,
        perMonthPrice: price1Mo,
        isActive: true,
      },
      {
        code: 'quarterly',
        label: '3 Months',
        durationMonths: 3,
        price: price3Mo,
        discountPercent: dQuarterly,
        originalPrice: monthlyBase * 3,
        perMonthPrice: Math.round(price3Mo / 3),
        isActive: true,
      },
      {
        code: 'halfYearly',
        label: '6 Months',
        durationMonths: 6,
        price: price6Mo,
        discountPercent: dHalfYearly,
        originalPrice: monthlyBase * 6,
        perMonthPrice: Math.round(price6Mo / 6),
        isActive: true,
      },
    ],
  };
}

// Helper: Calculate expiration date adding months (30.44 days per month standard)
export function calculateExpirationDate(startDate, durationMonths) {
  const d = new Date(startDate);
  const targetMonth = d.getMonth() + Number(durationMonths);
  d.setMonth(targetMonth);
  return d;
}

// Helper: Format subscription validity date (e.g. "1 June 27")
export function formatValidityDate(dateVal) {
  if (!dateVal) return 'N/A';
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return String(dateVal);
  const day = d.getDate();
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const month = months[d.getMonth()];
  const year = String(d.getFullYear()).slice(-2);
  return `${day} ${month} ${year}`;
}

// Helper: Build standard UPI intent URI
export function buildPlatformUpiUri({ upiId, payeeName, amount, hostNote = '' }) {
  if (!upiId) return '';
  const params = new URLSearchParams();
  params.append('pa', upiId.trim());
  if (payeeName) params.append('pn', payeeName.trim());
  if (amount && Number(amount) > 0) params.append('am', String(Number(amount)));
  params.append('cu', 'INR');
  if (hostNote) params.append('tn', hostNote.slice(0, 50));
  return `upi://pay?${params.toString()}`;
}

// Helper: Retain only the latest 3 rejected records cleanly; never delete PENDING/VERIFIED UTR records so uniqueness remains enforced
export async function pruneHostSubscriptionHistory(hostId) {
  if (!hostId) return;
  try {
    const allRecords = await HostSubscriptionPayment.find({ hostId })
      .sort({ createdAt: -1 })
      .select('_id status')
      .lean();

    if (allRecords.length > 3) {
      const idsToDelete = allRecords
        .slice(3)
        .filter((r) => r.status === 'REJECTED')
        .map((r) => r._id);
      if (idsToDelete.length > 0) {
        await HostSubscriptionPayment.deleteMany({ _id: { $in: idsToDelete } });
      }
    }
  } catch (err) {
    console.error('Error pruning host subscription history:', err.message);
  }
}

// @desc    Get platform subscription plans and platform UPI details
// @route   GET /api/subscriptions/plans
// @access  Public / Host
export async function getSubscriptionPlans(req, res, next) {
  try {
    let settings = await PlatformPaymentSettings.findOne({ key: 'platform' }).lean();
    if (!settings) {
      settings = await PlatformPaymentSettings.create({ key: 'platform' });
      settings = settings.toObject();
    }

    // Determine host propertyType and room count if available
    let hostPropertyType = req.query?.propertyType ? String(req.query.propertyType).trim() : null;
    let hostRoomCount = req.query?.rooms ? Number(req.query.rooms) : null;

    if (!hostPropertyType || !hostRoomCount) {
      try {
        const authHeader = req.headers?.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
          const token = authHeader.split(' ')[1];
          const decoded = jwt.verify(token, process.env.JWT_SECRET || 'stayin_secret_fallback');
          if (decoded && decoded.id) {
            const stay = await Stay.findOne({ hostId: decoded.id }).select('type rooms').lean();
            if (stay) {
              if (!hostPropertyType) hostPropertyType = stay.type || 'PG';
              if (!hostRoomCount) {
                hostRoomCount = Array.isArray(stay.rooms) && stay.rooms.length > 0 ? stay.rooms.length : 1;
              }
            }
          }
        }
      } catch {
        // public or unauthenticated request - continue with defaults
      }
    }

    if (!hostPropertyType) hostPropertyType = 'PG';
    if (!hostRoomCount || hostRoomCount < 1) hostRoomCount = 1;

    const dynamicCalculation = calculateSubscriptionPlans({
      propertyType: hostPropertyType,
      roomCount: hostRoomCount,
      propertyPricing: settings.propertyPricing,
      discounts: settings.discounts,
    });

    let qrCodeDataUrl = '';
    if (settings.upiId) {
      const upiUri = buildPlatformUpiUri({
        upiId: settings.upiId,
        payeeName: settings.payeeName || 'Stay In Platform',
        hostNote: 'Host Subscription',
      });
      try {
        qrCodeDataUrl = await QRCode.toDataURL(upiUri, {
          errorCorrectionLevel: 'M',
          margin: 2,
          width: 320,
          color: { dark: '#030712', light: '#ffffff' },
        });
      } catch (qrErr) {
        console.warn('QR code generation failed:', qrErr.message);
      }
    }

    // Generate dynamic QR code encoding the exact payable amount for each plan
    const plans = await Promise.all(
      dynamicCalculation.plans.map(async (p) => {
        const priceNum = Number(p.price) || 0;
        let planQr = '';
        let planUpiUri = '';
        if (settings.upiId && priceNum > 0) {
          planUpiUri = buildPlatformUpiUri({
            upiId: settings.upiId,
            payeeName: settings.payeeName || 'Stay In Platform',
            amount: priceNum,
            hostNote: `Stay In ${p.label || p.code} Subscription`,
          });
          try {
            planQr = await QRCode.toDataURL(planUpiUri, {
              errorCorrectionLevel: 'M',
              margin: 2,
              width: 320,
              color: { dark: '#030712', light: '#ffffff' },
            });
          } catch (qrErr) {
            console.warn(`Dynamic QR generation failed for plan ${p.code}:`, qrErr.message);
          }
        }
        return {
          ...p,
          price: priceNum,
          upiUri: planUpiUri,
          qrCodeDataUrl: planQr || qrCodeDataUrl,
        };
      })
    );

    return res.json({
      success: true,
      payeeName: settings.payeeName || '',
      upiId: settings.upiId || '',
      mobileNumber: settings.mobileNumber || '',
      qrCodeUrl: settings.qrCodeUrl || qrCodeDataUrl,
      qrCodeDataUrl: qrCodeDataUrl || settings.qrCodeUrl || '',
      paymentInstructions: settings.paymentInstructions || 'Scan QR, pay via UPI, and submit the 12-digit UTR reference number.',
      propertyType: dynamicCalculation.propertyType,
      roomCount: dynamicCalculation.roomCount,
      ratePerRoom: dynamicCalculation.ratePerRoom,
      monthlyBase: dynamicCalculation.monthlyBase,
      propertyPricing: settings.propertyPricing || {
        PG: 10,
        Hotel: 50,
        HomeStay: 50,
        Flat: 25,
        'Independent Room': 20,
      },
      discounts: settings.discounts || { quarterly: 5, halfYearly: 10 },
      plans,
    });
  } catch (error) {
    return next(error);
  }
}

// @desc    Get current host subscription status, linked property, and payment history
// @route   GET /api/subscriptions/my-subscription
// @access  Private (Host)
export async function getHostSubscriptionStatus(req, res, next) {
  try {
    const callerId = req.user?._id;
    const callerEmail = req.user?.email?.toLowerCase().trim();

    const host = await Host.findOne({
      $or: [
        ...(callerId && mongoose.Types.ObjectId.isValid(callerId) ? [{ _id: callerId }] : []),
        ...(callerEmail ? [{ email: callerEmail }] : []),
      ],
    }).lean();

    if (!host) {
      return res.status(404).json({ success: false, message: 'Host account not found.' });
    }

    const stay = await Stay.findOne({ hostId: host._id })
      .select('title propertyName type location city images isPublished subscription roomRates rooms isApproved')
      .lean();

    const isNightlyBilling = isNightlyBillingPropertyType(stay?.type);

    // Check expiration and sync state
    const now = new Date();
    let currentStatus = host.subscription?.status || 'NONE';
    let expiresAt = host.subscription?.expiresAt ? new Date(host.subscription.expiresAt) : null;

    if (isNightlyBilling && (host.status === 'Approved' || stay?.isApproved)) {
      const synced = await syncNightlyBillingHostActiveState(host, stay, now);
      if (synced) {
        currentStatus = synced.isActive ? 'ACTIVE' : 'EXPIRED';
        if (synced.expiresAt) expiresAt = synced.expiresAt;
      }
    } else if (expiresAt && expiresAt <= now && currentStatus === 'ACTIVE') {
      currentStatus = 'EXPIRED';
      await Host.updateOne(
        { _id: host._id },
        { $set: { 'subscription.status': 'EXPIRED' } }
      );
      if (stay) {
        await Stay.updateOne(
          { _id: stay._id },
          { $set: { 'subscription.status': 'EXPIRED', isPublished: false } }
        );
        invalidateStayCache();
      }
    }

    const hasActiveSubscription = currentStatus === 'ACTIVE' && Boolean(expiresAt && expiresAt > now);
    const isApprovedHostOrStay = host.status === 'Approved' || (stay ? Boolean(stay.isApproved) : true);
    const isLive = hasActiveSubscription && isApprovedHostOrStay;
    const daysRemaining = expiresAt && expiresAt > now
      ? Math.max(0, Math.ceil((expiresAt.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)))
      : 0;

    // Ensure host payment history strictly retains only latest 3 records (deleting previous records from DB)
    await pruneHostSubscriptionHistory(host._id);

    // Fetch latest pending payment request
    const pendingPayment = await HostSubscriptionPayment.findOne({
      $or: [{ hostId: host._id }, ...(stay?._id ? [{ stayId: stay._id }] : [])],
      status: 'PENDING',
    })
      .sort({ createdAt: -1 })
      .lean();

    // Fetch recent payment history (strictly latest 3 records)
    let history = await HostSubscriptionPayment.find({
      $or: [{ hostId: host._id }, ...(stay?._id ? [{ stayId: stay._id }] : [])],
    })
      .sort({ createdAt: -1 })
      .limit(3)
      .lean();

    // Self-healing: If host has an active paid subscription or verified plan, but no payment history record exists
    // (e.g. direct admin activation, legacy record, or deleted request), auto-create and persist verified payment record!
    // Skip for free launch offer plans (amountPaid === 0 / planCode === 'custom') since no UPI payment was made.
    const isFreeLaunchPlan =
      host.subscription?.planCode === 'custom' && Number(host.subscription?.amountPaid || 0) === 0;
    if ((!history || history.length === 0) && (hasActiveSubscription || currentStatus === 'ACTIVE') && !isFreeLaunchPlan) {
      const fallbackAmount = Number(host.subscription?.amountPaid ?? 40);
      const fallbackPlanCode = host.subscription?.planCode || 'monthly';
      const fallbackDuration = Number(host.subscription?.durationMonths) || 1;
      const fallbackPlanLabel = host.subscription?.planLabel || `${fallbackDuration} Month(s)`;
      const suffix = `${host._id.toString().slice(-6).toUpperCase()}_${Date.now().toString(36).toUpperCase()}`;
      const fallbackRef = host.subscription?.lastPaymentRef || `ADMIN_VERIFIED_${suffix}`;

      try {
        const createdRecord = await HostSubscriptionPayment.create({
          hostId: host._id,
          stayId: stay?._id || null,
          planCode: fallbackPlanCode,
          planLabel: fallbackPlanLabel,
          durationMonths: fallbackDuration,
          amount: fallbackAmount,
          transactionRef: fallbackRef,
          startOption: 'CURRENT',
          status: 'VERIFIED',
          verifiedAt: host.subscription?.lastVerifiedAt || host.subscription?.startDate || now,
          verifiedBy: 'ADMIN',
          activatedStartDate: host.subscription?.startDate || now,
          activatedExpiresAt: expiresAt,
          createdAt: host.subscription?.startDate || now,
          adminNotes: 'Auto-synchronized active plan payment record',
        });
        history = [createdRecord.toObject ? createdRecord.toObject() : createdRecord];
      } catch (backfillErr) {
        console.warn('Error backfilling active subscription payment record:', backfillErr.message);
      }
    }

    let nightlyBillingPayload = null;
    if (isNightlyBilling) {
      const configuredCommissionPct = await getConfiguredNightlyRate();
      const currentMonthKey = getBillingMonthKey(now);
      const [bills, paymentHistory] = await Promise.all([
        HostNightlyBilling.find({ hostId: host._id })
          .sort({ monthKey: -1 })
          .limit(12)
          .lean(),
        NightlyBillPayment.find({ hostId: host._id })
          .sort({ createdAt: -1 })
          .limit(50)
          .lean(),
      ]);
      const existingCurrent = bills.find((b) => b.monthKey === currentMonthKey);
      const currentBill = existingCurrent
        ? { ...existingCurrent, commissionPercent: configuredCommissionPct }
        : {
            monthKey: currentMonthKey,
            commissionPercent: configuredCommissionPct,
            ratePerNight: configuredCommissionPct,
            totalBookedNights: 0,
            totalAmountDue: 0,
            status: 'OPEN',
            entries: [],
          };
      const unpaidBills = bills.filter(
        (b) => b.monthKey < currentMonthKey && Number(b.totalAmountDue || 0) > 0
      );
      nightlyBillingPayload = {
        commissionPercent: configuredCommissionPct,
        ratePerNight: configuredCommissionPct,
        currentMonthKey,
        currentBill,
        unpaidBills,
        history: paymentHistory.length > 0 ? paymentHistory : bills,
      };
    }

    return res.json({
      success: true,
      billingMode: isNightlyBilling ? 'NIGHTLY_BILLING' : 'PLAN',
      nightlyBilling: nightlyBillingPayload,
      subscription: {
        status: hasActiveSubscription ? 'ACTIVE' : currentStatus,
        planCode: host.subscription?.planCode || 'none',
        planLabel: host.subscription?.planLabel || 'No Active Plan',
        durationMonths: host.subscription?.durationMonths || 0,
        amountPaid: host.subscription?.amountPaid || 0,
        startDate: host.subscription?.startDate || null,
        expiresAt: expiresAt,
        daysRemaining,
        isLive,
        lastPaymentRef: host.subscription?.lastPaymentRef || '',
        lockedPlanCode: host.subscription?.lockedPlanCode || '',
        lockedStartOption: host.subscription?.lockedStartOption || 'CURRENT',
      },
      lockedPlanCode: host.subscription?.lockedPlanCode || '',
      lockedStartOption: host.subscription?.lockedStartOption || 'CURRENT',
      stay: stay
        ? {
            id: stay._id,
            title: stay.title || stay.propertyName || 'Host Stay',
            location: stay.location || stay.city || '',
            image: stay.images?.[0] || '',
            isPublished: stay.isPublished,
            propertyType: stay.type || 'PG',
            totalRooms: Array.isArray(stay.rooms) && stay.rooms.length > 0 ? stay.rooms.length : 1,
          }
        : null,
      pendingPayment: pendingPayment || null,
      history: history || [],
    });
  } catch (error) {
    return next(error);
  }
}

// @desc    Host locks a subscription plan before paying & generating dynamic QR
// @route   POST /api/subscriptions/lock-plan
// @access  Private (Host)
export async function lockHostSubscriptionPlan(req, res, next) {
  try {
    const callerId = req.user?._id;
    const callerEmail = req.user?.email?.toLowerCase().trim();
    const { planCode, startOption = 'CURRENT' } = req.body || {};

    if (!planCode || !['monthly', 'quarterly', 'halfYearly'].includes(planCode)) {
      return res.status(400).json({ success: false, message: 'Invalid plan selected.' });
    }

    const host = await Host.findOne({
      $or: [
        ...(callerId && mongoose.Types.ObjectId.isValid(callerId) ? [{ _id: callerId }] : []),
        ...(callerEmail ? [{ email: callerEmail }] : []),
      ],
    });

    if (!host) {
      return res.status(404).json({ success: false, message: 'Host account not found.' });
    }

    if (!host.subscription) {
      host.subscription = {};
    }
    const cleanStartOption = startOption === 'NEXT' ? 'NEXT' : 'CURRENT';
    host.subscription.lockedPlanCode = planCode;
    host.subscription.lockedStartOption = cleanStartOption;
    await host.save();

    return res.json({
      success: true,
      lockedPlanCode: planCode,
      lockedStartOption: cleanStartOption,
    });
  } catch (error) {
    return next(error);
  }
}

// @desc    Host submits subscription payment with 12-digit UTR reference & optional receipt
// @route   POST /api/subscriptions/submit-payment
// @access  Private (Host)
export async function submitHostSubscriptionPayment(req, res, next) {
  try {
    const callerId = req.user?._id;
    const callerEmail = req.user?.email?.toLowerCase().trim();

    const host = await Host.findOne({
      $or: [
        ...(callerId && mongoose.Types.ObjectId.isValid(callerId) ? [{ _id: callerId }] : []),
        ...(callerEmail ? [{ email: callerEmail }] : []),
      ],
    });

    if (!host) {
      return res.status(404).json({ success: false, message: 'Host account not found.' });
    }

    const { planCode, startOption = 'CURRENT', transactionRef, receiptImage } = req.body || {};

    if (!planCode || !['monthly', 'quarterly', 'halfYearly'].includes(planCode)) {
      return res.status(400).json({ success: false, message: 'Please select a valid subscription plan.' });
    }

    const cleanRef = String(transactionRef || '').trim().toUpperCase().replace(/[\s\-_]/g, '');
    if (!cleanRef || cleanRef.length !== 12 || !/^\d{12}$/.test(cleanRef)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid 12-digit numeric UPI reference number (UTR / RRN).',
      });
    }

    // Resolve plan price and settings
    const settings = await PlatformPaymentSettings.findOne({ key: 'platform' }).lean();
    if (!settings || !settings.upiId) {
      return res.status(503).json({
        success: false,
        message: 'Platform payment is temporarily unavailable: Admin UPI ID is not configured.',
      });
    }

    // Find stay to get propertyType and room count
    const stay = await Stay.findOne({ hostId: host._id }).select('_id type rooms').lean();
    const propertyType = stay?.type || 'PG';
    const totalRooms = Array.isArray(stay?.rooms) && stay.rooms.length > 0 ? stay.rooms.length : 1;

    const dynamicCalculation = calculateSubscriptionPlans({
      propertyType,
      roomCount: totalRooms,
      propertyPricing: settings.propertyPricing,
      discounts: settings.discounts,
    });

    const planObj =
      dynamicCalculation.plans.find((p) => p.code === planCode) ||
      settings?.plans?.find((p) => p.code === planCode);

    if (!planObj || !planObj.price || Number(planObj.price) <= 0) {
      return res.status(400).json({
        success: false,
        message: 'The selected plan pricing is not configured by admin yet. Please try another plan or contact support.',
      });
    }

    // Prevent duplicate submission with same UTR
    const duplicate = await HostSubscriptionPayment.findOne({
      transactionRef: cleanRef,
      status: { $in: ['PENDING', 'VERIFIED'] },
    }).lean();

    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: 'This 12-digit UPI reference number has already been submitted. Please check your transaction ID.',
      });
    }

    // Upload & validate receipt image if provided
    let finalReceiptUrl = '';
    if (receiptImage && typeof receiptImage === 'string' && receiptImage.trim()) {
      try {
        finalReceiptUrl = await uploadSecureImage(receiptImage, 'stayin/subscriptions');
      } catch (uploadErr) {
        return res.status(400).json({
          success: false,
          message: uploadErr.message || 'Invalid subscription receipt image format.',
        });
      }
    }

    const cleanStartOption = startOption === 'NEXT' ? 'NEXT' : 'CURRENT';
    const now = new Date();
    const monthNames = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    let emailScheduleLabel = '';
    if (cleanStartOption === 'NEXT') {
      const nextMonthDate = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      emailScheduleLabel = `Next Month (1 ${monthNames[nextMonthDate.getMonth()]} ${nextMonthDate.getFullYear()})`;
    } else {
      emailScheduleLabel = `This Month (${monthNames[now.getMonth()]} ${now.getFullYear()})`;
    }

    const paymentData = {
      hostId: host._id,
      stayId: stay?._id || null,
      planCode: planObj.code,
      durationMonths: planObj.durationMonths,
      amount: Number(planObj.price),
      startOption: cleanStartOption,
      transactionRef: cleanRef,
      status: 'PENDING',
    };
    if (planObj.label) paymentData.planLabel = planObj.label;
    if (settings.upiId) paymentData.recipientUpiId = settings.upiId;
    if (finalReceiptUrl) paymentData.receiptUrl = finalReceiptUrl;

    const paymentRecord = await HostSubscriptionPayment.create(paymentData);

    // Auto-prune database so host keeps only latest 3 records (older records deleted)
    await pruneHostSubscriptionHistory(host._id);

    // Clear locked plan code and start option since payment UTR has now been completely sent to admin
    if (host.subscription) {
      host.subscription.lockedPlanCode = undefined;
      host.subscription.lockedStartOption = undefined;
    }

    // If host doesn't have an active subscription, mark as PENDING_VERIFICATION
    if (host.subscription?.status !== 'ACTIVE') {
      host.subscription = {
        ...(host.subscription ? host.subscription.toObject?.() || host.subscription : {}),
        status: 'PENDING_VERIFICATION',
        planCode: planObj.code,
        durationMonths: planObj.durationMonths,
        amountPaid: Number(planObj.price),
        lastPaymentRef: cleanRef,
      };
      if (planObj.label) host.subscription.planLabel = planObj.label;
      delete host.subscription.lockedPlanCode;
      delete host.subscription.lockedStartOption;
    }
    await host.save();

    // Real-Time WebSocket emission to Admin & Host for instant 0ms sync
    try {
      const populatedRecord = await HostSubscriptionPayment.findById(paymentRecord._id)
        .populate('hostId', 'name email phone avatar subscription')
        .populate('stayId', 'title location city images')
        .lean();

      const [pendingCount, verifiedCount, rejectedCount] = await Promise.all([
        HostSubscriptionPayment.countDocuments({ status: 'PENDING' }),
        HostSubscriptionPayment.countDocuments({ status: 'VERIFIED' }),
        HostSubscriptionPayment.countDocuments({ status: 'REJECTED' }),
      ]);
      const counts = {
        pending: pendingCount,
        verified: verifiedCount,
        rejected: rejectedCount,
        total: pendingCount + verifiedCount + rejectedCount,
      };

      const socketPayload = {
        payment: populatedRecord || paymentRecord,
        counts,
        hostId: host._id,
        status: 'PENDING',
      };

      // Emit to Admin & Global rooms
      emitToAdmin('admin:subscription_created', socketPayload);
      emitToAdmin('subscription:new', socketPayload);
      emitToAdmin('admin:subscription_updated', socketPayload);
      emitToGlobal('subscription:new', socketPayload);

      // Emit to Host rooms
      const hostKeys = [
        String(host._id),
        host.email ? host.email.toLowerCase().trim() : null,
        host.userId ? String(host.userId) : null,
      ].filter(Boolean);

      hostKeys.forEach((key) => {
        emitToHost(key, 'subscription:created', {
          payment: populatedRecord || paymentRecord,
          subscription: host.subscription,
        });
        emitToHost(key, 'subscription:updated', {
          payment: populatedRecord || paymentRecord,
          subscription: host.subscription,
        });
      });
    } catch (socketErr) {
      console.warn('[Subscription Socket Warning]:', socketErr.message);
    }

    // Send automated email alert to Admin
    sendSubscriptionRequestToAdminEmail({
      hostName: host.name || 'Host Partner',
      hostEmail: host.email || '',
      hostPhone: host.phone || '',
      stayTitle: stay?.title || '',
      planLabel: planObj.label,
      durationMonths: planObj.durationMonths,
      amount: planObj.price,
      transactionRef: cleanRef,
      startMonthLabel: emailScheduleLabel,
      adminUrl: `${getPublicClientBaseUrl(req)}/enter`,
    }).catch((err) => {
      console.warn('[Email Warning] Could not send subscription request to admin:', err.message);
    });

    return res.status(201).json({
      success: true,
      payment: paymentRecord,
      message: 'Subscription payment submitted! The admin will verify your 12-digit UTR and activate your plan.',
    });
  } catch (error) {
    return next(error);
  }
}

// @desc    Admin fetches all host subscription payment requests
// @route   GET /api/enter/subscriptions
// @access  Private (Admin)
export async function getAdminSubscriptionRequests(req, res, next) {
  try {
    const { status } = req.query || {};

    const filter = {};
    if (status && status !== 'ALL' && ['PENDING', 'VERIFIED', 'REJECTED'].includes(status.toUpperCase())) {
      filter.status = status.toUpperCase();
    }

    const [requests, pendingCount, verifiedCount, rejectedCount] = await Promise.all([
      HostSubscriptionPayment.find(filter)
        .populate('hostId', 'name email phone avatar subscription')
        .populate('stayId', 'title location city images')
        .sort({ createdAt: -1 })
        .lean(),
      HostSubscriptionPayment.countDocuments({ status: 'PENDING' }),
      HostSubscriptionPayment.countDocuments({ status: 'VERIFIED' }),
      HostSubscriptionPayment.countDocuments({ status: 'REJECTED' }),
    ]);

    return res.json({
      success: true,
      count: requests.length,
      counts: {
        pending: pendingCount,
        verified: verifiedCount,
        rejected: rejectedCount,
        total: pendingCount + verifiedCount + rejectedCount,
      },
      requests,
    });
  } catch (error) {
    return next(error);
  }
}

// Shared helper: compute expiration dates, apply verified subscription to Host & Stay, and dispatch notifications
async function applyVerifiedSubscriptionToHost({
  host,
  request,
  durationMonths,
  adminIdentifier,
  adminNotes,
  now = new Date(),
}) {
  const monthsToAdd = Number(durationMonths) || Number(request.durationMonths) || 1;
  let newStartDate = now;
  let newExpiresAt = null;

  if (request.startOption === 'NEXT') {
    const nextMonthFirst = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0);
    if (
      host.subscription?.status === 'ACTIVE' &&
      host.subscription?.expiresAt &&
      new Date(host.subscription.expiresAt) > nextMonthFirst
    ) {
      newStartDate = host.subscription.startDate || nextMonthFirst;
      const currentExp = new Date(host.subscription.expiresAt);
      newExpiresAt = calculateExpirationDate(currentExp, monthsToAdd);
    } else {
      newStartDate = nextMonthFirst;
      newExpiresAt = calculateExpirationDate(nextMonthFirst, monthsToAdd);
    }
  } else {
    if (
      host.subscription?.status === 'ACTIVE' &&
      host.subscription?.expiresAt &&
      new Date(host.subscription.expiresAt) > now
    ) {
      newStartDate = host.subscription.startDate || now;
      const currentExp = new Date(host.subscription.expiresAt);
      newExpiresAt = calculateExpirationDate(currentExp, monthsToAdd);
    } else {
      newStartDate = now;
      newExpiresAt = calculateExpirationDate(now, monthsToAdd);
    }
  }

  request.status = 'VERIFIED';
  request.durationMonths = monthsToAdd;
  request.verifiedAt = now;
  request.verifiedBy = adminIdentifier;
  request.activatedStartDate = newStartDate;
  request.activatedExpiresAt = newExpiresAt;
  if (adminNotes && String(adminNotes).trim()) {
    request.adminNotes = String(adminNotes).trim();
  }
  await request.save();

  host.subscription = {
    planCode: request.planCode,
    planLabel: request.planLabel,
    durationMonths: monthsToAdd,
    amountPaid: request.amount,
    startDate: newStartDate,
    expiresAt: newExpiresAt,
    status: 'ACTIVE',
    lastPaymentRef: request.transactionRef,
    lastVerifiedAt: now,
  };
  await host.save();

  const isApprovedHost = host.status === 'Approved';
  await Stay.updateMany(
    { hostId: host._id },
    {
      $set: {
        isApproved: isApprovedHost,
        isPublished: isApprovedHost,
        'subscription.status': 'ACTIVE',
        'subscription.planCode': request.planCode,
        'subscription.planLabel': request.planLabel,
        'subscription.expiresAt': newExpiresAt,
      },
    }
  );

  notifyHostSubscriptionVerified(host._id, {
    planCode: request.planCode,
    planLabel: request.planLabel,
    expiresAt: newExpiresAt,
    status: 'ACTIVE',
  });

  if (host.email) {
    sendSubscriptionActivatedToHostEmail({
      hostEmail: host.email,
      hostName: host.name || 'Host Partner',
      planLabel: request.planLabel,
      durationMonths: monthsToAdd,
      amount: request.amount,
      transactionRef: request.transactionRef,
      validUntil: formatValidityDate(newExpiresAt),
      isApprovedHost,
    }).catch((err) => {
      console.warn('[Email Warning] Subscription activation email failed:', err.message);
    });
  }

  return { monthsToAdd, newExpiresAt, isApprovedHost };
}

// @desc    Admin verifies or rejects a host subscription request
// @route   POST /api/enter/subscriptions/:id/verify
// @access  Private (Admin)
export async function verifySubscriptionRequest(req, res, next) {
  try {
    const { id } = req.params;
    const { action, durationMonths, rejectionReason, adminNotes } = req.body || {};

    if (action !== 'VERIFY' && action !== 'REJECT') {
      return res.status(400).json({ success: false, message: 'Invalid action: must be VERIFY or REJECT.' });
    }

    const now = new Date();
    const adminIdentifier =
      req.user?._id?.toString() || req.user?.email || (req.isAdminKey ? 'ADMIN' : 'SYSTEM');

    // Atomically transition PENDING -> VERIFIED/REJECTED to prevent duplicate re-verification grants
    const nextStatus = action === 'VERIFY' ? 'VERIFIED' : 'REJECTED';
    const request = await HostSubscriptionPayment.findOneAndUpdate(
      { _id: id, status: 'PENDING' },
      { $set: { status: nextStatus, verifiedAt: now, verifiedBy: adminIdentifier } },
      { new: true }
    );

    if (!request) {
      const existing = await HostSubscriptionPayment.findById(id).select('status').lean();
      if (!existing) {
        return res.status(404).json({ success: false, message: 'Subscription request not found.' });
      }
      return res.status(409).json({
        success: false,
        message: `Subscription request has already been ${String(existing.status).toLowerCase()}.`,
      });
    }

    const host = await Host.findById(request.hostId);
    if (!host) {
      return res.status(404).json({ success: false, message: 'Host account not found.' });
    }

    if (action === 'VERIFY') {
      const { newExpiresAt, isApprovedHost } = await applyVerifiedSubscriptionToHost({
        host,
        request,
        durationMonths,
        adminIdentifier,
        adminNotes,
        now,
      });

      return res.json({
        success: true,
        message: isApprovedHost
          ? `Plan verified! ${host.name}'s stay is now actively live Until ${formatValidityDate(newExpiresAt)}.`
          : `Plan verified! Host has active subscription Until ${formatValidityDate(newExpiresAt)}. Stay will go live once approved by admin.`,
        subscription: host.subscription,
      });
    }

    request.rejectionReason = String(rejectionReason || 'UTR did not match bank statement records.').trim();
    if (adminNotes && String(adminNotes).trim()) {
      request.adminNotes = String(adminNotes).trim();
    }
    await request.save();

      // If host was pending verification and doesn't have an active plan, mark as expired/none
      if (host.subscription?.status === 'PENDING_VERIFICATION') {
        const hasOtherActive = Boolean(host.subscription?.expiresAt && new Date(host.subscription.expiresAt) > new Date());
        host.subscription.status = hasOtherActive ? 'ACTIVE' : 'EXPIRED';
        await host.save();
        if (!hasOtherActive) {
          await Stay.updateMany(
            { hostId: host._id },
            { $set: { isPublished: false, 'subscription.status': 'EXPIRED' } }
          );
          invalidateStayCache();
        }
      }

      notifyHostSubscriptionVerified(host._id, {
        status: 'REJECTED',
        rejectionReason: request.rejectionReason,
      });

      // Send branded rejection email to host
      if (host.email) {
        sendSubscriptionRejectedToHostEmail({
          hostEmail: host.email,
          hostName: host.name || 'Host Partner',
          planLabel: request.planLabel,
          amount: request.amount,
          transactionRef: request.transactionRef,
          rejectionReason: request.rejectionReason,
          retryUrl: `${getPublicClientBaseUrl(req)}/host/subscription`,
        }).catch((err) => {
          console.warn('[Email Warning] Could not send subscription rejection email to host:', err.message);
        });
      }

      return res.json({
        success: true,
        message: 'Subscription request rejected.',
        rejectionReason: request.rejectionReason,
      });
  } catch (error) {
    return next(error);
  }
}

// @desc    Admin manually activates or extends subscription for a host
// @route   POST /api/enter/hosts/:id/subscription/manual-activate
// @access  Private (Admin)
export async function manualActivateSubscription(req, res, next) {
  try {
    const { id } = req.params;
    const { durationMonths = 1, planLabel = 'Manual Admin Plan', adminNotes = 'Directly activated by admin' } = req.body || {};

    const host = await Host.findById(id);
    if (!host) {
      return res.status(404).json({ success: false, message: 'Host account not found.' });
    }

    const monthsToAdd = Number(durationMonths) || 1;
    const now = new Date();

    let newStartDate = now;
    let newExpiresAt = null;

    if (
      host.subscription?.status === 'ACTIVE' &&
      host.subscription?.expiresAt &&
      new Date(host.subscription.expiresAt) > now
    ) {
      newStartDate = host.subscription.startDate || now;
      const currentExp = new Date(host.subscription.expiresAt);
      newExpiresAt = calculateExpirationDate(currentExp, monthsToAdd);
    } else {
      newStartDate = now;
      newExpiresAt = calculateExpirationDate(now, monthsToAdd);
    }

    let code = 'monthly';
    if (monthsToAdd === 3) code = 'quarterly';
    else if (monthsToAdd === 6) code = 'halfYearly';
    else if (monthsToAdd === 12) code = 'yearly';

    const manualRef = `ADMIN_GRANTED_${host._id.toString().slice(-6).toUpperCase()}_${Date.now().toString(36).toUpperCase()}`;

    host.subscription = {
      planCode: code,
      planLabel: String(planLabel || `${monthsToAdd} Month(s)`).trim(),
      durationMonths: monthsToAdd,
      amountPaid: 0,
      startDate: newStartDate,
      expiresAt: newExpiresAt,
      status: 'ACTIVE',
      lastPaymentRef: manualRef,
      lastVerifiedAt: now,
    };
    await host.save();

    // Record manual activation in HostSubscriptionPayment so Payment History is never empty
    try {
      const stay = await Stay.findOne({ hostId: host._id }).select('_id').lean();
      await HostSubscriptionPayment.create({
        hostId: host._id,
        stayId: stay?._id || null,
        planCode: code,
        planLabel: host.subscription.planLabel,
        durationMonths: monthsToAdd,
        amount: 0,
        transactionRef: manualRef,
        startOption: 'CURRENT',
        status: 'VERIFIED',
        verifiedAt: now,
        verifiedBy: req.user?._id?.toString() || req.user?.email || (req.isAdminKey ? 'ADMIN' : 'SYSTEM'),
        activatedStartDate: newStartDate,
        activatedExpiresAt: newExpiresAt,
        adminNotes: String(adminNotes || 'Directly activated by admin').trim(),
      });
      await pruneHostSubscriptionHistory(host._id);
    } catch (manualPaymentErr) {
      console.warn('Failed to record manual activation in HostSubscriptionPayment:', manualPaymentErr.message);
    }

    const isApprovedHost = host.status === 'Approved';
    await Stay.updateMany(
      { hostId: host._id },
      {
        $set: {
          isApproved: isApprovedHost,
          isPublished: isApprovedHost,
          'subscription.status': 'ACTIVE',
          'subscription.planCode': code,
          'subscription.planLabel': host.subscription.planLabel,
          'subscription.expiresAt': newExpiresAt,
        },
      }
    );

    notifyHostSubscriptionVerified(host._id, {
      planCode: code,
      planLabel: host.subscription.planLabel,
      expiresAt: newExpiresAt,
      status: 'ACTIVE',
    });

    if (host.email) {
      sendSubscriptionActivatedToHostEmail({
        hostEmail: host.email,
        hostName: host.name,
        planLabel: host.subscription.planLabel,
        durationMonths: monthsToAdd,
        amount: 0,
        transactionRef: manualRef,
        validUntil: formatValidityDate(newExpiresAt),
        isApprovedHost,
      }).catch((err) => {
        console.warn('[Email Warning] Manual subscription activation email failed:', err.message);
      });
    }

    return res.json({
      success: true,
      message: `Subscription successfully activated for ${host.name} for ${monthsToAdd} month(s) Until ${formatValidityDate(newExpiresAt)}.`,
      subscription: host.subscription,
    });
  } catch (error) {
    return next(error);
  }
}

// @desc    Admin deletes a subscription payment request entry
// @route   DELETE /api/enter/subscriptions/:id
// @access  Private (Admin)
export async function deleteSubscriptionRequest(req, res, next) {
  try {
    const { id } = req.params;

    const request = await HostSubscriptionPayment.findById(id);
    if (!request) {
      return res.status(404).json({ success: false, message: 'Subscription request not found.' });
    }

    const hostId = request.hostId;
    const wasPending = request.status === 'PENDING';

    await HostSubscriptionPayment.deleteOne({ _id: id });

    // If deleting a pending request and host was in PENDING_VERIFICATION, reset host status if no other pending requests exist
    if (wasPending && hostId) {
      const host = await Host.findById(hostId);
      if (host && host.subscription?.status === 'PENDING_VERIFICATION') {
        const remainingPending = await HostSubscriptionPayment.countDocuments({
          hostId,
          status: 'PENDING',
        });
        if (remainingPending === 0) {
          const hasActive = Boolean(
            host.subscription?.expiresAt && new Date(host.subscription.expiresAt) > new Date()
          );
          host.subscription.status = hasActive ? 'ACTIVE' : 'NONE';
          await host.save();
          if (!hasActive) {
            await Stay.updateMany(
              { hostId: host._id },
              { $set: { isPublished: false, 'subscription.status': 'NONE' } }
            );
            invalidateStayCache();
          }
        }
      }
    }

    emitToAdmin('admin:subscription_deleted', { id, deletedId: id });
    emitToAdmin('admin:subscription_updated', { id, action: 'DELETE' });

    return res.json({
      success: true,
      message: 'Subscription payment entry deleted successfully.',
      deletedId: id,
    });
  } catch (error) {
    return next(error);
  }
}

// @desc    Admin deletes all subscription payment requests
// @route   DELETE /api/enter/subscriptions
// @access  Private (Admin)
export async function deleteAllSubscriptionRequests(req, res, next) {
  try {
    const result = await HostSubscriptionPayment.deleteMany({});

    // Reset pending verification for hosts if no pending requests remain
    const pendingHosts = await Host.find({ 'subscription.status': 'PENDING_VERIFICATION' });
    for (const host of pendingHosts) {
      const remainingPending = await HostSubscriptionPayment.countDocuments({
        hostId: host._id,
        status: 'PENDING',
      });
      if (remainingPending === 0) {
        const hasActive = Boolean(
          host.subscription?.expiresAt && new Date(host.subscription.expiresAt) > new Date()
        );
        host.subscription.status = hasActive ? 'ACTIVE' : 'NONE';
        await host.save();
        if (!hasActive) {
          await Stay.updateMany(
            { hostId: host._id },
            { $set: { isPublished: false, 'subscription.status': 'NONE' } }
          );
          invalidateStayCache();
        }
      }
    }

    emitToAdmin('admin:subscription_deleted', { action: 'DELETE_ALL' });
    emitToAdmin('admin:subscription_updated', { action: 'DELETE_ALL' });

    return res.json({
      success: true,
      message: `All subscription payment records (${result.deletedCount || 0}) deleted successfully.`,
      deletedCount: result.deletedCount || 0,
    });
  } catch (error) {
    return next(error);
  }
}

// @desc    Admin bulk verifies multiple host subscription payment requests
// @route   POST /api/enter/subscriptions/bulk-verify
// @access  Private (Admin)
export async function bulkVerifySubscriptions(req, res, next) {
  try {
    const { paymentIds = [], transactionRefs = [], durationMonths } = req.body || {};

    const filter = { status: 'PENDING' };
    if (Array.isArray(paymentIds) && paymentIds.length > 0) {
      filter._id = { $in: paymentIds };
    } else if (Array.isArray(transactionRefs) && transactionRefs.length > 0) {
      filter.transactionRef = { $in: transactionRefs.map((r) => String(r).trim().toUpperCase()) };
    } else {
      return res.status(400).json({
        success: false,
        message: 'Please provide paymentIds or transactionRefs to bulk verify.',
      });
    }

    const requests = await HostSubscriptionPayment.find(filter);
    if (!requests || requests.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No pending subscription requests found matching the provided criteria.',
      });
    }

    const verifiedRecords = [];
    const now = new Date();

    for (const request of requests) {
      const host = await Host.findById(request.hostId);
      if (!host) continue;

      const adminIdentifier =
        req.user?._id?.toString() || req.user?.email || (req.isAdminKey ? 'ADMIN' : 'SYSTEM');
      const { newExpiresAt } = await applyVerifiedSubscriptionToHost({
        host,
        request,
        durationMonths,
        adminIdentifier,
        adminNotes: 'Bulk verified via bank statement reconciliation',
        now,
      });

      verifiedRecords.push({
        id: request._id,
        transactionRef: request.transactionRef,
        hostName: host.name,
        expiresAt: newExpiresAt,
      });
    }

    emitToAdmin('admin:subscription_verified', { count: verifiedRecords.length });
    emitToAdmin('admin:subscription_updated', { action: 'BULK_VERIFY' });

    return res.json({
      success: true,
      message: `Successfully verified and activated ${verifiedRecords.length} host subscription(s)!`,
      count: verifiedRecords.length,
      verifiedRequests: verifiedRecords,
    });
  } catch (error) {
    return next(error);
  }
}

// @desc    Bulk reject host subscriptions (e.g. statement reconciliation amount mismatch / underpaid)
// @route   POST /api/enter/subscriptions/bulk-reject
// @access  Private (Admin)
export async function bulkRejectSubscriptions(req, res, next) {
  try {
    const { paymentIds = [], rejectionReason = 'Paid amount did not match required plan price.' } = req.body || {};

    if (!Array.isArray(paymentIds) || paymentIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide paymentIds to bulk reject.',
      });
    }

    const requests = await HostSubscriptionPayment.find({
      _id: { $in: paymentIds },
      status: 'PENDING',
    });

    if (!requests || requests.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'No pending requests found matching the provided IDs.',
      });
    }

    const now = new Date();
    const rejectedRecords = [];

    for (const request of requests) {
      const adminIdentifier =
        req.user?._id?.toString() || req.user?.email || (req.isAdminKey ? 'ADMIN' : 'SYSTEM');
      request.status = 'REJECTED';
      request.rejectionReason = String(rejectionReason).trim();
      request.verifiedAt = now;
      request.verifiedBy = adminIdentifier;
      request.adminNotes = 'Rejected via bank statement reconciliation (amount mismatch)';
      await request.save();

      const host = await Host.findById(request.hostId);
      if (host && host.subscription?.status === 'PENDING_VERIFICATION') {
        const hasOtherActive = Boolean(host.subscription?.expiresAt && new Date(host.subscription.expiresAt) > now);
        host.subscription.status = hasOtherActive ? 'ACTIVE' : 'EXPIRED';
        await host.save();
        if (!hasOtherActive) {
          await Stay.updateMany(
            { hostId: host._id },
            { $set: { isPublished: false, 'subscription.status': 'EXPIRED' } }
          );
          invalidateStayCache();
        }
      }

      rejectedRecords.push({
        id: request._id,
        transactionRef: request.transactionRef,
      });

      if (host?.email) {
        sendSubscriptionRejectedToHostEmail({
          hostEmail: host.email,
          hostName: host.name || 'Host Partner',
          planLabel: request.planLabel,
          amount: request.amount,
          transactionRef: request.transactionRef,
          rejectionReason: request.rejectionReason,
          retryUrl: `${getPublicClientBaseUrl(req)}/host/subscription`,
        }).catch((err) => {
          console.warn('[Email Warning] Bulk subscription rejection email failed:', err.message);
        });
      }
    }

    emitToAdmin('admin:subscription_rejected', { count: rejectedRecords.length });
    emitToAdmin('admin:subscription_updated', { action: 'BULK_REJECT' });

    return res.json({
      success: true,
      message: `Successfully rejected ${rejectedRecords.length} invalid/underpaid request(s).`,
      count: rejectedRecords.length,
      rejectedRequests: rejectedRecords,
    });
  } catch (error) {
    return next(error);
  }
}

// @desc    Extract 12-digit UTR transaction numbers from bank statement (.csv, .pdf, .txt)
// @route   POST /api/enter/subscriptions/extract-statement
// @access  Private (Admin)
export async function extractStatementUtrs(req, res, next) {
  try {
    const { fileBase64, fileName = '', fileText = '', password = '' } = req.body || {};

    let rawText = String(fileText || '');

    // If PDF base64 provided
    if (fileBase64 && (fileName.toLowerCase().endsWith('.pdf') || fileBase64.startsWith('JVBER'))) {
      try {
        const { createRequire } = await import('module');
        const require = createRequire(import.meta.url);
        const { PDFParse } = require('pdf-parse');

        const cleanBase64 = fileBase64.replace(/^data:[^;]+;base64,/, '');
        const buffer = Buffer.from(cleanBase64, 'base64');
        const parser = new PDFParse({
          data: buffer,
          ...(password ? { password: String(password) } : {}),
        });
        const pdfData = await parser.getText();
        if (pdfData && pdfData.text) {
          rawText += '\n' + pdfData.text;
        }
      } catch (pdfErr) {
        if (
          pdfErr?.name === 'PasswordException' ||
          /password/i.test(String(pdfErr?.message || ''))
        ) {
          return res.status(400).json({
            success: false,
            code: 'PDF_PASSWORD_REQUIRED',
            message: password
              ? 'Incorrect PDF password. Please check and try again.'
              : 'This PDF is password-protected. Enter the PDF password or upload an unlocked PDF/CSV.',
          });
        }
        console.warn('PDF parsing fallback, scanning buffer bytes:', pdfErr.message);
        try {
          const cleanBase64 = fileBase64.replace(/^data:[^;]+;base64,/, '');
          const buffer = Buffer.from(cleanBase64, 'base64');
          rawText += '\n' + buffer.toString('latin1');
        } catch {
          // ignore
        }
      }
    } else if (fileBase64 && !rawText) {
      const cleanBase64 = fileBase64.replace(/^data:[^;]+;base64,/, '');
      rawText = Buffer.from(cleanBase64, 'base64').toString('utf8');
    }

    if (!rawText.trim()) {
      return res.status(400).json({
        success: false,
        message: 'No readable text found in statement file.',
      });
    }

    // Extract all 12-digit numeric sequences (including digits wrapped across PDF table lines)
    const joinedWrappedDigits = rawText.replace(/(\d)\s*[\r\n]+\s*(\d)/g, '$1$2');
    const utrRegex = /(?:^|[^0-9])([0-9]{12})(?![0-9])/g;
    const matches = [
      ...[...rawText.matchAll(utrRegex)].map((m) => m[1]),
      ...[...joinedWrappedDigits.matchAll(utrRegex)].map((m) => m[1]),
    ];

    // Deduplicate while preserving order of first appearance
    const uniqueUtrs = Array.from(new Set(matches));

    // Also extract line snippets and amounts (include full transaction row: date/Amount(INR) line + narration/UTR lines)
    const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const startsNewTxRegex = /^\s*(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{1,2}\s+[A-Za-z]{3}\s+\d{2,4})\b/;
    const anyUtrRegex = /(?:^|[^0-9])([0-9]{12})(?![0-9])/;
    const utrEntries = uniqueUtrs.map((utr) => {
      const lineIdx = lines.findIndex((line) => line.replace(/\s+/g, '').includes(utr));
      const matchingLine = lineIdx >= 0 ? lines[lineIdx] : '';
      const txLines = [];

      if (lineIdx >= 0) {
        // If UTR is on a wrapped narration line below the Date/Amount(INR) line, walk up to the Date line
        const prevLines = [];
        if (!startsNewTxRegex.test(matchingLine)) {
          for (let back = 1; back <= 4 && lineIdx - back >= 0; back++) {
            const prevLine = lines[lineIdx - back];
            const otherUtr = prevLine.match(anyUtrRegex);
            if (otherUtr && otherUtr[1] !== utr) break;
            prevLines.unshift(prevLine);
            if (startsNewTxRegex.test(prevLine)) break;
          }
        }
        txLines.push(...prevLines, matchingLine);

        // Include continuation lines below until next transaction date or next UTR
        for (let offset = 1; offset <= 3 && lineIdx + offset < lines.length; offset++) {
          const nextLine = lines[lineIdx + offset];
          if (startsNewTxRegex.test(nextLine)) break;
          const otherUtr = nextLine.match(anyUtrRegex);
          if (otherUtr && otherUtr[1] !== utr) break;
          txLines.push(nextLine);
        }
      }

      const txBlock = txLines.join(' ');
      const amount = extractCreditAmountFromLine(txBlock || matchingLine, utr);
      const date = extractDateFromLine(txBlock || matchingLine);
      return {
        utr,
        amount,
        date,
        snippet: matchingLine.slice(0, 160).trim(),
      };
    });

    return res.json({
      success: true,
      fileName,
      totalCount: uniqueUtrs.length,
      utrs: uniqueUtrs,
      entries: utrEntries,
    });
  } catch (error) {
    return next(error);
  }
}

// ── Active SSE client connections map: hostId / email / userId -> Set of response objects ──
const sseClients = new Map();

export async function notifyHostSubscriptionVerified(hostIdOrIdentifier, data = {}) {
  if (!hostIdOrIdentifier) return;
  try {
    const keysToNotify = new Set([String(hostIdOrIdentifier)]);

    let host = null;
    if (mongoose.Types.ObjectId.isValid(hostIdOrIdentifier)) {
      host = await Host.findById(hostIdOrIdentifier).select('_id email userId').lean();
    }
    if (!host && typeof hostIdOrIdentifier === 'string' && hostIdOrIdentifier.includes('@')) {
      host = await Host.findOne({ email: hostIdOrIdentifier.toLowerCase().trim() }).select('_id email userId').lean();
    }

    if (host) {
      if (host._id) keysToNotify.add(String(host._id));
      if (host.email) keysToNotify.add(host.email.toLowerCase().trim());
      if (host.userId) keysToNotify.add(String(host.userId));
    }

    // Real-time WebSockets notification to host and admin
    for (const key of keysToNotify) {
      emitToHost(key, 'subscription:verified', data);
      emitToHost(key, 'subscription:updated', data);
      if (data.status === 'REJECTED') {
        emitToHost(key, 'subscription:rejected', data);
      }
    }
    emitToAdmin('admin:subscription_verified', data);
    emitToAdmin('admin:subscription_updated', data);
    emitToAdmin('subscription:updated', data);
    if (data.status === 'REJECTED') {
      emitToAdmin('admin:subscription_rejected', data);
    }
    emitToGlobal('stay:updated', {});

    const payload = `data: ${JSON.stringify({ type: 'SUBSCRIPTION_VERIFIED', ...data })}\n\n`;
    for (const key of keysToNotify) {
      const clientSet = sseClients.get(key);
      if (clientSet && clientSet.size > 0) {
        for (const res of clientSet) {
          try {
            res.write(payload);
          } catch (err) {
            console.warn('Failed to send SSE to host:', err);
          }
        }
      }
    }
  } catch (err) {
    console.warn('notifyHostSubscriptionVerified error:', err);
  }
}

// @desc    Live Server-Sent Events (SSE) stream for real-time subscription status updates
// @route   GET /api/subscriptions/stream
// @access  Private (Host)
export async function subscribeSubscriptionStream(req, res) {
  try {
    const callerId = req.user?._id?.toString();
    const callerEmail = req.user?.email?.toLowerCase().trim();

    if (!callerId && !callerEmail) {
      return res.status(401).end();
    }

    let host = null;
    try {
      host = await Host.findOne({
        $or: [
          ...(callerId && mongoose.Types.ObjectId.isValid(callerId) ? [{ _id: callerId }] : []),
          ...(callerEmail ? [{ email: callerEmail }] : []),
        ],
      }).select('_id email').lean();
    } catch (e) {
      console.warn('Error resolving host for SSE stream:', e);
    }

    const hostId = host ? host._id.toString() : callerId;
    const clientKeys = new Set();
    if (hostId) clientKeys.add(String(hostId));
    if (callerId) clientKeys.add(String(callerId));
    if (callerEmail) clientKeys.add(callerEmail);
    if (host?.email) clientKeys.add(host.email.toLowerCase().trim());

    // Set standard SSE Headers
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    // Initial connection handshake event
    res.write(`data: ${JSON.stringify({ type: 'CONNECTED', hostId })}\n\n`);

    for (const key of clientKeys) {
      if (!sseClients.has(key)) {
        sseClients.set(key, new Set());
      }
      sseClients.get(key).add(res);
    }

    // Heartbeat ping every 25 seconds to keep connection alive
    const pingInterval = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch (e) {
        clearInterval(pingInterval);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(pingInterval);
      for (const key of clientKeys) {
        const clientSet = sseClients.get(key);
        if (clientSet) {
          clientSet.delete(res);
          if (clientSet.size === 0) {
            sseClients.delete(key);
          }
        }
      }
      res.end();
    });
  } catch (err) {
    console.error('subscribeSubscriptionStream error:', err);
    if (!res.headersSent) res.status(500).end();
  }
}

// @desc    Host submits monthly nightly billing payment (UTR + optional screenshot)
// @route   POST /api/subscriptions/nightly-bill/submit
// @access  Private (Host)
export const submitNightlyBillPayment = async (req, res, next) => {
  try {
    const callerId = req.user?._id;
    const callerEmail = req.user?.email?.toLowerCase().trim();
    const host = await Host.findOne({
      $or: [
        ...(callerId && mongoose.Types.ObjectId.isValid(callerId) ? [{ _id: callerId }] : []),
        ...(callerEmail ? [{ email: callerEmail }] : []),
      ],
    });
    if (!host) {
      return res.status(404).json({ success: false, message: 'Host account not found.' });
    }

    const { monthKey, utrNumber, screenshot } = req.body;
    const cleanUtr = String(utrNumber || '').replace(/[^0-9]/g, '').trim();
    if (!/^\d{12}$/.test(cleanUtr)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 12-digit numeric UTR.' });
    }

    const targetMonthKey = monthKey || getBillingMonthKey(new Date());
    const bill = await HostNightlyBilling.findOne({ hostId: host._id, monthKey: targetMonthKey });
    const remainingDue = bill ? Number(bill.totalAmountDue || 0) : 0;
    if (!bill || remainingDue <= 0) {
      return res.status(400).json({ success: false, message: 'No remaining billable amount due for the selected month.' });
    }
    if (bill.status === 'PAYMENT_PENDING') {
      return res.status(400).json({ success: false, message: 'A payment for this month is already pending admin verification.' });
    }

    let uploadedScreenshot = '';
    if (screenshot && typeof screenshot === 'string' && screenshot.trim()) {
      uploadedScreenshot = await uploadSecureImage(screenshot.trim(), 'stayin/nightly-bills');
    }

    const now = new Date();
    bill.utrNumber = cleanUtr;
    if (uploadedScreenshot) bill.screenshot = uploadedScreenshot;
    bill.pendingAmount = remainingDue;
    bill.pendingNights = Number(bill.totalBookedNights || 0);
    bill.status = 'PAYMENT_PENDING';
    bill.submittedAt = now;
    bill.rejectionReason = '';
    await bill.save();

    const paymentRequest = await NightlyBillPayment.create({
      billId: bill._id,
      hostId: host._id,
      stayId: bill.stayId || null,
      propertyTitle: bill.propertyTitle || '',
      propertyType: bill.propertyType || 'Hotel',
      hostName: bill.hostName || host.name || '',
      hostEmail: bill.hostEmail || host.email || '',
      monthKey: bill.monthKey,
      nightsCount: bill.pendingNights,
      ratePerNight: bill.ratePerNight || 50,
      commissionPercent: bill.commissionPercent ?? 5,
      amount: remainingDue,
      utrNumber: cleanUtr,
      screenshot: uploadedScreenshot || '',
      status: 'PAYMENT_PENDING',
      submittedAt: now,
    });

    emitToAdmin('admin:nightly_bill_submitted', {
      billId: paymentRequest._id.toString(),
      hostId: host._id.toString(),
      monthKey: bill.monthKey,
      amount: remainingDue,
    });

    return res.json({
      success: true,
      message: 'Monthly bill payment submitted for admin verification.',
      bill,
      paymentRequest,
    });
  } catch (err) {
    return next(err);
  }
};

// @desc    Admin lists Hotel/HomeStay monthly nightly bills
// @route   GET /api/admin/nightly-bills
// @access  Private (Admin)
export const getAdminNightlyBills = async (req, res, next) => {
  try {
    const { status, monthKey } = req.query;
    const filter = {
      status: status && status !== 'ALL' ? status : 'PAYMENT_PENDING',
    };
    if (monthKey) filter.monthKey = monthKey;

    const [bills, groupedCounts] = await Promise.all([
      NightlyBillPayment.find(filter)
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      NightlyBillPayment.aggregate([
        ...(monthKey ? [{ $match: { monthKey } }] : []),
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    const counts = {
      PAYMENT_PENDING: 0,
      PAID: 0,
      REJECTED: 0,
    };
    for (const row of groupedCounts) {
      if (row?._id && Object.prototype.hasOwnProperty.call(counts, row._id)) {
        counts[row._id] = Number(row.count || 0);
      }
    }

    return res.json({ success: true, bills, counts });
  } catch (err) {
    return next(err);
  }
};

// @desc    Admin verifies or rejects a Hotel/HomeStay monthly bill payment
// @route   POST /api/admin/nightly-bills/:id/verify
// @access  Private (Admin)
export const verifyAdminNightlyBill = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { action = 'approve', reason = '' } = req.body;
    const paymentReq = await NightlyBillPayment.findById(id);
    const bill = paymentReq
      ? await HostNightlyBilling.findById(paymentReq.billId)
      : await HostNightlyBilling.findById(id);
    if (!bill && !paymentReq) {
      return res.status(404).json({ success: false, message: 'Monthly bill record not found.' });
    }

    const now = new Date();
    if (action === 'reject') {
      const rejectMsg = String(reason || 'Payment could not be verified.').trim();
      if (paymentReq) {
        paymentReq.status = 'REJECTED';
        paymentReq.verifiedAt = now;
        paymentReq.verifiedByAdmin = req.user?.email || 'admin';
        paymentReq.rejectionReason = rejectMsg;
        await paymentReq.save();
      }
      if (bill) {
        bill.pendingAmount = 0;
        bill.pendingNights = 0;
        bill.utrNumber = '';
        bill.status = Number(bill.totalAmountDue || 0) > 0 ? 'OPEN' : 'PAID';
        bill.rejectionReason = rejectMsg;
        await bill.save();
        const host = await Host.findById(bill.hostId).lean();
        const stay = await Stay.findOne({ hostId: bill.hostId }).lean();
        if (host && stay) {
          await syncNightlyBillingHostActiveState(host, stay, now);
        }
        emitToHost(bill.hostId, 'billing:updated', { billId: bill._id.toString(), status: 'REJECTED' });
      }
      return res.json({ success: true, message: 'Monthly bill payment rejected.', bill: paymentReq || bill });
    }

    if (paymentReq) {
      paymentReq.status = 'PAID';
      paymentReq.verifiedAt = now;
      paymentReq.verifiedByAdmin = req.user?.email || 'admin';
      paymentReq.rejectionReason = '';
      await paymentReq.save();
    }

    if (bill) {
      const credited =
        Number(paymentReq?.amount || 0) > 0
          ? Number(paymentReq.amount)
          : Number(bill.pendingAmount || 0) > 0
          ? Number(bill.pendingAmount)
          : Number(bill.totalAmountDue || 0);
      const creditedNights =
        Number(paymentReq?.nightsCount || 0) > 0
          ? Number(paymentReq.nightsCount)
          : Number(bill.pendingNights || 0) > 0
          ? Number(bill.pendingNights)
          : Number(bill.totalBookedNights || 0);
      bill.amountPaid = Number(bill.amountPaid || 0) + credited;
      bill.totalAmountDue = Math.max(0, Number(bill.totalAmountDue || 0) - credited);
      bill.totalBookedNights = Math.max(0, Number(bill.totalBookedNights || 0) - creditedNights);
      bill.pendingAmount = 0;
      bill.pendingNights = 0;
      bill.utrNumber = '';
      bill.status = bill.totalAmountDue > 0 ? 'OPEN' : 'PAID';
      if (bill.totalAmountDue <= 0) {
        bill.entries = [];
      } else if (bill.submittedAt && Array.isArray(bill.entries)) {
        const cutoff = new Date(bill.submittedAt).getTime();
        bill.entries = bill.entries.filter((entry) => new Date(entry.recordedAt || 0).getTime() > cutoff);
      }
      bill.paidAt = now;
      bill.verifiedAt = now;
      bill.verifiedByAdmin = req.user?.email || 'admin';
      bill.rejectionReason = '';
      await bill.save();

      const host = await Host.findById(bill.hostId).lean();
      const stay = await Stay.findOne({ hostId: bill.hostId }).lean();
      if (host && stay) {
        await syncNightlyBillingHostActiveState(host, stay, now);
      }

      emitToHost(bill.hostId, 'billing:updated', { billId: bill._id.toString(), status: 'PAID' });
    }

    return res.json({ success: true, message: 'Monthly bill payment verified and property activated.', bill: paymentReq || bill });
  } catch (err) {
    return next(err);
  }
};



