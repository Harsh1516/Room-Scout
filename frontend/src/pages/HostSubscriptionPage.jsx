import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { subscriptionsAPI, API_BASE_URL } from '../services/api';
import { toast } from '../context/ToastContext';
import { Left } from '../components/navbar/Left';
import { getSocket } from '../services/socket';
import { DotGridWaveLoader } from '../components/common/DotGridWaveLoader';
import { buildUpiPaymentUri } from '../utils/bookingPayment';

// Local storage caching helpers to prevent any reload, flash, or blank frame
const getStoredSubscriptionInfo = () => {
 try {
 const raw = localStorage.getItem('stayhub_host_subscription_cache');
 return raw ? JSON.parse(raw) : null;
 } catch {
 return null;
 }
};

const saveStoredSubscriptionInfo = (data) => {
 try {
 if (data) {
 localStorage.setItem('stayhub_host_subscription_cache', JSON.stringify(data));
 }
 } catch (err) {
 console.warn('Failed to cache host subscription info:', err);
 }
};

export function HostSubscriptionPage() {
 const navigate = useNavigate();

 // Instant cached state
 const cachedData = getStoredSubscriptionInfo();
 const [loading, setLoading] = useState(!cachedData);
 const [subscriptionInfo, setSubscriptionInfo] = useState(cachedData);
 const [billMonthToPay, setBillMonthToPay] = useState('');
 const [billUtr, setBillUtr] = useState('');
 const [submittingBill, setSubmittingBill] = useState(false);
 const [platformUpi, setPlatformUpi] = useState(null);
 const [activeTab, setActiveTab] = useState('overview');

 // Fetch host subscription status and history
 const loadSubscriptionData = async (silent = Boolean(cachedData)) => {
 try {
 if (!silent) setLoading(true);
 const mySubRes = await subscriptionsAPI.getMySubscription().catch((err) => {
 console.warn('Failed to load my subscription:', err);
 return null;
 });

 if (mySubRes && mySubRes.success) {
 setSubscriptionInfo(mySubRes);
 saveStoredSubscriptionInfo(mySubRes);
 }
 } catch (error) {
 console.error('Error loading subscription data:', error);
 if (!silent) toast.error('Failed to load subscription details');
 } finally {
 if (!silent) setLoading(false);
 }
 };

 useEffect(() => {
    loadSubscriptionData();

    // ── Instant 0ms WebSocket Real-Time Listener ──
    const socket = getSocket();
    const handleSubVerified = () => {
      toast.success('Subscription verified & active!');
      loadSubscriptionData(true);
    };
    const handleSubRejected = () => {
      toast.error('Subscription verification failed.');
      loadSubscriptionData(true);
    };

    const handleSubCreated = () => {
      loadSubscriptionData(false);
    };

    socket.on('subscription:created', handleSubCreated);
    socket.on('subscription:verified', handleSubVerified);
    socket.on('subscription:rejected', handleSubRejected);
    socket.on('subscription:updated', handleSubVerified);

    // ── Real-Time Server-Sent Events (SSE) Listener Fallback ──
    // Listens for instant verification notification from Admin side without polling
    const token = localStorage.getItem('stayin_token') || localStorage.getItem('stayhub_jwt_token');
    let eventSource = null;

    if (token) {
      try {
        const streamUrl = `${API_BASE_URL}/subscriptions/stream?token=${encodeURIComponent(token)}`;
        eventSource = new EventSource(streamUrl);

        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data?.type === 'SUBSCRIPTION_VERIFIED' || data?.type === 'SUBSCRIPTION_UPDATED') {
              toast.success('Subscription verified & active!');
              loadSubscriptionData(true);
            }
          } catch (e) {
            console.error('Error parsing subscription SSE message:', e);
          }
        };

        eventSource.onerror = () => {
          // Native browser EventSource automatically handles reconnection
        };
      } catch (err) {
        console.warn('Failed to start subscription SSE:', err);
      }
    }

    const handleSubscriptionUpdate = () => {
      loadSubscriptionData(true);
    };

    window.addEventListener('stayhub_subscription_updated', handleSubscriptionUpdate);

    // Cross-tab BroadcastChannel listener for 0ms instant sync across browser tabs
    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('stayhub_live_channel');
        bc.onmessage = (event) => {
          if (
            event.data?.type === 'SUBSCRIPTION_CREATED' ||
            event.data?.type === 'SUBSCRIPTION_VERIFIED' ||
            event.data?.type === 'SUBSCRIPTION_UPDATED' ||
            event.data?.type === 'HOST_APPROVED'
          ) {
            loadSubscriptionData(false);
          }
        };
      }
    } catch (e) {
      console.warn('BroadcastChannel init error:', e);
    }

    // Storage event for cross-window sync
    const handleStorage = (e) => {
      if (e.key === 'stayhub_subscription_updated_ts') {
        loadSubscriptionData(true);
      }
    };
    window.addEventListener('storage', handleStorage);

    // Visibility and focus sync (instant update when returning from another tab)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadSubscriptionData(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);

    const handlePopState = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      navigate('/host/dashboard');
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      socket.off('subscription:created', handleSubCreated);
      socket.off('subscription:verified', handleSubVerified);
      socket.off('subscription:rejected', handleSubRejected);
      socket.off('subscription:updated', handleSubVerified);
      if (eventSource) {
        eventSource.close();
      }
      if (bc) {
        bc.close();
      }
      window.removeEventListener('stayhub_subscription_updated', handleSubscriptionUpdate);
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [navigate]);

  const subscription = subscriptionInfo?.subscription;
  const stay = subscriptionInfo?.stay;

 const isLive = Boolean(subscription?.isLive);
 const status = subscription?.status || 'NONE';
 const billingMode = subscriptionInfo?.billingMode || 'PLAN';
 const isNightlyBilling =
   billingMode === 'NIGHTLY_BILLING' ||
   ['hotel', 'homestay'].includes(String(stay?.type || '').trim().toLowerCase());
 const nightlyBilling = subscriptionInfo?.nightlyBilling || null;
 const currentBill = nightlyBilling?.currentBill || {
   monthKey: '',
   commissionPercent: nightlyBilling?.commissionPercent ?? 5,
   ratePerNight: 50,
   totalBookedNights: 0,
   totalAmountDue: 0,
   status: 'OPEN',
   entries: [],
 };
 const getRemainingBillDue = (b) => Math.max(0, Number(b?.totalAmountDue || 0));
 const unpaidBills = Array.isArray(nightlyBilling?.unpaidBills) ? nightlyBilling.unpaidBills : [];
 const currentRemainingDue = getRemainingBillDue(currentBill);
 const activeBillToPay =
   unpaidBills[0] ||
   (currentRemainingDue > 0 && currentBill.status !== 'PAID' ? currentBill : null);
 const totalUnpaidAmount = (() => {
   const unpaidSum = unpaidBills.reduce((sum, b) => sum + getRemainingBillDue(b), 0);
   const currentDue =
     currentBill.status !== 'PAID' &&
     !unpaidBills.some((b) => b.monthKey === currentBill.monthKey)
       ? currentRemainingDue
       : 0;
   return unpaidSum + currentDue;
 })();
 const billPayAmount = getRemainingBillDue(activeBillToPay) || totalUnpaidAmount;
 const upiDeepLink = platformUpi?.upiId && billPayAmount > 0
   ? buildUpiPaymentUri({
       upiId: platformUpi.upiId,
       payeeName: platformUpi.payeeName || 'Stay In',
       amount: billPayAmount,
       bookingRef: `Bill ${activeBillToPay?.monthKey || ''}`.trim(),
     })
   : '';
 const billQrSrc =
   platformUpi?.qrCodeUrl ||
   (upiDeepLink
     ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(upiDeepLink)}`
     : '');

 useEffect(() => {
   if (!isNightlyBilling) return;
   subscriptionsAPI.getPlans({ propertyType: stay?.type || 'Hotel' }).then((res) => {
     if (res?.platformUpi || res?.upiId) {
       setPlatformUpi(res.platformUpi || { upiId: res.upiId, payeeName: res.payeeName, qrCodeUrl: res.qrCodeUrl });
     }
   }).catch(() => {});
 }, [isNightlyBilling, stay?.type]);

 const handleSubmitNightlyBill = async (e) => {
   e.preventDefault();
   const targetMonth = billMonthToPay || activeBillToPay?.monthKey;
   if (!targetMonth) return;
   if (!/^\d{12}$/.test(billUtr.trim())) {
     toast.error('Please enter a valid 12-digit numeric UTR.');
     return;
   }
   try {
     setSubmittingBill(true);
     const res = await subscriptionsAPI.submitNightlyBill({
       monthKey: targetMonth,
       utrNumber: billUtr.trim(),
     });
     if (res?.success) {
       toast.success(res.message || 'Monthly bill payment submitted!');
       setBillUtr('');
       setBillMonthToPay('');
       await loadSubscriptionData(true);
     }
   } catch (err) {
     toast.error(err.message || 'Failed to submit monthly bill payment.');
   } finally {
     setSubmittingBill(false);
   }
 };

 const handleBack = (e) => {
 if (e && e.preventDefault) e.preventDefault();
 navigate('/host/dashboard');
 };

  if (loading && !subscriptionInfo) {
    return <DotGridWaveLoader />;
  }

  return (
    <div className="min-h-screen bg-[#eceef1] md:bg-[#f5f2ea] text-slate-900 md:text-[#1f1b16] flex flex-col font-tech-minimal md:font-sans selection:bg-slate-900/10 md:selection:bg-purple-500/20 host-page-scope relative overflow-x-hidden">
      {/* ── Ambient High-Tech Contour Curves (Pic 2 inspired - Mobile only) ── */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none md:hidden z-0">
        <svg
          className="absolute -top-24 -left-24 w-[420px] h-[420px] text-slate-300/40"
          viewBox="0 0 500 500"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle cx="250" cy="250" r="140" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" />
          <circle cx="250" cy="250" r="210" stroke="currentColor" strokeWidth="1" />
          <circle cx="250" cy="250" r="280" stroke="currentColor" strokeWidth="1" strokeDasharray="5 5" />
        </svg>
        <svg
          className="absolute top-1/3 -right-32 w-[520px] h-[520px] text-slate-300/35"
          viewBox="0 0 600 600"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle cx="300" cy="300" r="170" stroke="currentColor" strokeWidth="1" />
          <circle cx="300" cy="300" r="250" stroke="currentColor" strokeWidth="1" strokeDasharray="4 4" />
        </svg>
      </div>

      {/* ── Top Header Navigation Bar (Matches Host Dashboard & Bottom Console size) ── */}
      <header className="relative w-full h-[70px] sm:h-[88px] pointer-events-none select-none z-50 font-body-md antialiased">
        {/* Left Floating Island: Circular Back Button (<Left />) */}
        <Left
          showBadge={false}
          onBack={() => (activeTab !== 'overview' ? setActiveTab('overview') : handleBack())}
          fallbackUrl="/host/dashboard"
        />

        {/* Right Floating Buttons: Separate Booking & History Pills */}
        <div className="pointer-events-auto absolute top-2.5 sm:top-5 right-2.5 sm:right-6 h-[54px] sm:h-[56px] flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab((prev) => (prev === 'booking' ? 'overview' : 'booking'))}
            className={`pl-4 sm:pl-5 pr-1.5 h-[52px] sm:h-[56px] rounded-full text-[16px] sm:text-lg font-bold leading-tight border shadow-[0_6px_20px_rgba(15,23,42,0.10)] backdrop-blur-md transition-all cursor-pointer active:scale-95 flex items-center gap-2.5 ${
              activeTab === 'booking'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-blue-50/95 text-blue-800 border-blue-200/90 hover:bg-white'
            }`}
          >
            <span>Booking</span>
            <span
              className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center shrink-0 shadow-md transition-colors ${
                activeTab === 'booking' ? 'bg-white text-blue-600' : 'bg-blue-600 text-white'
              }`}
            >
              <svg className="w-4 h-4 sm:w-[18px] sm:h-[18px] stroke-[2.4]" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab((prev) => (prev === 'history' ? 'overview' : 'history'))}
            className={`pl-4 sm:pl-5 pr-1.5 h-[52px] sm:h-[56px] rounded-full text-[16px] sm:text-lg font-bold leading-tight border shadow-[0_6px_20px_rgba(15,23,42,0.10)] backdrop-blur-md transition-all cursor-pointer active:scale-95 flex items-center gap-2.5 ${
              activeTab === 'history'
                ? 'bg-violet-600 text-white border-violet-600'
                : 'bg-violet-50/95 text-violet-800 border-violet-200/90 hover:bg-white'
            }`}
          >
            <span>History</span>
            <span
              className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center shrink-0 shadow-md transition-colors ${
                activeTab === 'history' ? 'bg-white text-violet-600' : 'bg-violet-600 text-white'
              }`}
            >
              <svg className="w-4 h-4 sm:w-[18px] sm:h-[18px] stroke-[2.4]" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </span>
          </button>
        </div>
      </header>

      {/* ── MAIN CONTENT CONTAINER (Clean Flat Windowless Layout) ── */}
      <main className="relative z-10 flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-2 sm:pt-4 pb-12 flex flex-col divide-y divide-slate-200">
        {/* ── SECTION 1: SUBSCRIPTION / BILLING OVERVIEW ── */}
        <section className="w-full py-4 space-y-5">
          {/* Centered Heading */}
          <div className="flex flex-col items-center justify-center pb-2 border-b border-slate-100 w-full text-center">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight text-center">
              {activeTab === 'booking'
                ? `Bookings (${currentBill.monthKey || 'Current Month'})`
                : activeTab === 'history'
                ? 'Billing History'
                : isNightlyBilling
                ? 'Monthly Billing Overview'
                : 'Subscription Overview'}
            </h2>
          </div>

          <div className="w-full space-y-5">
            {/* Top Property Name Strip & Live Status Pill */}
            <div className="w-full flex items-center justify-between gap-3 py-1 text-slate-900 font-medium text-sm sm:text-base">
              <span className="truncate font-bold text-base sm:text-lg tracking-tight">{stay?.title || 'Property'}</span>
              <div className="shrink-0">
                {isLive || status === 'ACTIVE' ? (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1.5 tracking-tight">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                    ACTIVELY LIVE
                  </span>
                ) : status === 'PENDING_VERIFICATION' ? (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 flex items-center gap-1.5 tracking-tight">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                    PENDING
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1.5 tracking-tight">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
                    EXPIRED / NOT LIVE
                  </span>
                )}
              </div>
            </div>

            {/* ── Section 1: MONTHLY NIGHTLY BILLING (Hotel/HomeStay) OR PLAN STATUS (PG/Flat/Room) ── */}
            {activeTab === 'booking' ? (
              Array.isArray(currentBill.entries) && currentBill.entries.length > 0 ? (
                <div className="p-4 rounded-3xl bg-white border border-slate-200/90 shadow-sm divide-y divide-slate-100 text-slate-900">
                  {currentBill.entries.map((entry, idx) => (
                    <div key={idx} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-xs sm:text-sm">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-800 truncate">
                          {entry.guestName || 'Guest'} • Room {entry.roomNumber || 'N/A'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {entry.bookingReferenceId || ''}
                          {Number(entry.bookingAmount) > 0
                            ? ` · Booking ₹${Number(entry.bookingAmount).toLocaleString('en-IN')}`
                            : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-bold text-slate-900">
                          +{entry.nightsCount} {entry.nightsCount === 1 ? 'night' : 'nights'}
                          {entry.commissionPercent !== undefined ? ` (${entry.commissionPercent}%)` : ''}
                        </p>
                        <p className="text-emerald-600 font-semibold">₹{Number(entry.amount || 0).toLocaleString('en-IN')}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 rounded-3xl bg-white border border-slate-200/90 text-center text-xs sm:text-sm font-medium text-slate-500">
                  No unpaid bookings for this month.
                </div>
              )
            ) : activeTab === 'history' ? (
              Array.isArray(nightlyBilling?.history) && nightlyBilling.history.length > 0 ? (
                <div className="p-4 rounded-3xl bg-white border border-slate-200/90 shadow-sm divide-y divide-slate-100 text-slate-900">
                  {nightlyBilling.history.map((billItem) => (
                    <div key={billItem._id || billItem.monthKey} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3 text-xs sm:text-sm">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900">
                          {billItem.monthKey}
                          {billItem.utrNumber ? ` • UTR: ${billItem.utrNumber}` : ''}
                        </p>
                        <p className="text-xs text-slate-500">
                          Amount: ₹{Number(billItem.amount ?? billItem.amountPaid ?? 0).toLocaleString('en-IN')}
                          {Number(billItem.totalAmountDue || 0) > 0 && billItem.amount === undefined
                            ? ` • Due: ₹${Number(billItem.totalAmountDue).toLocaleString('en-IN')}`
                            : ''}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 ${
                          billItem.status === 'PAID'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : billItem.status === 'PAYMENT_PENDING'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : billItem.status === 'REJECTED'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}
                      >
                        {billItem.status || 'OPEN'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 rounded-3xl bg-white border border-slate-200/90 text-center text-xs sm:text-sm font-medium text-slate-500">
                  No billing history yet.
                </div>
              )
            ) : isNightlyBilling ? (
              <div className="space-y-4">
                <div className="grid grid-cols-3 divide-x divide-slate-200 border-y border-slate-200 py-3">
                  <div className="px-2 flex flex-col items-center justify-center text-center gap-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Booked Nights</span>
                    <span className="text-xl sm:text-2xl font-extrabold text-slate-900">{Number(currentBill.totalBookedNights || 0)}</span>
                  </div>

                  <div className="px-2 flex flex-col items-center justify-center text-center gap-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Commission</span>
                    <span className="text-xl sm:text-2xl font-extrabold text-slate-900">
                      {Number(currentBill.commissionPercent ?? nightlyBilling?.commissionPercent ?? 5)}%
                    </span>
                  </div>

                  <div className="px-2 flex flex-col items-center justify-center text-center gap-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Bill</span>
                    <span className="text-xl sm:text-2xl font-extrabold text-emerald-600">
                      ₹{Number(currentBill.totalAmountDue || 0).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                {/* Pay Monthly Bill Form */}
                {activeBillToPay && activeBillToPay.status !== 'PAYMENT_PENDING' && (
                  <form onSubmit={handleSubmitNightlyBill} className="p-4 sm:p-5 rounded-3xl bg-white border border-slate-200/90 space-y-4 text-slate-900 shadow-sm">
                    <h3 className="text-[15px] sm:text-base font-bold text-slate-900">
                      Pay bill amount : ₹{totalUnpaidAmount.toLocaleString('en-IN')}
                    </h3>

                    {/* QR Code + UPI ID + Direct Pay Now */}
                    <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-col sm:flex-row items-center gap-4">
                      {billQrSrc && (
                        <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl bg-white border border-slate-200 p-2 shrink-0 flex items-center justify-center shadow-xs">
                          <img
                            src={billQrSrc}
                            alt={`UPI QR for ₹${billPayAmount}`}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      )}

                      <div className="flex-1 min-w-0 w-full space-y-2.5 text-center sm:text-left">
                        {platformUpi?.upiId && (
                          <p className="text-xs font-mono font-medium text-slate-600 break-all">
                            UPI ID: {platformUpi.upiId}
                          </p>
                        )}

                        {upiDeepLink && (
                          <a
                            href={upiDeepLink}
                            className="inline-flex items-center justify-center w-auto px-7 h-11 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[16px] sm:text-lg font-bold transition-colors shadow-sm"
                          >
                            Pay Now ₹{billPayAmount.toLocaleString('en-IN')}
                          </a>
                        )}
                      </div>
                    </div>

                    {/* UTR Input + Submit */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        value={billUtr}
                        onChange={(e) => {
                          setBillMonthToPay(activeBillToPay.monthKey);
                          setBillUtr(e.target.value.replace(/[^0-9]/g, '').slice(0, 12));
                        }}
                        placeholder="Enter 12-digit UTR"
                        className="w-full sm:flex-1 h-11 min-h-[44px] px-4 rounded-full border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={submittingBill}
                        className="w-full sm:w-auto h-12 min-h-[48px] px-7 rounded-full bg-[#1f1b16] hover:bg-slate-800 text-white text-[16px] sm:text-lg font-bold cursor-pointer disabled:opacity-60 transition-colors shrink-0"
                      >
                        {submittingBill ? 'Submitting...' : 'Submit'}
                      </button>
                    </div>
                  </form>
                )}

                {activeBillToPay?.status === 'PAYMENT_PENDING' && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
                    Payment of ₹{Number(activeBillToPay.pendingAmount || getRemainingBillDue(activeBillToPay)).toLocaleString('en-IN')} ({activeBillToPay.monthKey}, UTR: {activeBillToPay.utrNumber}) is pending admin verification.
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-600 py-2">
                Your property is active and visible to users once approved by admin. No subscription plan is required.
              </p>
            )}

          </div>
        </section>

        {/* ── SECTION 2: PAYMENT HISTORY (Flat Divider Layout) ── */}
      </main>
    </div>
  );
}

export default HostSubscriptionPage;

