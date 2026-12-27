import crypto from 'crypto';
import mongoose from 'mongoose';
import QRCode from 'qrcode';
import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { Host } from '../models/Host.js';
import { Stay } from '../models/Stay.js';
import { User } from '../models/User.js';
import { idsMatch, isAdminUser } from '../middleware/authMiddleware.js';
import { isBookingRequestExpired, executeWithTransaction } from './bookingController.js';
import { recordOnlineBookingNightlyBilling } from '../services/nightlyBillingService.js';
import {
  sendBookingConfirmedEmail,
  sendPaymentSubmittedToHostEmail,
  sendPaymentRejectedToGuestEmail,
  getPublicClientBaseUrl,
} from '../services/emailService.js';

async function resolvePaymentGuestRecipient(booking) {
  let guestEmail = (booking?.email || '').trim();
  let guestName = (booking?.fullName || '').trim();
  if (!guestEmail && booking?.userId) {
    try {
      const userDoc = await User.findById(booking.userId).select('name email').lean();
      if (userDoc?.email) {
        guestEmail = userDoc.email.trim();
        if (!guestName) guestName = userDoc.name || 'Guest';
      }
    } catch (err) {
      console.warn('[Email Warning] Could not resolve guest user for payment alert:', err.message);
    }
  }
  return { guestEmail, guestName: guestName || 'Guest' };
}
import { uploadSecureImage } from '../utils/imageSecurity.js';
import { emitToHost, emitToUser, emitToGlobal, emitToStay } from '../services/socketService.js';
import {
  resolveOperationalEmailRecipient,
  resolvePropertyAccess,
  recordAuditLog,
} from '../utils/propertyManagerService.js';
import { generateUniqueBookingPassKey } from '../utils/passKeyGenerator.js';
import {
  buildSeededPaymentHistory,
  computeNextExtensionPeriod,
  formatMonthKeyLabel,
} from '../utils/bookingExtensionHelpers.js';
import {
  ADVANCE_BOOKING_AMOUNT,
  applyBalanceSettlementToBooking,
  getRemainingBookingBalance,
  resolveBookingPaymentAmounts,
} from '../utils/bookingPaymentHelpers.js';

// Normalizes UPI transaction references (UTR / RRN)
export function normalizeTransactionRef(raw) {
  if (!raw) return '';
  return String(raw).trim().toUpperCase().replace(/[\s\-_]/g, '');
}

// Validates standard UPI VPA ID (e.g. host@okhdfcbank or merchant@upi)
export function isValidUpiId(vpa) {
  if (!vpa || typeof vpa !== 'string') return false;
  return /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(vpa.trim());
}

/**
 * Builds standard UPI Payment URI
 * upi://pay?pa=<UPI_ID>&pn=<PAYEE_NAME>&am=<AMOUNT>&cu=INR&tn=<NOTE_OR_BOOKING_REF>
 */
export function buildUpiPaymentUri({ upiId, payeeName, amount, bookingRef }) {
  const cleanUpi = String(upiId || '').trim();
  const cleanName = String(payeeName || 'Stay In').trim();
  const cleanAmount = Number(amount || 0).toFixed(2);
  const cleanNote = String(bookingRef || 'Room Reservation').trim().slice(0, 40);

  return `upi://pay?pa=${encodeURIComponent(cleanUpi).replace(/%40/g, '@')}&pn=${encodeURIComponent(cleanName)}&am=${encodeURIComponent(cleanAmount)}&cu=INR&tn=${encodeURIComponent(cleanNote)}`;
}

// @desc    Get booking-specific host UPI payment details and scannable QR code
// @route   GET /api/payments/booking-upi-details/:bookingId
// @access  Private
export const getBookingUpiPaymentDetails = async (req, res, next) => {
  try {
    const { bookingId } = req.params;
    if (!bookingId) {
      return res.status(400).json({ success: false, message: 'Valid booking ID is required.' });
    }

    const query = mongoose.Types.ObjectId.isValid(bookingId)
      ? { _id: bookingId }
      : { bookingReferenceId: bookingId };

    const booking = await Booking.findOne(query).lean();
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking reservation not found.' });
    }

    // IDOR Protection: Caller must be the guest, host, or admin
    const callerId = req.user?._id?.toString();
    const callerEmail = req.user?.email?.toLowerCase().trim();
    const isGuest =
      idsMatch(callerId, booking.userId) ||
      (callerEmail && booking.email && callerEmail === booking.email.toLowerCase().trim());
    const isPropertyHost =
      idsMatch(callerId, booking.hostId) ||
      idsMatch(req.hostAccount?._id, booking.hostId);
    const isAdmin = isAdminUser(req);

    if (!isGuest && !isPropertyHost && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You do not have permission to view payment details for this booking.',
      });
    }

    // Resolve Host and Stay payment settings
    const stay = await Stay.findById(booking.stayId).select('title upiSettings hostId').lean();
    const host = await Host.findById(booking.hostId).select('name upiSettings status').lean();

    const hostUpi = stay?.upiSettings?.upiId || host?.upiSettings?.upiId || '';
    const payeeName = stay?.upiSettings?.payeeName || host?.upiSettings?.payeeName || host?.name || stay?.title || 'Stay In Host';

    // Verify host has configured UPI
    if (!hostUpi || !isValidUpiId(hostUpi)) {
      return res.status(200).json({
        success: false,
        isConfigured: false,
        message:
          'The host has not yet configured direct UPI payment details for this property. Direct online UPI payment is currently unavailable. Please select Pay on Arrival / Cash at Property, or contact the host.',
        bookingId: booking._id,
        bookingReferenceId: booking.bookingReferenceId,
        totalAmount: booking.totalAmount,
      });
    }

    // Exact trusted server amount (supports FULL or ADVANCE_500 mode)
    const upiVerSt = String(booking.upiPayment?.verificationStatus || 'UNSUBMITTED').toUpperCase();
    const lockedToSubmitted = upiVerSt === 'PENDING_VERIFICATION' || upiVerSt === 'VERIFIED';
    const requestedMode = lockedToSubmitted
      ? booking.upiPayment?.paymentMode || booking.paymentPlan || 'FULL'
      : req.query?.paymentMode || booking.upiPayment?.paymentMode || booking.paymentPlan || 'FULL';

    const breakdown = resolveBookingPaymentAmounts(booking, requestedMode);
    const exactAmount = breakdown.totalAmount;
    const payableNow =
      lockedToSubmitted && Number(booking.upiPayment?.expectedAmount || 0) > 0
        ? Math.min(exactAmount, Number(booking.upiPayment.expectedAmount))
        : breakdown.payableNow;
    const balanceAfterPayment = Math.max(0, exactAmount - payableNow);
    const bookingRef = booking.bookingReferenceId || String(booking._id);

    // Build standard UPI URI
    const upiUri = buildUpiPaymentUri({
      upiId: hostUpi,
      payeeName,
      amount: payableNow,
      bookingRef,
    });

    // Generate Scannable QR Code Data URL
    let qrCodeDataUrl = '';
    try {
      qrCodeDataUrl = await QRCode.toDataURL(upiUri, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 320,
        color: {
          dark: '#030712',
          light: '#ffffff',
        },
      });
    } catch (qrErr) {
      console.error('Failed to generate QR code data URL:', qrErr);
    }

    return res.json({
      success: true,
      isConfigured: true,
      bookingId: booking._id,
      bookingReferenceId: booking.bookingReferenceId,
      stayTitle: booking.stayTitle,
      roomNumber: booking.roomNumber,
      roomType: booking.roomType,
      checkIn: booking.checkIn,
      checkOut: booking.checkOut,
      durationDisplay: booking.durationDisplay,
      totalAmount: exactAmount,
      payableNow,
      balanceAfterPayment,
      paymentMode: breakdown.paymentMode,
      advanceAllowed: breakdown.advanceAllowed,
      advanceAmount: ADVANCE_BOOKING_AMOUNT,
      paidAmount: Number(booking.paidAmount || 0),
      balanceDue: Number(booking.balanceDue || 0),
      expectedAmount: Number(booking.upiPayment?.expectedAmount || payableNow),
      currency: 'INR',
      recipientUpiId: hostUpi,
      recipientPayeeName: payeeName,
      upiUri,
      qrCodeDataUrl,
      paymentStatus: booking.paymentStatus,
      paymentPlan: booking.paymentPlan || breakdown.paymentMode,
      verificationStatus: booking.upiPayment?.verificationStatus || 'UNSUBMITTED',
      submittedReference: booking.upiPayment?.transactionRef || '',
      submittedAt: booking.upiPayment?.submittedAt || null,
      rejectionReason: booking.upiPayment?.rejectionReason || '',
      receiptUrl: booking.upiPayment?.receiptUrl || '',
      submissionCount: booking.upiPayment?.submissionCount || 0,
      isRecheckRequested: Boolean(booking.upiPayment?.isRecheckRequested),
      maxSubmissions: 2,
      paymentDeadline: booking.paymentDeadline,
    });
  } catch (error) {
    console.error('Get Booking UPI Details Error:', error);
    return next(error);
  }
};

