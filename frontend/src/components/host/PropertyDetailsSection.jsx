import { useMemo, useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from '../../context/ToastContext';
import { staysAPI } from '../../services/api';
import { getCollectedPaidAmount, isOnlineGuest, isPaidGuest } from '../../utils/guestFilters';
import { isRoomMatchingCategory, isRoomOccupiedInMonth } from '../../utils/dateUtils';
import { computeStayRating } from '../../utils/ratingUtils';
import { resolveGenderPolicy } from '../../utils/genderUtils';

function ManagerDialog({ manager, propertyName, saving, onSave, onDismiss }) {
  const dialogRef = useRef(null);
  const [phone, setPhone] = useState(manager?.managerPhone || '');
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const name = fields.get('name').trim();
    const email = fields.get('email').trim().toLowerCase();
    if (name.length < 2) return setError('Enter at least two characters for the manager’s name.');
    if (!/^[6-9]\d{9}$/.test(phone)) return setError('Enter a valid 10-digit Indian mobile number.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError('Enter a valid email address.');
    setError('');
    const failure = await onSave({ managerName: name, managerPhone: phone, managerEmail: email });
    if (failure) setError(failure);
  };

  const inputClass = 'w-full min-w-0 h-12 rounded-xl border border-slate-200 bg-slate-50 px-3 text-base font-normal text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-400';
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="manager-dialog-title"
      className="fixed inset-0 m-auto w-[calc(100%_-_2rem)] max-w-[390px] sm:max-w-[405px] max-h-[90dvh] rounded-[28px] border border-slate-200/90 bg-white p-0 text-[#1f1b16] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.18)] overflow-y-auto overscroll-contain backdrop:bg-black/20 backdrop:backdrop-blur-[4px]"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onDismiss();
      }}
      onClick={(event) => {
        if (!saving && event.target === event.currentTarget) onDismiss();
      }}
    >
      <form onSubmit={submit} onInput={() => setError('')} noValidate>
        <div className="relative border-b border-slate-100 px-12 py-4 text-center">
          <h3 id="manager-dialog-title" className="text-[22px] leading-tight font-bold tracking-tight">
            {manager ? 'Replace Manager' : 'Add Manager'}
          </h3>
          <p className="mt-1 truncate text-sm text-slate-500">{propertyName}</p>
          <button type="button" aria-label="Close manager window" disabled={saving} onClick={onDismiss}
            className="absolute right-2 top-1/2 -translate-y-1/2 grid h-11 w-11 place-items-center rounded-full text-slate-600 hover:bg-slate-100 cursor-pointer">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <fieldset disabled={saving} className="min-w-0 space-y-4 px-5 py-5 text-sm font-semibold">
          <label className="flex flex-col gap-1.5">
            <span>Manager name</span>
            <input name="name" required defaultValue={manager?.managerName || ''} autoComplete="off" placeholder="Full name" className={inputClass} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span>Mobile number</span>
            <span className="relative block">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base font-normal text-slate-500">+91</span>
              <input name="phone" type="tel" inputMode="numeric" required autoComplete="off" placeholder="10-digit number"
                className={inputClass + ' pl-14'} value={phone}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, '');
                  setPhone(digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.slice(0, 10));
                }} />
            </span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span>Email address</span>
            <input name="email" type="email" required autoComplete="off" autoCapitalize="none" defaultValue={manager?.managerEmail || ''}
              placeholder="manager@example.com" className={inputClass} />
          </label>
          {error && <p role="alert" className="font-medium text-rose-600">{error}</p>}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onDismiss} className="h-12 flex-1 rounded-full bg-slate-100 text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" className="h-12 flex-[1.5] rounded-full bg-slate-900 px-2 text-white cursor-pointer disabled:opacity-60">
              {saving ? 'Saving…' : manager ? 'Save changes' : 'Send invite'}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}

