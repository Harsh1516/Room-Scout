import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useWishlist } from '../../context/WishlistContext';
import { useBookings } from '../../context/BookingsContext';
import { useAuth } from '../../context/AuthContext';
import { Login } from './Login';

export function Right({ onLoginClick, onOpenBookings, bookingsCount, isHidden = false }) {
 const { wishlist, setIsWishlistOpen } = useWishlist();
 const { bookings, setIsBookingsOpen } = useBookings();
 const { isAuthenticated, user } = useAuth();
 const isLoggedIn = Boolean(isAuthenticated && user);
 const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuRef = useRef(null);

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
 <div className={`fixed top-2.5 sm:top-5 right-4 sm:right-6 z-50 flex items-center gap-2 sm:gap-2.5 h-[54px] sm:h-[56px] transition-all duration-300 ${isHidden ? 'opacity-0 pointer-events-none -translate-y-2' : 'opacity-100 pointer-events-auto'}`}>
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
 <div ref={menuRef} className="flex md:hidden relative flex-col items-center">
 {/* 3-Lines Hamburger Menu Button */}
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
          <svg className="w-8 h-8 sm:w-[34px] sm:h-[34px] text-slate-700 stroke-[3]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <line x1="3.5" y1="8.5" x2="20.5" y2="8.5" />
            <line x1="3.5" y1="15.5" x2="20.5" y2="15.5" />
          </svg>
        )}
 </button>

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
 className="md:hidden absolute top-[62px] sm:top-[64px] left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-3 sm:gap-3.5 px-1.5 py-2.5 sm:px-2 sm:py-3 rounded-full bg-white/50 border border-white/65 shadow-2xl"
 >
 {/* 1. Profile / Login Button (TOP POSITION - Blue & Visible) */}
 <Login
 iconOnly
 onLoginClick={() => {
 onLoginClick && onLoginClick();
 setMobileMenuOpen(false);
 }}
 />

 {/* 2. Saved Wishlist Button */}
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

 </motion.div>
 </>
 )}
 </AnimatePresence>
 </div>
 )}
 </div>
 );
}

export default Right;