// @desc    Guest submits UPI transaction reference number (UTR/RRN) & optional receipt
// @route   POST /api/payments/submit-upi-reference
// @access  Private
export const submitUpiPayment = async (req, res, next) => {
  try {
    const { bookingId, bookingReferenceId, transactionRef, receiptImage, receiptUrl, paymentMode } = req.body;

    const query = bookingId && mongoose.Types.ObjectId.isValid(bookingId)
      ? { _id: bookingId }
      : { bookingReferenceId: bookingReferenceId || bookingId };

    const booking = await Booking.findOne(query);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking reservation not found.' });
    }

    // IDOR Protection: Only the guest who booked or an admin may submit payment reference
    const callerId = req.user?._id?.toString();
    const callerEmail = req.user?.email?.toLowerCase().trim();
    const isGuest =
      idsMatch(callerId, booking.userId) ||
      (callerEmail && booking.email && callerEmail === booking.email.toLowerCase().trim());
    const isAdmin = isAdminUser(req);

    if (!isGuest && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You can only submit payment references for your own bookings.',
      });
    }

    // Normalize and validate reference
    const normalizedRef = normalizeTransactionRef(transactionRef);
    if (!normalizedRef || normalizedRef.length < 6 || normalizedRef.length > 40) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid UPI transaction reference number (UTR / RRN, 6-40 alphanumeric characters).',
      });
    }

    // Prevent changing reference if already verified
    if (booking.upiPayment?.verificationStatus === 'VERIFIED') {
      return res.status(400).json({
        success: false,
        message: 'This payment has already been verified and confirmed by the host.',
      });
    }

    // Check submission attempts limit (Max 2 attempts: 1 initial + 1 re-submission)
    const currentSubmissions = Number(booking.upiPayment?.submissionCount || 0);
    if (currentSubmissions >= 2) {
      return res.status(400).json({
        success: false,
        message: 'Maximum payment attempts (2) reached for this booking. Please contact the host directly.',
      });
    }

    // Database-level Uniqueness Check: Prevent duplicate reference usage across different bookings
    const duplicatePayment = await Payment.findOne({
      transactionRef: normalizedRef,
      bookingId: { $ne: booking._id },
      paymentStatus: { $in: ['PENDING', 'AWAITING_VERIFICATION', 'COMPLETED'] },
    }).lean();

    if (duplicatePayment) {
      return res.status(409).json({
        success: false,
        message: 'This UPI transaction reference (UTR/RRN) has already been submitted for another booking. Duplicate references are rejected.',
      });
    }

    const duplicateBooking = await Booking.findOne({
      _id: { $ne: booking._id },
      $or: [
        {
          'upiPayment.transactionRef': normalizedRef,
          status: { $in: ['CONFIRMED', 'AWAITING_PAYMENT', 'CHECKED_IN'] },
          'upiPayment.verificationStatus': { $in: ['PENDING_VERIFICATION', 'VERIFIED'] },
        },
        { 'paymentHistory.transactionRef': normalizedRef },
        {
          'activeExtension.transactionRef': normalizedRef,
          'activeExtension.status': 'PENDING_VERIFICATION',
        },
      ],
    }).lean();

    if (duplicateBooking) {
      return res.status(409).json({
        success: false,
        message: 'This UPI transaction reference (UTR/RRN) has already been used for another booking.',
      });
    }

    // Optional receipt upload/validation via secure Cloudinary image utility
    const rawReceiptInput = (receiptImage || receiptUrl || '').trim();
    let finalReceiptUrl = '';
    if (rawReceiptInput) {
      try {
        finalReceiptUrl = await uploadSecureImage(rawReceiptInput, 'stayin/receipts');
      } catch (uploadErr) {
        return res.status(400).json({
          success: false,
          message: uploadErr.message || 'Invalid receipt image or URL format.',
        });
      }
    }

    // Resolve recipient UPI ID
    const stay = await Stay.findById(booking.stayId).select('upiSettings').lean();
    const host = await Host.findById(booking.hostId).select('name upiSettings').lean();
    const recipientUpi = stay?.upiSettings?.upiId || host?.upiSettings?.upiId || '';
    const payeeName = stay?.upiSettings?.payeeName || host?.upiSettings?.payeeName || host?.name || '';

    const breakdown = resolveBookingPaymentAmounts(
      booking,
      paymentMode || booking.upiPayment?.paymentMode || booking.paymentPlan || 'FULL'
    );
    const submittedExpectedAmount = breakdown.payableNow;

    // Update Booking Record
    booking.paymentMethod = 'UPI';
    booking.paymentStatus = 'PENDING';
    booking.paymentPlan = breakdown.paymentMode;
    booking.transactionRef = normalizedRef;
    if (finalReceiptUrl) {
      booking.receiptUrl = finalReceiptUrl;
    }
    if (!booking.upiPayment) {
      booking.upiPayment = {};
    }
    booking.upiPayment.upiId = recipientUpi;
    booking.upiPayment.payeeName = payeeName;
    booking.upiPayment.paymentMode = breakdown.paymentMode;
    booking.upiPayment.expectedAmount = submittedExpectedAmount;
    booking.upiPayment.transactionRef = normalizedRef;
    booking.upiPayment.receiptUrl = finalReceiptUrl || booking.upiPayment.receiptUrl || '';
    booking.upiPayment.verificationStatus = 'PENDING_VERIFICATION';
    booking.upiPayment.submittedAt = new Date();
    booking.upiPayment.rejectionReason = '';
    booking.upiPayment.submissionCount = currentSubmissions + 1;
    booking.upiPayment.isRecheckRequested = false;

    // If booking was awaiting payment, keep it open for verification
    if (booking.status === 'AWAITING_PAYMENT' || booking.status === 'PENDING') {
      // Extend or maintain payment status
      booking.paymentStatus = 'PENDING';
    }

    booking.auditLog.push({
      action: 'REFERENCE_SUBMITTED',
      performedBy: req.user?._id || null,
      performerRole: 'guest',
      timestamp: new Date(),
      details: {
        transactionRef: normalizedRef,
        amount: submittedExpectedAmount,
        totalBookingAmount: booking.totalAmount,
        paymentMode: breakdown.paymentMode,
        receiptUrl: finalReceiptUrl,
        submissionAttempt: currentSubmissions + 1,
        maxAttempts: 2,
      },
      note: currentSubmissions === 0
        ? `Guest submitted UPI transaction reference (${breakdown.paymentMode === 'ADVANCE_500' ? 'Advance ₹500' : 'Full Payment'}) for host verification`
        : 'Guest re-submitted corrected UPI transaction reference (Final Attempt)',
    });

    await booking.save();

    // Idempotent Payment Collection Record
    try {
      await Payment.findOneAndUpdate(
        { bookingId: booking._id },
        {
          $set: {
            bookingReferenceId: booking.bookingReferenceId,
            stayId: booking.stayId,
            hostId: booking.hostId,
            userId: booking.userId || null,
            amount: submittedExpectedAmount,
            currency: 'INR',
            paymentMethod: 'UPI',
            paymentStatus: 'AWAITING_VERIFICATION',
            transactionId: normalizedRef,
            transactionRef: normalizedRef,
            recipientUpiId: recipientUpi,
            verificationStatus: 'PENDING_VERIFICATION',
            receiptUrl: finalReceiptUrl || booking.upiPayment.receiptUrl,
            auditNotes:
              breakdown.paymentMode === 'ADVANCE_500'
                ? `Guest submitted ₹${submittedExpectedAmount} advance UPI reference (Remaining ₹${breakdown.balanceAfterPayment} due at check-in)`
                : 'Guest submitted UPI reference, awaiting host bank verification',
          },
          $push: {
            auditLog: {
              action: 'REFERENCE_SUBMITTED',
              performedBy: req.user?._id || null,
              performerRole: 'guest',
              timestamp: new Date(),
              details: { transactionRef: normalizedRef },
              note: 'Guest submitted reference',
            },
          },
        },
        { upsert: true, new: true }
      );
    } catch (dbErr) {
      if (dbErr.code === 11000) {
        return res.status(409).json({
          success: false,
          message: 'This UPI transaction reference is already recorded for an active transaction.',
        });
      }
      throw dbErr;
    }

    // Send automated branded email alert ONLY to active property manager or host fallback
    try {
      const recipient = await resolveOperationalEmailRecipient(booking.stayId);
      if (recipient?.to) {
        const clientBaseUrl = getPublicClientBaseUrl(req);
        const hostDashboardUrl = `${clientBaseUrl}/host/dashboard?tab=users&subtab=requests`;

        sendPaymentSubmittedToHostEmail({
          hostEmail: recipient.to,
          hostName: recipient.name || 'Host Partner',
          guestName: booking.fullName,
          roomCategory: booking.roomType || 'Standard',
          roomType: booking.roomType || 'Standard',
          roomNumber: booking.roomNumber,
          durationDisplay: booking.durationDisplay,
          rateUnit: booking.rateUnit,
          bookedMonths: booking.bookedMonths,
          checkIn: booking.checkIn,
          checkOut: booking.checkOut,
          amount: submittedExpectedAmount,
          transactionRef: normalizedRef,
          bookingId: booking._id,
          bookingReferenceId: booking.bookingReferenceId,
          dashboardUrl: hostDashboardUrl,
        }).catch((err) => {
          console.warn('[Email Warning] Could not notify host of submitted payment via email:', err.message);
        });
      }
    } catch (e) {
      console.warn('[Email Warning] Host lookup error for payment submission:', e.message);
    }

    // Real-time WebSockets dispatch to Host, Stay room (active manager) & Guest
    emitToHost([booking.hostId], 'payment:submitted', {
      bookingId: booking._id,
      bookingReferenceId: booking.bookingReferenceId,
      transactionRef: normalizedRef,
      guestName: booking.fullName,
      amount: submittedExpectedAmount,
      totalAmount: booking.totalAmount,
      paymentMode: breakdown.paymentMode,
      stayTitle: booking.stayTitle,
      roomNumber: booking.roomNumber,
      verificationStatus: 'PENDING_VERIFICATION',
    });
    emitToStay(booking.stayId, 'payment:submitted', {
      bookingId: booking._id,
      bookingReferenceId: booking.bookingReferenceId,
      transactionRef: normalizedRef,
      guestName: booking.fullName,
      amount: submittedExpectedAmount,
      totalAmount: booking.totalAmount,
      paymentMode: breakdown.paymentMode,
      stayTitle: booking.stayTitle,
      roomNumber: booking.roomNumber,
      verificationStatus: 'PENDING_VERIFICATION',
    });
    emitToHost([booking.hostId], 'booking:updated', {
      bookingId: booking._id,
      bookingReferenceId: booking.bookingReferenceId,
      paymentStatus: 'AWAITING_VERIFICATION',
      paymentPlan: booking.paymentPlan,
    });
    emitToStay(booking.stayId, 'booking:updated', {
      bookingId: booking._id,
      bookingReferenceId: booking.bookingReferenceId,
      paymentStatus: 'AWAITING_VERIFICATION',
      paymentPlan: booking.paymentPlan,
    });
    emitToUser([booking.userId, booking.email], 'payment:status_updated', {
      bookingId: booking._id,
      bookingReferenceId: booking.bookingReferenceId,
      verificationStatus: 'PENDING_VERIFICATION',
      transactionRef: normalizedRef,
    });

    return res.json({
      success: true,
      message: currentSubmissions === 0
        ? 'Payment reference submitted successfully! The host will verify your payment in their bank/UPI app.'
        : 'Corrected payment reference submitted for final verification. The host will review your details.',
      booking,
      submittedReference: normalizedRef,
      verificationStatus: 'PENDING_VERIFICATION',
      submissionCount: booking.upiPayment.submissionCount,
      maxSubmissions: 2,
    });
  } catch (error) {
    console.error('Submit UPI Payment Error:', error);
    return next(error);
  }
};

