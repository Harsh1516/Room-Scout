import { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import { Receipt, Download, X } from 'lucide-react';
import { useWishlist } from '../../context/WishlistContext';
import { useBookings } from '../../context/BookingsContext';
import { useAuth } from '../../context/AuthContext';
import { toast } from '../../context/ToastContext';
import { usePwaInstall } from '../../hooks/usePwaInstall';
import { isBookingRequestExpired } from '../../utils/dateUtils';
import { getOptimizedImageUrl } from '../../utils/imageOptimizer';
import { InstantDialog } from '../common/InstantDialog';
import { LivePaymentTimer } from '../common/LivePaymentTimer';
import { managersAPI } from '../../services/api';
import { getSocket } from '../../services/socket';
import { Login } from './Login';
import { ManagerRequestsModal } from '../modals/ManagerRequestsModal';

const CURLY_RING_PATH = (() => {
  const lobes = 6;
  const steps = 120;
  const cx = 32;
  const cy = 32;
  const rBase = 27.6;
  const amp = 2.4;
  let d = '';
  for (let i = 0; i < steps; i += 1) {
    const theta = (i * 2 * Math.PI) / steps;
    const r = rBase + amp * Math.cos(lobes * theta);
    const x = (cx + r * Math.cos(theta)).toFixed(2);
    const y = (cy + r * Math.sin(theta)).toFixed(2);
    d += i === 0 ? `M ${x} ${y} ` : `L ${x} ${y} `;
  }
  return `${d}Z`;
})();

function RotatingCurlyBorder() {
  return (
    <motion.svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      animate={{ rotate: 360 }}
      transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
      className="pointer-events-none absolute -inset-[4px] w-[calc(100%+8px)] h-[calc(100%+8px)] z-0 drop-shadow-[0_2px_6px_rgba(234,179,8,0.28)]"
    >
      <path
        d={CURLY_RING_PATH}
        fill="rgba(254, 249, 195, 0.78)"
        stroke="rgba(234, 179, 8, 0.92)"
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </motion.svg>
  );
}

export function Right({ onLoginClick, onOpenBookings, bookingsCount, isHidden = false }) {
 const { wishlist, setIsWishlistOpen } = useWishlist();
 const { bookings, setIsBookingsOpen, deleteBooking } = useBookings();
 const { isAuthenticated, user } = useAuth();
 const location = useLocation();
 const isLoggedIn = Boolean(isAuthenticated && user);
 const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
 const [requestsModalOpen, setRequestsModalOpen] = useState(false);
 const [pendingPaymentModalOpen, setPendingPaymentModalOpen] = useState(false);
 const [confirmCancelId, setConfirmCancelId] = useState(null);
 const [cancellingId, setCancellingId] = useState(null);
 const [managerRequests, setManagerRequests] = useState([]);
 const [loadingRequests, setLoadingRequests] = useState(false);
  const menuRef = useRef(null);

  const fetchManagerRequests = useCallback(async () => {
    if (!isLoggedIn) {
      setManagerRequests([]);
      return;
    }
    setLoadingRequests(true);
    try {
      const res = await managersAPI.getMyRequests();
      if (res?.success && Array.isArray(res.requests)) {
        setManagerRequests(res.requests);
      }
    } catch {
      /* ignore */
    } finally {
      setLoadingRequests(false);
    }
  }, [isLoggedIn]);

  const { isInstalled, hasNativePrompt, triggerInstall } = usePwaInstall();

  useEffect(() => {
    fetchManagerRequests();
  }, [fetchManagerRequests]);

  useEffect(() => {
    if (!isLoggedIn) return undefined;
    const socket = getSocket();
    const handleSync = () => fetchManagerRequests();
    socket.on('manager:activated', handleSync);
    socket.on('manager:revoked', handleSync);
    return () => {
      socket.off('manager:activated', handleSync);
      socket.off('manager:revoked', handleSync);
    };
  }, [isLoggedIn, fetchManagerRequests]);

  useEffect(() => {
    if (!isLoggedIn) return;
    try {
      const params = new URLSearchParams(location.search || '');
      if (params.get('managerRequests') === '1') {
        fetchManagerRequests();
        setRequestsModalOpen(true);
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('managerRequests');
        window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);
      }
    } catch {
      /* ignore */
    }
  }, [isLoggedIn, location.search, fetchManagerRequests]);

  const navigate = useNavigate();
  const [nowTick, setNowTick] = useState(() => Date.now());

  const activeTimerBookings = bookings.filter((b) => {
    if (!b) return false;
    const st = String(b.status || '').toUpperCase();
    const isApprovedStatus =
      st === 'AWAITING_PAYMENT' ||
      st === 'APPROVED - PAYMENT PENDING' ||
      st === 'PAYMENT_PENDING' ||
      st === 'APPROVED';
    if (!isApprovedStatus) return false;

    const upiVerification = String(b.upiPayment?.verificationStatus || '').toUpperCase();
    if (upiVerification === 'PENDING_VERIFICATION' || upiVerification === 'VERIFIED') return false;

    if (isBookingRequestExpired(b)) return false;
    if (b.paymentDeadline) {
      const deadlineMs = new Date(b.paymentDeadline).getTime();
      if (!Number.isNaN(deadlineMs) && deadlineMs <= nowTick) return false;
    }
    return true;
  });

  useEffect(() => {
    const hasDeadlines = bookings.some((b) => b?.paymentDeadline);
    if (!hasDeadlines) return undefined;
    const timer = setInterval(() => setNowTick(Date.now()), 5000);
    return () => clearInterval(timer);
  }, [bookings]);

  const pendingReqCount = managerRequests.filter((r) => r.status === 'PENDING').length;
  const totalReqBadge = pendingReqCount + activeTimerBookings.length;
  const primaryTimerDeadline =
    activeTimerBookings.find((b) => b?.paymentDeadline)?.paymentDeadline || null;

  useEffect(() => {
    if (pendingPaymentModalOpen && activeTimerBookings.length === 0) {
      setPendingPaymentModalOpen(false);
    }
  }, [pendingPaymentModalOpen, activeTimerBookings.length]);

  const handleOpenPendingBooking = (item) => {
    if (!item) return;
    setConfirmCancelId(null);
    setPendingPaymentModalOpen(false);
    const bookingIdentifier =
      item.bookingReferenceId ||
      (typeof item._id === 'object' && item._id?._id ? String(item._id._id) : item._id) ||
      item.slotBookingId;
    if (bookingIdentifier) {
      navigate(`/booking/${encodeURIComponent(bookingIdentifier)}`);
    } else {
      setIsBookingsOpen(true);
    }
  };

  const handleCancelPendingBooking = async (item, keyId) => {
    const bookingIdentifier =
      item.bookingReferenceId ||
      (typeof item._id === 'object' && item._id?._id ? String(item._id._id) : item._id) ||
      item.slotBookingId;
    if (!bookingIdentifier || !deleteBooking) return;
    try {
      setCancellingId(keyId);
      await deleteBooking(bookingIdentifier);
      toast.success('Pending booking cancelled.');
      setConfirmCancelId(null);
    } catch (err) {
      toast.error(err?.message || 'Failed to cancel booking.');
    } finally {
      setCancellingId(null);
    }
  };

  const handleBellClick = () => {
    if (activeTimerBookings.length > 0 && pendingReqCount === 0) {
      setMobileMenuOpen(false);
      setPendingPaymentModalOpen(true);
      return;
    }
    fetchManagerRequests();
    setRequestsModalOpen(true);
  };
  const completedBookingsCount = bookings.filter(
    (b) => String(b?.status || '').toUpperCase() === 'CHECKED_OUT'
  ).length;

  useEffect(() => {
    const handleAuthLogout = () => setMobileMenuOpen(false);
    window.addEventListener('auth:logout', handleAuthLogout);
    return () => window.removeEventListener('auth:logout', handleAuthLogout);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const handlePointerDown = (e) => {
      if (e.target?.closest?.('.apple-profile-dropdown, [role="dialog"], [data-modal="true"], .fixed')) return;
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMobileMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [mobileMenuOpen]);

 return (
 <div className={`fixed top-2.5 sm:top-5 right-4 sm:right-6 z-50 flex items-center gap-2 sm:gap-2.5 h-[54px] sm:h-[56px] transition-transform duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${isHidden ? 'pointer-events-none translate-x-[calc(100%+64px)]' : 'pointer-events-auto translate-x-0'}`}>
 {/* ===================================================================== */}
 {/* DESKTOP ACTIONS ROW (SHOWN ON md+ SCREENS) */}
 {/* ===================================================================== */}
 <div className="hidden md:flex items-center gap-2 sm:gap-2.5">
 {!isLoggedIn ? (
 <Login iconOnly onLoginClick={onLoginClick} />
 ) : (
 <>
 {/* 1. Saved Wishlist Button */}
 <button
 type="button"
 onClick={() => setIsWishlistOpen(true)}
 className="relative w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] rounded-full bg-white/50 hover:bg-white/70 text-slate-700 border border-white/65 shadow-sm flex items-center justify-center transition-colors cursor-pointer select-none active:scale-95 focus:outline-none focus:ring-0 shrink-0"
 title="Saved Wishlist"
 aria-label="Open Wishlist"
 >
 <svg
 className="w-5.5 h-5.5 sm:w-6 sm:h-6 text-rose-500"
 viewBox="0 0 24 24"
 fill={wishlist.length > 0 ? 'currentColor' : 'none'}
 stroke="currentColor"
 strokeWidth="2"
 strokeLinecap="round"
 strokeLinejoin="round"
 >
 <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
 </svg>

 {wishlist.length > 0 && (
 <span className="absolute -top-1 -right-1 px-1.5 min-w-4.5 h-4.5 rounded-full bg-rose-500 text-white font-medium text-[10px] flex items-center justify-center shadow-xs border-2 border-white animate-in fade-in zoom-in duration-150">
 {wishlist.length}
 </span>
 )}
 </button>

 {/* 2. Booked Passes Button */}
 <button
 type="button"
 onClick={() => (typeof onOpenBookings === 'function' ? onOpenBookings() : setIsBookingsOpen(true))}
 className="relative w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] rounded-full bg-white/50 hover:bg-white/70 text-slate-700 border border-white/65 shadow-sm flex items-center justify-center transition-colors cursor-pointer select-none active:scale-95 focus:outline-none focus:ring-0 shrink-0"
 title="Booked Places"
 aria-label="Open Booked Places"
 >
 <svg
 className="w-5.5 h-5.5 sm:w-6 sm:h-6 text-emerald-600"
 viewBox="0 0 24 24"
 fill="none"
 stroke="currentColor"
 strokeWidth="2"
 strokeLinecap="round"
 strokeLinejoin="round"
 >
 <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
 <path d="M13 5v2" />
 <path d="M13 17v2" />
 <path d="M13 11v2" />
 </svg>

 {(bookingsCount ?? bookings.length) > 0 && (
 <span className="absolute -top-1 -right-1 px-1.5 min-w-4.5 h-4.5 rounded-full bg-[#0f766e] text-white font-medium text-[10px] flex items-center justify-center shadow-xs border-2 border-white animate-in fade-in zoom-in duration-150">
 {bookingsCount ?? bookings.length}
 </span>
 )}
 </button>

 {/* 2b. Payment History Button (Desktop) */}
 <button
 type="button"
 onClick={() => navigate('/payment-history')}
 className="relative w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] rounded-full bg-white/50 hover:bg-white/70 text-blue-600 border border-white/65 shadow-sm flex items-center justify-center transition-colors cursor-pointer select-none active:scale-95 focus:outline-none focus:ring-0 shrink-0"
 title="Payment History"
 aria-label="Open Payment History"
 >
 <Receipt className="w-5.5 h-5.5 sm:w-6 sm:h-6 text-blue-600" />
 {completedBookingsCount > 0 && (
 <span className="absolute -top-1 -right-1 px-1.5 min-w-4.5 h-4.5 rounded-full bg-blue-600 text-white font-medium text-[10px] flex items-center justify-center shadow-xs border-2 border-white animate-in fade-in zoom-in duration-150">
 {completedBookingsCount}
 </span>
 )}
 </button>

 {/* 2c. Install Shortcut / App Button (Desktop - hidden once installed) */}
 {!isInstalled && hasNativePrompt && (
 <button
 type="button"
 onClick={triggerInstall}
 className="relative w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] rounded-full bg-white/50 hover:bg-white/70 text-indigo-600 border border-white/65 shadow-sm flex items-center justify-center transition-colors cursor-pointer select-none active:scale-95 focus:outline-none focus:ring-0 shrink-0"
 title="Install Stay In App"
 aria-label="Install Stay In App"
 >
 <Download className="w-5.5 h-5.5 sm:w-6 sm:h-6 text-indigo-600" />
 </button>
 )}

 {/* 3. Host Manager Requests / Approved Payment Timer Bell Button (Desktop) */}
 {totalReqBadge > 0 && (
 <motion.button
 type="button"
 onClick={handleBellClick}
 style={{ background: 'transparent', backgroundColor: 'transparent', border: 'none', boxShadow: 'none' }}
 className="relative w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] rounded-full !bg-transparent text-amber-400 flex items-center justify-center transition-transform cursor-pointer select-none active:scale-95 focus:outline-none focus:ring-0 shrink-0"
 title={activeTimerBookings.length > 0 && pendingReqCount === 0 ? 'Complete Approved Booking Payment' : 'Requests'}
 aria-label={activeTimerBookings.length > 0 && pendingReqCount === 0 ? 'Open Approved Booking Payment' : 'Open Host Requests'}
 >
 <RotatingCurlyBorder />
 <motion.svg
 animate={{ rotate: [0, -14, 14, -10, 10, 0] }}
 transition={{ duration: 0.65, repeat: Infinity, repeatDelay: 1.5, ease: 'easeInOut' }}
 className="relative z-10 w-5.5 h-5.5 sm:w-6 sm:h-6 text-amber-800"
 viewBox="0 0 24 24"
 fill="currentColor"
 stroke="currentColor"
 strokeWidth="1.8"
 strokeLinecap="round"
 strokeLinejoin="round"
 >
 <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
 <path d="M13.73 21a2 2 0 0 1-3.46 0" />
 </motion.svg>
 {totalReqBadge > 0 && (
 <span className="absolute -top-1 -right-1 z-20 px-1.5 min-w-4.5 h-4.5 rounded-full bg-amber-600 text-white font-bold text-[10px] flex items-center justify-center shadow-xs border-2 border-white">
 {totalReqBadge}
 </span>
 )}
 {primaryTimerDeadline && (
 <LivePaymentTimer
 deadline={primaryTimerDeadline}
 className="absolute top-full mt-1 left-1/2 -translate-x-1/2 z-30 shadow-xs pointer-events-none !text-[12.5px] !px-2.5 !py-0.5"
 />
 )}
 </motion.button>
 )}

 {/* 5. Profile / Login Button */}
 <Login onLoginClick={onLoginClick} />
 </>
 )}
 </div>

 {/* ===================================================================== */}
 {/* MOBILE RESPONSIVE HAMBURGER MENU (SHOWN ON < md SCREENS) */}
 {/* ===================================================================== */}
 {!isLoggedIn ? (
 <div className="flex md:hidden items-center">
 <Login iconOnly onLoginClick={onLoginClick} />
 </div>
 ) : (
 <div ref={menuRef} className="flex md:hidden items-center gap-2">
 {/* Profile Button on the left side of Menu button */}
 <Login
 iconOnly
 onLoginClick={onLoginClick}
 />

 <div className="relative flex flex-col items-center">
 {/* 2-Lines Hamburger Menu Button */}
 <button
 type="button"
 onClick={() => setMobileMenuOpen((prev) => !prev)}
 className="relative w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] min-w-[54px] min-h-[54px] rounded-full bg-white/50 hover:bg-white/70 text-slate-800 border border-white/65 shadow-sm flex items-center justify-center font-medium transition-all cursor-pointer active:scale-95 shrink-0"
 title="Toggle Navigation Menu"
 >
 {wishlist.length > 0 && !mobileMenuOpen && (
 <span className="absolute -top-1 -right-1 px-1.5 min-w-4.5 h-4.5 rounded-full bg-rose-500 text-white font-medium text-[10px] flex items-center justify-center shadow-xs">
 {wishlist.length}
 </span>
 )}

        {mobileMenuOpen ? (
          <svg className="w-8 h-8 sm:w-[32px] sm:h-[32px] text-slate-700 stroke-[2.8]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <line x1="17" y1="7" x2="7" y2="17" />
            <line x1="7" y1="7" x2="17" y2="17" />
          </svg>
        ) : (
          <svg className="w-8 h-8 sm:w-[34px] sm:h-[34px] text-slate-700 stroke-[2.6]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <line x1="4" y1="6.5" x2="20" y2="6.5" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="17.5" x2="20" y2="17.5" />
          </svg>
        )}
 </button>

 {/* Bell Button directly below the 2-line menu button (when menu is closed & requests or approved payment timer exist) */}
 {!mobileMenuOpen && totalReqBadge > 0 && (
 <motion.button
 type="button"
 onClick={handleBellClick}
 style={{ background: 'transparent', backgroundColor: 'transparent', border: 'none', boxShadow: 'none' }}
 className="md:hidden absolute top-[62px] sm:top-[64px] left-1/2 -translate-x-1/2 z-40 w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] rounded-full !bg-transparent text-amber-400 flex items-center justify-center transition-transform cursor-pointer select-none active:scale-95 focus:outline-none focus:ring-0"
 title={activeTimerBookings.length > 0 && pendingReqCount === 0 ? 'Complete Approved Booking Payment' : 'Requests'}
 aria-label={activeTimerBookings.length > 0 && pendingReqCount === 0 ? 'Open Approved Booking Payment' : 'Open Host Requests'}
 >
 <RotatingCurlyBorder />
 <motion.svg
 animate={{ rotate: [0, -14, 14, -10, 10, 0] }}
 transition={{ duration: 0.65, repeat: Infinity, repeatDelay: 1.5, ease: 'easeInOut' }}
 className="relative z-10 w-6 h-6 sm:w-6.5 sm:h-6.5 text-amber-800"
 viewBox="0 0 24 24"
 fill="currentColor"
 stroke="currentColor"
 strokeWidth="1.8"
 strokeLinecap="round"
 strokeLinejoin="round"
 >
 <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
 <path d="M13.73 21a2 2 0 0 1-3.46 0" />
 </motion.svg>
 {totalReqBadge > 0 && (
 <span className="absolute -top-1 -right-1 z-20 px-1 min-w-5 h-5 rounded-full bg-amber-600 text-white font-bold text-[10px] flex items-center justify-center shadow-xs border-2 border-white">
 {totalReqBadge}
 </span>
 )}
 {primaryTimerDeadline && (
 <LivePaymentTimer
 deadline={primaryTimerDeadline}
 className="absolute top-full mt-1 left-1/2 -translate-x-1/2 z-30 shadow-xs pointer-events-none !text-[12.5px] !px-2.5 !py-0.5"
 />
 )}
 </motion.button>
 )}

 {/* Mobile Slide-out Actions Menu (Centered underneath hamburger button) */}
 <AnimatePresence>
 {mobileMenuOpen && (
 <>
 {/* Full viewport transparent backdrop to dismiss menu on click outside with NO gray square artifact */}
 {typeof document !== 'undefined' && createPortal(
 <div
 className="md:hidden fixed inset-0 z-40 bg-transparent pointer-events-auto"
 onClick={() => setMobileMenuOpen(false)}
 />,
 document.body
 )}

 <motion.div
 initial={{ opacity: 0, y: -8, scale: 0.96 }}
 animate={{ opacity: 1, y: 0, scale: 1 }}
 exit={{ opacity: 0, y: -8, scale: 0.96 }}
 transition={{ duration: 0.15, ease: "easeOut" }}
 className="md:hidden absolute top-[62px] sm:top-[64px] left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2.5"
 >
 <div className="flex flex-col items-center gap-3 sm:gap-3.5 px-1.5 py-2.5 sm:px-2 sm:py-3 rounded-full bg-white/50 border border-white/65 shadow-2xl">
 {/* 1. Saved Wishlist Button */}
 <button
 type="button"
 onClick={() => {
 setIsWishlistOpen(true);
 setMobileMenuOpen(false);
 }}
 className="relative w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] rounded-full bg-rose-50 text-rose-600 border border-rose-200/80 shadow-xs flex items-center justify-center transition-none cursor-pointer select-none active:scale-95 focus:outline-none focus:ring-0"
 title="Saved Wishlist"
 aria-label="Open Wishlist"
 >
 <svg
 className="w-6.5 h-6.5 sm:w-7 sm:h-7 text-rose-500"
 viewBox="0 0 24 24"
 fill={wishlist.length > 0 ? 'currentColor' : 'none'}
 stroke="currentColor"
 strokeWidth="2.2"
 strokeLinecap="round"
 strokeLinejoin="round"
 >
 <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
 </svg>

 {wishlist.length > 0 && (
 <span className="absolute -top-1 -right-1 px-1 min-w-5 h-5 rounded-full bg-rose-500 text-white font-medium text-[10px] flex items-center justify-center shadow-xs border-2 border-white">
 {wishlist.length}
 </span>
 )}
 </button>

 {/* 3. Booked Passes Button */}
 <button
 type="button"
 onClick={() => {
 if (typeof onOpenBookings === 'function') {
 onOpenBookings();
 } else {
 setIsBookingsOpen(true);
 }
 setMobileMenuOpen(false);
 }}
 className="relative w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200/80 shadow-xs flex items-center justify-center transition-none cursor-pointer select-none active:scale-95 focus:outline-none focus:ring-0"
 title="Booked Places"
 aria-label="Open Booked Places"
 >
 <svg
 className="w-6.5 h-6.5 sm:w-7 sm:h-7 text-emerald-600"
 viewBox="0 0 24 24"
 fill="none"
 stroke="currentColor"
 strokeWidth="2.2"
 strokeLinecap="round"
 strokeLinejoin="round"
 >
 <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
 <path d="M13 5v2" />
 <path d="M13 17v2" />
 <path d="M13 11v2" />
 </svg>

 {(bookingsCount ?? bookings.length) > 0 && (
 <span className="absolute -top-1 -right-1 px-1 min-w-5 h-5 rounded-full bg-[#0f766e] text-white font-medium text-[10px] flex items-center justify-center shadow-xs border-2 border-white">
 {bookingsCount ?? bookings.length}
 </span>
 )}
 </button>

 {/* 4. Payment History Button (Mobile) */}
 <button
 type="button"
 onClick={() => {
 setMobileMenuOpen(false);
 navigate('/payment-history');
 }}
 className="relative w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] rounded-full bg-blue-50 text-blue-600 border border-blue-200/80 shadow-xs flex items-center justify-center transition-none cursor-pointer select-none active:scale-95 focus:outline-none focus:ring-0"
 title="Payment History"
 aria-label="Open Payment History"
 >
 <Receipt className="w-6.5 h-6.5 sm:w-7 sm:h-7 text-blue-600" />
 {completedBookingsCount > 0 && (
 <span className="absolute -top-1 -right-1 px-1 min-w-5 h-5 rounded-full bg-blue-600 text-white font-medium text-[10px] flex items-center justify-center shadow-xs border-2 border-white">
 {completedBookingsCount}
 </span>
 )}
 </button>

 {/* 5. Install Shortcut / App Button (Mobile - shown until installed) */}
 {!isInstalled && (
 <button
 type="button"
 onClick={() => {
 setMobileMenuOpen(false);
 triggerInstall();
 }}
 className="relative w-[54px] h-[54px] sm:w-[56px] sm:h-[56px] rounded-full bg-indigo-50 text-indigo-600 border border-indigo-200/80 shadow-xs flex items-center justify-center transition-none cursor-pointer select-none active:scale-95 focus:outline-none focus:ring-0"
 title="Install Stay In Shortcut"
 aria-label="Install Stay In Shortcut"
 >
 <Download className="w-6.5 h-6.5 sm:w-7 sm:h-7 text-indigo-600" />
 </button>
 )}
 </div>

 </motion.div>
 </>
 )}
 </AnimatePresence>
 </div>
 </div>
 )}
 <ManagerRequestsModal
 isOpen={requestsModalOpen}
 onClose={() => setRequestsModalOpen(false)}
 requests={managerRequests}
 loading={loadingRequests}
 onRequestsChanged={fetchManagerRequests}
 />
 {pendingPaymentModalOpen && activeTimerBookings.length > 0 && (
 <InstantDialog
 label="Pending Payment"
 onDismiss={() => setPendingPaymentModalOpen(false)}
 className="w-[calc(100vw_-_24px)] max-w-[380px] sm:max-w-[420px]"
 backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
 >
 <div className="flex flex-col bg-white border border-slate-200/90 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.25)] max-h-[calc(100dvh-24px)] select-none rounded-[28px] sm:rounded-[32px] overflow-hidden">
 <div className="flex items-center justify-center px-5 py-3.5 border-b border-slate-100 shrink-0">
 <h2 className="text-[22px] sm:text-[24px] font-bold text-[#1f1b16] tracking-tight leading-none text-center">
 Pending Payment
 </h2>
 </div>

 <div className="overflow-y-auto p-3.5 space-y-3">
 {activeTimerBookings.map((item, idx) => {
 const img =
 item.stayImage ||
 (typeof item.stayId === 'object' && (item.stayId?.image || item.stayId?.images?.[0])) ||
 item.image ||
 (Array.isArray(item.images) && item.images[0]) ||
 null;
 const displayTitle =
 item.stayTitle && item.stayTitle !== 'Host Room Stay' && item.stayTitle !== 'Host Stay'
 ? item.stayTitle
 : typeof item.stayId === 'object' && item.stayId?.title
 ? item.stayId.title
 : item.propertyName || item.title || 'Stay';
 const totalAmount = item.totalAmount || item.amount || 0;
 const keyId = item._id || item.bookingReferenceId || idx;

 return (
 <div
 key={keyId}
 className="rounded-3xl border border-slate-200 bg-white overflow-hidden shadow-xs"
 >
 <div className="flex items-center justify-between gap-2 px-3 py-2 border-b bg-amber-50 border-amber-200/70">
 <div className="flex items-center gap-1.5 min-w-0">
 <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-amber-500 animate-pulse" />
 <span className="text-[12px] sm:text-[13px] font-semibold leading-none truncate text-amber-800">
 Approved — Pay Now
 </span>
 </div>
 {item.paymentDeadline && (
 <LivePaymentTimer
 deadline={item.paymentDeadline}
 className="!text-[13px] sm:!text-[13.5px] !px-2.5 !py-1"
 />
 )}
 </div>

 <div
 onClick={() => handleOpenPendingBooking(item)}
 className="relative w-full h-36 sm:h-40 bg-slate-100 overflow-hidden cursor-pointer group"
 >
 {img ? (
 <img
 decoding="async"
 loading="lazy"
 src={getOptimizedImageUrl(img, 450)}
 alt={displayTitle}
 className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
 />
 ) : (
 <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-400">
 No Image
 </div>
 )}
 <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />
 <div className="absolute inset-x-0 bottom-0 p-3 flex items-end justify-between pointer-events-none">
 <h3 className="text-[15px] font-bold text-white tracking-tight truncate drop-shadow-xs">
 {displayTitle}
 </h3>
 </div>
 </div>

 <div className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 bg-white">
 <div className="flex flex-col min-w-0">
 <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 leading-none">
 Price
 </span>
 <span className="text-[16px] sm:text-[17px] font-extrabold text-[#1f1b16] tracking-tight leading-tight mt-1">
 ₹{Number(totalAmount).toLocaleString('en-IN')}
 </span>
 </div>
 <div className="flex items-center gap-2 shrink-0">
 {confirmCancelId === keyId ? (
 <>
 <button
 type="button"
 disabled={cancellingId === keyId}
 onClick={() => setConfirmCancelId(null)}
 className="min-h-[42px] px-3.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-[13.5px] font-semibold transition-all active:scale-95 cursor-pointer disabled:opacity-50"
 >
 Keep
 </button>
 <button
 type="button"
 disabled={cancellingId === keyId}
 onClick={() => handleCancelPendingBooking(item, keyId)}
 className="min-h-[42px] px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[13.5px] font-bold transition-all active:scale-95 cursor-pointer disabled:opacity-50"
 >
 {cancellingId === keyId ? 'Cancelling...' : 'Confirm'}
 </button>
 </>
 ) : (
 <>
 <button
 type="button"
 onClick={() => setConfirmCancelId(keyId)}
 className="min-h-[42px] px-3.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/80 active:scale-95 text-[13px] sm:text-[14px] font-bold tracking-tight transition-all flex items-center justify-center cursor-pointer shrink-0 whitespace-nowrap"
 >
 Cancel Booking
 </button>
 <button
 type="button"
 onClick={() => handleOpenPendingBooking(item)}
 className="min-h-[42px] px-4 sm:px-5 rounded-full bg-[#1f1b16] hover:bg-[#0f766e] active:scale-95 text-white text-[13px] sm:text-[14px] font-bold tracking-tight transition-all shadow-xs flex items-center justify-center cursor-pointer shrink-0 whitespace-nowrap"
 >
 Pay Now
 </button>
 </>
 )}
 </div>
 </div>
 </div>
 );
 })}
 </div>
 </div>
 </InstantDialog>
 )}
 </div>
 );
}

export default Right;
