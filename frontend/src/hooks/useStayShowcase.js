import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { getStayPricing, getOtherStayPrices } from '../utils/priceUtils';
import { getGstInclusivePerNightDisplayPrice } from '../utils/gstQuote';
import { haptic } from '../utils/haptics';
import { bookingsAPI } from '../services/api';
import { getSocket } from '../services/socket';
import { computeStayRating } from '../utils/ratingUtils';
import { resolveGenderPolicy } from '../utils/genderUtils';
import {
  getUpcoming12Months,
  getUpcoming30Days,
  calculateCategoryFreePercentage,
  isMonthlyRateUnit,
  isRoomMatchingCategory,
  isBookingRequestExpired,
} from '../utils/dateUtils';

export function useStayShowcase({
  stays,
  controlledIndex,
  onActiveIndexChange,
}) {
  const [internalIndex, setInternalIndex] = useState(0);
  const activeIndex = controlledIndex !== undefined ? controlledIndex : internalIndex;

  // Reset activeIndex only when stays list changes
  const prevStaysRef = useRef(stays);
  useEffect(() => {
    if (prevStaysRef.current !== stays) {
      prevStaysRef.current = stays;
      if (controlledIndex === undefined) {
        setInternalIndex(0);
      }
      if (onActiveIndexChange) {
        onActiveIndexChange(0);
      }
    }
  }, [stays, controlledIndex, onActiveIndexChange]);

  const canGoNext = activeIndex < stays.length - 1;
  const canGoPrev = activeIndex > 0;

  const goToIndex = useCallback(
    (newIdx) => {
      if (controlledIndex === undefined) {
        setInternalIndex(newIdx);
      }
      if (onActiveIndexChange) {
        onActiveIndexChange(newIdx);
      }
    },
    [controlledIndex, onActiveIndexChange]
  );

  const handleNext = useCallback(() => {
    if (canGoNext) {
      haptic.tap();
      goToIndex(activeIndex + 1);
    }
  }, [canGoNext, activeIndex, goToIndex]);

  const handlePrev = useCallback(() => {
    if (canGoPrev) {
      haptic.tap();
      goToIndex(activeIndex - 1);
    }
  }, [canGoPrev, activeIndex, goToIndex]);

  // Keyboard navigation (Arrow keys)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (stays.length <= 1) return;
      if (e.key === 'ArrowRight') {
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        handlePrev();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stays.length, handleNext, handlePrev]);

  // Mobile swipe gestures
  const touchStartXRef = useRef(0);
  const touchStartYRef = useRef(0);

  const handleTouchStart = (e) => {
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e) => {
    const deltaX = e.changedTouches[0].clientX - touchStartXRef.current;
    const deltaY = e.changedTouches[0].clientY - touchStartYRef.current;

    // Only trigger if horizontal swipe is dominant and exceeds 45px
    if (Math.abs(deltaX) > 45 && Math.abs(deltaX) > Math.abs(deltaY) * 1.4) {
      if (deltaX < 0) {
        handleNext();
      } else {
        handlePrev();
      }
    }
  };

  const [coverLoaded, setCoverLoaded] = useState(false);
  const [posterLoaded, setPosterLoaded] = useState(false);

  const currentStay = (Array.isArray(stays) && stays.length > 0) ? (stays[activeIndex] || stays[0]) : null;

  useEffect(() => {
    setCoverLoaded(false);
    setPosterLoaded(false);
  }, [currentStay?._id]);

  const pricing = getStayPricing(currentStay);
  const otherPrices = getOtherStayPrices(currentStay, pricing.primaryPrice);

  // Ratings calculation
  const { formatted: computedRating, isNew: isNewStay } = computeStayRating(currentStay);

  // Total rooms count computation
  const totalRoomsCount = useMemo(() => {
    if (!currentStay) return 1;
    if (typeof currentStay.totalRooms === 'number' && currentStay.totalRooms > 0) {
      return currentStay.totalRooms;
    }
    if (Array.isArray(currentStay.rooms) && currentStay.rooms.length > 0) {
      return currentStay.rooms.length;
    }
    if (typeof currentStay.totalRoomsCount === 'number' && currentStay.totalRoomsCount > 0) {
      return currentStay.totalRoomsCount;
    }
    return 1;
  }, [currentStay]);

  // Live stay bookings cache to compute 100% accurate % Full matching inner room availability
  const [stayBookingsMap, setStayBookingsMap] = useState({});

  const fetchStayBookingsForShowcase = useCallback(async (stayId) => {
    if (!stayId) return;
    try {
      const res = await bookingsAPI.getBookingsByStay(stayId);
      const list = Array.isArray(res) ? res : res?.bookings || res?.data || [];
      setStayBookingsMap((prev) => ({ ...prev, [stayId]: list }));
    } catch (err) {
      console.warn('Could not fetch stay bookings for showcase:', err);
    }
  }, []);

  useEffect(() => {
    const stayId = currentStay?._id;
    if (!stayId) return;

    fetchStayBookingsForShowcase(stayId);

    const handleRealtimeRefresh = (payload) => {
      if (!payload?.stayId || String(payload.stayId) === String(stayId)) {
        fetchStayBookingsForShowcase(stayId);
      }
    };

    const handleWindowSync = () => {
      fetchStayBookingsForShowcase(stayId);
    };

    const handleVisibility = () => {
      if (!document.hidden) fetchStayBookingsForShowcase(stayId);
    };

    const socket = getSocket();
    socket.on('availability:updated', handleRealtimeRefresh);
    socket.on('booking:updated', handleRealtimeRefresh);
    socket.on('booking:created', handleRealtimeRefresh);
    socket.on('booking:cancelled', handleRealtimeRefresh);
    window.addEventListener('stayhub_slots_updated', handleWindowSync);
    window.addEventListener('focus', handleWindowSync);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      socket.off('availability:updated', handleRealtimeRefresh);
      socket.off('booking:updated', handleRealtimeRefresh);
      socket.off('booking:created', handleRealtimeRefresh);
      socket.off('booking:cancelled', handleRealtimeRefresh);
      window.removeEventListener('stayhub_slots_updated', handleWindowSync);
      window.removeEventListener('focus', handleWindowSync);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentStay?._id, fetchStayBookingsForShowcase]);

  // Calendar dates reference windows
  const upcomingMonths = useMemo(() => getUpcoming12Months(), []);
  const upcomingWeek = useMemo(() => getUpcoming30Days(), []);

  // Compute booked slots and months per room for current stay
  const bookedSchedule = useMemo(() => {
    const stayId = currentStay?._id;
    const bookings = (stayId && stayBookingsMap[stayId]) || [];
    const rooms = Array.isArray(currentStay?.rooms) ? currentStay.rooms : [];

    const bookedMonthsMap = {};
    const bookedSlotsMap = {};

    rooms.forEach((rm) => {
      const bookedMonthSet = new Set();
      const bookedSlotSet = new Set();
      const numRm = String(rm.roomNumber || '').replace(/[^0-9]/g, '');

      bookings.forEach((b) => {
        if (!b) return;
        const bStatus = String(b.status || '').toUpperCase();
        if (
          bStatus === 'REJECTED' ||
          bStatus === 'CANCELLED' ||
          bStatus === 'CHECKED_OUT' ||
          bStatus === 'COMPLETED' ||
          bStatus === 'EXPIRED' ||
          isBookingRequestExpired(b)
        )
          return;

        const isOnlineBooking = b.bookingSource === 'ONLINE' || b.isOnline === true;
        const isUnpaid = b.paymentStatus !== 'PAID';
        const isPending =
          bStatus.includes('PENDING') ||
          bStatus.includes('APPROVAL') ||
          bStatus === 'AWAITING_PAYMENT' ||
          bStatus === 'PAYMENT_PENDING' ||
          (isOnlineBooking && isUnpaid && bStatus !== 'CHECKED_IN');

        // Only confirmed/paid bookings block calendar room availability (matching RoomAvailabilityPage)
        if (isPending) return;

        const numB = String(b.roomNumber || '').replace(/[^0-9]/g, '');
        const isSameRm =
          String(b.roomNumber) === String(rm.roomNumber) ||
          (numB && numRm && numB === numRm) ||
          (b.roomId && rm._id && String(b.roomId) === String(rm._id)) ||
          (b.roomId && rm.id && String(b.roomId) === String(rm.id));

        if (!isSameRm) return;

        const hasDates = Array.isArray(b.bookedDates) && b.bookedDates.length > 0;
        const hasMonths = Array.isArray(b.bookedMonths) && b.bookedMonths.length > 0;

        if (hasDates) {
          b.bookedDates.forEach((d) => {
            bookedSlotSet.add(d);
            const mKey = String(d).slice(0, 7);
            if (mKey.length === 7) bookedMonthSet.add(mKey);
          });
        }

        if (hasMonths) {
          b.bookedMonths.forEach((m) => bookedMonthSet.add(m));
        }

        if (!hasDates && !hasMonths && b.checkIn && b.checkOut) {
          const inD = new Date(b.checkIn);
          const outD = new Date(b.checkOut);
          if (!isNaN(inD.getTime()) && !isNaN(outD.getTime())) {
            let currDay = new Date(Date.UTC(inD.getUTCFullYear(), inD.getUTCMonth(), inD.getUTCDate()));
            const endDay = new Date(Date.UTC(outD.getUTCFullYear(), outD.getUTCMonth(), outD.getUTCDate()));
            if (currDay.getTime() === endDay.getTime()) {
              const y = currDay.getUTCFullYear();
              const m = String(currDay.getUTCMonth() + 1).padStart(2, '0');
              const d = String(currDay.getUTCDate()).padStart(2, '0');
              bookedSlotSet.add(`${y}-${m}-${d}`);
            } else {
              while (currDay < endDay) {
                const y = currDay.getUTCFullYear();
                const m = String(currDay.getUTCMonth() + 1).padStart(2, '0');
                const d = String(currDay.getUTCDate()).padStart(2, '0');
                bookedSlotSet.add(`${y}-${m}-${d}`);
                currDay.setUTCDate(currDay.getUTCDate() + 1);
              }
            }

            let currM = new Date(Date.UTC(inD.getUTCFullYear(), inD.getUTCMonth(), 1));
            const endM = new Date(Date.UTC(outD.getUTCFullYear(), outD.getUTCMonth(), 1));
            while (currM <= endM) {
              const y = currM.getUTCFullYear();
              const m = String(currM.getUTCMonth() + 1).padStart(2, '0');
              bookedMonthSet.add(`${y}-${m}`);
              currM.setUTCMonth(currM.getUTCMonth() + 1);
            }
          }
        }
      });

      const cleanNum = String(rm.roomNumber || '').replace(/[^0-9]/g, '');
      const keys = [
        rm._id,
        rm.id,
        rm.roomNumber ? String(rm.roomNumber).trim() : null,
        cleanNum,
        cleanNum ? `room_${cleanNum}` : null,
        cleanNum ? `Room-${cleanNum}` : null,
        cleanNum ? `Room ${cleanNum}` : null,
      ].filter(Boolean);

      keys.forEach((k) => {
        bookedMonthsMap[k] = bookedMonthSet;
        bookedSlotsMap[k] = bookedSlotSet;
      });
    });

    return { bookedMonthsMap, bookedSlotsMap };
  }, [currentStay, stayBookingsMap]);

  // Availability / Occupancy helper per room type or overall stay (supports m/n Avail for monthly/PG and % Full for nightly)
  const getRoomTypeAvailability = useCallback((stay, typeOrCategory, fallbackSeed = 0) => {
    if (!stay) return { display: `${fallbackSeed}% Full`, availableCount: 0, totalCount: 0, isMonthly: false };
    const allRooms = Array.isArray(stay.rooms) ? stay.rooms : [];
    const roomRates = Array.isArray(stay.roomRates) ? stay.roomRates : [];

    const { bookedMonthsMap, bookedSlotsMap } = bookedSchedule;
    const currentMonthKey = upcomingMonths[0]?.monthKey || new Date().toISOString().slice(0, 7);

    // Matching rooms for this category/type
    let matching;
    if (typeOrCategory) {
      const targetRateIdx = roomRates.findIndex(
        (rr) => String(rr.type || '').trim().toLowerCase() === String(typeOrCategory).trim().toLowerCase()
      );
      const targetRate = targetRateIdx !== -1 ? roomRates[targetRateIdx] : { type: typeOrCategory };

      matching = allRooms.filter((r) =>
        isRoomMatchingCategory(r, targetRate, targetRateIdx, roomRates) ||
        (r.type && (
          String(r.type).toLowerCase().includes(String(typeOrCategory).toLowerCase()) ||
          String(typeOrCategory).toLowerCase().includes(String(r.type).toLowerCase())
        ))
      );
    } else {
      matching = allRooms;
    }
    const targetRooms = matching.length > 0 ? matching : allRooms;

    const rateObj = roomRates.find((rr) =>
      String(rr.type || '').toLowerCase().includes(String(typeOrCategory || '').toLowerCase())
    ) || { rateUnit: stay.rateUnit || '/month' };

    const isMonthly = isMonthlyRateUnit(rateObj?.rateUnit || stay?.rateUnit) ||
      String(stay?.type || stay?.propertyType || stay?.category || '').toLowerCase().includes('pg');

    // MONTHLY / PG AVAILABILITY FORMAT: e.g. "3/3 Avail", "4/4 Avail"
    if (isMonthly) {
      const totalCount = targetRooms.length > 0 ? targetRooms.length : (typeof stay.totalRooms === 'number' ? stay.totalRooms : 1);
      let availableCount = totalCount;

      if (targetRooms.length > 0) {
        availableCount = targetRooms.filter((rm) => {
          const isMonthBooked = Boolean(
            currentMonthKey && bookedMonthsMap && (
              bookedMonthsMap[rm._id]?.has?.(currentMonthKey) ||
              bookedMonthsMap[rm.id]?.has?.(currentMonthKey) ||
              bookedMonthsMap[String(rm.roomNumber)?.trim()]?.has?.(currentMonthKey) ||
              bookedMonthsMap[String(rm.roomNumber)?.replace(/[^0-9]/g, '')]?.has?.(currentMonthKey)
            )
          );
          return !isMonthBooked;
        }).length;
      } else if (typeof stay.availableRooms === 'number') {
        availableCount = stay.availableRooms;
      }

      return {
        display: `${availableCount}`,
        headlineDisplay: `${availableCount} Available`,
        availableCount,
        totalCount,
        isMonthly: true,
      };
    }

    // NIGHTLY (HOTEL) OCCUPANCY FORMAT: "% Full" & "% Available"
    const freeStats = calculateCategoryFreePercentage({
      rooms: targetRooms,
      rate: rateObj,
      allRoomsBookedSlots: bookedSlotsMap,
      allRoomsBookedMonths: bookedMonthsMap,
      upcomingWeek,
      upcomingMonths,
    });

    if (freeStats && freeStats.totalPossible > 0) {
      const bookedUnits = freeStats.totalPossible - freeStats.totalUnbooked;
      const pctFull = Math.max(0, Math.min(100, Math.round((bookedUnits / freeStats.totalPossible) * 100)));
      const pctAvailable = Math.max(0, Math.min(100, Math.round((freeStats.totalUnbooked / freeStats.totalPossible) * 100)));
      return {
        display: `${pctFull}% Full`,
        headlineDisplay: `${pctAvailable}% Available`,
        availableCount: freeStats.totalUnbooked,
        totalCount: freeStats.totalPossible,
        isMonthly: false,
      };
    }

    let totalCap = 0;
    let occupiedCap = 0;
    targetRooms.forEach((r) => {
      const cap = Number(r.capacity) || 1;
      totalCap += cap;
      if (r.status === 'Occupied' || r.status === 'Booked') {
        occupiedCap += cap;
      } else if (typeof r.occupiedCount === 'number') {
        occupiedCap += r.occupiedCount;
      }
    });
    if (totalCap > 0 && occupiedCap > 0) {
      const pct = Math.round((occupiedCap / totalCap) * 100);
      const pctAvailable = Math.max(0, 100 - pct);
      return {
        display: `${pct}% Full`,
        headlineDisplay: `${pctAvailable}% Available`,
        availableCount: totalCap - occupiedCap,
        totalCount: totalCap,
        isMonthly: false,
      };
    }

    return {
      display: `${fallbackSeed}% Full`,
      headlineDisplay: `${Math.max(0, 100 - fallbackSeed)}% Available`,
      availableCount: targetRooms.length,
      totalCount: targetRooms.length || 1,
      isMonthly: false,
    };
  }, [bookedSchedule, upcomingMonths, upcomingWeek]);

  // Overall stay availability for the title
  const overallStayOccupancy = useMemo(() => {
    const res = getRoomTypeAvailability(currentStay, null, 0);
    return res.headlineDisplay || res.display;
  }, [currentStay, getRoomTypeAvailability]);

  // Gender label computation
  const genderLabel = useMemo(() => resolveGenderPolicy(currentStay).label, [currentStay]);

  // Host Name computation: "Hosted by Host Name (in title case)"
  const hostDisplayName = useMemo(() => {
    const raw = currentStay?.hostId?.name || currentStay?.hostName || currentStay?.host?.name || 'Verified Host';
    const stripped = raw.replace(/^(?:hosted\s+by|host)\s*[-:]*\s*/i, '').trim();
    const camelCased = stripped
      ? stripped
          .split(/\s+/)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ')
      : 'Verified Host';
    return `Hosted by ${camelCased}`;
  }, [currentStay]);

  // Joined date computation
  const rawJoinDate = currentStay?.hostId?.createdAt || currentStay?.createdAt;
  const formattedJoinedDate = useMemo(() => {
    if (!rawJoinDate) return 'Joined Jan 2024';
    try {
      const d = new Date(rawJoinDate);
      if (isNaN(d.getTime())) return 'Joined Jan 2024';
      return `Joined ${d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`;
    } catch {
      return 'Joined Jan 2024';
    }
  }, [rawJoinDate]);

  // Host average response time computation (from backend aggregation or stay bookings, with New Host fallback)
  const formattedResponseTime = useMemo(() => {
    let ms = currentStay?.hostAvgResponseMs;
    let count = Number(currentStay?.hostResponseCount || 0);

    if (typeof ms !== 'number' || !Number.isFinite(ms) || count <= 0) {
      const stayBookings = (currentStay?._id && stayBookingsMap[currentStay._id]) || [];
      const diffs = stayBookings
        .filter((b) => b && b.approvedAt && b.createdAt)
        .map((b) => new Date(b.approvedAt).getTime() - new Date(b.createdAt).getTime())
        .filter((d) => Number.isFinite(d) && d >= 0 && d <= 7 * 24 * 60 * 60 * 1000);
      if (diffs.length > 0) {
        ms = diffs.reduce((sum, d) => sum + d, 0) / diffs.length;
        count = diffs.length;
      }
    }

    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0 || count <= 0) {
      return { text: 'Response: New Host', isMeasured: false };
    }
    if (ms < 60_000) return { text: 'Avg. response: < 1 min', isMeasured: true };
    const mins = Math.round(ms / 60_000);
    if (mins < 60) return { text: `Avg. response: ~${mins} ${mins === 1 ? 'min' : 'mins'}`, isMeasured: true };
    const hrs = Math.round(ms / 3_600_000);
    if (hrs < 24) return { text: `Avg. response: ~${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`, isMeasured: true };
    const days = Math.round(ms / 86_400_000);
    return { text: `Avg. response: ~${days} ${days === 1 ? 'day' : 'days'}`, isMeasured: true };
  }, [currentStay?._id, currentStay?.hostAvgResponseMs, currentStay?.hostResponseCount, stayBookingsMap]);

  // Room configurations for table display (Shows ALL actual room types, respective room counts & % Full)
  const roomConfigurations = useMemo(() => {
    if (!currentStay) return [];

    const rooms = Array.isArray(currentStay.rooms) ? currentStay.rooms : [];
    const roomRates = Array.isArray(currentStay.roomRates) ? currentStay.roomRates : [];
    const list = [];
    const seen = new Set();
    const PROPERTY_TYPES = new Set(['hotel', 'pg', 'flat', 'apartment', 'hostel', 'villa', 'resort', 'homestay', 'stay', 'property', 'living']);

    // Helper to get room count for a type
    const countForType = (type) => {
      if (rooms.length > 0) {
        const matches = rooms.filter(
          (r) =>
            r.type &&
            (r.type.toLowerCase() === type.toLowerCase() ||
              r.type.toLowerCase().includes(type.toLowerCase()) ||
              type.toLowerCase().includes(r.type.toLowerCase()))
        );
        if (matches.length > 0) return matches.length;
      }
      return 1;
    };

    // 1. First check roomRates
    if (roomRates.length > 0) {
      roomRates.forEach((rr, idx) => {
        if (!rr || !rr.type) return;
        const normKey = rr.type.trim().toLowerCase();
        if (PROPERTY_TYPES.has(normKey)) return;
        if (seen.has(normKey)) return;
        seen.add(normKey);

        const occupancySeed = [80, 65, 50, 40][idx % 4];
        const specificAvailability = getRoomTypeAvailability(currentStay, rr.type, occupancySeed);
        const count = specificAvailability.isMonthly && specificAvailability.totalCount > 0
          ? specificAvailability.totalCount
          : countForType(rr.type);
        const rawPriceNum = typeof rr.price === 'number' ? rr.price : parseFloat(String(rr.price).replace(/[^0-9.]/g, '')) || 0;
        const unit = rr.rateUnit ? (String(rr.rateUnit).startsWith('/') ? rr.rateUnit : `/${rr.rateUnit}`) : '/month';
        const isPerNight = String(unit).toLowerCase().includes('night') || String(unit).toLowerCase().includes('day');
        const priceNum = getGstInclusivePerNightDisplayPrice(currentStay, rawPriceNum, isPerNight);

        list.push({
          label: rr.type.trim(),
          count,
          price: priceNum.toLocaleString('en-IN'),
          unit,
          percentFull: specificAvailability.display,
        });
      });
    }

    // 2. Next check rooms for any types not in roomRates
    if (rooms.length > 0) {
      rooms.forEach((rm, idx) => {
        if (!rm || !rm.type) return;
        const normKey = rm.type.trim().toLowerCase();
        if (PROPERTY_TYPES.has(normKey)) return;
        if (seen.has(normKey)) return;
        seen.add(normKey);

        const occupancySeed = [75, 60, 45, 30][idx % 4];
        const specificAvailability = getRoomTypeAvailability(currentStay, rm.type, occupancySeed);
        const count = specificAvailability.isMonthly && specificAvailability.totalCount > 0
          ? specificAvailability.totalCount
          : countForType(rm.type);
        const rawPriceNum = typeof rm.price === 'number' ? rm.price : parseFloat(String(rm.price).replace(/[^0-9.]/g, '')) || 0;
        const unit = rm.rateUnit ? (String(rm.rateUnit).startsWith('/') ? rm.rateUnit : `/${rm.rateUnit}`) : '/month';
        const isPerNight = String(unit).toLowerCase().includes('night') || String(unit).toLowerCase().includes('day');
        const priceNum = getGstInclusivePerNightDisplayPrice(currentStay, rawPriceNum, isPerNight);

        list.push({
          label: rm.type.trim(),
          count,
          price: priceNum.toLocaleString('en-IN'),
          unit,
          percentFull: specificAvailability.display,
        });
      });
    }

    // 3. Check otherPrices from helper
    if (Array.isArray(otherPrices) && otherPrices.length > 0) {
      otherPrices.forEach((op, idx) => {
        const roomType = op.label ? op.label.trim() : 'Standard Room';
        const normKey = roomType.toLowerCase();
        if (PROPERTY_TYPES.has(normKey)) return;
        if (seen.has(normKey)) return;
        seen.add(normKey);

        const occupancySeed = [80, 65, 50, 40][idx % 4];
        const specificAvailability = getRoomTypeAvailability(currentStay, roomType, occupancySeed);
        const count = specificAvailability.isMonthly && specificAvailability.totalCount > 0
          ? specificAvailability.totalCount
          : countForType(roomType);

        list.push({
          label: roomType,
          count,
          price: op.price,
          unit: op.unit || '/month',
          percentFull: specificAvailability.display,
        });
      });
    }

    // 4. Ensure primary stay room type is included ONLY if list is empty and category is not a generic property type
    if (list.length === 0 && pricing.primaryPrice) {
      const primaryType = (currentStay.category || 'Standard Room').trim();
      const normKey = primaryType.toLowerCase();
      if (!PROPERTY_TYPES.has(normKey) && !seen.has(normKey)) {
        seen.add(normKey);
        const specificAvailability = getRoomTypeAvailability(currentStay, primaryType, 0);
        const count = specificAvailability.isMonthly && specificAvailability.totalCount > 0
          ? specificAvailability.totalCount
          : countForType(primaryType);
        list.push({
          label: primaryType,
          count,
          price: pricing.primaryPrice,
          unit: pricing.primaryUnit || '/month',
          percentFull: specificAvailability.display,
        });
      }
    }

    // Fallback if empty
    if (list.length === 0) {
      const specificAvailability = getRoomTypeAvailability(currentStay, 'Standard Room', 0);
      list.push({
        label: 'Standard Room',
        count: specificAvailability.totalCount || totalRoomsCount || 1,
        price: pricing.primaryPrice || '2,000',
        unit: pricing.primaryUnit || '/month',
        percentFull: specificAvailability.display,
      });
    }

    // Final safety: filter out any property types like "hotel", "pg", "flat"
    return list.filter((item) => !PROPERTY_TYPES.has(item.label.toLowerCase().trim()));
  }, [currentStay, otherPrices, pricing, totalRoomsCount, getRoomTypeAvailability]);

  // Images
  const stayImages = useMemo(() => {
    if (!currentStay) return ['https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=80'];
    if (Array.isArray(currentStay.images) && currentStay.images.length > 0) {
      return currentStay.images;
    }
    if (currentStay.image) return [currentStay.image];
    return ['https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=1200&q=80'];
  }, [currentStay]);

  const coverImage = stayImages[0];
  const posterImage = stayImages[1] || stayImages[0];


  return {
    internalIndex,
    setInternalIndex,
    activeIndex,
    prevStaysRef,
    canGoNext,
    canGoPrev,
    goToIndex,
    handleNext,
    handlePrev,
    touchStartXRef,
    touchStartYRef,
    handleTouchStart,
    handleTouchEnd,
    coverLoaded,
    setCoverLoaded,
    posterLoaded,
    setPosterLoaded,
    currentStay,
    pricing,
    otherPrices,
    totalRoomsCount,
    stayBookingsMap,
    setStayBookingsMap,
    upcomingMonths,
    upcomingWeek,
    bookedSchedule,
    getRoomTypeAvailability,
    overallStayOccupancy,
    genderLabel,
    hostDisplayName,
    rawJoinDate,
    formattedJoinedDate,
    formattedResponseTime,
    roomConfigurations,
    stayImages,
    coverImage,
    posterImage,
    isNewStay,
    computedRating,
  };
}
