import { useState, useEffect, useMemo, useRef } from 'react';
import { motion, useAnimationFrame } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { toast } from '../../context/ToastContext';
import { Login } from '../navbar/Login';

function buildWavyCapsulePath(width, height, amp = 2.4, lobes = 8, phase = 0, steps = 56) {
  const pad = amp + 2;
  const w = width - pad * 2;
  const h = height - pad * 2;
  const r = h / 2;
  const straight = Math.max(0, w - 2 * r);

  let d = `M ${(pad + r).toFixed(2)} ${pad.toFixed(2)} `;
  // Top wavy edge (zero value & zero slope at both ends via sin^2 envelope)
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const env = Math.sin(Math.PI * t) ** 2;
    const wave = amp * env * Math.sin(lobes * Math.PI * t - phase);
    const x = (pad + r + t * straight).toFixed(2);
    const y = (pad - wave).toFixed(2);
    d += `L ${x} ${y} `;
  }
  // Right completely rounded semicircle
  d += `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${(pad + r + straight).toFixed(2)} ${(pad + h).toFixed(2)} `;
  // Bottom wavy edge
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const env = Math.sin(Math.PI * t) ** 2;
    const wave = amp * env * Math.sin(lobes * Math.PI * t - phase);
    const x = (pad + r + straight - t * straight).toFixed(2);
    const y = (pad + h + wave).toFixed(2);
    d += `L ${x} ${y} `;
  }
  // Left completely rounded semicircle
  d += `A ${r.toFixed(2)} ${r.toFixed(2)} 0 0 1 ${(pad + r).toFixed(2)} ${pad.toFixed(2)} Z`;
  return d;
}

const centerPillClass = 'relative inline-flex items-center justify-center gap-1.5 px-5 sm:px-6 py-2.5 h-[52px] sm:h-[56px] !bg-transparent text-white text-xs sm:text-sm font-semibold tracking-tight shrink-0 select-none cursor-pointer active:scale-95 transition-all hover:brightness-110';

