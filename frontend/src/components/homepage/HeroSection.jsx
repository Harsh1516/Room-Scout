import { useState, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Home, Images, User } from 'lucide-react';
import { staysAPI, startServerWakeMonitor, markServerAwake } from '../../services/api';
import { triggerGlobalLoader } from '../common/DotGridWaveLoader';

const MOBILE_WALLPAPER_STORAGE_KEY = 'stayin_mobile_hero_wp';
const MOBILE_HERO_WALLPAPERS = [
  {
    id: 'monastery',
    src: '/mobile_hero_monastery.jpg',
    alt: 'Alpine mountain monastery valley wallpaper',
    objectPos: 'object-[center_35%]',
  },
  {
    id: 'coffee',
    src: '/mobile_hero_coffee.jpg',
    alt: 'Mountain sunrise coffee overlook wallpaper',
    objectPos: 'object-center',
  },
  {
    id: 'cottage',
    src: '/mobile_hero_cottage.jpg',
    alt: 'Himalayan stone cottage & golden peak wallpaper',
    objectPos: 'object-[center_45%]',
  },
  {
    id: 'chai',
    src: '/mobile_hero_chai.jpg',
    alt: 'Snowy peaks tea overlook wallpaper',
    objectPos: 'object-[center_40%]',
  },
];

