import { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
 Phone, Eye, LogOut, Calendar, BedDouble, CheckCircle2,
 Sparkles, ShieldCheck, Globe, Store, Receipt,
 ArrowLeft, Search, X, Users, Key,
 ChevronLeft, ChevronRight, RotateCcw, SlidersHorizontal,
 ChevronDown, Check,
} from 'lucide-react';
import { bookingsAPI, staysAPI } from '../../../services/api';
import { VisitedGuestCard } from '../visited/VisitedGuestCard';
import { SlotScheduleModal } from '../visited/SlotScheduleModal';
import { CheckInVerificationModal } from '../CheckInVerificationModal';
import { AadharPhotoLightbox } from '../../common/AadharPhotoModal';
import { useAadharPhotoViewer } from '../../../utils/aadharPhotoUtils';
import { formatUtrNumber } from '../../../utils/bookingDetailsHelpers';

import { ResidentIdPassModal } from '../schedule/ResidentIdPassModal';

import { isOnlineGuest, isPaidGuest, matchesGuestSearchQuery } from '../../../utils/guestFilters';
export { isOnlineGuest, isPaidGuest };
import { usePaidUsersActions } from './usePaidUsersActions';
import { ResetRevenueModal } from './ResetRevenueModal';
import { MonthlyRevenueModal } from './MonthlyRevenueModal';

// Extract sortable epoch timestamp so paid records always sort newest-to-oldest
const getRecordTimestamp = (g) => {
  if (!g) return 0;
  const rawDate =
    g.lastPaymentVerifiedAt ||
    g.upiPayment?.verifiedAt ||
    g.paidAt ||
    g.createdAt ||
    g.bookedAt ||
    g.updatedAt ||
    g.checkInISO ||
    g.checkIn;
  if (rawDate) {
    const ms = new Date(rawDate).getTime();
    if (!Number.isNaN(ms)) return ms;
  }
  const idStr = String(g._id || '');
  if (/^[0-9a-fA-F]{24}$/.test(idStr)) {
    return parseInt(idStr.slice(0, 8), 16) * 1000;
  }
  return 0;
};

const tabVariants = {
 enter: (dir) => ({ opacity: 0, x: dir > 0 ? 30 : -30 }),
 center: { opacity: 1, x: 0, transition: { duration: 0.28, ease: [0.25, 0.46, 0.45, 0.94] } },
 exit: (dir) => ({ opacity: 0, x: dir > 0 ? -30 : 30, transition: { duration: 0.2, ease: [0.55, 0, 1, 0.45] } }),
};

