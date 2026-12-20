import { getSocket } from '../../services/socket';
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { LayoutDashboard, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { staysAPI, adminAPI } from '../../services/api';

const ALL_CATEGORIES = [
 {
 id: 'hotels',
 title: 'Hotel',
 matchTypes: ['hotel'],
 },
 {
 id: 'homestay',
 title: 'HomeStay',
 matchTypes: ['homestay', 'home stay', 'home_stay'],
 },
 {
 id: 'flats',
 title: 'Flat',
 matchTypes: ['flat'],
 },
 {
 id: 'pg',
 title: 'PG',
 matchTypes: ['pg'],
 },
 {
 id: 'independent_room',
 title: 'Independent Room',
 matchTypes: ['independent room', 'independent_room', 'independent'],
 },
];

function renderCategoryIcon(id) {
 switch (id) {
 case 'hotels':
 return (
 <svg className="w-5 h-5 text-sky-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
 <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
 <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
 <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
 <path d="M10 6h4" />
 <path d="M10 10h4" />
 <path d="M10 14h4" />
 <path d="M10 18h4" />
 </svg>
 );
 case 'homestay':
 return (
 <svg className="w-5 h-5 text-rose-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
 <path d="M3 10.5 12 3l9 7.5" />
 <path d="M5 9.5V21h14V9.5" />
 <path d="M9 21v-5a3 3 0 0 1 6 0v5" />
 <path d="M12 10h.01" />
 </svg>
 );
 case 'flats':
 return (
 <svg className="w-5 h-5 text-indigo-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
 <rect width="16" height="20" x="4" y="2" rx="2" ry="2" />
 <path d="M9 22v-4h6v4" />
 <path d="M8 6h.01M16 6h.01M12 6h.01" />
 <path d="M12 10h.01M16 10h.01M8 10h.01" />
 <path d="M12 14h.01M16 14h.01M8 14h.01" />
 </svg>
 );
 case 'pg':
 return (
 <svg className="w-5 h-5 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
 <path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
 <polyline points="9 22 9 12 15 12 15 22" />
 </svg>
 );
 case 'independent_room':
 return (
 <svg className="w-5 h-5 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
 <path d="M13 4h3a2 2 0 0 1 2 2v14" />
 <path d="M2 20h20" />
 <path d="M13 20V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v16" />
 <circle cx="9" cy="12" r="1" />
 </svg>
 );
 default:
 return (
 <svg className="w-5 h-5 text-sky-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
 <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
 </svg>
 );
 }
}

export function LeftPropertiesPanel({ onSelectCategory, selectedCategory, onSelectUpload }) {
  const navigate = useNavigate();
  const { isHost, user, isAuthenticated } = useAuth();
  const [verifiedHostEmail, setVerifiedHostEmail] = useState(null);
  const userEmailRef = useRef(user?.email);

  useEffect(() => {
    userEmailRef.current = user?.email;
  }, [user?.email]);

  useEffect(() => {
    const alreadyKnownApprovedHost = Boolean(
      user?.hasProperty && (isHost || user?.status === 'Approved')
    );
    if (!isAuthenticated || !user?.email || alreadyKnownApprovedHost) {
      return undefined;
    }
    let mounted = true;
    adminAPI.getHostByEmail(user.email, { summary: 'true' })
      .then((check) => {
        if (!mounted) return;
        if (check?.hasProperty || check?.host?.status === 'Approved') {
          setVerifiedHostEmail(user.email);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isAuthenticated, user?.email, user?.hasProperty, user?.status, isHost]);

  const hasHostProperty = Boolean(
    isAuthenticated &&
    user?.email &&
    (user?.hasProperty || isHost || verifiedHostEmail === user.email)
  );

  const isHostWithProperty = Boolean(
    isAuthenticated &&
    (user?.role === 'host' || user?.role === 'admin') &&
    (hasHostProperty || user?.hasProperty)
  );
 const [isOpen, setIsOpen] = useState(false);
 const [activeCategories, setActiveCategories] = useState(ALL_CATEGORIES);
 const [typeCounts, setTypeCounts] = useState({});

 // Close smoothly on Escape key press (matching WishlistDrawer)
 useEffect(() => {
 if (!isOpen) return;
 const handleKeyDown = (e) => {
 if (e.key === 'Escape') {
 setIsOpen(false);
 }
 };
 window.addEventListener('keydown', handleKeyDown);
 return () => window.removeEventListener('keydown', handleKeyDown);
 }, [isOpen]);

 useEffect(() => {
    window.dispatchEvent(new CustomEvent('leftpanel:toggle', { detail: { open: isOpen } }));
  }, [isOpen]);

  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    const handleClose = () => setIsOpen(false);
    const handleToggle = () => setIsOpen((prev) => !prev);

    window.addEventListener('leftpanel:open', handleOpen);
    window.addEventListener('leftpanel:close', handleClose);
    window.addEventListener('leftpanel:toggle_request', handleToggle);

    return () => {
      window.removeEventListener('leftpanel:open', handleOpen);
      window.removeEventListener('leftpanel:close', handleClose);
      window.removeEventListener('leftpanel:toggle_request', handleToggle);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    let lastFetchedAt = 0;

    const applyTypes = (staysData) => {
      const staysList = Array.isArray(staysData)
        ? staysData
        : (Array.isArray(staysData?.stays) ? staysData.stays : (Array.isArray(staysData?.data) ? staysData.data : []));

      const counts = {};
      staysList.forEach((s) => {
        const t = (s.type || s.propertyType || '').toLowerCase().trim();
        if (t) {
          counts[t] = (counts[t] || 0) + 1;
        }
      });

      if (mounted) {
        setTypeCounts(counts);
        setActiveCategories(ALL_CATEGORIES);
      }
    };

    const fetchTypes = async ({ force = false } = {}) => {
      const now = Date.now();
      if (!force && lastFetchedAt > 0 && now - lastFetchedAt < 30 * 1000) {
        return;
      }

      if (!force) {
        try {
          const rawCache = sessionStorage.getItem('stayin_stays_cache');
          if (rawCache) {
            const cachedStays = JSON.parse(rawCache);
            if (Array.isArray(cachedStays) && cachedStays.length > 0) {
              applyTypes(cachedStays);
              lastFetchedAt = now;
              return;
            }
          }
          const rawStats = sessionStorage.getItem('stayin_public_stats_cache');
          if (rawStats) {
            const parsedStats = JSON.parse(rawStats);
            if (parsedStats?.typeCounts && typeof parsedStats.typeCounts === 'object') {
              if (mounted) {
                setTypeCounts(parsedStats.typeCounts);
                setActiveCategories(ALL_CATEGORIES);
              }
              lastFetchedAt = now;
              return;
            }
          }
        } catch {
          // ignore cache parse errors
        }
      }

      try {
        // Prefer public-stats (already deduplicated with HeroSection) so panel needs no extra /stays call
        const statsRes = await staysAPI.getPublicStats().catch(() => null);
        if (statsRes?.typeCounts && typeof statsRes.typeCounts === 'object') {
          lastFetchedAt = Date.now();
          if (mounted) {
            setTypeCounts(statsRes.typeCounts);
            setActiveCategories(ALL_CATEGORIES);
          }
          return;
        }

        const stays = await staysAPI.getStays({ summary: 'true' });
        lastFetchedAt = Date.now();
        applyTypes(stays);
      } catch (err) {
        console.error('Error fetching properties panel types:', err);
        if (mounted) setActiveCategories(ALL_CATEGORIES);
      }
    };

    fetchTypes({ force: false });

    const handleForceSync = () => {
      if (mounted) {
        fetchTypes({ force: true });
        const activeEmail = userEmailRef.current;
        if (activeEmail) {
          adminAPI.getHostByEmail(activeEmail, { summary: 'true' })
            .then((check) => {
              if (!mounted) return;
              if (check?.hasProperty || check?.host?.status === 'Approved') {
                setVerifiedHostEmail(activeEmail);
              }
            })
            .catch(() => {});
        }
      }
    };

    const handlePassiveSync = () => {
      if (mounted) {
        fetchTypes({ force: false });
      }
    };

    window.addEventListener('stayhub_rooms_updated', handleForceSync);
    window.addEventListener('stayhub_admin_sync', handleForceSync);
    window.addEventListener('focus', handlePassiveSync);
    const socket = getSocket();
    socket.on('stay:updated', handleForceSync);
    socket.on('stay:approved', handleForceSync);

    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('stayhub_live_channel');
        bc.onmessage = (event) => {
          if (
            event.data?.type === 'HOST_APPROVED' ||
            event.data?.type === 'STAY_UPDATED' ||
            event.data?.type === 'ROOMS_UPDATED'
          ) {
            handleForceSync();
          }
        };
      }
    } catch {
      // ignore BroadcastChannel errors
    }

    return () => {
      mounted = false;
      window.removeEventListener('stayhub_rooms_updated', handleForceSync);
      window.removeEventListener('stayhub_admin_sync', handleForceSync);
      window.removeEventListener('focus', handlePassiveSync);
      socket.off('stay:updated', handleForceSync);
      socket.off('stay:approved', handleForceSync);
      if (bc) bc.close();
    };
  }, []);

   const handleHostAction = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setIsOpen(false);
    if (isHostWithProperty) {
      navigate('/host/dashboard');
    } else if (typeof onSelectUpload === 'function') {
      onSelectUpload();
    } else {
      navigate('/host/upload');
    }
  };

  const handleSelect = (categoryId) => {
 setIsOpen(false);
 if (onSelectCategory) {
 onSelectCategory(categoryId);
 }
 };

 return (
 <>
 {/* ── Collapsed Toggle Handle replaced by Navbar Leftmost Stays Button ── */}

 {/* ── Left Side Properties Panel (Height fits stays list, centered heading) ── */}
  <AnimatePresence>
    {isOpen && (
      <div className="fixed inset-0 z-[9999] overflow-hidden">
        {/* Backdrop */}
        <motion.div
          key="properties-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: 'easeOut' }}
          className="absolute inset-0 bg-[#121418]/60 backdrop-blur-xs cursor-pointer"
          onClick={() => setIsOpen(false)}
        />

        {/* Floating Panel positioned at top-left with height fitting stays list */}
        <div className="fixed top-2.5 sm:top-5 left-2.5 sm:left-6 pointer-events-none z-10 max-w-[calc(100vw-20px)]">
          <motion.div
            key="properties-drawer-panel"
            initial={{ opacity: 0, x: -28, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -28, scale: 0.98 }}
            transition={{
              duration: 0.28,
              ease: [0.16, 1, 0.3, 1],
            }}
            className="pointer-events-auto w-80 sm:w-88 max-w-[calc(100vw-24px)] flex flex-col bg-white border border-slate-200/90 shadow-[0_20px_50px_rgba(0,0,0,0.22)] max-h-[calc(100dvh-24px)] sm:max-h-[calc(100dvh-40px)] will-change-transform select-none rounded-[28px] sm:rounded-[32px] overflow-hidden"
          >
            {/* Header: Centered Properties title */}
            <div className="flex items-center justify-center px-4 py-3.5 sm:py-4 border-b border-slate-100 shrink-0">
              <h2 className="text-[24px] font-bold text-[#1f1b16] tracking-tight leading-none">
                Properties
              </h2>
            </div>

            {/* List of Category Cards (Height fits the stays in the list) */}
            <div className="overflow-y-auto p-3.5 space-y-2.5">
 {activeCategories.map((cat) => {
 const isSelected = selectedCategory === cat.id;
 const catCount = cat.matchTypes.reduce(
 (sum, t) => sum + (typeCounts[t] || 0),
 0
 );

 return (
 <div
 key={cat.id}
 className={`rounded-xl border transition-colors duration-150 overflow-hidden ${
 isSelected
 ? 'border-slate-400 bg-[#f7f4ee]/60 shadow-xs'
 : 'border-slate-200 bg-white hover:border-slate-300'
 }`}
 >
 {/* Top: Thumbnail / Icon + Info (Clicking selects & navigates) */}
 <div
 className="flex gap-3 p-3 cursor-pointer"
 onClick={() => handleSelect(cat.id)}
 >
 {/* Thumbnail / Icon container */}
 <div className="w-[52px] h-[52px] rounded-lg overflow-hidden shrink-0 bg-slate-100 border border-slate-200/60 flex items-center justify-center">
 {renderCategoryIcon(cat.id)}
 </div>

 {/* Info */}
 <div className="flex-1 min-w-0">
 <div className="flex items-start justify-between gap-2">
 <span className="text-[13px] font-semibold text-[#1f1b16] leading-snug truncate">
 {cat.title}
 </span>
 </div>

 <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                      <span className="text-[12px] text-slate-400 truncate">
                        {catCount} {catCount === 1 ? 'stay' : 'stays'}
                      </span>
                    </div>
 </div>
 </div>

 {/* Action Row: Sleek Slate-900 Action Button */}
 <div
 className="flex items-center justify-between px-3 pb-2.5 pt-2 border-t border-slate-100"
 onClick={(e) => e.stopPropagation()}
 >
 <span className="text-[11px] text-slate-400">
 {catCount > 0 ? `${catCount} verified ${catCount === 1 ? 'stay' : 'stays'}` : 'Listing updates soon'}
 </span>
 <button
                    type="button"
                    onClick={() => handleSelect(cat.id)}
                    className="text-xs font-medium px-4 py-1.5 min-h-[30px] rounded-full bg-[#2b2c37] hover:bg-[#343542] text-white border border-[#3b3d4d] active:scale-95 transition-all cursor-pointer inline-flex items-center gap-1.5 shadow-xs"
                  >
 <span>Browse</span>
 <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
 <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
 </svg>
 </button>
 </div>
 </div>
 );
 })}
 </div>

 {/* Bottom Host CTA Footer */}
 <div className="px-3.5 py-3 border-t border-slate-100 bg-white shrink-0">
 <button
 type="button"
 onClick={handleHostAction}
 className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#1f1b16] hover:bg-black text-white text-[13px] font-semibold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98] cursor-pointer"
 >
 {isHostWithProperty ? (
 <>
 <LayoutDashboard className="w-4 h-4 text-emerald-400 shrink-0" />
 <span>Host Dashboard</span>
 </>
 ) : (
 <>
 <Upload className="w-4 h-4 text-emerald-400 shrink-0" />
 <span>Upload Your Property</span>
 </>
 )}
 </button>
 </div>
</motion.div>
 </div>
 </div>
 )}
 </AnimatePresence>
 </>
 );
}

export default LeftPropertiesPanel;