// @desc    Host verifies or rejects a submitted UPI transaction reference
// @route   POST /api/payments/verify-reference
// @access  Private / Host
export const verifyHostPayment = async (req, res, next) => {
  try {
    const { bookingId, action, rejectionReason, verificationNote } = req.body;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking reservation not found.' });
    }

    // IDOR Protection: Host owner or ACTIVE property manager for this booking's property
    const callerId = req.user?._id?.toString();
    const isCallerAdmin = isAdminUser(req);
    const isDirectOwner =
      isCallerAdmin ||
      idsMatch(callerId, booking.hostId) ||
      idsMatch(req.hostAccount?._id, booking.hostId);
    const verifyAccess = !isDirectOwner && booking.stayId ? await resolvePropertyAccess(req, booking.stayId) : null;
    const isAuthorized = isDirectOwner || Boolean(verifyAccess?.canOperateRoomsAndBookings);

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to verify payments for this property.',
      });
    }

    const hostUser = req.user?._id || booking.hostId;
    const now = new Date();
    const isExtensionPending = booking.activeExtension?.status === 'PENDING_VERIFICATION';

    if (action === 'VERIFY') {
      if (!isExtensionPending && booking.upiPayment?.verificationStatus === 'VERIFIED') {
        return res.status(409).json({
          success: false,
          message: 'This payment has already been verified.',
        });
      }
      if (isExtensionPending) {
        const ext = booking.activeExtension;
        const baseHistory = buildSeededPaymentHistory(booking);
        const extMonths = Array.isArray(ext.targetMonths) && ext.targetMonths.length > 0
          ? ext.targetMonths
          : computeNextExtensionPeriod(booking, 1).targetMonths;
        const extMonthKey = extMonths[0] || '';
        const extMonthLabel = ext.targetMonthLabel || extMonths.map(formatMonthKeyLabel).join(', ');
        const extAmount = Number(ext.amount || 0);
        const extRoomNumber = String(ext.targetRoomNumber || booking.roomNumber || '').trim();
        const extRoomType = String(ext.targetRoomType || booking.roomType || 'Standard').trim();
        const extUtr = String(ext.transactionRef || '').trim();

        baseHistory.push({
          monthKey: extMonthKey,
          monthLabel: extMonthLabel,
          roomNumber: extRoomNumber,
          roomType: extRoomType,
          amount: extAmount,
          transactionRef: extUtr,
          paymentMethod: 'UPI',
          status: 'VERIFIED',
          verifiedAt: now,
          verifiedBy: hostUser,
          isExtension: true,
        });

        const existingMonths = Array.isArray(booking.bookedMonths) ? [...booking.bookedMonths] : [];
        const updatedMonths = Array.from(new Set([...existingMonths, ...extMonths])).sort();
        const wasCheckedOut = ['CHECKED_OUT', 'COMPLETED'].includes(String(booking.status || '').toUpperCase());

        booking.paymentHistory = baseHistory;
        booking.bookedMonths = updatedMonths;
        if (ext.targetCheckOut) {
          booking.checkOut = new Date(ext.targetCheckOut);
        }
        booking.roomNumber = extRoomNumber || booking.roomNumber;
        booking.roomType = extRoomType || booking.roomType;
        booking.durationDisplay = `${updatedMonths.length} Month${updatedMonths.length > 1 ? 's' : ''}`;
        const priorPaid = Number(booking.paidAmount || 0) > 0 ? Number(booking.paidAmount) : Number(booking.totalAmount || 0);
        booking.totalAmount = Number(booking.totalAmount || 0) + extAmount;
        booking.paidAmount = priorPaid + extAmount;
        booking.balanceDue = 0;
        booking.paymentStatus = 'PAID';
        booking.lastPaymentVerifiedAt = now;
        if (wasCheckedOut) {
          booking.status = 'CONFIRMED';
          booking.checkedOutAt = null;
        } else if (booking.status !== 'CHECKED_IN') {
          booking.status = 'CONFIRMED';
        }
        if (!booking.checkInCode) {
          booking.checkInCode = await generateUniqueBookingPassKey();
        }
        if (extUtr) {
          booking.transactionRef = extUtr;
        }

        booking.activeExtension = {
          status: 'NONE',
          targetMonths: [],
          targetMonthLabel: '',
          targetRoomNumber: '',
          targetRoomType: '',
          targetCheckIn: null,
          targetCheckOut: null,
          amount: 0,
          transactionRef: '',
          rejectionReason: '',
          submittedAt: null,
          requestedAt: null,
          submissionCount: 0,
        };

        const nextCycleKey = booking.checkOut ? new Date(booking.checkOut).toISOString().slice(0, 10) : '';
        booking.renewalNotifications = {
          cycleKey: nextCycleKey,
          pre5DaySent: false,
          pre5DaySentAt: null,
          postDaysSent: [],
          lastSentAt: null,
        };

        booking.auditLog.push({
          action: 'VALIDITY_EXTENDED',
          performedBy: hostUser,
          performerRole: 'host',
          timestamp: now,
          details: {
            monthKey: extMonthKey,
            monthLabel: extMonthLabel,
            roomNumber: extRoomNumber,
            transactionRef: extUtr,
            amount: extAmount,
          },
          note: `Host verified Extend Validity UTR for ${extMonthLabel} (Room ${extRoomNumber})`,
        });

        await booking.save();

        // Append dedicated Payment ledger entry without overwriting original month payment record
        try {
          await Payment.create({
            bookingId: booking._id,
            bookingReferenceId: booking.bookingReferenceId,
            stayId: booking.stayId,
            hostId: booking.hostId,
            userId: booking.userId || null,
            amount: extAmount,
            currency: 'INR',
            paymentMethod: 'UPI',
            paymentStatus: 'COMPLETED',
            transactionId: `EXT-${extUtr || Date.now().toString().slice(-8)}`,
            transactionRef: extUtr,
            verificationStatus: 'VERIFIED',
            verifiedBy: hostUser,
            verifiedAt: now,
            auditNotes: `Validity extension verified for ${extMonthLabel}`,
          });
        } catch (payCreateErr) {
          console.warn('Extension Payment record note:', payCreateErr.message);
        }

        resolvePaymentGuestRecipient(booking)
          .then(({ guestEmail, guestName }) => {
            if (!guestEmail) return null;
            return sendBookingConfirmedEmail({
              guestEmail,
              guestName,
              stayTitle: booking.stayTitle,
              roomNumber: booking.roomNumber,
              totalAmount: extAmount,
              checkInCode: booking.checkInCode || booking.bookingReferenceId,
              bookingId: booking._id,
              bookingReferenceId: booking.bookingReferenceId,
              bookingUrl: `${getPublicClientBaseUrl(req)}/booking/${booking._id}`,
            });
          })
          .catch((err) => {
            console.warn('[Email Warning] Could not send extension confirmation email:', err.message);
          });

        emitToUser([booking.userId, booking.email], 'payment:verified', {
          bookingId: booking._id,
          bookingReferenceId: booking.bookingReferenceId,
          bookingStatus: booking.status,
          checkInCode: booking.checkInCode,
          isExtension: true,
          booking,
        });
        emitToUser([booking.userId, booking.email], 'booking:confirmed', {
          bookingId: booking._id,
          bookingReferenceId: booking.bookingReferenceId,
          checkInCode: booking.checkInCode,
          booking,
        });
        emitToHost([booking.hostId], 'booking:updated', {
          bookingId: booking._id,
          bookingReferenceId: booking.bookingReferenceId,
          status: booking.status,
          paymentStatus: 'PAID',
          isExtension: true,
          booking,
        });
        emitToGlobal('stay:availability_changed', {
          stayId: booking.stayId,
          roomNumber: booking.roomNumber,
        });

        return res.json({
          success: true,
          message: `Validity extended for ${extMonthLabel} (₹${extAmount.toLocaleString('en-IN')}).`,
          checkInCode: booking.checkInCode,
          booking,
          isExtension: true,
        });
      }

      const verifiedMode = booking.upiPayment?.paymentMode || booking.paymentPlan || 'FULL';
      const totalBookingAmount = Math.max(0, Number(booking.totalAmount || 0));
      const fallbackAmounts = resolveBookingPaymentAmounts(totalBookingAmount, verifiedMode);
      const expectedAmt = Number(booking.upiPayment?.expectedAmount || 0);
      const verifiedPaidAmount =
        verifiedMode === 'ADVANCE_500' && fallbackAmounts.advanceAllowed
          ? expectedAmt > 0 && expectedAmt < totalBookingAmount
            ? expectedAmt
            : ADVANCE_BOOKING_AMOUNT
          : totalBookingAmount;
      const remainingDue = Math.max(0, totalBookingAmount - verifiedPaidAmount);
      const isAdvancePayment = remainingDue > 0;

      booking.paymentPlan = isAdvancePayment ? 'ADVANCE_500' : 'FULL';
      booking.paidAmount = verifiedPaidAmount;
      booking.balanceDue = remainingDue;
      booking.paymentStatus = isAdvancePayment ? 'PARTIALLY_PAID' : 'PAID';
      booking.status = 'CONFIRMED';
      booking.lastPaymentVerifiedAt = now;
      if (!booking.checkInCode) {
        booking.checkInCode = await generateUniqueBookingPassKey();
      }
      if (!booking.upiPayment) booking.upiPayment = {};
      booking.upiPayment.paymentMode = booking.paymentPlan;
      booking.upiPayment.expectedAmount = verifiedPaidAmount;
      booking.upiPayment.verificationStatus = 'VERIFIED';
      booking.upiPayment.verifiedAt = now;
      booking.upiPayment.verifiedBy = hostUser;
      booking.upiPayment.verificationNote =
        verificationNote ||
        (isAdvancePayment
          ? `Advance of ₹${verifiedPaidAmount} verified in host bank/UPI statement (₹${remainingDue} due at check-in)`
          : 'Verified in host bank/UPI statement');
      booking.approvedAt = booking.approvedAt || now;
      if (booking.upiPayment.transactionRef) {
        booking.transactionRef = booking.upiPayment.transactionRef;
      }
      if (booking.upiPayment.receiptUrl) {
        booking.receiptUrl = booking.upiPayment.receiptUrl;
      }
      if (!Array.isArray(booking.paymentHistory) || booking.paymentHistory.length === 0) {
        booking.paymentHistory = buildSeededPaymentHistory(booking, {
          amount: verifiedPaidAmount,
          labelSuffix: isAdvancePayment ? 'Advance' : '',
        });
      }

      const auditEntry = {
        action: 'PAYMENT_VERIFIED',
        performedBy: hostUser,
        performerRole: 'host',
        timestamp: now,
        details: {
          transactionRef: booking.upiPayment.transactionRef,
          amount: verifiedPaidAmount,
          totalAmount: totalBookingAmount,
          balanceDue: remainingDue,
          paymentPlan: booking.paymentPlan,
          verificationNote: booking.upiPayment.verificationNote,
        },
        note: isAdvancePayment
          ? `Host verified ₹${verifiedPaidAmount} advance and confirmed booking (₹${remainingDue} balance due at check-in)`
          : 'Host verified incoming transaction in UPI/bank account and confirmed booking',
      };

      // Atomic DB claim + Payment sync inside a MongoDB transaction so partial failures roll back cleanly
      const claimedBooking = await executeWithTransaction(async (session) => {
        const claimed = await Booking.findOneAndUpdate(
          {
            _id: booking._id,
            'upiPayment.verificationStatus': { $ne: 'VERIFIED' },
          },
          {
            $set: {
              paymentPlan: booking.paymentPlan,
              paidAmount: booking.paidAmount,
              balanceDue: booking.balanceDue,
              paymentStatus: booking.paymentStatus,
              status: booking.status,
              lastPaymentVerifiedAt: booking.lastPaymentVerifiedAt,
              checkInCode: booking.checkInCode,
              transactionRef: booking.transactionRef,
              receiptUrl: booking.receiptUrl,
              approvedAt: booking.approvedAt,
              paymentHistory: booking.paymentHistory,
              upiPayment: booking.upiPayment,
            },
            $push: { auditLog: auditEntry },
          },
          { new: true, ...(session ? { session } : {}) }
        );

        if (!claimed) {
          return null;
        }

        await Payment.findOneAndUpdate(
          { bookingId: booking._id },
          {
            $set: {
              amount: verifiedPaidAmount,
              paymentStatus: 'COMPLETED',
              verificationStatus: 'VERIFIED',
              verifiedBy: hostUser,
              verifiedAt: now,
              auditNotes: isAdvancePayment
                ? `Advance of ₹${verifiedPaidAmount} verified; ₹${remainingDue} balance due at check-in`
                : 'Host verified and confirmed',
            },
            $push: {
              auditLog: {
                action: 'PAYMENT_VERIFIED',
                performedBy: hostUser,
                performerRole: 'host',
                timestamp: now,
                details: {
                  transactionRef: booking.upiPayment.transactionRef,
                  amount: verifiedPaidAmount,
                  balanceDue: remainingDue,
                },
                note: isAdvancePayment ? 'Host confirmed advance payment' : 'Host confirmed payment',
              },
            },
          },
          { upsert: true, ...(session ? { session } : {}) }
        );

        return claimed;
      });

      if (!claimedBooking) {
        return res.status(409).json({
          success: false,
          message: 'This payment has already been verified.',
        });
      }

      // Record per-night billing (+N nights * ₹50) for Hotel/HomeStay online bookings
      await recordOnlineBookingNightlyBilling(booking);

      // Automated Branded Booking Confirmation Email to guest with Check-In pass
      resolvePaymentGuestRecipient(booking)
        .then(({ guestEmail, guestName }) => {
          if (!guestEmail) return null;
          return sendBookingConfirmedEmail({
            guestEmail,
            guestName,
            stayTitle: booking.stayTitle,
            roomNumber: booking.roomNumber,
            totalAmount: verifiedPaidAmount,
            checkInCode: booking.checkInCode || booking.bookingReferenceId,
            bookingId: booking._id,
            bookingReferenceId: booking.bookingReferenceId,
            bookingUrl: `${getPublicClientBaseUrl(req)}/booking/${booking._id}`,
          });
        })
        .catch((err) => {
          console.warn('[Email Warning] Could not send booking confirmation email:', err.message);
        });

      // Real-time WebSockets dispatch to Guest & Host
      emitToUser([booking.userId, booking.email], 'payment:verified', {
        bookingId: booking._id,
        bookingReferenceId: booking.bookingReferenceId,
        bookingStatus: 'CONFIRMED',
        paymentStatus: booking.paymentStatus,
        paidAmount: booking.paidAmount,
        balanceDue: booking.balanceDue,
        checkInCode: booking.checkInCode,
        booking,
      });
      emitToUser([booking.userId, booking.email], 'booking:confirmed', {
        bookingId: booking._id,
        bookingReferenceId: booking.bookingReferenceId,
        checkInCode: booking.checkInCode,
        booking,
      });
      await recordAuditLog({
        actorId: req.user?._id,
        actorRole: isCallerAdmin ? 'ADMIN' : verifyAccess?.role || 'HOST_OWNER',
        stayId: booking.stayId,
        bookingId: booking._id,
        action: 'PAYMENT_VERIFIED',
        details: {
          transactionRef: booking.upiPayment?.transactionRef,
          paidAmount: booking.paidAmount,
          balanceDue: booking.balanceDue,
        },
      });
      emitToHost([booking.hostId], 'booking:updated', {
        bookingId: booking._id,
        bookingReferenceId: booking.bookingReferenceId,
        status: 'CONFIRMED',
        paymentStatus: booking.paymentStatus,
        paidAmount: booking.paidAmount,
        balanceDue: booking.balanceDue,
        checkInCode: booking.checkInCode,
        booking,
      });
      emitToStay(booking.stayId, 'booking:updated', {
        bookingId: booking._id,
        bookingReferenceId: booking.bookingReferenceId,
        status: 'CONFIRMED',
        paymentStatus: booking.paymentStatus,
        paidAmount: booking.paidAmount,
        balanceDue: booking.balanceDue,
        checkInCode: booking.checkInCode,
        booking,
      });
      emitToGlobal('stay:availability_changed', {
        stayId: booking.stayId,
        roomNumber: booking.roomNumber,
      });

      return res.json({
        success: true,
        message: isAdvancePayment
          ? `Advance of ₹${verifiedPaidAmount.toLocaleString('en-IN')} verified! Remaining ₹${remainingDue.toLocaleString('en-IN')} due at check-in. Booking ${booking.bookingReferenceId} confirmed.`
          : `Payment of ₹${totalBookingAmount.toLocaleString('en-IN')} verified successfully! Booking ${booking.bookingReferenceId} is confirmed.`,
        checkInCode: booking.checkInCode,
        booking,
      });
    }

    if (action === 'REJECT' || action === 'REQUEST_RECHECK') {
      const cleanReason = String(rejectionReason || 'Payment could not be verified in host bank account').trim();

      // Rejecting an Extend Validity UTR MUST NOT cancel or alter the existing verified stay
      if (isExtensionPending) {
        booking.activeExtension.status = 'REJECTED';
        booking.activeExtension.rejectionReason = cleanReason;
        booking.auditLog.push({
          action: 'EXTENSION_PAYMENT_REJECTED',
          performedBy: hostUser,
          performerRole: 'host',
          timestamp: now,
          details: {
            transactionRef: booking.activeExtension.transactionRef,
            rejectionReason: cleanReason,
          },
          note: `Host rejected Extend Validity UTR without affecting active stay: ${cleanReason}`,
        });
        await booking.save();

        resolvePaymentGuestRecipient(booking)
          .then(({ guestEmail, guestName }) => {
            if (!guestEmail) return null;
            return sendPaymentRejectedToGuestEmail({
              guestEmail,
              guestName,
              stayTitle: booking.stayTitle,
              roomNumber: booking.activeExtension?.targetRoomNumber || booking.roomNumber,
              transactionRef: booking.activeExtension?.transactionRef,
              rejectionReason: cleanReason,
              canResubmit: true,
              bookingId: booking._id,
              bookingReferenceId: booking.bookingReferenceId,
              isExtension: true,
              bookingUrl: `${getPublicClientBaseUrl(req)}/booking/${booking._id}`,
            });
          })
          .catch((err) => console.warn('[Email Warning] Guest extension payment rejection email:', err.message));

        emitToUser([booking.userId, booking.email], 'payment:rejected', {
          bookingId: booking._id,
          bookingReferenceId: booking.bookingReferenceId,
          rejectionReason: cleanReason,
          canResubmit: true,
          isExtension: true,
          booking,
        });
        emitToHost([booking.hostId], 'booking:updated', {
          bookingId: booking._id,
          bookingReferenceId: booking.bookingReferenceId,
          booking,
        });
        emitToGlobal('stay:availability_changed', {
          stayId: booking.stayId,
          roomNumber: booking.activeExtension?.targetRoomNumber || booking.roomNumber,
        });

        return res.json({
          success: true,
          message: 'Extension UTR rejected. Guest can submit a valid 12-digit UTR within the grace window.',
          booking,
          canResubmit: true,
          isExtension: true,
        });
      }

      if (!booking.upiPayment) booking.upiPayment = {};
      const currentCount = Number(booking.upiPayment.submissionCount || 0);
      const canResubmit = currentCount < 2;

      booking.upiPayment.verificationStatus = 'REJECTED';
      booking.upiPayment.rejectionReason = cleanReason;
      booking.upiPayment.isRecheckRequested = canResubmit;
      booking.paymentStatus = 'FAILED';

      booking.auditLog.push({
        action: canResubmit ? 'PAYMENT_RECHECK_REQUESTED' : 'PAYMENT_REJECTED',
        performedBy: hostUser,
        performerRole: 'host',
        timestamp: now,
        details: {
          transactionRef: booking.upiPayment.transactionRef,
          rejectionReason: cleanReason,
          submissionCount: currentCount,
          canResubmit,
        },
        note: canResubmit
          ? `Host requested correct UTR from guest (Attempt ${currentCount} of 2): ${cleanReason}`
          : `Host rejected payment reference (Final attempt reached): ${cleanReason}`,
      });

      await booking.save();

      // Update Payment record
      await Payment.findOneAndUpdate(
        { bookingId: booking._id },
        {
          $set: {
            paymentStatus: 'FAILED',
            verificationStatus: 'REJECTED',
            auditNotes: `Rejected by host: ${cleanReason}`,
          },
          $push: {
            auditLog: {
              action: canResubmit ? 'PAYMENT_RECHECK_REQUESTED' : 'PAYMENT_REJECTED',
              performedBy: hostUser,
              performerRole: 'host',
              timestamp: now,
              details: { rejectionReason: cleanReason },
              note: canResubmit ? 'Host requested re-entry of payment reference' : 'Host rejected payment reference',
            },
          },
        }
      );

      resolvePaymentGuestRecipient(booking)
        .then(({ guestEmail, guestName }) => {
          if (!guestEmail) return null;
          return sendPaymentRejectedToGuestEmail({
            guestEmail,
            guestName,
            stayTitle: booking.stayTitle,
            roomNumber: booking.roomNumber,
            transactionRef: booking.upiPayment?.transactionRef,
            rejectionReason: cleanReason,
            canResubmit,
            bookingId: booking._id,
            bookingReferenceId: booking.bookingReferenceId,
            isExtension: false,
            bookingUrl: `${getPublicClientBaseUrl(req)}/booking/${booking._id}`,
          });
        })
        .catch((err) => console.warn('[Email Warning] Guest payment rejection email:', err.message));

      // Real-time WebSockets dispatch to Guest & Host
      emitToUser([booking.userId, booking.email], 'payment:rejected', {
        bookingId: booking._id,
        bookingReferenceId: booking.bookingReferenceId,
        rejectionReason: cleanReason,
        canResubmit,
      });
      await recordAuditLog({
        actorId: req.user?._id,
        actorRole: isCallerAdmin ? 'ADMIN' : verifyAccess?.role || 'HOST_OWNER',
        stayId: booking.stayId,
        bookingId: booking._id,
        action: 'PAYMENT_REJECTED',
        details: { rejectionReason: cleanReason, canResubmit },
      });
      emitToHost([booking.hostId], 'booking:updated', {
        bookingId: booking._id,
        bookingReferenceId: booking.bookingReferenceId,
        booking,
      });
      emitToStay(booking.stayId, 'booking:updated', {
        bookingId: booking._id,
        bookingReferenceId: booking.bookingReferenceId,
        booking,
      });

      return res.json({
        success: true,
        message: canResubmit
          ? 'Re-request sent to guest to provide correct UTR (last chance).'
          : 'Payment reference rejected. Maximum attempts reached.',
        booking,
        canResubmit,
      });
    }

    return res.status(400).json({ success: false, message: 'Invalid verification action. Must be VERIFY, REJECT, or REQUEST_RECHECK.' });
  } catch (error) {
    console.error('Verify Host Payment Error:', error);
    return next(error);
  }
};

