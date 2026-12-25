import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { bookingsAPI, paymentsAPI } from '../services/api';
import { toast } from '../context/ToastContext';
import {
  calculateRemainingSeconds,
  submitBookingUpiPayment,
  cancelUserBooking,
} from '../utils/bookingPayment';
import { isBookingRequestExpired } from '../utils/dateUtils';
import { getSocket } from '../services/socket';
import {
  computeDuration,
  formatRequestedTiming,
  getBookingStatusMeta,
  wasBookingApprovedForPayment,
} from '../utils/bookingDetailsHelpers';
import { getExtendValidityInfo, getBookingPaymentLedger } from '../utils/bookingExtension';

export function useBookingDetailsPage({ id, user, navigate, deleteBooking }) {
  const [booking, setBooking] = useState(null);
  const [upiDetails, setUpiDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Payment form state
  const [paymentMode, setPaymentMode] = useState('FULL');
  const [isSwitchingPaymentMode, setIsSwitchingPaymentMode] = useState(false);
  const [transactionRef, setTransactionRef] = useState('');
  const [receiptImage, setReceiptImage] = useState('');
  const [receiptPreview, setReceiptPreview] = useState('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [showExtendModal, setShowExtendModal] = useState(false);

  // Countdown timer for awaiting payment
  const [countdownSec, setCountdownSec] = useState(0);

  const prevStatusRef = useRef(null);
  const prevUpiStatusRef = useRef(null);
  const paymentModeRef = useRef('FULL');
  const isFetchingRef = useRef(false);

  const loadBookingData = useCallback(
    async (isBackground = false) => {
      if (!id || isFetchingRef.current) return;
      isFetchingRef.current = true;
      try {
        if (!isBackground) {
          setLoading(true);
          setError('');
        }
        const res = await bookingsAPI.getBookingById(id);
        if (res.success && res.booking) {
          const prevStatus = prevStatusRef.current;
          const newStatus = res.booking.status;
          const prevUpi = prevUpiStatusRef.current;
          const newUpi = res.booking.upiPayment?.verificationStatus;
          const isRecheck = Boolean(res.booking.upiPayment?.isRecheckRequested);

          if (prevStatus && prevStatus !== newStatus) {
            if (newStatus === 'AWAITING_PAYMENT') {
              toast.success('Booking approved! Pay below');
            } else if (newStatus === 'CONFIRMED') {
              toast.success('Payment verified! Confirmed');
            } else if (newStatus === 'REJECTED') {
              toast.error('Reservation declined');
            }
          } else if (prevUpi && prevUpi !== newUpi) {
            if (newUpi === 'REJECTED' && isRecheck) {
              toast.info('Payment re-check requested');
            } else if (newUpi === 'VERIFIED') {
              toast.success('Payment verified! Confirmed');
            }
          }

          prevStatusRef.current = newStatus;
          prevUpiStatusRef.current = newUpi;

          setBooking(res.booking);

          if (!isBackground && res.booking.upiPayment?.transactionRef) {
            setTransactionRef(res.booking.upiPayment.transactionRef);
          } else {
            setTransactionRef((prev) => prev || res.booking.upiPayment?.transactionRef || '');
          }
          if (!isBackground && res.booking.upiPayment?.receiptUrl) {
            setReceiptPreview(res.booking.upiPayment.receiptUrl);
          } else {
            setReceiptPreview((prev) => prev || res.booking.upiPayment?.receiptUrl || '');
          }

          try {
            const upiVer = String(res.booking.upiPayment?.verificationStatus || 'UNSUBMITTED').toUpperCase();
            const isLocked = upiVer === 'PENDING_VERIFICATION' || upiVer === 'VERIFIED';
            const modeToFetch = isLocked
              ? res.booking.upiPayment?.paymentMode || res.booking.paymentPlan || 'FULL'
              : isBackground
              ? paymentModeRef.current
              : res.booking.upiPayment?.paymentMode || res.booking.paymentPlan || 'FULL';

            const upiRes = await paymentsAPI.getBookingUpiDetails(id, modeToFetch);
            if (upiRes.success) {
              setUpiDetails(upiRes);
              if (upiRes.paymentMode && (isLocked || !isBackground)) {
                paymentModeRef.current = upiRes.paymentMode;
                setPaymentMode(upiRes.paymentMode);
              }
              if (!isBackground && upiRes.submittedReference) {
                setTransactionRef(upiRes.submittedReference);
              } else if (upiRes.submittedReference) {
                setTransactionRef((prev) => prev || upiRes.submittedReference);
              }
              if (!isBackground && upiRes.receiptUrl) {
                setReceiptPreview(upiRes.receiptUrl);
              } else if (upiRes.receiptUrl) {
                setReceiptPreview((prev) => prev || upiRes.receiptUrl);
              }
            }
          } catch (upiErr) {
            console.warn('Could not load UPI details:', upiErr.message);
          }
        } else {
          if (!isBackground) {
            setError(res.message || 'Booking reservation could not be loaded.');
          }
        }
      } catch (err) {
        if (!isBackground) {
          console.error('Failed to load booking:', err);
          setError(err.message || 'Failed to fetch booking details.');
        }
      } finally {
        isFetchingRef.current = false;
        if (!isBackground) {
          setLoading(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    loadBookingData(false);

    const socket = getSocket();
    const handleRealtimeUpdate = (payload) => {
      if (payload?.bookingId || payload?.bookingReferenceId) {
        const currentTargetId = String(id || '').trim();
        const pId = String(payload.bookingId || '').trim();
        const pRef = String(payload.bookingReferenceId || '').trim();
        if (currentTargetId && (currentTargetId === pId || currentTargetId === pRef)) {
          loadBookingData(true);
          return;
        }
      }
      loadBookingData(true);
    };

    socket.on('booking:status_changed', handleRealtimeUpdate);
    socket.on('booking:confirmed', handleRealtimeUpdate);
    socket.on('payment:status_updated', handleRealtimeUpdate);
    socket.on('payment:verified', handleRealtimeUpdate);
    socket.on('payment:rejected', handleRealtimeUpdate);
    socket.on('booking:checked_out', handleRealtimeUpdate);

    const handleSync = () => loadBookingData(true);
    window.addEventListener('stayhub_my_bookings_updated', handleSync);
    window.addEventListener('stayhub_slots_updated', handleSync);
    window.addEventListener('stayhub_rooms_updated', handleSync);

    const handleFocus = () => loadBookingData(true);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadBookingData(true);
      }
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('stayhub_live_channel');
        bc.onmessage = () => loadBookingData(true);
      }
    } catch (e) {
      console.warn('BroadcastChannel error:', e);
    }

    const pollInterval = setInterval(() => {
      if (document.hidden) return;
      const currentSt = String(prevStatusRef.current || '').toUpperCase();
      const isFinal =
        currentSt === 'CONFIRMED' ||
        currentSt === 'CHECKED_IN' ||
        currentSt === 'CHECKED_OUT' ||
        currentSt === 'COMPLETED' ||
        currentSt === 'REJECTED' ||
        currentSt === 'CANCELLED';

      if (!isFinal) {
        loadBookingData(true);
      }
    }, 15000);

    return () => {
      socket.off('booking:status_changed', handleRealtimeUpdate);
      socket.off('booking:confirmed', handleRealtimeUpdate);
      socket.off('payment:status_updated', handleRealtimeUpdate);
      socket.off('payment:verified', handleRealtimeUpdate);
      socket.off('payment:rejected', handleRealtimeUpdate);
      socket.off('booking:checked_out', handleRealtimeUpdate);
      window.removeEventListener('stayhub_my_bookings_updated', handleSync);
      window.removeEventListener('stayhub_slots_updated', handleSync);
      window.removeEventListener('stayhub_rooms_updated', handleSync);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (bc) {
        try {
          bc.close();
        } catch {}
      }
      clearInterval(pollInterval);
    };
  }, [id, loadBookingData]);

  // Payment Countdown timer setup
  useEffect(() => {
    const deadline = upiDetails?.paymentDeadline || booking?.paymentDeadline;
    if (!deadline) return;

    setCountdownSec(calculateRemainingSeconds(deadline));
    const timer = setInterval(() => {
      const s = calculateRemainingSeconds(deadline);
      setCountdownSec(s);
      if (s <= 0) {
        clearInterval(timer);
        window.dispatchEvent(new Event('stayhub_slots_updated'));
        window.dispatchEvent(new Event('stayhub_my_bookings_updated'));

        if (booking?.upiPayment?.verificationStatus !== 'PENDING_VERIFICATION' && booking?.upiPayment?.verificationStatus !== 'VERIFIED') {
          bookingsAPI.markTimedOut(booking._id || booking.bookingReferenceId || id).catch(() => {});
          setBooking((prev) => (prev ? { ...prev, isTimedOut: true, status: 'EXPIRED' } : prev));
        }
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [
    upiDetails?.paymentDeadline,
    booking?.paymentDeadline,
    booking?.upiPayment?.verificationStatus,
    booking?._id,
    booking?.bookingReferenceId,
    id,
  ]);

  const isPermanentlyTimedOut = useMemo(() => {
    if (!booking) return false;
    if (booking.isTimedOut) return true;

    const st = String(booking.status || '').toUpperCase().trim();
    const upiVerification = String(booking.upiPayment?.verificationStatus || '').toUpperCase();
    if (upiVerification === 'PENDING_VERIFICATION' || upiVerification === 'VERIFIED') return false;
    if (!wasBookingApprovedForPayment(booking)) return false;

    if (st === 'EXPIRED') return true;
    if (isBookingRequestExpired(booking)) return true;
    if ((st === 'AWAITING_PAYMENT' || st === 'PAYMENT_PENDING') && booking.paymentDeadline) {
      if (new Date(booking.paymentDeadline).getTime() <= Date.now() || countdownSec <= 0) {
        return true;
      }
    }
    return false;
  }, [booking, countdownSec]);

  const statusMeta = useMemo(() => {
    if (isPermanentlyTimedOut) {
      return {
        label: 'Timed Out',
        badgeClass: 'bg-rose-50 text-rose-800 border-rose-200/90 shadow-2xs',
        dotClass: 'bg-rose-400 ring-2 ring-rose-400/30',
        textColor: 'text-rose-600',
        step: 2,
        type: 'timed_out',
      };
    }
    return getBookingStatusMeta(booking?.status, booking);
  }, [booking, isPermanentlyTimedOut]);

  const requestedTiming = useMemo(() => {
    if (!booking) return '';
    const ts = booking.createdAt || booking.auditLog?.[0]?.timestamp || booking.updatedAt;
    return formatRequestedTiming(ts);
  }, [booking]);

  const stayData = useMemo(() => {
    if (!booking) return null;
    return typeof booking.stayId === 'object' && booking.stayId !== null ? booking.stayId : null;
  }, [booking]);

  const hostData = useMemo(() => {
    if (!booking) return null;
    return typeof booking.hostId === 'object' && booking.hostId !== null ? booking.hostId : null;
  }, [booking]);

  const resolvedStayTitle =
    booking?.stayTitle && booking.stayTitle !== 'Host Room Stay' && booking.stayTitle !== 'Host Stay'
      ? booking.stayTitle
      : stayData?.title || stayData?.propertyName || booking?.propertyName || 'Stay Reservation';

  const stayImage =
    booking?.stayImage ||
    stayData?.images?.[0] ||
    stayData?.image ||
    booking?.image ||
    null;

  const extendInfo = useMemo(() => getExtendValidityInfo(booking), [booking]);
  const paymentLedger = useMemo(() => getBookingPaymentLedger(booking), [booking]);

  const totalAmount = Number(
    upiDetails?.totalAmount || booking?.totalAmount || booking?.price || 0
  );
  const payableNow = Number(
    upiDetails?.payableNow ??
      (paymentMode === 'ADVANCE_500' && totalAmount > 500 ? 500 : totalAmount)
  );
  const balanceAfterPayment = Math.max(0, totalAmount - payableNow);

  const handleSelectPaymentMode = async (nextMode) => {
    const cleanMode = nextMode === 'ADVANCE_500' ? 'ADVANCE_500' : 'FULL';
    paymentModeRef.current = cleanMode;
    setPaymentMode(cleanMode);
    if (!id) return;
    setIsSwitchingPaymentMode(true);
    try {
      const upiRes = await paymentsAPI.getBookingUpiDetails(id, cleanMode);
      if (upiRes?.success) {
        setUpiDetails(upiRes);
        if (upiRes.paymentMode) {
          paymentModeRef.current = upiRes.paymentMode;
          setPaymentMode(upiRes.paymentMode);
        }
      }
    } catch (err) {
      console.warn('Failed to switch payment mode QR:', err?.message);
    } finally {
      setIsSwitchingPaymentMode(false);
    }
  };

  const recipientUpiId =
    upiDetails?.recipientUpiId ||
    booking?.upiPayment?.upiId ||
    stayData?.upiSettings?.upiId ||
    hostData?.upiSettings?.upiId ||
    '';

  const recipientPayee =
    upiDetails?.recipientPayeeName ||
    booking?.upiPayment?.payeeName ||
    stayData?.upiSettings?.payeeName ||
    hostData?.upiSettings?.payeeName ||
    hostData?.name ||
    'Stay In Host';

  const submissionCount = Number(
    upiDetails?.submissionCount ?? booking?.upiPayment?.submissionCount ?? 0
  );
  const maxSubmissions = Number(upiDetails?.maxSubmissions || 2);
  const isMaxAttemptsExceeded = submissionCount >= maxSubmissions && statusMeta.type === 'upi_rejected';

  const handleCopyUpi = () => {
    if (!recipientUpiId) return;
    navigator.clipboard.writeText(recipientUpiId);
    setCopiedUpi(true);
    toast.success('UPI ID copied to clipboard!');
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const displayCheckInCode = useMemo(() => {
    const isOffline =
      booking?.bookingSource === 'OFFLINE_HOST' ||
      booking?.paymentMethod === 'OFFLINE' ||
      booking?.source === 'offline';
    if (isOffline) return '';
    if (booking?.checkInCode && String(booking.checkInCode).trim()) {
      return String(booking.checkInCode).trim();
    }
    const digits = String(booking?.bookingReferenceId || booking?._id || '').replace(/\D/g, '');
    if (digits.length >= 8) {
      return digits.slice(-8);
    }
    return (digits + '84920153').slice(0, 8);
  }, [
    booking?.checkInCode,
    booking?.bookingReferenceId,
    booking?._id,
    booking?.bookingSource,
    booking?.paymentMethod,
    booking?.source,
  ]);

  // Code-Split Dynamic PDF Download (retains 0 bundle bloat until user clicks download)
  const handleDownloadPassPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      const { generateEntryPassPdf } = await import('../utils/entryPassPdf');
      const filename = generateEntryPassPdf({
        booking,
        stay: stayData || {
          title: resolvedStayTitle,
          location: booking?.location,
        },
        host: hostData || {},
        checkInCode: displayCheckInCode,
      });
      toast.success('Entry pass downloaded');
    } catch (err) {
      console.error('Failed to generate pass PDF:', err);
      toast.error('Pass download failed');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleReceiptFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Upload JPEG/PNG/WebP image');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('Receipt must be under 5 MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      const base64 = uploadEvent.target?.result;
      if (typeof base64 === 'string') {
        setReceiptImage(base64);
        setReceiptPreview(base64);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    const cleanRef = transactionRef.trim().toUpperCase();

    if (cleanRef.length !== 12 || !/^\d{12}$/.test(cleanRef)) {
      toast.error('Enter valid 12-digit UTR');
      return;
    }

    setIsSubmittingPayment(true);
    try {
      await submitBookingUpiPayment({
        bookingId: booking._id,
        bookingReferenceId: booking.bookingReferenceId,
        transactionRef: cleanRef,
        paymentMode,
        receiptImage: receiptImage || undefined,
        onSuccess: (response) => {
          if (response?.booking) {
            setBooking(response.booking);
          }
          loadBookingData();
          toast.success('Payment sent for review');
        },
      });
    } catch {
      // toast shown in utility
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!booking) return;
    setIsCancelling(true);
    try {
      await cancelUserBooking({
        booking,
        onCancelled: () => {
          setBooking((prev) => (prev ? { ...prev, status: 'CANCELLED' } : prev));
          window.dispatchEvent(new Event('stayhub_my_bookings_updated'));
          window.dispatchEvent(new Event('stayhub_slots_updated'));
          setShowCancelModal(false);
          loadBookingData();
        },
      });
    } catch (err) {
      toast.error(err.message || 'Cancel failed');
    } finally {
      setIsCancelling(false);
    }
  };


  return {
    booking,
    setBooking,
    upiDetails,
    setUpiDetails,
    loading,
    setLoading,
    error,
    setError,
    paymentMode,
    setPaymentMode,
    isSwitchingPaymentMode,
    setIsSwitchingPaymentMode,
    transactionRef,
    setTransactionRef,
    receiptImage,
    setReceiptImage,
    receiptPreview,
    setReceiptPreview,
    isSubmittingPayment,
    setIsSubmittingPayment,
    copiedUpi,
    setCopiedUpi,
    showCancelModal,
    setShowCancelModal,
    isCancelling,
    setIsCancelling,
    isGeneratingPdf,
    setIsGeneratingPdf,
    showExtendModal,
    setShowExtendModal,
    countdownSec,
    setCountdownSec,
    prevStatusRef,
    prevUpiStatusRef,
    paymentModeRef,
    isFetchingRef,
    loadBookingData,
    isPermanentlyTimedOut,
    statusMeta,
    requestedTiming,
    stayData,
    hostData,
    resolvedStayTitle,
    stayImage,
    extendInfo,
    paymentLedger,
    totalAmount,
    payableNow,
    balanceAfterPayment,
    handleSelectPaymentMode,
    recipientUpiId,
    recipientPayee,
    submissionCount,
    maxSubmissions,
    isMaxAttemptsExceeded,
    handleCopyUpi,
    displayCheckInCode,
    handleDownloadPassPdf,
    handleReceiptFileChange,
    handleSubmitPayment,
    handleCancelBooking
  };
}