function WavyPurplePillBg({ width = 190, height = 52, lobes = 8, gradId = 'planPurpleGrad', daysLeft = null, approval = false }) {
  const svgRef = useRef(null);
  const pathRef = useRef(null);
  const [size, setSize] = useState({ w: width, h: height });

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);
        setSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const initialPath = useMemo(() => buildWavyCapsulePath(size.w, size.h, 2.4, lobes, 0), [size.w, size.h, lobes]);

  const theme = useMemo(() => {
    const hasDays = typeof daysLeft === 'number' && Number.isFinite(daysLeft);
    if (!approval && hasDays && daysLeft < 3) {
      return {
        stops: ['#EF4444', '#DC2626', '#B91C1C'],
        stroke: 'rgba(254, 202, 202, 0.92)',
        shadowClass: 'drop-shadow-[0_6px_16px_rgba(220,38,38,0.36)]',
      };
    }
    if (approval || (hasDays && daysLeft < 10)) {
      return {
        stops: ['#F97316', '#EA580C', '#C2410C'],
        stroke: 'rgba(254, 215, 170, 0.92)',
        shadowClass: 'drop-shadow-[0_6px_16px_rgba(234,88,12,0.36)]',
      };
    }
    return {
      stops: ['#7C3AED', '#6D28D9', '#5B21B6'],
      stroke: 'rgba(221, 214, 254, 0.92)',
      shadowClass: 'drop-shadow-[0_6px_16px_rgba(109,40,217,0.34)]',
    };
  }, [daysLeft, approval]);

  useAnimationFrame((timeMs) => {
    if (!pathRef.current) return;
    const phase = (timeMs / 1000) * ((2 * Math.PI) / 1.8);
    pathRef.current.setAttribute('d', buildWavyCapsulePath(size.w, size.h, 2.4, lobes, phase));
  });

  return (
    <svg
      ref={svgRef}
      aria-hidden="true"
      viewBox={`0 0 ${size.w} ${size.h}`}
      className={`pointer-events-none absolute inset-0 w-full h-full z-0 ${theme.shadowClass}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={theme.stops[0]} />
          <stop offset="50%" stopColor={theme.stops[1]} />
          <stop offset="100%" stopColor={theme.stops[2]} />
        </linearGradient>
      </defs>
      <path
        ref={pathRef}
        d={initialPath}
        fill={`url(#${gradId})`}
        stroke={theme.stroke}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TabLockIcon({ className = 'relative z-10 w-3.5 h-3.5 text-amber-500 shrink-0' }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

/**
 * HostDashboardNavbar
 * Configured precisely for the Host Dashboard:
 * 1. Top Left: Clean circular floating Back button (no nested fixed wrappers = zero overlapping).
 *    Plan button sits alongside on desktop once approved (when no active plan is displayed).
 * 2. Top Center: Floating 'Waiting for Approval' badge until approved;
 *    Center 'Plan - N days left' badge when a plan is purchased (mobile center & desktop center dock);
 *    switches to desktop segmented capsule dock once approved.
 * 3. Bottom Console (Mobile): 4 equal-width capsule pill options (grid-cols-4) so the active pill
 *    width is identical across Property, Rooms, Users, and Plan.
 * 4. Top Right: Clean Profile avatar button + User Dashboard circular button (no multi-pill menu).
 */
export function HostDashboardNavbar({
  activeTab = 'property',
  setActiveTab,
  isApproved = false,
  onBack,
  activePaidCount = 0,
  pendingRequestsCount = 0,
  visitedSubTab = 'requests',
  onVisitedSubTabChange = () => {},
  subscription,
  subscriptionInfo,
  hostProperty,
  hideBottomConsole = false,
}) {
  const navigate = useNavigate();

  // Instant local subscription cache fallback
  const [localSubInfo, setLocalSubInfo] = useState(() => {
    try {
      const raw = localStorage.getItem('stayhub_host_subscription_cache');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const handleSubUpdate = () => {
      try {
        const raw = localStorage.getItem('stayhub_host_subscription_cache');
        if (raw) setLocalSubInfo(JSON.parse(raw));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('stayhub_subscription_updated', handleSubUpdate);
    window.addEventListener('storage', handleSubUpdate);
    return () => {
      window.removeEventListener('stayhub_subscription_updated', handleSubUpdate);
      window.removeEventListener('storage', handleSubUpdate);
    };
  }, []);

  // Compute active plan details and remaining days
  const resolvedSubInfo = subscriptionInfo || localSubInfo;
  const billingMode = resolvedSubInfo?.billingMode || 'PLAN';
  const isNightlyBilling =
    billingMode === 'NIGHTLY_BILLING' ||
    ['hotel', 'homestay'].includes(String(hostProperty?.propertyType || hostProperty?.type || '').trim().toLowerCase());
  const currentNightlyBill = resolvedSubInfo?.nightlyBilling?.currentBill;
  const unpaidNightlyBills = Array.isArray(resolvedSubInfo?.nightlyBilling?.unpaidBills)
    ? resolvedSubInfo.nightlyBilling.unpaidBills
    : [];

  const activeSub =
    subscription ||
    subscriptionInfo?.subscription ||
    localSubInfo?.subscription ||
    hostProperty?.subscription;
  const subStatus = activeSub?.status || 'NONE';
  const isSubActive = subStatus === 'ACTIVE' || Boolean(activeSub?.isLive);

  const rawDays = activeSub?.daysRemaining;
  const daysLeft =
    typeof rawDays === 'number' && !isNaN(rawDays)
      ? rawDays
      : activeSub?.expiresAt
      ? Math.max(0, Math.ceil((new Date(activeSub.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
      : null;

  const hasUnpaidPastBill = unpaidNightlyBills.some((b) => Number(b?.totalAmountDue || 0) > 0);
  const hasCurrentMonthDue =
    Number(currentNightlyBill?.totalAmountDue || 0) > 0 && currentNightlyBill?.status !== 'PAID';
  const pillThemeDaysLeft = isNightlyBilling
    ? hasUnpaidPastBill
      ? 0
      : hasCurrentMonthDue
      ? 5
      : null
    : daysLeft;

  const planDisplayText = isNightlyBilling
    ? unpaidNightlyBills.length > 0
      ? `Total Bill : ₹${Number(unpaidNightlyBills[0]?.totalAmountDue || 0).toLocaleString('en-IN')}`
      : `Total Bill : ₹${Number(currentNightlyBill?.totalAmountDue || 0).toLocaleString('en-IN')}`
    : '';

  const handleBack = () => {
    if (typeof onBack === 'function') {
      onBack();
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/explore');
    }
  };

  const handleSelectTab = (tabKey) => {
    if (!isApproved && tabKey !== 'property') {
      toast.warning('Locked: Requires admin approval / active plan');
      return;
    }
    if (typeof setActiveTab === 'function') {
      setActiveTab(tabKey);
    }
  };

  const isRoomOrUsers = activeTab === 'room' || activeTab === 'users' || activeTab === 'paid';

  return (
    <header className={`relative w-full shrink-0 ${isRoomOrUsers ? 'max-md:h-0 md:h-[70px] md:sm:h-[88px]' : 'h-[70px] sm:h-[88px]'} pointer-events-none select-none z-50 font-body-md antialiased`}>
      {/* ── 1. LEFT FLOATING ISLAND: ZERO-OVERLAP CIRCULAR BACK BUTTON (+ OPTIONAL STATUS/PLAN) ── */}
      {!isRoomOrUsers && (
        <div className="fixed top-2.5 sm:top-5 left-2.5 sm:left-6 z-50 flex items-center gap-2 pointer-events-auto select-none h-[54px] sm:h-[56px]">
          {/* Standalone Circular Back Button (Identical to User Side, zero-overlap) */}
          <button
            type="button"
            onClick={handleBack}
            data-no-hover="true"
            className="w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] min-w-[54px] min-h-[54px] rounded-full bg-white text-slate-800 border border-slate-200/90 shadow-sm flex items-center justify-center font-medium transition-all cursor-pointer active:scale-95 shrink-0 hover:bg-[#f7f4ee]"
            title="Go Back"
            aria-label="Go Back"
          >
            <svg
              className="w-7 h-7 sm:w-[30px] sm:h-[30px] text-slate-700 stroke-[2.8] shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15.75 19.5L8.25 12l7.5-7.5" />
            </svg>
          </button>

          {/* Plan Button (shown on desktop when approved, owner-only, and no active plan displayed) */}
          {isApproved && !planDisplayText && hostProperty?.propertyRole !== 'PROPERTY_MANAGER' && !hostProperty?.isManager && (
            <button
              type="button"
              onClick={() => navigate('/host/subscription')}
              data-no-hover="true"
              style={{ background: 'transparent', backgroundColor: 'transparent', border: 'none', boxShadow: 'none' }}
              className="hidden sm:inline-flex relative items-center justify-center h-[58px] sm:h-[60px] px-6 sm:px-7 gap-2 !bg-transparent text-white text-sm sm:text-base font-semibold hover:brightness-110 transition-all cursor-pointer select-none active:scale-95 shrink-0"
              title="View Subscription & Purchase Plans"
            >
              <WavyPurplePillBg width={124} height={58} lobes={8} gradId="planFallbackPurpleGrad" />
              <svg
                className="relative z-10 w-4 h-4 sm:w-5 sm:h-5 text-purple-100 fill-purple-200/30 stroke-current stroke-[2] shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
              <span className="relative z-10">Plan</span>
            </button>
          )}
        </div>
      )}

      {/* ── 2. CENTER FLOATING ISLAND: WAITING FOR APPROVAL (MOBILE & DESKTOP) / PLAN DAYS LEFT (MOBILE ONLY) / SEGMENTED TABS (DESKTOP) ── */}
      {!isApproved && !isRoomOrUsers && (
        <div className="flex fixed top-2.5 sm:top-5 left-1/2 -translate-x-1/2 z-50 pointer-events-auto select-none h-[54px] sm:h-[56px] items-center justify-center">
          <button
            type="button"
            onClick={() => toast.info('Your property is currently awaiting admin approval. Full dashboard features unlock once approved.')}
            data-no-hover="true"
            style={{ background: 'transparent', backgroundColor: 'transparent', border: 'none', boxShadow: 'none' }}
            className={`${centerPillClass} max-[350px]:px-3 md:h-[62px] md:px-7 md:gap-2 md:text-base`}
            title="Plan, Rooms, Guest Management & UPI Settings unlock after admin approval."
            aria-label="Waiting for Approval"
          >
            <WavyPurplePillBg width={196} height={54} lobes={10} gradId="approvalOrangeGrad" approval />
            <TabLockIcon className="relative z-10 w-3.5 h-3.5 sm:w-4 sm:h-4 text-white shrink-0" />
            <span className="relative z-10 whitespace-nowrap flex items-center leading-none">Waiting for Approval</span>
          </button>
        </div>
      )}

      {/* Mobile Center Floating Island: Monthly Bill (Hotel/HomeStay only, Owner Only) */}
      {isNightlyBilling && isApproved && !isRoomOrUsers && hostProperty?.propertyRole !== 'PROPERTY_MANAGER' && !hostProperty?.isManager && (
        <div className="md:hidden fixed top-2.5 sm:top-5 left-1/2 -translate-x-1/2 z-50 pointer-events-auto select-none h-[54px] sm:h-[56px] flex items-center justify-center">
          <button
            type="button"
            onClick={() => navigate('/host/subscription')}
            data-no-hover="true"
            style={{ background: 'transparent', backgroundColor: 'transparent', border: 'none', boxShadow: 'none' }}
            className="relative inline-flex items-center justify-center gap-2 min-w-[204px] sm:min-w-[220px] px-6 sm:px-7 py-2.5 h-[54px] sm:h-[56px] !bg-transparent text-white text-[15px] sm:text-base font-bold tracking-tight shrink-0 select-none cursor-pointer active:scale-95 transition-all hover:brightness-110"
            title="View Active Subscription Plan"
            aria-label={planDisplayText}
          >
            <WavyPurplePillBg width={216} height={54} lobes={10} gradId="planMobilePurpleGrad" daysLeft={pillThemeDaysLeft} />
            <svg
              className="relative z-10 w-4.5 h-4.5 sm:w-5 sm:h-5 text-purple-100 fill-purple-200/30 stroke-[2.2] shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
            <span className="relative z-10 whitespace-nowrap flex items-center leading-none">
              {planDisplayText}
            </span>
          </button>
        </div>
      )}

      {/* Desktop Segmented Navigation Tabs (Shown when approved) */}
      {isApproved && (
        <div
          className="hidden md:flex fixed top-2.5 sm:top-5 left-1/2 -translate-x-1/2 z-50 items-center pointer-events-auto select-none h-[54px] sm:h-[56px] gap-2.5"
        >
        <nav className="relative flex items-center p-1 sm:p-1.5 h-[54px] sm:h-[56px] rounded-full border border-slate-200/90 bg-white/95 backdrop-blur-md shadow-md sm:shadow-sm select-none gap-1">
          {/* Property Tab (Hidden for Property Managers) */}
          {hostProperty?.propertyRole !== 'PROPERTY_MANAGER' && !hostProperty?.isManager && (
          <button
            type="button"
            onClick={() => handleSelectTab('property')}
            className={`relative h-11 sm:h-12 px-4.5 sm:px-5.5 rounded-full text-sm sm:text-base font-semibold tracking-tight transition-colors duration-150 cursor-pointer flex items-center gap-2 select-none shrink-0 ${
              activeTab === 'property' ? 'text-white' : 'text-slate-700 hover:text-[#1f1b16]'
            }`}
          >
            {activeTab === 'property' && (
              <motion.div
                layoutId="hostNavbarActiveCapsuleTab"
                className="absolute inset-0 bg-[#1f1b16] rounded-full shadow-[0_2px_8px_rgba(31,27,22,0.3)] z-0 pointer-events-none"
                transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.75 }}
              />
            )}
            <svg className="relative z-10 w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
            <span className="relative z-10">Property</span>
          </button>
          )}

          {/* Rooms Tab */}
          <button
            type="button"
            onClick={() => handleSelectTab('room')}
            className={`relative h-11 sm:h-12 px-4.5 sm:px-5.5 rounded-full text-sm sm:text-base font-semibold tracking-tight transition-colors duration-150 flex items-center gap-2 select-none shrink-0 ${
              !isApproved
                ? 'opacity-50 cursor-not-allowed text-slate-400'
                : activeTab === 'room'
                ? 'text-white cursor-pointer'
                : 'text-slate-700 hover:text-[#1f1b16] cursor-pointer'
            }`}
            title={!isApproved ? 'Locked until Admin Approval' : 'Room Categories & Schedule'}
          >
            {activeTab === 'room' && (
              <motion.div
                layoutId="hostNavbarActiveCapsuleTab"
                className="absolute inset-0 bg-[#1f1b16] rounded-full shadow-[0_2px_8px_rgba(31,27,22,0.3)] z-0 pointer-events-none"
                transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.75 }}
              />
            )}
            <svg className="relative z-10 w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M9 3v18" />
              <circle cx="6" cy="12" r="1" fill="currentColor" />
            </svg>
            <span className="relative z-10">Rooms</span>
            {!isApproved && <TabLockIcon />}
          </button>

          {/* User Visited Tab */}
          <button
            type="button"
            onClick={() => handleSelectTab('users')}
            className={`relative h-11 sm:h-12 px-4.5 sm:px-5.5 rounded-full text-sm sm:text-base font-semibold tracking-tight transition-colors duration-150 flex items-center gap-2 select-none shrink-0 ${
              !isApproved
                ? 'opacity-50 cursor-not-allowed text-slate-400'
                : activeTab === 'users'
                ? 'text-white cursor-pointer'
                : 'text-slate-700 hover:text-[#1f1b16] cursor-pointer'
            }`}
            title={!isApproved ? 'Locked until Admin Approval' : 'Guests and Visitors'}
          >
            {activeTab === 'users' && (
              <motion.div
                layoutId="hostNavbarActiveCapsuleTab"
                className="absolute inset-0 bg-[#1f1b16] rounded-full shadow-[0_2px_8px_rgba(31,27,22,0.3)] z-0 pointer-events-none"
                transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.75 }}
              />
            )}
            <svg className="relative z-10 w-4.5 h-4.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
            <span className="relative z-10">User Visited</span>
            {isApproved && pendingRequestsCount > 0 && (
              <span
                className={`relative z-10 inline-flex items-center justify-center min-w-[22px] h-[22px] sm:min-w-[24px] sm:h-[24px] px-1.5 rounded-full font-mono text-xs font-bold leading-none ${
                  activeTab === 'users'
                    ? 'bg-amber-400 text-[#1f1b16]'
                    : 'bg-amber-100 text-amber-800 border border-amber-300/60'
                }`}
              >
                {pendingRequestsCount > 99 ? '99+' : pendingRequestsCount}
              </span>
            )}
            {!isApproved && <TabLockIcon />}
          </button>
        </nav>

        {/* Desktop Center: Plan - Days Left Pill (Owner Only) */}
        {planDisplayText && hostProperty?.propertyRole !== 'PROPERTY_MANAGER' && !hostProperty?.isManager && (
          <button
            type="button"
            onClick={() => navigate('/host/subscription')}
            data-no-hover="true"
            style={{ background: 'transparent', backgroundColor: 'transparent', border: 'none', boxShadow: 'none' }}
            className="relative inline-flex items-center justify-center gap-2.5 min-w-[236px] px-7 h-[60px] sm:h-[62px] !bg-transparent text-white text-base font-bold hover:brightness-110 transition-all cursor-pointer select-none active:scale-95 shrink-0"
            title="View Subscription & Plan Details"
            aria-label={planDisplayText}
          >
            <WavyPurplePillBg width={236} height={60} lobes={10} gradId="planDesktopPurpleGrad" daysLeft={pillThemeDaysLeft} />
            <svg
              className="relative z-10 w-4.5 h-4.5 sm:w-5 sm:h-5 text-purple-100 fill-purple-200/30 stroke-current stroke-[2] shrink-0"
              viewBox="0 0 24 24"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
            <span className="relative z-10 whitespace-nowrap flex items-center leading-none">
              {planDisplayText}
            </span>
          </button>
        )}
      </div>
      )}

      {/* ── 3. RIGHT FLOATING ISLAND: PROFILE BUTTON ON TOP + USER DASHBOARD BUTTON BELOW IT ── */}
      {!isRoomOrUsers && (
        <div className="fixed top-2.5 sm:top-5 right-2.5 sm:right-6 z-50 flex items-start gap-2 sm:gap-2.5 pointer-events-none select-none">
          {/* On User Visited Tab: Paid Users Pill (Desktop Only) */}
          {activeTab === 'users' && (
            <button
              type="button"
              onClick={() => {
                if (typeof onVisitedSubTabChange === 'function') {
                  onVisitedSubTabChange(visitedSubTab === 'paid' ? 'checkin' : 'paid');
                }
              }}
              className={`pointer-events-auto hidden md:inline-flex h-[54px] sm:h-[56px] relative items-center justify-center gap-2 px-4.5 sm:px-5.5 rounded-full border text-sm sm:text-base font-semibold transition-all cursor-pointer select-none active:scale-95 shrink-0 ${
                visitedSubTab === 'paid'
                  ? 'bg-purple-600 text-white border-purple-600 shadow-md'
                  : 'border-slate-200/90 bg-white text-slate-800 shadow-sm hover:border-purple-500/50 hover:bg-[#f7f4ee]'
              }`}
              title="View Paid Residents list"
            >
              <svg
                className={`w-4.5 h-4.5 sm:w-5 sm:h-5 shrink-0 transition-colors ${
                  visitedSubTab === 'paid' ? 'text-white' : 'text-emerald-500'
                }`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
              <span>Paid Users</span>
              <span className={`font-mono text-xs font-semibold min-w-[22px] h-[22px] sm:min-w-[24px] sm:h-[24px] px-1 sm:px-1.5 rounded-full inline-flex items-center justify-center leading-none ${
                visitedSubTab === 'paid'
                  ? 'bg-white/20 text-white'
                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
              }`}>
                {activePaidCount}
              </span>
            </button>
          )}

          {/* Profile Avatar Button with Dropdown */}
          <div className="pointer-events-auto relative z-20 flex items-center justify-center h-[54px] sm:h-[56px] shrink-0">
            <Login />
          </div>
        </div>
      )}

      {/* ── 3b. MANAGER SWITCH TO USER DASHBOARD BUTTON (Attached to Left Wall, just above Bottom Console) ── */}
      {(hostProperty?.propertyRole === 'PROPERTY_MANAGER' || hostProperty?.isManager) && (
        <button
          type="button"
          onClick={() => navigate('/explore')}
          data-no-hover="true"
          title="Switch to User Dashboard"
          aria-label="Switch to User Dashboard"
          className="pointer-events-auto fixed left-0 bottom-[86px] sm:bottom-[92px] z-50 inline-flex items-center gap-1.5 pl-3 pr-3.5 h-10 rounded-r-full rounded-l-none bg-white/95 hover:bg-white backdrop-blur-md border border-l-0 border-slate-200/90 shadow-[0_6px_20px_rgba(0,0,0,0.12)] text-slate-800 text-xs sm:text-[13px] font-semibold tracking-tight transition-all cursor-pointer select-none active:scale-95 pb-[env(safe-area-inset-bottom,0px)]"
        >
          <svg
            className="w-4 h-4 text-slate-700 shrink-0"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
          <span>User</span>
        </button>
      )}

      {/* ── 4. MOBILE CENTER CAPSULE (Fixed at bottom on mobile screens with IDENTICAL CAPSULE PILL WIDTHS) ── */}
      {!hideBottomConsole && (
      <>
      <div
        aria-hidden="true"
        className="md:hidden pointer-events-none fixed inset-x-0 bottom-0 h-24 sm:h-28 z-40 bg-gradient-to-t from-black/30 via-black/10 to-transparent"
      />
      <div className="md:hidden fixed bottom-5 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-none flex justify-center items-center select-none pb-[env(safe-area-inset-bottom,0px)]">
        <nav className={`pointer-events-auto relative grid ${hostProperty?.propertyRole === 'PROPERTY_MANAGER' || hostProperty?.isManager ? 'grid-cols-3' : 'grid-cols-4'} p-1 sm:p-1.5 h-[54px] sm:h-[56px] min-h-[54px] rounded-full border border-slate-200/90 shadow-[0_0_28px_rgba(0,0,0,0.22),0_4px_16px_rgba(0,0,0,0.14)] bg-white/95 backdrop-blur-md gap-1 select-none w-[340px] sm:w-[370px] max-w-[calc(100vw-32px)] items-center`}>
          {/* Mobile Tab 1: Property (Hidden for Property Managers) */}
          {hostProperty?.propertyRole !== 'PROPERTY_MANAGER' && !hostProperty?.isManager && (
          <button
            type="button"
            onClick={() => handleSelectTab('property')}
            className={`relative w-full h-full rounded-full text-[15px] sm:text-[17px] font-semibold tracking-tight transition-colors duration-150 flex items-center justify-center select-none cursor-pointer ${
              activeTab === 'property' ? 'text-white' : 'text-slate-700 hover:text-[#1f1b16]'
            }`}
          >
            {activeTab === 'property' && (
              <motion.div
                layoutId="hostNavbarMobileActiveCapsule"
                className="absolute inset-0 bg-[#1f1b16] rounded-full shadow-[0_2px_8px_rgba(31,27,22,0.3)] z-0 pointer-events-none"
                transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.75 }}
              />
            )}
            <span className="relative z-10">Property</span>
          </button>
          )}

          {/* Mobile Tab 2: Rooms (Exact Same Width) */}
          <button
            type="button"
            onClick={() => handleSelectTab('room')}
            className={`relative w-full h-full rounded-full text-[15px] sm:text-[17px] font-semibold tracking-tight transition-colors duration-150 flex items-center justify-center gap-1 select-none ${
              !isApproved
                ? 'cursor-not-allowed opacity-50 text-slate-400'
                : activeTab === 'room'
                ? 'text-white cursor-pointer'
                : 'text-slate-700 hover:text-[#1f1b16] cursor-pointer'
            }`}
            title={!isApproved ? 'Locked until Admin Approval' : 'Room Categories & Schedule'}
          >
            {activeTab === 'room' && (
              <motion.div
                layoutId="hostNavbarMobileActiveCapsule"
                className="absolute inset-0 bg-[#1f1b16] rounded-full shadow-[0_2px_8px_rgba(31,27,22,0.3)] z-0 pointer-events-none"
                transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.75 }}
              />
            )}
            <span className="relative z-10">Rooms</span>
            {!isApproved && <TabLockIcon className="relative z-10 w-3 h-3 text-amber-500 shrink-0" />}
          </button>

          {/* Mobile Tab 3: Users (Exact Same Width) */}
          <button
            type="button"
            onClick={() => handleSelectTab('users')}
            className={`relative w-full h-full rounded-full text-[15px] sm:text-[17px] font-semibold tracking-tight transition-colors duration-150 flex items-center justify-center gap-1 select-none ${
              !isApproved
                ? 'cursor-not-allowed opacity-50 text-slate-400'
                : activeTab === 'users'
                ? 'text-white cursor-pointer'
                : 'text-slate-700 hover:text-[#1f1b16] cursor-pointer'
            }`}
            title={!isApproved ? 'Locked until Admin Approval' : 'Guests and Visitors'}
          >
            {activeTab === 'users' && (
              <motion.div
                layoutId="hostNavbarMobileActiveCapsule"
                className="absolute inset-0 bg-[#1f1b16] rounded-full shadow-[0_2px_8px_rgba(31,27,22,0.3)] z-0 pointer-events-none"
                transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.75 }}
              />
            )}
            <span className="relative z-10">Users</span>
            {!isApproved && <TabLockIcon className="relative z-10 w-3 h-3 text-amber-500 shrink-0" />}
            {isApproved && pendingRequestsCount > 0 && (
              <span
                className={`relative z-10 min-w-[18px] h-[18px] px-1 rounded-full font-mono text-[10px] font-bold inline-flex items-center justify-center leading-none shrink-0 ${
                  activeTab === 'users'
                    ? 'bg-amber-400 text-[#1f1b16]'
                    : 'bg-amber-100 text-amber-800 border border-amber-300/60'
                }`}
                aria-label={`${pendingRequestsCount} pending requests`}
              >
                {pendingRequestsCount > 99 ? '99+' : pendingRequestsCount}
              </span>
            )}
          </button>

          {/* Mobile Tab 4: Paid (Exact Same Width, Right Side of Users) */}
          <button
            type="button"
            onClick={() => handleSelectTab('paid')}
            className={`relative w-full h-full rounded-full text-[15px] sm:text-[17px] font-semibold tracking-tight transition-colors duration-150 flex items-center justify-center gap-1 select-none ${
              !isApproved
                ? 'cursor-not-allowed opacity-50 text-slate-400'
                : activeTab === 'paid'
                ? 'text-white cursor-pointer'
                : 'text-slate-700 hover:text-[#1f1b16] cursor-pointer'
            }`}
            title={!isApproved ? 'Locked until Admin Approval' : 'Paid Residents & Revenue'}
          >
            {activeTab === 'paid' && (
              <motion.div
                layoutId="hostNavbarMobileActiveCapsule"
                className="absolute inset-0 bg-[#1f1b16] rounded-full shadow-[0_2px_8px_rgba(31,27,22,0.3)] z-0 pointer-events-none"
                transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.75 }}
              />
            )}
            <span className="relative z-10">Paid</span>
            {!isApproved && <TabLockIcon className="relative z-10 w-3 h-3 text-amber-500 shrink-0" />}
          </button>
        </nav>
      </div>
      </>
      )}
    </header>
  );
}

export default HostDashboardNavbar;