// @desc    Get host UPI configuration
// @route   GET /api/payments/host-payment-settings
// @access  Private / Host
export const getHostUpiSettings = async (req, res, next) => {
  try {
    const hostId = req.user?._id;
    if (!hostId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const host = await Host.findById(hostId).select('name upiSettings email phone').lean();
    if (!host) {
      return res.status(404).json({ success: false, message: 'Host account not found.' });
    }

    const upiSettings = host.upiSettings || {
      upiId: '',
      payeeName: host.name || '',
      qrCodeUrl: '',
      isConfigured: false,
      isVerified: false,
    };

    // Generate sample QR code if configured
    let sampleQr = '';
    if (upiSettings.upiId && isValidUpiId(upiSettings.upiId)) {
      try {
        const sampleUri = buildUpiPaymentUri({
          upiId: upiSettings.upiId,
          payeeName: upiSettings.payeeName || host.name,
          amount: 0,
          bookingRef: 'Property Booking',
        });
        sampleQr = await QRCode.toDataURL(sampleUri, { margin: 2, width: 260 });
      } catch (e) {}
    }

    return res.json({
      success: true,
      upiSettings,
      sampleQrCode: sampleQr,
    });
  } catch (error) {
    console.error('Get Host UPI Settings Error:', error);
    return next(error);
  }
};

// @desc    Update host UPI configuration (VPA & Payee Display Name)
// @route   PUT /api/payments/host-payment-settings
// @access  Private / Host
export const updateHostUpiSettings = async (req, res, next) => {
  try {
    const hostId = req.user?._id;
    const { upiId, payeeName, qrCodeUrl } = req.body;

    if (!hostId) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const cleanUpi = String(upiId || '').trim();
    const cleanPayee = String(payeeName || '').trim();

    if (!isValidUpiId(cleanUpi)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid UPI ID format. Expected format: username@bank (e.g. yourname@okhdfcbank).',
      });
    }

    if (!cleanPayee || cleanPayee.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Payee display name is required (minimum 2 characters).',
      });
    }

    // Generate verified QR code preview for host
    let generatedQr = '';
    try {
      const sampleUri = buildUpiPaymentUri({
        upiId: cleanUpi,
        payeeName: cleanPayee,
        amount: 0,
        bookingRef: 'Direct Stay Payment',
      });
      generatedQr = await QRCode.toDataURL(sampleUri, { margin: 2, width: 280 });
    } catch (qrErr) {
      console.warn('Failed to generate preview QR:', qrErr.message);
    }

    const host = await Host.findById(hostId);
    if (!host) {
      return res.status(404).json({ success: false, message: 'Host account not found.' });
    }

    host.upiSettings = {
      upiId: cleanUpi,
      payeeName: cleanPayee,
      qrCodeUrl: qrCodeUrl || generatedQr,
      isConfigured: true,
      isVerified: true,
      updatedAt: new Date(),
    };

    await host.save();

    // Propagate UPI settings to all published stays owned by this host
    await Stay.updateMany(
      { hostId: host._id },
      {
        $set: {
          'upiSettings.upiId': cleanUpi,
          'upiSettings.payeeName': cleanPayee,
          'upiSettings.qrCodeUrl': qrCodeUrl || generatedQr,
          'upiSettings.isConfigured': true,
        },
      }
    ).catch((err) => console.warn('Could not sync stay UPI settings:', err.message));

    return res.json({
      success: true,
      message: 'Direct UPI payment settings updated successfully! Guests can now pay directly to your account.',
      upiSettings: host.upiSettings,
      sampleQrCode: generatedQr,
    });
  } catch (error) {
    console.error('Update Host UPI Settings Error:', error);
    return next(error);
  }
};