export function PropertyDetailsSection({
  hostProperty,
  isPending,
  onEditDetails,
  onSaveProperty,
  guests,
  allGuests,
  setGuests,
  showToast,
  refreshGuests,
  broadcastStayUpdate,
  onSelectUserRequest,
  activePaidUsers,
  onSwitchTab,
  activeSubTabIndex,
  onSubTabChange,
  subscriptionInfo = null,
}) {
  const navigate = useNavigate();
  const propertyTypeLower = String(hostProperty?.propertyType || hostProperty?.type || '').trim().toLowerCase();
  const billingMode = subscriptionInfo?.billingMode || 'PLAN';
  const isNightlyBilling =
    billingMode === 'NIGHTLY_BILLING' || ['hotel', 'homestay'].includes(propertyTypeLower);
  const unpaidNightlyBills = Array.isArray(subscriptionInfo?.nightlyBilling?.unpaidBills)
    ? subscriptionInfo.nightlyBilling.unpaidBills
    : [];
  const isBlockedByUnpaidBill = isNightlyBilling && unpaidNightlyBills.length > 0;
  const isApprovedLive =
    !isPending &&
    hostProperty?.isPublished !== false &&
    hostProperty?.isApproved !== false &&
    hostProperty?.status !== 'Pending Approval';
  const isSubActive = Boolean(
    subscriptionInfo?.isLive ||
    subscriptionInfo?.subscription?.status === 'ACTIVE' ||
    subscriptionInfo?.subscription?.isLive
  );
  const isPropertyLive = Boolean(
    isApprovedLive &&
    (isNightlyBilling
      ? !isBlockedByUnpaidBill && hostProperty?.isLive !== false
      : subscriptionInfo
      ? isSubActive
      : hostProperty?.isLive !== false)
  );
  const stayId = hostProperty?.stayId || hostProperty?._id;
  const isOwnerView = hostProperty?.propertyRole !== 'PROPERTY_MANAGER' && !hostProperty?.isManager;
  const [managerData, setManagerData] = useState(() => hostProperty?.managerAssignment || null);
  const [showManagerEditor, setShowManagerEditor] = useState(false);
  const [mgrSaving, setMgrSaving] = useState(false);

  useEffect(() => {
    if (!stayId || !isOwnerView) return;
    let mounted = true;
    staysAPI
      .getPropertyManager(stayId)
      .then((res) => {
        if (!mounted || !res?.success) return;
        setManagerData(res.manager || null);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [stayId, isOwnerView]);

  const handleSaveManager = async (details) => {
    if (!stayId || mgrSaving) return;
    setMgrSaving(true);
    try {
      const res = await staysAPI.updatePropertyManager(stayId, {
        hasManager: true,
        ...details,
      });
      if (res?.success) {
        setManagerData(res.manager || null);
        setShowManagerEditor(false);
        toast.success(res.message || 'Manager updated & invite sent');
      } else {
        return res?.message || 'Failed to update manager';
      }
    } catch (err) {
      return err?.message || 'Failed to update manager';
    } finally {
      setMgrSaving(false);
    }
  };

  const handleRemoveManager = async () => {
    if (!stayId) return;
    setMgrSaving(true);
    try {
      const res = await staysAPI.updatePropertyManager(stayId, { hasManager: false });
      if (res?.success) {
        setManagerData(null);
        setShowManagerEditor(false);
        toast.success('Manager removed. Host contact restored.');
      } else {
        toast.error(res?.message || 'Failed to remove manager');
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to remove manager');
    } finally {
      setMgrSaving(false);
    }
  };
  const formattedJoinedDate = useMemo(() => {
    const rawDate =
      hostProperty?.joinedDate ||
      hostProperty?.createdAt ||
      hostProperty?.hostId?.createdAt ||
      hostProperty?.hostJoined ||
      hostProperty?.updatedAt;
    const d = rawDate ? new Date(rawDate) : new Date();
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }, [hostProperty]);

  const handleShare = () => {
    const url = window.location.origin + `/stay/${hostProperty?.stayId || hostProperty?._id || ''}`;
    navigator.clipboard?.writeText(url);
    toast.success('Listing URL copied');
  };

  const handleOpenPublicUrl = () => {
    const id = hostProperty?.stayId || hostProperty?._id;
    if (id) {
      window.open(`/stay/${id}`, '_blank');
    } else {
      toast.info('Preview ready in search');
    }
  };

  const propertyName = hostProperty?.propertyName || hostProperty?.title || '—';
  const propertyCategory = hostProperty?.propertyType || hostProperty?.category || 'PG';
  const rawGender = Array.isArray(hostProperty?.genderType)
    ? hostProperty.genderType.join(', ')
    : typeof hostProperty?.genderType === 'string'
    ? hostProperty.genderType
    : typeof hostProperty?.gender === 'string'
    ? hostProperty.gender
    : 'Both';
  const genderType = resolveGenderPolicy(rawGender, { variant: 'short' }).label;
  const ratingStats = computeStayRating(hostProperty);
  const rating = ratingStats.formatted || 'New';

  const locationText = [hostProperty?.city, hostProperty?.state].filter(Boolean).join(', ') || hostProperty?.location || hostProperty?.address || '';

  const analytics = useMemo(() => {
    const roomsList = Array.isArray(hostProperty?.rooms) ? hostProperty.rooms : [];
    const roomRatesList = Array.isArray(hostProperty?.roomRates) ? hostProperty.roomRates : [];

    const totalRooms =
      roomsList.length > 0
        ? roomsList.length
        : roomRatesList.reduce((acc, r) => acc + (Number(r.roomCount) || 0), 0);

    const totalBeds =
      roomsList.length > 0
        ? roomsList.reduce((acc, r) => acc + (Number(r.capacity) || 1), 0)
        : roomRatesList.reduce((acc, r) => acc + (Number(r.capacity) || 1) * (Number(r.roomCount) || 0), 0);

    const sourceGuests = Array.isArray(activePaidUsers) && activePaidUsers.length > 0
      ? activePaidUsers
      : (Array.isArray(allGuests) && allGuests.length > 0 ? allGuests : Array.isArray(guests) ? guests : []).filter(isPaidGuest);

    const allGuestsList = Array.isArray(allGuests) && allGuests.length > 0
      ? allGuests
      : (Array.isArray(guests) ? guests : []);

    let avgRespMs = hostProperty?.hostAvgResponseMs;
    let avgRespCount = Number(hostProperty?.hostResponseCount || 0);
    if (typeof avgRespMs !== 'number' || !Number.isFinite(avgRespMs) || avgRespCount <= 0) {
      const diffs = allGuestsList
        .filter((b) => b && b.approvedAt && b.createdAt && (b.bookingSource === 'ONLINE' || b.isOnline === true || (b.source === 'booking' && b.bookingSource !== 'OFFLINE_HOST')))
        .map((b) => new Date(b.approvedAt).getTime() - new Date(b.createdAt).getTime())
        .filter((d) => Number.isFinite(d) && d >= 0 && d <= 7 * 24 * 60 * 60 * 1000);
      if (diffs.length > 0) {
        avgRespMs = diffs.reduce((sum, d) => sum + d, 0) / diffs.length;
        avgRespCount = diffs.length;
      }
    }
    let responseTimeText = 'New Host';
    if (typeof avgRespMs === 'number' && Number.isFinite(avgRespMs) && avgRespMs >= 0 && avgRespCount > 0) {
      if (avgRespMs < 60_000) {
        responseTimeText = '< 1 min';
      } else {
        const mins = Math.round(avgRespMs / 60_000);
        if (mins < 60) {
          responseTimeText = `~${mins} ${mins === 1 ? 'min' : 'mins'}`;
        } else {
          const hrs = Math.round(avgRespMs / 3_600_000);
          if (hrs < 24) {
            responseTimeText = `~${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`;
          } else {
            const days = Math.round(avgRespMs / 86_400_000);
            responseTimeText = `~${days} ${days === 1 ? 'day' : 'days'}`;
          }
        }
      }
    }

    const now = new Date();
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    let bookedRooms = 0;
    if (roomsList.length > 0) {
      bookedRooms = roomsList.filter((rm) =>
        isRoomOccupiedInMonth(rm, currentMonthKey, allGuestsList)
      ).length;
    } else {
      const activeStayGuests = sourceGuests.filter((g) => {
        const st = String(g.status || '').toUpperCase();
        return !['CHECKED_OUT', 'COMPLETED', 'CANCELLED', 'REJECTED', 'EXPIRED'].includes(st);
      });
      const bookedRoomSet = new Set(
        activeStayGuests
          .map((g) => String(g.roomNumber || '').replace(/[^0-9a-zA-Z]/g, ''))
          .filter(Boolean)
      );
      bookedRooms = totalRooms > 0 ? Math.min(totalRooms, bookedRoomSet.size) : bookedRoomSet.size;
    }

    const availableRooms = Math.max(0, totalRooms - bookedRooms);
    const occupancyPct = totalRooms > 0 ? Math.round((bookedRooms / totalRooms) * 100) : 0;

    const onlineBookings = sourceGuests.filter(isOnlineGuest);
    const offlineBookings = sourceGuests.filter((g) => !isOnlineGuest(g));

    const rawOnlineRevenue = onlineBookings.reduce((sum, g) => sum + getCollectedPaidAmount(g), 0);
    const rawOfflineRevenue = offlineBookings.reduce((sum, g) => sum + getCollectedPaidAmount(g), 0);
    const rawTotalRevenue = rawOnlineRevenue + rawOfflineRevenue;

    const resetInfo = hostProperty?.revenueReset;
    const isResetActive = Boolean(resetInfo && resetInfo.resetAt);

    const onlineRevenue = isResetActive
      ? Math.max(0, rawOnlineRevenue - Number(resetInfo.baselineOnline || 0))
      : rawOnlineRevenue;
    const offlineRevenue = isResetActive
      ? Math.max(0, rawOfflineRevenue - Number(resetInfo.baselineOffline || 0))
      : rawOfflineRevenue;
    const totalRevenue = isResetActive
      ? Math.max(0, rawTotalRevenue - Number(resetInfo.baselineTotal || 0))
      : rawTotalRevenue;

    const onlineShare = totalRevenue > 0 ? Math.round((onlineRevenue / totalRevenue) * 100) : 0;
    const offlineShare = totalRevenue > 0 ? 100 - onlineShare : 0;

    const categoryBreakdown = roomRatesList.map((rate, idx) => {
      const catName = rate.type || rate.name || `Category ${idx + 1}`;
      const catRooms = roomsList.filter((rm) =>
        isRoomMatchingCategory(rm, rate, idx, roomRatesList)
      );
      const count = catRooms.length > 0 ? catRooms.length : (Number(rate.roomCount) || 0);
      const catBooked = catRooms.filter((rm) =>
        isRoomOccupiedInMonth(rm, currentMonthKey, allGuestsList)
      ).length;
      return {
        name: catName,
        total: count,
        booked: catBooked,
        price: Number(rate.price) || 0,
      };
    });

    return {
      totalRooms,
      totalBeds,
      bookedRooms,
      availableRooms,
      occupancyPct,
      totalRevenue,
      onlineRevenue,
      offlineRevenue,
      onlineShare,
      offlineShare,
      onlineCount: onlineBookings.length,
      offlineCount: offlineBookings.length,
      totalBookingsCount: sourceGuests.length,
      categoryBreakdown,
      responseTimeText,
      responseTimeMeasured: avgRespCount > 0,
    };
  }, [hostProperty, guests, allGuests, activePaidUsers]);

  return (
    <div className="flex flex-col w-full min-h-screen items-center justify-start relative bg-[#ebedf0]">
      {/* ── 1. Top Section (Fixed / Sticky Property Overview) ── */}
      <div className="sticky [@media(max-height:540px)]:relative [@media(max-height:540px)]:!top-auto top-[70px] sm:top-[88px] z-10 w-full pt-1 sm:pt-2 pb-6 px-4 flex flex-col items-center pointer-events-auto">
        <div className="w-full max-w-md sm:max-w-lg mx-auto">
          <div className="rounded-[28px] sm:rounded-[32px] p-5 sm:p-7 bg-gradient-to-b from-[#141416] via-[#0d0d0f] to-[#121214] border border-[#D4AF37]/45 shadow-[0_22px_50px_-10px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(243,208,107,0.22)] relative overflow-hidden text-[#F5E6C4]">
            {/* Top gold hairline sheen */}
            <div className="absolute top-0 inset-x-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#F3D06B]/60 to-transparent pointer-events-none" />

            {/* Centered Luxury Header (Title, Gold Subtitle & Gold Bar) */}
            <div className="text-center">
              <h2 className="text-2xl sm:text-[28px] font-light tracking-[0.14em] uppercase text-white leading-tight truncate">
                {propertyName}
              </h2>
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.22em] text-[#D4AF37] mt-1.5">
                {propertyCategory} Property
              </p>
              <div className="w-28 sm:w-36 h-[1.5px] bg-gradient-to-r from-[#B8860B] via-[#F3D06B] to-[#B8860B] mx-auto mt-3.5" />
            </div>

            {/* Vertical Contact / Property Details List with Circular Gold-Outlined Icons */}
            <div className="mt-5 space-y-3 text-left">
              {locationText && (
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-8 h-8 rounded-full border border-[#D4AF37]/75 text-[#D4AF37] flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
                      <circle cx="12" cy="9" r="2.5" />
                    </svg>
                  </span>
                  <span className="text-[14px] sm:text-[15px] font-normal tracking-wide text-[#F3E5AB] truncate">
                    {locationText}
                  </span>
                </div>
              )}

              {/* Row 2: Two separate fields — Rating & Avg Response */}
              <div className="flex items-center justify-between gap-2.5 min-w-0">
                <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
                  <span className="w-8 h-8 rounded-full border border-[#D4AF37]/75 text-[#D4AF37] flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z" />
                    </svg>
                  </span>
                  <span className="text-[13.5px] sm:text-[15px] font-normal tracking-wide text-[#F3E5AB] whitespace-nowrap">
                    Rating: {rating}
                  </span>
                </div>

                <div
                  className="flex items-center gap-2.5 sm:gap-3 min-w-0"
                  title="Average time taken to approve online booking requests"
                >
                  <span className="w-8 h-8 rounded-full border border-[#D4AF37]/75 text-[#D4AF37] flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                      <circle cx="12" cy="12" r="9" />
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
                    </svg>
                  </span>
                  <span className="text-[13.5px] sm:text-[15px] font-normal tracking-wide text-[#F3E5AB] truncate">
                    Avg Response {analytics.responseTimeText}
                  </span>
                </div>
              </div>

              {/* Row 3: Gender Policy & Reviews Link */}
              <div className="flex items-center justify-between gap-2.5 min-w-0">
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-8 h-8 rounded-full border border-[#D4AF37]/75 text-[#D4AF37] flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </span>
                  <span className="text-[14px] sm:text-[15px] font-normal tracking-wide text-[#F3E5AB] truncate">
                    For {genderType}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    navigate('/host/reviews', {
                      state: {
                        stayId,
                        propertyName,
                        reviews: Array.isArray(hostProperty?.reviews) ? hostProperty.reviews : [],
                        hostProperty,
                        subscriptionInfo,
                      },
                    })
                  }
                  className="text-[13.5px] sm:text-[14.5px] font-semibold text-sky-400 hover:text-sky-300 underline decoration-sky-400/70 underline-offset-4 cursor-pointer shrink-0 transition-colors"
                >
                  Reviews ({Array.isArray(hostProperty?.reviews) ? hostProperty.reviews.length : 0})
                </button>
              </div>

              {/* Row 4: Joined Date (own dedicated row so it is never truncated) */}
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="w-8 h-8 rounded-full border border-[#D4AF37]/75 text-[#D4AF37] flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                    <rect x="3" y="4" width="18" height="18" rx="2" strokeLinecap="round" strokeLinejoin="round" />
                    <line x1="16" y1="2" x2="16" y2="6" strokeLinecap="round" strokeLinejoin="round" />
                    <line x1="8" y1="2" x2="8" y2="6" strokeLinecap="round" strokeLinejoin="round" />
                    <line x1="3" y1="10" x2="21" y2="10" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span className="text-[14px] sm:text-[15px] font-normal tracking-wide text-[#F3E5AB] truncate">
                  Joined {formattedJoinedDate || 'Nov 2026'}
                </span>
              </div>

              {hostProperty?.upiSettings?.upiId && (
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="w-8 h-8 rounded-full border border-[#D4AF37]/75 text-[#D4AF37] flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" viewBox="0 0 24 24">
                      <rect x="2" y="5" width="20" height="14" rx="2" strokeLinecap="round" strokeLinejoin="round" />
                      <line x1="2" y1="10" x2="22" y2="10" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className="text-[14px] sm:text-[15px] font-normal tracking-wide text-[#F3E5AB] truncate">
                    UPI: {hostProperty.upiSettings.upiId}
                  </span>
                </div>
              )}
            </div>

            {/* Action Buttons: Public URL & Edit */}
            <div className="grid grid-cols-2 gap-3 mt-5">
              <button
                type="button"
                onClick={handleOpenPublicUrl}
                className="w-full py-2.5 sm:py-3 px-4 rounded-full text-[14px] sm:text-[15px] font-semibold tracking-wide flex items-center justify-center gap-2 bg-white/[0.04] hover:bg-[#D4AF37]/15 border border-[#D4AF37]/55 text-[#F3E5AB] shadow-2xs active:scale-95 transition-all cursor-pointer"
              >
                <span>Public URL</span>
                <svg className="w-4 h-4 text-[#D4AF37]" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7 17L17 7m0 0H7m10 0v10" />
                </svg>
              </button>

              {onEditDetails ? (
                <button
                  type="button"
                  onClick={onEditDetails}
                  className="relative overflow-hidden w-full py-2.5 sm:py-3 px-4 bg-gradient-to-r from-[#C69736] via-[#E5C158] to-[#C69736] border border-[#F3D06B]/60 text-[#111113] rounded-full text-[14px] sm:text-[15px] font-bold tracking-wide flex items-center justify-center gap-2 shadow-md shadow-black/30 active:scale-95 transition-all cursor-pointer hover:brightness-105"
                >
                  <span aria-hidden="true" className="button-flash-sweep button-flash-sweep-light" />
                  <svg className="relative z-10 w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                  </svg>
                  <span className="relative z-10">Edit</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleShare}
                  className="w-full py-2.5 sm:py-3 px-4 bg-gradient-to-r from-[#C69736] via-[#E5C158] to-[#C69736] border border-[#F3D06B]/60 text-[#111113] rounded-full text-[14px] sm:text-[15px] font-bold tracking-wide flex items-center justify-center gap-2 shadow-md shadow-black/30 active:scale-95 transition-all cursor-pointer hover:brightness-105"
                >
                  <span className="material-symbols-outlined text-[18px]">share</span>
                  <span>Share</span>
                </button>
              )}
            </div>

            {/* Property Manager Control (Owner Only) */}
            {isOwnerView && stayId && (
              <div className="mt-4 pt-4 border-t border-[#D4AF37]/20 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#D4AF37]/90">
                    Property Manager
                  </span>
                  {managerData?.status === 'ACTIVE' && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 whitespace-nowrap shrink-0">
                      ACTIVE
                    </span>
                  )}
                  {managerData?.status === 'PENDING' && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30 whitespace-nowrap shrink-0">
                      PENDING INVITE
                    </span>
                  )}
                </div>

                {managerData ? (
                  <div className="rounded-2xl bg-white/[0.04] border border-[#D4AF37]/25 px-3.5 py-2.5 space-y-0.5">
                    <p className="text-sm font-bold text-white leading-snug">
                      {managerData.managerName}
                    </p>
                    <p className="text-xs font-medium text-[#F3E5AB]">
                      +91 {managerData.managerPhone}
                    </p>
                    <p className="text-xs text-slate-400 break-all">
                      {managerData.managerEmail}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    No manager assigned (host receives all requests)
                  </p>
                )}

                <div className={`grid ${managerData ? 'grid-cols-2' : 'grid-cols-1'} gap-2.5`}>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    disabled={mgrSaving}
                    onClick={() => setShowManagerEditor(true)}
                    className="w-full py-2.5 sm:py-3 px-4 bg-[#1c1a16] hover:bg-[#27231c] border border-[#D4AF37]/50 text-[#F3E5AB] rounded-full text-[14px] sm:text-[15px] font-semibold tracking-wide flex items-center justify-center gap-2 shadow-md shadow-black/25 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {managerData ? 'Replace' : 'Add Manager'}
                  </button>
                  {managerData && (
                    <button
                      type="button"
                      disabled={mgrSaving}
                      onClick={handleRemoveManager}
                      className="w-full py-2.5 sm:py-3 px-4 rounded-full text-[14px] sm:text-[15px] font-semibold tracking-wide flex items-center justify-center gap-2 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-300 shadow-2xs active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {showManagerEditor && (
                  <ManagerDialog
                    key={stayId}
                    manager={managerData}
                    propertyName={propertyName}
                    saving={mgrSaving}
                    onSave={handleSaveManager}
                    onDismiss={() => setShowManagerEditor(false)}
                  />
                )}
              </div>
            )}

            {/* Bottom Row: Full-Size Gold Villa Wireframe (Slightly Left) & Live/Hidden Tag (Right Corner) */}
            <div className="mt-5 pt-2 flex items-end justify-between gap-2 pl-2 sm:pl-4">
              <div className="flex flex-col items-center pointer-events-none select-none min-w-0">
                <svg
                  viewBox="0 0 280 74"
                  className="w-56 sm:w-64 max-w-full h-auto opacity-85"
                  fill="none"
                  aria-hidden="true"
                >
                  <g stroke="#C69736" strokeWidth="1.15" strokeLinecap="round" strokeLinejoin="round">
                    {/* Ground line */}
                    <line x1="12" y1="68" x2="268" y2="68" />
                    {/* Cypress tree */}
                    <path d="M58 68 V24 M58 24 C53 34 52 50 58 60 M58 24 C63 34 64 50 58 60" />
                    {/* Foliage */}
                    <circle cx="38" cy="54" r="9" />
                    <circle cx="44" cy="58" r="6" />
                    {/* Left low wing */}
                    <rect x="74" y="46" width="54" height="22" />
                    <line x1="74" y1="53" x2="128" y2="53" />
                    <line x1="88" y1="46" x2="88" y2="68" />
                    <line x1="104" y1="46" x2="104" y2="68" />
                    {/* Main two-story modern block */}
                    <rect x="128" y="20" width="96" height="48" />
                    <line x1="124" y1="20" x2="230" y2="20" />
                    <line x1="124" y1="44" x2="230" y2="44" />
                    {/* Upper windows */}
                    <rect x="138" y="26" width="32" height="14" />
                    <line x1="154" y1="26" x2="154" y2="40" />
                    <rect x="180" y="26" width="34" height="14" />
                    <line x1="197" y1="26" x2="197" y2="40" />
                    {/* Lower windows & entrance */}
                    <rect x="138" y="48" width="24" height="20" />
                    <rect x="174" y="48" width="42" height="20" />
                    <line x1="195" y1="48" x2="195" y2="68" />
                    {/* Right patio deck */}
                    <path d="M224 44 L252 50 V68 H224" />
                    <line x1="224" y1="56" x2="252" y2="56" />
                  </g>
                </svg>
                <p className="mt-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.28em] text-[#D4AF37]/90 text-center whitespace-nowrap">
                  HOST &bull; MANAGE &bull; EARN
                </p>
              </div>

              {/* Bottom-Right Visibility Tag (Live / Hidden based on billing & approval status) */}
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-sm sm:text-base font-extrabold uppercase tracking-wider select-none shrink-0 ${
                  isPropertyLive
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-400/50 text-rose-300'
                }`}
                title={
                  isPropertyLive
                    ? 'Visible to users on the platform'
                    : 'Hidden from users due to unpaid bill or pending status'
                }
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isPropertyLive ? 'bg-emerald-400' : 'bg-rose-400'
                  }`}
                />
                <span>{isPropertyLive ? 'Live' : 'Hidden'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── 2. Bottom Section: White Rounded Window (Rooms & Revenue Analysis) ── */}
      <div className="relative z-20 w-full mt-2">
        <div
          aria-hidden="true"
          className="pointer-events-none relative w-full h-14 -mb-8 bg-gradient-to-t from-black/25 via-black/10 to-transparent z-0"
        />
        <section className="relative z-10 w-full bg-white rounded-t-[36px] sm:rounded-t-[48px] shadow-[0_-10px_28px_rgba(0,0,0,0.18)] pt-6 sm:pt-8 pb-36 sm:pb-40 px-4 sm:px-6 lg:px-8 min-h-screen">
        {/* Section Header */}
        <div className="flex flex-col items-center justify-center mb-6 sm:mb-8 w-full text-center">
          <div className="w-10 h-1 bg-slate-300/80 rounded-full mb-3" />
          <h2 className="text-[22px] sm:text-[24px] font-bold text-[#1f1b16] tracking-tight leading-none text-center">
            Rooms &amp; Revenue Analysis
          </h2>
          <span className="inline-flex items-center gap-1.5 mt-2.5 px-3 py-1 rounded-full bg-slate-100/90 border border-slate-200/80 text-xs font-semibold text-slate-600">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>{analytics.occupancyPct}% Occupancy &bull; {analytics.totalBookingsCount} Paid {analytics.totalBookingsCount === 1 ? 'Booking' : 'Bookings'}</span>
          </span>
        </div>

        {/* Analytics Content (Clean Unboxed Layout) */}
        <div className="w-full max-w-2xl mx-auto divide-y divide-slate-200/75">
          {/* 1. Primary Metrics Strip */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-4 py-4 sm:py-5 text-center sm:text-left">
            <div className="min-w-0">
              <span className="text-xs sm:text-[13px] font-bold uppercase tracking-wider text-slate-500 block">
                Total Rooms
              </span>
              <p className="text-[24px] sm:text-[28px] font-bold text-slate-900 font-mono tracking-tight leading-tight mt-1">
                {analytics.totalRooms}
              </p>
              <span className="text-[13px] sm:text-sm text-slate-500 font-medium">
                {analytics.totalBeds} {analytics.totalBeds === 1 ? 'bed' : 'beds'}
              </span>
            </div>

            <div className="min-w-0 border-x border-slate-200/70 px-2 sm:px-4">
              <span className="text-xs sm:text-[13px] font-bold uppercase tracking-wider text-emerald-700 block">
                Booked
              </span>
              <p className="text-[24px] sm:text-[28px] font-bold text-emerald-700 font-mono tracking-tight leading-tight mt-1">
                {analytics.bookedRooms}
                <span className="text-sm font-semibold text-slate-400">/{analytics.totalRooms}</span>
              </p>
              <span className="text-[13px] sm:text-sm text-emerald-700/85 font-medium">
                {analytics.availableRooms} free
              </span>
            </div>

            <div className="min-w-0 sm:pl-2">
              <span className="text-xs sm:text-[13px] font-bold uppercase tracking-wider text-slate-500 block">
                Revenue
              </span>
              <p className="text-[22px] sm:text-[28px] font-bold text-slate-900 font-mono tracking-tight leading-tight mt-1 truncate">
                ₹{analytics.totalRevenue.toLocaleString('en-IN')}
              </p>
              <span className="text-[13px] sm:text-sm text-slate-500 font-medium">
                {analytics.totalBookingsCount} paid
              </span>
            </div>
          </div>

          {/* 2. Occupancy Progress */}
          <div className="py-4 sm:py-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[16px] sm:text-[17px] font-bold text-slate-900">Room Occupancy</span>
              <span className="text-[15px] sm:text-base font-mono font-bold text-slate-900">{analytics.occupancyPct}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${Math.min(100, Math.max(0, analytics.occupancyPct))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[13px] sm:text-sm font-medium text-slate-500">
              <span>Booked: <strong className="text-slate-800">{analytics.bookedRooms}</strong></span>
              <span>Vacant: <strong className="text-slate-800">{analytics.availableRooms}</strong></span>
            </div>
          </div>

          {/* 3. Revenue Breakdown */}
          <div className="py-4 sm:py-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[16px] sm:text-[17px] font-bold text-slate-900">Revenue Breakdown</span>
              <span className="text-[14px] sm:text-[15px] font-semibold text-slate-500">
                {analytics.onlineCount + analytics.offlineCount} txns
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
              {analytics.totalRevenue > 0 ? (
                <>
                  <div
                    className="h-full bg-indigo-600 transition-all duration-500"
                    style={{ width: `${analytics.onlineShare}%` }}
                  />
                  <div
                    className="h-full bg-teal-500 transition-all duration-500"
                    style={{ width: `${analytics.offlineShare}%` }}
                  />
                </>
              ) : (
                <div className="h-full w-full bg-slate-200" />
              )}
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap text-[13px] sm:text-sm font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" />
                Online ({analytics.onlineCount}): <strong className="font-mono text-slate-900">₹{analytics.onlineRevenue.toLocaleString('en-IN')}</strong>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-500" />
                Offline ({analytics.offlineCount}): <strong className="font-mono text-slate-900">₹{analytics.offlineRevenue.toLocaleString('en-IN')}</strong>
              </span>
            </div>
          </div>

          {/* 4. Room Categories Summary (Unboxed rows) */}
          {analytics.categoryBreakdown.length > 0 && (
            <div className="py-4 sm:py-5 space-y-2">
              <div className="flex items-center justify-between pb-1">
                <span className="text-[16px] sm:text-[17px] font-bold text-slate-900">Room Categories</span>
                <span className="text-[13px] sm:text-sm font-medium text-slate-500">
                  {analytics.categoryBreakdown.length} {analytics.categoryBreakdown.length === 1 ? 'category' : 'categories'}
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {analytics.categoryBreakdown.map((cat) => (
                  <div
                    key={cat.name}
                    className="flex items-center justify-between py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-[15px] sm:text-base font-semibold text-slate-900 truncate">{cat.name}</p>
                      <p className="text-[13px] sm:text-sm text-slate-500 mt-0.5">
                        {cat.booked} booked &bull; {Math.max(0, cat.total - cat.booked)} free
                      </p>
                    </div>
                    <div className="text-right shrink-0 ml-3">
                      <span className="text-[15px] sm:text-base font-mono font-bold text-slate-900 block">
                        ₹{cat.price.toLocaleString('en-IN')}
                      </span>
                      <span className="text-[13px] sm:text-sm text-slate-500 font-medium">
                        {cat.total} {cat.total === 1 ? 'room' : 'rooms'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. Quick Actions */}
          {typeof onSwitchTab === 'function' && (
            <div className="grid grid-cols-2 gap-3 pt-5">
              <button
                type="button"
                onClick={() => onSwitchTab('room')}
                className="w-full py-3.5 px-4 rounded-full bg-slate-100 hover:bg-slate-200/80 text-slate-800 text-sm sm:text-[15px] font-semibold transition-all cursor-pointer active:scale-95"
              >
                Manage Rooms
              </button>
              <button
                type="button"
                onClick={() => onSwitchTab('paid')}
                className="w-full py-3.5 px-4 rounded-full bg-[#1f1b16] hover:bg-black text-white text-sm sm:text-[15px] font-semibold transition-all cursor-pointer active:scale-95"
              >
                View Paid Records
              </button>
            </div>
          )}
        </div>
        </section>
      </div>
    </div>
  );
}

export default PropertyDetailsSection;