export function PaidUsersList({
 guests = [],
 allGuests = [],
 setGuests = () => {},
 hostProperty,
 setHostProperty = () => {},
 showToast = () => {},
 refreshGuests = () => {},
 broadcastStayUpdate = () => {},
 onBack = () => {},
 onSelectUserRequest = () => {},
 showBackButton = false,
}) {
 const [searchQuery, setSearchQuery] = useState('');
 const [filterStatus, setFilterStatus] = useState('ALL');
 const [isFilterOpen, setIsFilterOpen] = useState(false);
 const [showMonthlyModal, setShowMonthlyModal] = useState(false);
 const filterMenuRef = useRef(null);
 const [sectionFilter, setSectionFilter] = useState('ONLINE');
 const [direction, setDirection] = useState(1);
 const [currentPage, setCurrentPage] = useState(0);

 const switchTab = (tab) => {
 if (tab === sectionFilter) return;
 setDirection(tab === 'OFFLINE' ? 1 : -1);
 setSectionFilter(tab);
 if (tab === 'OFFLINE' && filterStatus === 'CONFIRMED') {
 setFilterStatus('ALL');
 }
 setCurrentPage(0);
 };

 useEffect(() => {
 if (!isFilterOpen) return;
 const handleOutside = (e) => {
 if (filterMenuRef.current && !filterMenuRef.current.contains(e.target)) {
 setIsFilterOpen(false);
 }
 };
 const handleEscape = (e) => {
 if (e.key === 'Escape') setIsFilterOpen(false);
 };
 document.addEventListener('mousedown', handleOutside);
 document.addEventListener('keydown', handleEscape);
 return () => {
 document.removeEventListener('mousedown', handleOutside);
 document.removeEventListener('keydown', handleEscape);
 };
 }, [isFilterOpen]);

 const formatDisplayDate = (rawDate) => {
 if (!rawDate) return '';
 try {
 const d = new Date(rawDate);
 if (isNaN(d.getTime())) return String(rawDate);
 return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
 } catch {
 return String(rawDate);
 }
 };

 const todayFormatted = useMemo(() => {
 return new Date().toLocaleDateString('en-US', {
 weekday: 'short',
 month: 'short',
 day: 'numeric',
 year: 'numeric',
 });
 }, []);

  // Checked-out & completed bookings represent legitimate stays whose payments are added to the host's profit.
  // They are preserved permanently (even after checkout) and sorted newest-to-oldest.
  const activePaidGuests = useMemo(() => {
    const src = Array.isArray(allGuests) && allGuests.length > 0 ? allGuests : guests;
    return (Array.isArray(src) ? src : [])
      .filter(isPaidGuest)
      .sort((a, b) => getRecordTimestamp(b) - getRecordTimestamp(a));
  }, [allGuests, guests]);

 const onlineGuests = useMemo(() => activePaidGuests.filter(isOnlineGuest), [activePaidGuests]);
 const offlineGuests = useMemo(() => activePaidGuests.filter((g) => !isOnlineGuest(g)), [activePaidGuests]);

 // Raw All-Time Revenue (accumulated from both current and checked-out stays)
 const rawOnlineRevenue = useMemo(
 () => onlineGuests.reduce((a, g) => a + (Number(g.totalAmount || g.paidAmount) || 0), 0),
 [onlineGuests]
 );
 const rawOfflineRevenue = useMemo(
 () => offlineGuests.reduce((a, g) => a + (Number(g.totalAmount || g.paidAmount) || 0), 0),
 [offlineGuests]
 );
 const rawTotalRevenue = useMemo(() => rawOnlineRevenue + rawOfflineRevenue, [rawOnlineRevenue, rawOfflineRevenue]);

 const monthlyRevenueSummary = useMemo(() => {
   const now = new Date();
   const currStart = new Date(now.getFullYear(), now.getMonth(), 1);
   const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
   const makeBucket = (d) => ({
     key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
     label: d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
     total: 0,
     online: 0,
     offline: 0,
     count: 0,
   });
   const curr = makeBucket(currStart);
   const prev = makeBucket(prevStart);

   activePaidGuests.forEach((g) => {
     const ts = getRecordTimestamp(g);
     if (!ts) return;
     const d = new Date(ts);
     const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
     const target = key === curr.key ? curr : key === prev.key ? prev : null;
     if (!target) return;
     const amt = Number(g.totalAmount || g.paidAmount) || 0;
     target.total += amt;
     target.count += 1;
     if (isOnlineGuest(g)) target.online += amt;
     else target.offline += amt;
   });

   return { prevMonth: prev, currentMonth: curr };
 }, [activePaidGuests]);

 // Adjusted Revenue accounting for host manual reset baseline
 // Instant Check-In Action (auto-settles remaining due balance as completed payment)
  const {
    actionLoadingId,
    confirmCheckoutId,
    setConfirmCheckoutId,
    showResetModal,
    setShowResetModal,
    isResettingRevenue,
    localRevenueReset,
    revenueReset,
    aadharPreviewUrl,
    aadharErrorMsg,
    aadharLoadingId,
    openAadharPhoto,
    closeAadharLightbox,
    selectedOccupantForModal,
    slotModalGuest,
    setSlotModalGuest,
    settleBalanceGuest,
    setSettleBalanceGuest,
    isModalEditing,
    setIsModalEditing,
    modalName,
    setModalName,
    modalPhone,
    setModalPhone,
    modalEmail,
    setModalEmail,
    modalPaidAmount,
    setModalPaidAmount,
    modalGender,
    setModalGender,
    isSavingModalOccupant,
    confirmModalDelete,
    setConfirmModalDelete,
    isRemovingModalOccupant,
    handleMarkCheckIn,
    handleMarkCheckOut,
    handleResetRevenue,
    handleRestoreAllTime,
    handleOpenOccupantModal,
    handleCloseOccupantModal,
    handleSaveModalEdit,
    handleRemoveOccupant,
  } = usePaidUsersActions({
    hostProperty,
    setHostProperty,
    rawTotalRevenue,
    rawOnlineRevenue,
    rawOfflineRevenue,
    setGuests,
    showToast,
    refreshGuests,
    broadcastStayUpdate,
  });


 const isResetActive = Boolean(revenueReset && revenueReset.resetAt);
 const onlineRevenue = useMemo(() => {
 if (!isResetActive) return rawOnlineRevenue;
 const base = Number(revenueReset.baselineOnline || 0);
 return Math.max(0, rawOnlineRevenue - base);
 }, [rawOnlineRevenue, isResetActive, revenueReset]);

 const offlineRevenue = useMemo(() => {
 if (!isResetActive) return rawOfflineRevenue;
 const base = Number(revenueReset.baselineOffline || 0);
 return Math.max(0, rawOfflineRevenue - base);
 }, [rawOfflineRevenue, isResetActive, revenueReset]);

 const totalRevenue = useMemo(() => {
 if (!isResetActive) return rawTotalRevenue;
 const base = Number(revenueReset.baselineTotal || 0);
 return Math.max(0, rawTotalRevenue - base);
 }, [rawTotalRevenue, isResetActive, revenueReset]);

 const checkedInCount = useMemo(() => {
 return activePaidGuests.filter((g) => {
 const st = String(g.status || '').toUpperCase();
 if (st === 'CHECKED_OUT' || st === 'COMPLETED') return false;
 return st === 'CHECKED_IN' || !isOnlineGuest(g);
 }).length;
 }, [activePaidGuests]);

 const awaitingCheckInCount = useMemo(() => {
 return activePaidGuests.filter((g) => {
 const st = String(g.status || '').toUpperCase();
 if (st === 'CHECKED_OUT' || st === 'COMPLETED') return false;
 return isOnlineGuest(g) && st !== 'CHECKED_IN';
 }).length;
 }, [activePaidGuests]);

 const filterList = (list) => {
 const q = searchQuery.trim().toLowerCase();
 return list.filter((g) => {
 const st = String(g.status || '').toUpperCase();
 const online = isOnlineGuest(g);
 const out = st === 'CHECKED_OUT' || st === 'COMPLETED';
 const inhouse = !out && (st === 'CHECKED_IN' || !online);
 if (filterStatus === 'CHECKED_IN' && !inhouse) return false;
 if (filterStatus === 'CONFIRMED' && (inhouse || out)) return false;
 if (filterStatus === 'CHECKED_OUT' && !out) return false;
 if (!q) return true;
 return matchesGuestSearchQuery(g, q);
 });
 };

 const displayedOnlineGuests = useMemo(
 () => filterList(onlineGuests),
 [onlineGuests, searchQuery, filterStatus]
 );
 const displayedOfflineGuests = useMemo(
 () => filterList(offlineGuests),
 [offlineGuests, searchQuery, filterStatus]
 );
 const currentGuests = sectionFilter === 'ONLINE' ? displayedOnlineGuests : displayedOfflineGuests;
 const currentRevenue = sectionFilter === 'ONLINE' ? onlineRevenue : offlineRevenue;
 const listForSection = sectionFilter === 'ONLINE' ? onlineGuests : offlineGuests;

 const inHouseCountForSection = useMemo(() => {
 return listForSection.filter((g) => {
 const st = String(g.status || '').toUpperCase();
 const online = isOnlineGuest(g);
 const out = st === 'CHECKED_OUT' || st === 'COMPLETED';
 return !out && (st === 'CHECKED_IN' || !online);
 }).length;
 }, [listForSection]);

 const checkedOutCountForSection = useMemo(() => {
 return listForSection.filter((g) => {
 const st = String(g.status || '').toUpperCase();
 return st === 'CHECKED_OUT' || st === 'COMPLETED';
 }).length;
 }, [listForSection]);

 const waitingCheckInCountForSection = useMemo(() => {
 return listForSection.filter((g) => {
 const st = String(g.status || '').toUpperCase();
 const online = isOnlineGuest(g);
 const out = st === 'CHECKED_OUT' || st === 'COMPLETED';
 const inhouse = !out && (st === 'CHECKED_IN' || !online);
 return !out && !inhouse;
 }).length;
 }, [listForSection]);

 const filterOptions = useMemo(() => {
 const base = [
 { key: 'ALL', label: 'All', count: listForSection.length },
 { key: 'CHECKED_IN', label: 'Checked In', count: inHouseCountForSection },
 { key: 'CHECKED_OUT', label: 'Checked Out', count: checkedOutCountForSection },
 ];
 if (sectionFilter === 'ONLINE') {
 base.push({ key: 'CONFIRMED', label: 'Waiting Check-in', count: waitingCheckInCountForSection });
 }
 return base;
 }, [listForSection.length, inHouseCountForSection, checkedOutCountForSection, waitingCheckInCountForSection, sectionFilter]);

 const activeFilterOption = useMemo(
 () => filterOptions.find((opt) => opt.key === filterStatus) || filterOptions[0],
 [filterOptions, filterStatus]
 );

 // 4 Cards per page limit
 const CARDS_PER_PAGE = 4;
 const totalPages = Math.max(1, Math.ceil(currentGuests.length / CARDS_PER_PAGE));
 const validPage = Math.min(currentPage, totalPages - 1);
 const paginatedGuests = useMemo(() => {
 const start = validPage * CARDS_PER_PAGE;
 return currentGuests.slice(start, start + CARDS_PER_PAGE);
 }, [currentGuests, validPage]);

  return (
 <div className="w-full flex-1 flex flex-col min-h-0 select-none antialiased font-body-md">
 {/* ────────────────── FULL-WIDTH PAID RESIDENTS CONTAINER ────────────────── */}
 <motion.div
 layout="position"
 transition={{
 layout: { duration: 0.36, ease: [0.25, 1, 0.5, 1] },
 }}
 className="w-full flex-1 flex flex-col bg-[#ebedf0] select-none"
 >
 {/* Top Header Banner - Clean text without pill backgrounds, with larger prominent Revenue font */}
        <div className="px-4 sm:px-6 pt-3 sm:pt-3.5 pb-2.5 sm:pb-3 border-b border-sky-200/80 bg-sky-100/85">
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-3">
            {/* Left: Back button + Large Revenue Text + Clean Unboxed Metrics */}
            <div className="flex items-center gap-3 sm:gap-4 flex-wrap w-full sm:w-auto min-w-0 sm:flex-1 justify-between sm:justify-start order-1">
              {showBackButton && typeof onBack === 'function' && (
                <button
                  type="button"
                  onClick={onBack}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-sky-300/80 bg-white/95 hover:bg-white text-sky-900 text-xs font-medium transition-all shadow-xs cursor-pointer active:scale-95 shrink-0"
                  title="Return to Check-in view"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-sky-700" />
                  <span>Back</span>
                </button>
              )}

              {/* Prominent Revenue Text + Reset Button on its right + Month Button in top-right */}
              <div className="flex items-center justify-between gap-2 w-full">
                <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                  <div className="flex items-baseline gap-2 shrink-0">
                    <span className="text-base sm:text-lg font-extrabold text-slate-800 tracking-tight">
                      Revenue
                    </span>
                    <span className="text-[26px] sm:text-3xl font-extrabold text-emerald-700 font-mono tracking-tight leading-none">
                      ₹{totalRevenue.toLocaleString('en-IN')}
                    </span>
                  </div>

                  {/* Manual Reset to ₹0 Button (Right side of revenue amount) */}
                  <button
                    type="button"
                    onClick={() => setShowResetModal(true)}
                    title="Manually reset revenue counter to ₹0"
                    className="inline-flex items-center gap-1.5 h-9 sm:h-10 px-3.5 sm:px-4 rounded-full text-[13.5px] sm:text-[15px] font-bold tracking-tight bg-[#1f1b16]/5 hover:bg-[#1f1b16] text-slate-800 hover:text-white border border-slate-300/80 hover:border-[#1f1b16] transition-all duration-200 cursor-pointer active:scale-95 shadow-xs shrink-0"
                  >
                    <RotateCcw className="w-4 h-4 stroke-[2.3]" />
                    <span>Reset</span>
                  </button>
                </div>

                {/* Top-Right Month Button (Previous & Current Month Revenue) */}
                <button
                  type="button"
                  onClick={() => setShowMonthlyModal(true)}
                  title="View previous & current month revenue"
                  className="inline-flex items-center gap-1.5 h-9 sm:h-10 px-3.5 sm:px-4 rounded-full text-[13.5px] sm:text-[15px] font-bold tracking-tight bg-white hover:bg-sky-50 text-sky-900 border border-sky-300/90 transition-all duration-200 cursor-pointer active:scale-95 shadow-xs shrink-0"
                >
                  <Calendar className="w-4 h-4 text-sky-700 shrink-0" />
                  <span>Month</span>
                </button>
              </div>

              {isResetActive && (
                <button
                  type="button"
                  onClick={() => setShowResetModal(true)}
                  className="text-[10.5px] font-semibold text-sky-900/80 underline underline-offset-2 hover:text-sky-950 cursor-pointer transition-colors -mt-1"
                  title="Revenue counter is reset for this cycle. Click to view or restore all-time."
                >
                  (Cycle Reset · All-Time ₹{rawTotalRevenue.toLocaleString('en-IN')})
                </button>
              )}

              {/* Clean breakdown text (NO background boxes) */}
              <div className="hidden xl:flex items-center gap-2 text-xs shrink-0">
                <span className="text-sky-400/80 font-medium">|</span>
                <span className="inline-flex items-center gap-1 font-medium font-mono text-indigo-700">
                  <Globe className="w-3.5 h-3.5 text-indigo-600" />
                  <span>₹{onlineRevenue.toLocaleString('en-IN')}</span>
                </span>
                <span className="text-sky-400/80 font-medium">·</span>
                <span className="inline-flex items-center gap-1 font-medium font-mono text-teal-800">
                  <Store className="w-3.5 h-3.5 text-teal-600" />
                  <span>₹{offlineRevenue.toLocaleString('en-IN')}</span>
                </span>
              </div>

              {/* Clean in-house status indicator (NO background boxes) */}
              <div className="hidden 2xl:flex items-center gap-2 shrink-0 text-xs font-semibold">
                <span className="text-sky-400/80">|</span>
                <span className="inline-flex items-center gap-1.5 text-emerald-800">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span>{checkedInCount} In-House</span>
                </span>
              </div>
            </div>

            {/* Center: High-Level Segmented Tabs Capsule (Online/Offline Console in Center) */}
            <div className="flex items-center justify-start sm:justify-center shrink-0 order-2 mt-3 sm:mt-0">
              <div className="inline-flex items-center p-1 rounded-full bg-white/90 border border-slate-200/90 shadow-xs relative select-none shrink-0 gap-0.5">
                {/* Online Tab Button */}
                <button
                  type="button"
                  onClick={() => switchTab('ONLINE')}
                  className={`relative px-3.5 sm:px-4 py-1.5 rounded-full text-xs transition-colors duration-200 flex items-center gap-1.5 cursor-pointer z-10 select-none ${
                    sectionFilter === 'ONLINE'
                      ? 'text-white font-semibold'
                      : 'text-slate-600 hover:text-[#1f1b16] font-medium'
                  }`}
                >
                  {sectionFilter === 'ONLINE' && (
                    <motion.div
                      layoutId="paidUsersTabIndicator"
                      className="absolute inset-0 rounded-full bg-[#1f1b16] shadow-[0_2px_8px_rgba(31,27,22,0.25)] z-0 pointer-events-none"
                      transition={{
                        type: 'spring',
                        stiffness: 450,
                        damping: 32,
                        mass: 0.8,
                      }}
                    />
                  )}
                  <Globe className="relative z-10 w-3.5 h-3.5" />
                  <span className="relative z-10">Online</span>
                  <span
                    className={`relative z-10 min-w-[22px] h-[22px] px-1.5 rounded-full text-xs font-mono font-medium leading-none inline-flex items-center justify-center ${
                      sectionFilter === 'ONLINE'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/70 text-slate-600'
                    }`}
                  >
                    {onlineGuests.length}
                  </span>
                </button>

                {/* Offline Tab Button */}
                <button
                  type="button"
                  onClick={() => switchTab('OFFLINE')}
                  className={`relative px-3.5 sm:px-4 py-1.5 rounded-full text-xs transition-colors duration-200 flex items-center gap-1.5 cursor-pointer z-10 select-none ${
                    sectionFilter === 'OFFLINE'
                      ? 'text-white font-semibold'
                      : 'text-slate-600 hover:text-[#1f1b16] font-medium'
                  }`}
                >
                  {sectionFilter === 'OFFLINE' && (
                    <motion.div
                      layoutId="paidUsersTabIndicator"
                      className="absolute inset-0 rounded-full bg-[#1f1b16] shadow-[0_2px_8px_rgba(31,27,22,0.25)] z-0 pointer-events-none"
                      transition={{
                        type: 'spring',
                        stiffness: 450,
                        damping: 32,
                        mass: 0.8,
                      }}
                    />
                  )}
                  <Store className="relative z-10 w-3.5 h-3.5" />
                  <span className="relative z-10">Offline</span>
                  <span
                    className={`relative z-10 min-w-[22px] h-[22px] px-1.5 rounded-full text-xs font-mono font-medium leading-none inline-flex items-center justify-center ${
                      sectionFilter === 'OFFLINE'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/70 text-slate-600'
                    }`}
                  >
                    {offlineGuests.length}
                  </span>
                </button>
              </div>
            </div>

            {/* Right: Date text (desktop) + Single Multi-Option Status Filter Dropdown */}
            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 sm:flex-1 justify-end order-3 mt-3 sm:mt-0">
              {/* Calendar date info matching Room page */}
              <div className="hidden lg:flex items-center gap-1.5 text-xs font-semibold text-sky-950 select-none">
                <Calendar className="w-3.5 h-3.5 text-[#3525CD]" />
                <span>Today: {todayFormatted}</span>
              </div>

              {/* Multi-option single-field Filter Dropdown */}
              <div className="relative" ref={filterMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsFilterOpen((prev) => !prev)}
                  aria-haspopup="listbox"
                  aria-expanded={isFilterOpen}
                  className={`inline-flex items-center gap-2 h-10 sm:h-11 px-4.5 sm:px-5 rounded-full border text-[15px] sm:text-base font-bold transition-all cursor-pointer active:scale-95 shadow-xs ${
                    filterStatus !== 'ALL'
                      ? 'bg-[#1f1b16] text-white border-[#1f1b16]'
                      : 'bg-white/95 hover:bg-white text-[#1f1b16] border-sky-300/80'
                  }`}
                >
                  <SlidersHorizontal className={`w-4.5 h-4.5 shrink-0 ${filterStatus !== 'ALL' ? 'text-white' : 'text-sky-700'}`} />
                  <span className="truncate max-w-[130px]">{activeFilterOption.label}</span>
                  <span
                    className={`min-w-[24px] h-[24px] px-1.5 rounded-full text-[13px] font-mono font-bold leading-none inline-flex items-center justify-center ${
                      filterStatus !== 'ALL'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {activeFilterOption.count}
                  </span>
                  <ChevronDown className={`w-4.5 h-4.5 shrink-0 transition-transform duration-200 ${isFilterOpen ? 'rotate-180' : ''}`} />
                </button>

                <AnimatePresence>
                  {isFilterOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.15 }}
                      role="listbox"
                      aria-label="Status filter options"
                      className="absolute right-0 mt-2 w-52 rounded-2xl bg-white border border-slate-200/90 shadow-xl py-1.5 px-1.5 z-40"
                    >
                      {filterOptions.map((opt) => {
                        const selected = filterStatus === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              setFilterStatus(opt.key);
                              setCurrentPage(0);
                              setIsFilterOpen(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#1f1b16] text-white font-semibold'
                                : 'text-slate-700 hover:bg-slate-100 font-medium'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <Check className={`w-3.5 h-3.5 shrink-0 ${selected ? 'opacity-100' : 'opacity-0'}`} />
                              <span className="truncate">{opt.label}</span>
                            </span>
                            <span
                              className={`min-w-[20px] h-[20px] px-1.5 rounded-full text-[11px] font-mono leading-none inline-flex items-center justify-center ${
                                selected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {opt.count}
                            </span>
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        </div>

        {/* Card Body - Clean #ebedf0 background for cards to elevate and pop */}
 <div className="p-4 sm:p-5 lg:p-6 flex flex-col gap-4 flex-1 min-h-0 bg-[#ebedf0]">
 {/* Full-Width Search Input */}
 <div className="relative w-full">
 <Search className="w-4.5 h-4.5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
 <input
 type="text"
 value={searchQuery}
 onChange={(e) => {
 setSearchQuery(e.target.value);
 setCurrentPage(0);
 }}
 placeholder="Search UTR, pass code..."
 className="w-full min-h-[48px] sm:min-h-[52px] pl-11 pr-10 py-3 sm:py-3.5 rounded-2xl text-sm sm:text-[15px] font-medium bg-white text-[#1f1b16] border border-slate-200 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 placeholder:text-slate-400 placeholder:font-normal transition-all shadow-2xs"
 />
 {searchQuery && (
 <button
 type="button"
 onClick={() => {
 setSearchQuery('');
 setCurrentPage(0);
 }}
 className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer p-1"
 >
 <X className="w-4 h-4" />
 </button>
 )}
 </div>

 {/* Tab Content with Directional Framer-Motion Slide */}
 <AnimatePresence mode="wait" custom={direction}>
 <motion.div
 key={sectionFilter}
 custom={direction}
 variants={tabVariants}
 initial="enter"
 animate="center"
 exit="exit"
 className="flex-1"
 >
 {currentGuests.length === 0 ? (
 <div className="py-16 text-center rounded-3xl bg-white border border-slate-200/80 flex flex-col items-center justify-center shadow-xs">
 <div
 className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-3 ${
 sectionFilter === 'ONLINE'
 ? 'bg-indigo-100/60 text-indigo-600'
 : 'bg-teal-100/60 text-teal-600'
 }`}
 >
 {sectionFilter === 'ONLINE' ? <Globe className="w-6 h-6" /> : <Store className="w-6 h-6" />}
 </div>
 <h3 className="text-sm font-medium text-slate-700">
 {searchQuery
 ? 'No matching guests found'
 : filterStatus === 'CHECKED_IN'
 ? 'No checked-in guests'
 : filterStatus === 'CHECKED_OUT'
 ? 'No checked-out guests'
 : filterStatus === 'CONFIRMED'
 ? 'No guests waiting for check-in'
 : sectionFilter === 'ONLINE'
 ? 'No online paid bookings yet'
 : 'No offline registered guests yet'}
 </h3>
 <p className="text-xs text-slate-400 max-w-sm mt-1">
 {searchQuery || filterStatus !== 'ALL'
 ? `No records match the current filter in ${
 sectionFilter === 'ONLINE' ? 'online' : 'offline'
 } guests.`
 : sectionFilter === 'ONLINE'
 ? 'Guests who pay online via Direct UPI will automatically appear here with their verified UTR transaction references.'
 : 'Walk-in residents or guests added manually via the schedule console will appear here.'}
 </p>
 {(searchQuery || filterStatus !== 'ALL') && (
 <button
 type="button"
 onClick={() => {
 setSearchQuery('');
 setFilterStatus('ALL');
 setCurrentPage(0);
 }}
 className="mt-4 px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer transition-all shadow-xs"
 >
 {searchQuery && filterStatus !== 'ALL'
 ? 'Clear Filters'
 : searchQuery
 ? 'Clear Search Filter'
 : 'Show All Guests'}
 </button>
 )}
 </div>
 ) : (
 <div className="flex flex-col gap-4">
 <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
 {currentGuests.map((g, idx) => {
 const bookingId = g.bookingId || g._id || g.bookingReferenceId;
 return (
 <VisitedGuestCard
 key={bookingId || idx}
 guest={g}
 subTab="paid"
 hostProperty={hostProperty}
 onOpenModal={handleOpenOccupantModal}
 onOpenSlotModal={(guestItem) => setSlotModalGuest(guestItem)}
 onSelectSlot={(guestItem) => setSlotModalGuest(guestItem)}
 onSelectUserRequest={handleOpenOccupantModal}
 onSettleBalance={(guestItem) => setSettleBalanceGuest(guestItem)}
 onOpenAadharPhoto={openAadharPhoto}
 aadharLoadingId={aadharLoadingId}
 />
 );
 })}
 </div>
 </div>
 )}
 </motion.div>
 </AnimatePresence>
 </div>
 </motion.div>

        <ResetRevenueModal
          showResetModal={showResetModal}
          setShowResetModal={setShowResetModal}
          rawTotalRevenue={rawTotalRevenue}
          rawOnlineRevenue={rawOnlineRevenue}
          rawOfflineRevenue={rawOfflineRevenue}
          isResetActive={isResetActive}
          revenueReset={revenueReset}
          isResettingRevenue={isResettingRevenue}
          handleResetRevenue={handleResetRevenue}
          handleRestoreAllTime={handleRestoreAllTime}
        />
 {/* ResidentIdPassModal */}
 {selectedOccupantForModal && (
 <ResidentIdPassModal
 selectedOccupantForModal={selectedOccupantForModal}
 handleCloseOccupantModal={handleCloseOccupantModal}
 isModalEditing={isModalEditing}
 handleSaveModalEdit={handleSaveModalEdit}
 modalName={modalName}
 handleModalNameChange={(e) => setModalName(e.target.value.replace(/[^a-zA-Z\s]/g, ''))}
 modalPhone={modalPhone}
 handleModalPhoneChange={(e) => setModalPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
 modalPaidAmount={modalPaidAmount}
 setModalPaidAmount={setModalPaidAmount}
 modalEmail={modalEmail}
 setModalEmail={setModalEmail}
 isMonthly={false}
 modalGender={modalGender}
 setModalGender={setModalGender}
 modalAdults={1}
 setModalAdults={() => {}}
 modalChildren={0}
 setModalChildren={() => {}}
 handleCancelEditFromModal={() => setIsModalEditing(false)}
 isSavingModalOccupant={isSavingModalOccupant}
 roomDisplay={
 selectedOccupantForModal ? `Room-${selectedOccupantForModal.roomNumber || ''}` : ''
 }
 roomTypeDisplay={selectedOccupantForModal?.roomType || 'Room'}
 modalStayInfo={null}
 confirmModalDelete={confirmModalDelete}
 setConfirmModalDelete={setConfirmModalDelete}
 isUpdatingSlot={isRemovingModalOccupant}
 handleRemoveOccupant={handleRemoveOccupant}
 handleStartEditFromModal={() => setIsModalEditing(true)}
 />
 )}

      <CheckInVerificationModal
        isOpen={Boolean(settleBalanceGuest)}
        mode="settle"
        booking={settleBalanceGuest}
        onClose={() => setSettleBalanceGuest(null)}
        onCheckInSuccess={(updatedBooking) => {
          if (updatedBooking) {
            setGuests((prev) =>
              prev.map((item) => {
                const match =
                  (item.bookingId && item.bookingId === updatedBooking.bookingId) ||
                  (item._id && item._id === updatedBooking._id) ||
                  (item.bookingReferenceId && item.bookingReferenceId === updatedBooking.bookingReferenceId);
                return match
                  ? {
                      ...item,
                      ...updatedBooking,
                      bookingId: updatedBooking._id || item.bookingId,
                    }
                  : item;
              })
            );
          }
          if (hostProperty?._id) broadcastStayUpdate(hostProperty._id);
          setSettleBalanceGuest(null);
          refreshGuests();
        }}
      />

      <SlotScheduleModal
        isOpen={Boolean(slotModalGuest)}
        guest={slotModalGuest}
        onOpenOccupant={handleOpenOccupantModal}
        hostProperty={hostProperty}
        allGuests={allGuests.length > 0 ? allGuests : guests}
        subTab="checkin"
        onClose={() => setSlotModalGuest(null)}
      />

      <AadharPhotoLightbox
        previewUrl={aadharPreviewUrl}
        errorMessage={aadharErrorMsg}
        onClose={closeAadharLightbox}
      />

      <MonthlyRevenueModal
        isOpen={showMonthlyModal}
        onClose={() => setShowMonthlyModal(false)}
        prevMonth={monthlyRevenueSummary.prevMonth}
        currentMonth={monthlyRevenueSummary.currentMonth}
      />
    </div>
  );
}
export default PaidUsersList;