// @desc    Record a manual UPI refund processed by host
// @route   POST /api/payments/record-refund
// @access  Private / Host
export const processManualRefund = async (req, res, next) => {
  try {
    const { bookingId, refundRef, refundAmount, note } = req.body;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking reservation not found.' });
    }

    // IDOR Protection
    const callerId = req.user?._id?.toString();
    const isAuthorized =
      isAdminUser(req) ||
      idsMatch(callerId, booking.hostId) ||
      idsMatch(req.hostAccount?._id, booking.hostId);

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to record refunds for this booking.',
      });
    }

    const cleanRef = normalizeTransactionRef(refundRef);
    const amount = Number(refundAmount || booking.totalAmount);
    const now = new Date();

    booking.paymentStatus = 'REFUNDED';
    booking.status = 'CANCELLED';
    booking.auditLog.push({
      action: 'REFUND_RECORDED',
      performedBy: req.user?._id,
      performerRole: 'host',
      timestamp: now,
      details: { refundRef: cleanRef, refundAmount: amount, note },
      note: `Host recorded manual UPI refund of ₹${amount} (Ref: ${cleanRef})`,
    });

    await booking.save();

    await Payment.findOneAndUpdate(
      { bookingId: booking._id },
      {
        $set: {
          paymentStatus: 'REFUNDED',
          auditNotes: `Refund recorded by host: Ref ${cleanRef}, Amount ₹${amount}`,
        },
        $push: {
          auditLog: {
            action: 'REFUND_RECORDED',
            performedBy: req.user?._id,
            performerRole: 'host',
            timestamp: now,
            details: { refundRef: cleanRef, refundAmount: amount, note },
            note: 'Manual refund processed by host',
          },
        },
      }
    );

    return res.json({
      success: true,
      message: `Refund of ₹${amount.toLocaleString('en-IN')} recorded successfully.`,
      booking,
    });
  } catch (error) {
    console.error('Record Manual Refund Error:', error);
    return next(error);
  }
};