export function HeroSection() {
  const navigate = useNavigate();
  const [mobileWallpaperIdx, setMobileWallpaperIdx] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(MOBILE_WALLPAPER_STORAGE_KEY));
      if (Number.isInteger(saved) && saved >= 0 && saved < MOBILE_HERO_WALLPAPERS.length) {
        return saved;
      }
    } catch { /* ignore storage error */ }
    return 0;
  });

  const activeMobileWallpaper = MOBILE_HERO_WALLPAPERS[mobileWallpaperIdx] || MOBILE_HERO_WALLPAPERS[0];

  const handleCycleMobileWallpaper = () => {
    setMobileWallpaperIdx((prev) => {
      const next = (prev + 1) % MOBILE_HERO_WALLPAPERS.length;
      try {
        localStorage.setItem(MOBILE_WALLPAPER_STORAGE_KEY, String(next));
      } catch { /* ignore storage error */ }
      return next;
    });
  };

  const lastFetchAtRef = useRef(0);
  const loadStatsRef = useRef(null);
  const isFetchingStatsRef = useRef(false);
  const pillRef = useRef(null);
  const residentRef = useRef(null);
  const stayRef = useRef(null);
  const [arcBounds, setArcBounds] = useState({ width: 360, leftX: 56, rightX: 304 });

  const [stats, setStats] = useState(() => {
    let cachedStaysCount = null;
    let cachedBookedCount = null;
    try {
      const rawStats = sessionStorage.getItem('stayin_public_stats_cache');
      if (rawStats) {
        const parsedStats = JSON.parse(rawStats);
        if (parsedStats && typeof parsedStats.totalStays === 'number') {
          cachedStaysCount = parsedStats.totalStays;
          cachedBookedCount = Number(parsedStats.onlineUsersBooked ?? 0);
        }
      }
      if (cachedStaysCount === null) {
        const cached =
          sessionStorage.getItem('stayin_stays_cache') ||
          sessionStorage.getItem('stayhub_stays_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) {
            cachedStaysCount = parsed.length;
          }
        }
      }
    } catch { /* ignore cache parse error */ }

    return {
      staysCount: cachedStaysCount,
      onlineUsersBooked: cachedBookedCount,
      loading: cachedStaysCount === null,
    };
  });
  useEffect(() => {
    let mounted = true;

    const loadStats = async (isBackground = false, force = false) => {
      const now = Date.now();
      if (!force && lastFetchAtRef.current > 0 && now - lastFetchAtRef.current < 30 * 1000) {
        return;
      }
      if (isFetchingStatsRef.current) {
        return;
      }

      isFetchingStatsRef.current = true;
      try {
        try {
          const res = await staysAPI.getPublicStats();
          if (res && res.success && mounted) {
            const totalStays = Number(res.totalStays ?? 0);
            const onlineUsersBooked = Number(res.onlineUsersBooked ?? 0);
            const typeCounts = res.typeCounts && typeof res.typeCounts === 'object' ? res.typeCounts : null;
            lastFetchAtRef.current = Date.now();
            setStats((prev) => {
              const wasMissing =
                typeof prev.staysCount !== 'number' || typeof prev.onlineUsersBooked !== 'number';
              if (wasMissing) {
                setTimeout(() => window.dispatchEvent(new CustomEvent('stayhub_rooms_updated')), 0);
              }
              return {
                staysCount: totalStays,
                onlineUsersBooked,
                loading: false,
              };
            });
            try {
              sessionStorage.setItem(
                'stayin_public_stats_cache',
                JSON.stringify({ totalStays, onlineUsersBooked, typeCounts })
              );
            } catch { /* ignore */ }
            return;
          }
        } catch (err) {
          console.warn('Could not load public stats, falling back to stays list:', err);
        }

        // Graceful fallback: fetch stays directly from stays API if public stats route is ever unavailable
        try {
          const staysData = await staysAPI.getStays({ summary: 'true' });
          const list = Array.isArray(staysData)
            ? staysData
            : Array.isArray(staysData?.stays)
            ? staysData.stays
            : [];
          if (mounted) {
            lastFetchAtRef.current = Date.now();
            setStats((prev) => {
              const wasMissing =
                typeof prev.staysCount !== 'number' || typeof prev.onlineUsersBooked !== 'number';
              if (wasMissing) {
                setTimeout(() => window.dispatchEvent(new CustomEvent('stayhub_rooms_updated')), 0);
              }
              return {
                staysCount: list.length,
                onlineUsersBooked: prev.onlineUsersBooked ?? 0,
                loading: false,
              };
            });
          }
        } catch (fallbackErr) {
          console.warn('Fallback stays load error:', fallbackErr);
          if (!isBackground && mounted) {
            setStats((prev) => ({ ...prev, loading: false }));
          }
        }
      } finally {
        isFetchingStatsRef.current = false;
      }
    };

    loadStatsRef.current = loadStats;
    loadStats(false, true);

    const handleForceSync = () => loadStats(true, true);
    const handlePassiveSync = () => loadStats(true, false);

    window.addEventListener('stayhub_rooms_updated', handleForceSync);
    window.addEventListener('stayhub_slots_updated', handleForceSync);
    window.addEventListener('stayhub_admin_sync', handleForceSync);
    window.addEventListener('stayhub_my_bookings_updated', handleForceSync);
    window.addEventListener('stayin:server_awake', handleForceSync);
    window.addEventListener('focus', handlePassiveSync);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') handlePassiveSync();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('stayhub_live_channel');
        bc.onmessage = () => handleForceSync();
      }
    } catch { /* ignore broadcast channel error */ }

    return () => {
      mounted = false;
      loadStatsRef.current = null;
      window.removeEventListener('stayhub_rooms_updated', handleForceSync);
      window.removeEventListener('stayhub_slots_updated', handleForceSync);
      window.removeEventListener('stayhub_admin_sync', handleForceSync);
      window.removeEventListener('stayhub_my_bookings_updated', handleForceSync);
      window.removeEventListener('stayin:server_awake', handleForceSync);
      window.removeEventListener('focus', handlePassiveSync);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (bc) bc.close();
    };
  }, []);

  const hasValidCounts =
    typeof stats.onlineUsersBooked === 'number' &&
    Number.isFinite(stats.onlineUsersBooked) &&
    stats.onlineUsersBooked >= 0 &&
    typeof stats.staysCount === 'number' &&
    Number.isFinite(stats.staysCount) &&
    stats.staysCount >= 0;

  useEffect(() => {
    if (hasValidCounts) {
      markServerAwake();
      return undefined;
    }

    const startGraceTimer = setTimeout(() => {
      startServerWakeMonitor();
    }, 1500);

    const handleWakeRetry = () => {
      loadStatsRef.current?.(true, true);
    };

    window.addEventListener('stayin:wake_retry', handleWakeRetry);
    return () => {
      clearTimeout(startGraceTimer);
      window.removeEventListener('stayin:wake_retry', handleWakeRetry);
    };
  }, [hasValidCounts]);

  const shouldReduceMotion = useReducedMotion();
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(max-width: 768px)');
    const update = (e) => setIsMobile(e.matches);
    if (mql.addEventListener) {
      mql.addEventListener('change', update);
      return () => mql.removeEventListener('change', update);
    } else {
      mql.addListener(update);
      return () => mql.removeListener(update);
    }
  }, []);

  const offset = shouldReduceMotion ? 0 : (isMobile ? 12 : 20);

  useEffect(() => {
    const measure = () => {
      const pill = pillRef.current;
      const res = residentRef.current;
      const stay = stayRef.current;
      if (!pill || !res || !stay || pill.offsetWidth === 0) return;
      const width = pill.offsetWidth;
      const leftX = Math.round(res.offsetLeft + res.offsetWidth / 2);
      const rightX = Math.round(stay.offsetLeft + stay.offsetWidth / 2);
      setArcBounds((prev) =>
        prev.width === width && prev.leftX === leftX && prev.rightX === rightX
          ? prev
          : { width, leftX, rightX }
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(measure);
    if (pillRef.current) ro.observe(pillRef.current);
    return () => ro.disconnect();
  }, [stats.onlineUsersBooked, stats.staysCount]);
  const duration = shouldReduceMotion ? 0 : (isMobile ? 0.35 : 0.55);
  const ease = isMobile ? [0.25, 0.1, 0.25, 1] : [0.16, 1, 0.3, 1];

  const exploreButton = (
    <button
      type="button"
      onClick={() => {
        triggerGlobalLoader();
        navigate('/search');
      }}
      className="relative overflow-hidden w-auto inline-flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 px-4 sm:py-3 sm:px-5 lg:py-3.5 lg:px-7 min-h-[40px] sm:min-h-[44px] lg:min-h-[48px] rounded-full bg-black hover:bg-neutral-900 active:bg-neutral-950 text-white font-bold text-[11px] sm:text-xs lg:text-sm tracking-wider uppercase border border-white/25 shadow-[0_6px_18px_-3px_rgba(0,0,0,0.45)] backdrop-blur-xs active:scale-95 transition-all duration-150 cursor-pointer select-none group lg:mx-0 whitespace-nowrap"
    >
      <span className="button-flash-sweep button-flash-sweep-light pointer-events-none" />
      <span className="relative z-10 tracking-[0.14em]">
        Explore
      </span>
      <svg
        className="relative z-10 w-4 h-4 text-white transition-transform group-hover:translate-x-1"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2.2}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3" />
      </svg>
    </button>
  );

  return (
    <div className="relative w-full min-h-0 lg:min-h-[calc(100vh-4rem)] flex flex-col justify-center pt-36 sm:pt-40 lg:pt-44 pb-16 sm:pb-20 lg:pb-16 px-4 sm:px-8 lg:px-14 2xl:px-24">
      {/* ── Upper Section Wallpaper Background (Extended height so rounded corners gap is 100% filled) ── */}
      <div 
        aria-hidden="true" 
        className="absolute inset-x-0 top-0 -bottom-16 sm:-bottom-24 pointer-events-none z-0 overflow-hidden"
      >
        {/* Responsive Wallpaper: Desktop uses landscape mountain hero; Mobile switches among 4 scenic portraits */}
        <picture className="block w-full h-full">
          <source media="(min-width: 768px)" srcSet="/mountain_hero.jpg" />
          <img
            src={activeMobileWallpaper.src}
            alt={activeMobileWallpaper.alt}
            fetchPriority="high"
            decoding="async"
            className={`w-full h-full object-cover ${activeMobileWallpaper.objectPos} md:object-[center_35%] select-none`}
          />
        </picture>
        <div className="md:hidden absolute inset-0 bg-gradient-to-b from-slate-950/20 via-slate-950/15 to-slate-950/30" />
      </div>

      {/* ── Mobile Wallpaper Switcher Button (centered cleanly below Search pill) ── */}
      <button
        type="button"
        onClick={handleCycleMobileWallpaper}
        aria-label={`Change mobile background wallpaper (${mobileWallpaperIdx + 1} of ${MOBILE_HERO_WALLPAPERS.length})`}
        title="Change mobile wallpaper"
        className="md:hidden absolute top-[74px] sm:top-[84px] left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-full bg-white/75 hover:bg-white/95 active:scale-95 backdrop-blur-md border border-white/85 text-slate-900 text-xs font-semibold shadow-[0_6px_18px_rgba(0,0,0,0.16)] cursor-pointer select-none transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
      >
        <Images className="w-3.5 h-3.5 text-slate-800 shrink-0" aria-hidden="true" />
        <span>Wallpaper</span>
        <span className="px-1.5 py-0.5 rounded-full bg-slate-900/10 text-[10.5px] font-bold tabular-nums leading-none">
          {mobileWallpaperIdx + 1}/{MOBILE_HERO_WALLPAPERS.length}
        </span>
      </button>

      <div className="w-full max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8 lg:gap-10 xl:gap-16 items-center flex-1 my-0 lg:my-auto relative z-10">

        {/* ── Left Column: Staggered Headline, Subtitle, CTA Actions ── */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-3 sm:space-y-6 text-left flex flex-col items-start w-full">
          {/* 1. Main Architectural Headline (Alpine White) */}
          <motion.div
            initial={{ opacity: shouldReduceMotion ? 1 : 0, y: offset }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration, delay: shouldReduceMotion ? 0 : 0.05, ease }}
            className="relative will-change-transform w-full text-left"
          >
            <h1 className="text-[48px] xs:text-[52px] sm:text-6xl md:text-7xl lg:text-[4.75rem] xl:text-[5.5rem] font-extrabold tracking-[-0.035em] leading-[1.04] select-none text-left w-full mb-1">
              <span className="block text-white text-left drop-shadow-[0_4px_18px_rgba(0,0,0,0.55)]">
                <span className="inline-block underline decoration-1 sm:decoration-[1.5px] underline-offset-[6px] sm:underline-offset-[10px] decoration-white/80">
                  Find Your
                </span>
              </span>
              <span className="block text-white/75 font-extrabold tracking-tight text-left drop-shadow-[0_4px_18px_rgba(0,0,0,0.55)]">
                Perfect Living
              </span>
              <span className="flex lg:block items-center justify-between gap-2 w-full">
                <span className="text-white/75 font-extrabold tracking-tight text-left drop-shadow-[0_4px_18px_rgba(0,0,0,0.55)]">
                  Space
                </span>
                <span className="lg:hidden shrink-0">{exploreButton}</span>
              </span>
            </h1>
          </motion.div>

          {/* Desktop CTA Action Button (Shown on desktop lg+) */}
          <motion.div
            initial={{ opacity: shouldReduceMotion ? 1 : 0, y: offset }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration, delay: shouldReduceMotion ? 0 : 0.25, ease }}
            className="hidden lg:flex flex-col items-start gap-4 pt-1 sm:pt-2 will-change-transform w-full"
          >
            {exploreButton}
          </motion.div>
        </div>

        {/* ── Right Column: Staggered Metric Cards (Mobile: 3-column TrustStatsBar from design) ── */}
        <div className="lg:col-span-5 xl:col-span-4 w-full pt-9 pb-10 sm:pb-12 lg:pt-0 lg:pb-0">
          <div ref={pillRef} className="relative max-md:grid max-md:grid-cols-[1fr_auto_1fr] max-md:gap-6 max-md:bg-white/75 max-md:backdrop-blur-2xl max-md:px-1.5 max-md:py-2.5 sm:max-md:p-3.5 max-md:rounded-3xl max-md:border max-md:border-white/90 max-md:shadow-[0_12px_32px_rgba(0,0,0,0.08)] md:grid md:grid-cols-2 lg:flex lg:flex-col gap-2.5 sm:gap-3.5 w-full max-w-md lg:max-w-[320px] xl:max-w-[340px] mx-auto lg:ml-auto lg:mr-0">
            {/* Clockwise Rectangular Path Arrows outside the pill: Top (Residents -> Stays) & Bottom (Stays -> Residents) */}
            {!shouldReduceMotion && (() => {
              const { width, leftX, rightX } = arcBounds;
              const horizCount = 14;
              const hStart = leftX + 16;
              const hEnd = rightX - 16;
              const topHoriz = Array.from({ length: horizCount }, (_, i) => [
                Math.round(hStart + ((hEnd - hStart) * i) / (horizCount - 1)),
                4,
              ]);
              const bottomHoriz = Array.from({ length: horizCount }, (_, i) => [
                Math.round(hEnd - ((hEnd - hStart) * i) / (horizCount - 1)),
                36,
              ]);
              const withArcProgress = (dots) => {
                let total = 0;
                const dists = [0];
                for (let i = 1; i < dots.length; i++) {
                  const dx = dots[i][0] - dots[i - 1][0];
                  const dy = dots[i][1] - dots[i - 1][1];
                  total += Math.hypot(dx, dy);
                  dists.push(total);
                }
                return dots.map(([cx, cy], i) => ({
                  cx,
                  cy,
                  progress: total > 0 ? Math.min(0.985, dists[i] / total) : 0,
                }));
              };
              const topDots = withArcProgress([
                [leftX, 33], [leftX, 19], [leftX + 3, 6],
                ...topHoriz,
                [rightX - 3, 6], [rightX, 19], [rightX, 33],
              ]);
              const bottomDots = withArcProgress([
                [rightX, 7], [rightX, 21], [rightX - 3, 34],
                ...bottomHoriz,
                [leftX + 3, 34], [leftX, 21], [leftX, 7],
              ]);
              const travelDur = 2.3;
              const gapDur = 0.5;
              const totalDur = (travelDur + gapDur) * 2; // 5.6s full loop with 0.5s pause at each pill
              const topEnd = (travelDur / totalDur).toFixed(4); // 0.4107
              const botStart = ((travelDur + gapDur) / totalDur).toFixed(4); // 0.5000
              const botEnd = ((travelDur * 2 + gapDur) / totalDur).toFixed(4); // 0.9107
              const arrowPath = 'M -11,-9 C -4,-9 8,-3.6 11,0 C 8,3.6 -4,9 -11,9 C -7.6,4 -7.6,-4 -11,-9 Z';
              return (
                <>
                  {/* Top Path (exits top of Happy Residents -> enters top of Verified Stays) */}
                  <svg
                    aria-hidden="true"
                    viewBox={`0 0 ${width} 40`}
                    preserveAspectRatio="none"
                    className="md:hidden pointer-events-none absolute inset-x-0 bottom-full w-full h-10 z-20 overflow-visible"
                  >
                    <defs>
                      <path
                        id="heroTopArc"
                        d={`M ${leftX},34 L ${leftX},12 Q ${leftX},4 ${leftX + 8},4 L ${rightX - 8},4 Q ${rightX},4 ${rightX},12 L ${rightX},34`}
                      />
                    </defs>
                    {topDots.map(({ cx, cy, progress }, idx) => (
                      <circle key={`td-${idx}`} cx={cx} cy={cy} r="2.7" fill="#0f172a" opacity="0">
                        <animate
                          attributeName="opacity"
                          values="1;1;0;0"
                          keyTimes="0;0.02;0.11;1"
                          dur={`${totalDur}s`}
                          begin={`${(progress * travelDur + 0.02).toFixed(2)}s`}
                          repeatCount="indefinite"
                        />
                      </circle>
                    ))}
                    <g opacity="0">
                      <path
                        d={arrowPath}
                        fill="#000000"
                      />
                      <animate
                        attributeName="opacity"
                        values="1;1;0;0"
                        keyTimes={`0;${(travelDur / totalDur - 0.008).toFixed(4)};${topEnd};1`}
                        dur={`${totalDur}s`}
                        repeatCount="indefinite"
                      />
                      <animateMotion
                        dur={`${totalDur}s`}
                        calcMode="linear"
                        keyPoints="0;1;1"
                        keyTimes={`0;${topEnd};1`}
                        repeatCount="indefinite"
                        rotate="auto"
                      >
                        <mpath href="#heroTopArc" />
                      </animateMotion>
                    </g>
                  </svg>

                  {/* Bottom Path (exits bottom of Verified Stays -> enters bottom of Happy Residents) */}
                  <svg
                    aria-hidden="true"
                    viewBox={`0 0 ${width} 40`}
                    preserveAspectRatio="none"
                    className="md:hidden pointer-events-none absolute inset-x-0 top-full w-full h-10 z-20 overflow-visible"
                  >
                    <defs>
                      <path
                        id="heroBottomArc"
                        d={`M ${rightX},6 L ${rightX},28 Q ${rightX},36 ${rightX - 8},36 L ${leftX + 8},36 Q ${leftX},36 ${leftX},28 L ${leftX},6`}
                      />
                    </defs>
                    {bottomDots.map(({ cx, cy, progress }, idx) => (
                      <circle key={`bd-${idx}`} cx={cx} cy={cy} r="2.7" fill="#0f172a" opacity="0">
                        <animate
                          attributeName="opacity"
                          values="1;1;0;0"
                          keyTimes="0;0.02;0.11;1"
                          dur={`${totalDur}s`}
                          begin={`${(travelDur + gapDur + progress * travelDur + 0.02).toFixed(2)}s`}
                          repeatCount="indefinite"
                        />
                      </circle>
                    ))}
                    <g opacity="0">
                      <path
                        d={arrowPath}
                        fill="#000000"
                      />
                      <animate
                        attributeName="opacity"
                        values="0;0;1;1;0;0"
                        keyTimes={`0;${(Number(botStart) - 0.005).toFixed(4)};${botStart};${(Number(botEnd) - 0.008).toFixed(4)};${botEnd};1`}
                        dur={`${totalDur}s`}
                        repeatCount="indefinite"
                      />
                      <animateMotion
                        dur={`${totalDur}s`}
                        calcMode="linear"
                        keyPoints="0;0;1;1"
                        keyTimes={`0;${botStart};${botEnd};1`}
                        repeatCount="indefinite"
                        rotate="auto"
                      >
                        <mpath href="#heroBottomArc" />
                      </animateMotion>
                    </g>
                  </svg>
                </>
              );
            })()}
            {/* Metric Item 1: Online Users Booked / Happy Residents */}
            <motion.div
              ref={residentRef}
              initial={{ opacity: shouldReduceMotion ? 1 : 0, y: offset }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration, delay: shouldReduceMotion ? 0 : (isMobile ? 0.15 : 0.28), ease }}
              className="text-center px-1 max-md:flex max-md:flex-col max-md:items-center max-md:justify-center p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl md:bg-white/75 md:backdrop-blur-xl md:border md:border-white/90 md:shadow-[0_8px_24px_rgba(0,0,0,0.06)] transition-all duration-150 will-change-transform"
            >
              <div className="inline-flex items-center justify-center gap-1.5 sm:gap-2 max-md:text-lg max-md:font-extrabold max-md:text-slate-950 max-md:tracking-tight text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-950 tracking-tight">
                {stats.onlineUsersBooked !== null && stats.onlineUsersBooked !== undefined ? (
                  <span>
                    {stats.onlineUsersBooked > 999 ? `${(stats.onlineUsersBooked / 1000).toFixed(1)}k+` : stats.onlineUsersBooked.toLocaleString()}
                  </span>
                ) : (
                  <span className="opacity-40 animate-pulse text-slate-400">—</span>
                )}
                <User className="w-5 h-5 sm:w-7 sm:h-7 lg:w-8 lg:h-8 text-slate-800 shrink-0 stroke-[2.3]" aria-hidden="true" />
              </div>
              <div className="text-xs sm:text-sm text-slate-600 font-semibold mt-0.5">
                Happy Residents
              </div>
            </motion.div>

            {/* Metric Item 2: Commissions (Centered - Clean Card with Vibration) */}
            <motion.div
              initial={{ opacity: shouldReduceMotion ? 1 : 0, y: offset }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration, delay: shouldReduceMotion ? 0 : (isMobile ? 0.22 : 0.38), ease }}
              className="text-center px-1 max-md:flex max-md:flex-col max-md:items-center max-md:justify-center p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl bg-white/95 shadow-xs backdrop-blur-xl transition-all duration-150 will-change-transform animate-commission-vibrate"
            >
              <div className="max-md:text-lg max-md:font-extrabold text-emerald-600 max-md:tracking-tight text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight">
                0%
              </div>
              <div className="text-xs sm:text-sm text-slate-700 font-semibold mt-0.5">
                Commission
              </div>
            </motion.div>

            {/* Metric Item 3: Verified Stays */}
            <motion.div
              ref={stayRef}
              initial={{ opacity: shouldReduceMotion ? 1 : 0, y: offset }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration, delay: shouldReduceMotion ? 0 : (isMobile ? 0.28 : 0.46), ease }}
              className="text-center px-1 max-md:flex max-md:flex-col max-md:items-center max-md:justify-center p-3.5 sm:p-5 rounded-2xl sm:rounded-3xl md:bg-white/75 md:backdrop-blur-xl md:border md:border-white/90 md:shadow-[0_8px_24px_rgba(0,0,0,0.06)] transition-all duration-150 will-change-transform md:col-span-2 lg:col-span-1"
            >
              <div className="inline-flex items-center justify-center gap-1.5 sm:gap-2 max-md:text-lg max-md:font-extrabold max-md:text-slate-950 max-md:tracking-tight text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-950 tracking-tight">
                {stats.staysCount !== null && stats.staysCount !== undefined ? (
                  <span>
                    {stats.staysCount > 999 ? `${(stats.staysCount / 1000).toFixed(1)}k+` : stats.staysCount.toLocaleString()}
                  </span>
                ) : (
                  <span className="opacity-40 animate-pulse text-slate-400">—</span>
                )}
                <Home className="w-5 h-5 sm:w-7 sm:h-7 lg:w-8 lg:h-8 text-slate-800 shrink-0 stroke-[2.2]" aria-hidden="true" />
              </div>
              <div className="text-xs sm:text-sm text-slate-600 font-semibold mt-0.5">
                Verified Stays
              </div>
            </motion.div>
          </div>
        </div>

      </div>
    </div>
  );
}