// @desc    Get all payments for a host
// @route   GET /api/payments/host/:hostId
// @access  Private / Host
export const getHostPayments = async (req, res, next) => {
  try {
    const callerId = req.user?._id?.toString();
    const isCallerAdmin = isAdminUser(req);
    const requestedHostId = req.params.hostId;

    if (!requestedHostId || !mongoose.Types.ObjectId.isValid(requestedHostId)) {
      return res.status(400).json({ success: false, message: 'Valid hostId is required.' });
    }

    // IDOR Protection: Enforce that hosts can only inspect their own payment revenue
    let isAuthorized =
      isCallerAdmin ||
      idsMatch(callerId, requestedHostId) ||
      idsMatch(req.hostAccount?._id, requestedHostId);

    if (!isAuthorized && req.user?.email) {
      const host = await Host.findById(requestedHostId).select('email').lean();
      if (host && host.email?.toLowerCase().trim() === req.user.email.toLowerCase().trim()) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to view another host’s payments.',
      });
    }

    const payments = await Payment.find({ hostId: requestedHostId })
      .populate('bookingId', 'fullName roomNumber stayTitle checkIn checkOut bookingReferenceId upiPayment')
      .sort({ createdAt: -1 })
      .lean();

    const totalRevenue = payments
      .filter((p) => p.paymentStatus === 'COMPLETED' || p.verificationStatus === 'VERIFIED')
      .reduce((sum, p) => sum + p.amount, 0);

    return res.json({
      success: true,
      count: payments.length,
      totalRevenue,
      payments,
    });
  } catch (error) {
    console.error('Get host payments error:', error);
    return next(error);
  }
};

// @desc    Get user's personal transaction history
// @route   GET /api/payments/my-payments
// @access  Private / User
export const getMyPayments = async (req, res, next) => {
  try {
    const userId = req.user?._id;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const payments = await Payment.find({ userId })
      .populate('stayId', 'title location images')
      .populate('bookingId', 'fullName roomNumber stayTitle checkIn checkOut upiPayment status')
      .sort({ createdAt: -1 })
      .lean();

    return res.json({
      success: true,
      count: payments.length,
      payments,
    });
  } catch (error) {
    console.error('Get my payments error:', error);
    return next(error);
  }
};

// @desc    Host verifies & settles remaining check-in balance for an ADVANCE_500 booking
// @route   POST /api/payments/settle-balance
// @access  Private / Host
export const settleBookingBalance = async (req, res, next) => {
  try {
    const { bookingId, paymentMethod = 'CASH', transactionRef = '', note = '' } = req.body;
    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ success: false, message: 'Booking reservation not found.' });
    }

    const callerId = req.user?._id?.toString();
    const isCallerAdmin = isAdminUser(req);
    const isDirectOwner =
      isCallerAdmin ||
      idsMatch(callerId, booking.hostId) ||
      idsMatch(req.hostAccount?._id, booking.hostId);
    const settleAccess = !isDirectOwner && booking.stayId ? await resolvePropertyAccess(req, booking.stayId) : null;
    const isAuthorized = isDirectOwner || Boolean(settleAccess?.canOperateRoomsAndBookings);

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to verify payments for this property.',
      });
    }

    const remaining = getRemainingBookingBalance(booking);
    if (remaining <= 0) {
      return res.status(400).json({
        success: false,
        message: 'No pending check-in balance remains for this booking.',
      });
    }

    const cleanMethod = String(paymentMethod || 'CASH').toUpperCase();
    const normalizedRef = transactionRef ? normalizeTransactionRef(transactionRef) : '';
    if (cleanMethod === 'UPI' && normalizedRef && !/^\d{12}$/.test(normalizedRef)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid 12-digit UTR number.',
      });
    }

    if (normalizedRef) {
      const dupBooking = await Booking.findOne({
        _id: { $ne: booking._id },
        $or: [
          {
            'upiPayment.transactionRef': normalizedRef,
            status: { $in: ['CONFIRMED', 'AWAITING_PAYMENT', 'CHECKED_IN'] },
            'upiPayment.verificationStatus': { $in: ['PENDING_VERIFICATION', 'VERIFIED'] },
          },
          { 'paymentHistory.transactionRef': normalizedRef },
        ],
      }).lean();
      if (dupBooking) {
        return res.status(409).json({
          success: false,
          message: 'This UPI transaction reference (UTR) is already recorded for another booking.',
        });
      }
    }

    const hostUser = req.user?._id || booking.hostId;
    const now = new Date();
    const settledAmount = applyBalanceSettlementToBooking(booking, {
      hostUser,
      paymentMethod: cleanMethod,
      transactionRef: normalizedRef,
      note,
      now,
    });

    await booking.save();

    try {
      await Payment.create({
        bookingId: booking._id,
        bookingReferenceId: booking.bookingReferenceId,
        stayId: booking.stayId,
        hostId: booking.hostId,
        userId: booking.userId || null,
        amount: settledAmount,
        currency: 'INR',
        paymentMethod: cleanMethod === 'CASH' ? 'CASH' : cleanMethod === 'OFFLINE' ? 'OFFLINE' : 'UPI',
        paymentStatus: 'COMPLETED',
        transactionId: `BAL-${normalizedRef || Date.now().toString().slice(-8)}`,
        transactionRef: normalizedRef,
        verificationStatus: 'VERIFIED',
        verifiedBy: hostUser,
        verifiedAt: now,
        auditNotes: `Host verified check-in balance of ₹${settledAmount} (${cleanMethod})`,
      });
    } catch (payCreateErr) {
      console.warn('Balance settlement Payment record note:', payCreateErr.message);
    }

    emitToUser([booking.userId, booking.email], 'payment:verified', {
      bookingId: booking._id,
      bookingReferenceId: booking.bookingReferenceId,
      bookingStatus: booking.status,
      paymentStatus: booking.paymentStatus,
      paidAmount: booking.paidAmount,
      balanceDue: booking.balanceDue,
      isBalanceSettled: true,
      booking,
    });
    await recordAuditLog({
      actorId: req.user?._id,
      actorRole: isCallerAdmin ? 'ADMIN' : settleAccess?.role || 'HOST_OWNER',
      stayId: booking.stayId,
      bookingId: booking._id,
      action: 'BALANCE_SETTLED',
      details: { settledAmount, paymentMethod: cleanMethod, transactionRef: normalizedRef },
    });

    emitToHost([booking.hostId], 'booking:updated', {
      bookingId: booking._id,
      bookingReferenceId: booking.bookingReferenceId,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      paidAmount: booking.paidAmount,
      balanceDue: booking.balanceDue,
      isBalanceSettled: true,
      booking,
    });
    emitToStay(booking.stayId, 'booking:updated', {
      bookingId: booking._id,
      bookingReferenceId: booking.bookingReferenceId,
      status: booking.status,
      paymentStatus: booking.paymentStatus,
      paidAmount: booking.paidAmount,
      balanceDue: booking.balanceDue,
      isBalanceSettled: true,
      booking,
    });
    emitToGlobal('stay:availability_changed', {
      stayId: booking.stayId,
      roomNumber: booking.roomNumber,
    });

    return res.json({
      success: true,
      message: `Remaining ₹${settledAmount.toLocaleString('en-IN')} verified! Booking ${booking.bookingReferenceId} is now Paid in Full.`,
      settledAmount,
      booking,
    });
  } catch (error) {
    console.error('Settle Booking Balance Error:', error);
    return next(error);
  }
};
