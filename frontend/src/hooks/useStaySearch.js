import { computeStayRating } from '../utils/ratingUtils';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { staysAPI } from '../services/api';
import { getSocket } from '../services/socket';

// In-memory module cache for instant transitions (Stale-While-Revalidate)
let memoryCacheStays = null;
let lastFetchTimestamp = 0;
const CACHE_TTL_MS = 60 * 1000; // 1 minute TTL

// Helper: Safely convert mixed prices (e.g. 4000, "4000", "₹4,000") to numeric values
const parseNumericPrice = (priceVal) => {
 if (typeof priceVal === 'number' && !isNaN(priceVal)) return priceVal;
 return parseInt(String(priceVal || 0).replace(/[^0-9]/g, ''), 10) || 0;
};

// Helper: Resolve measurable host average response time (ms); unmeasured hosts sort after measured ones
const getHostResponseTimeMs = (stay) => {
 const ms = stay?.hostAvgResponseMs;
 const count = Number(stay?.hostResponseCount || 0);
 if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 && count > 0) {
 return ms;
 }
 return Number.POSITIVE_INFINITY;
};

export function useStaySearch() {
 const location = useLocation();
 const isSearchRoute = location.pathname.startsWith('/search');
 const [allStays, setAllStays] = useState(() => {
 if (memoryCacheStays && Array.isArray(memoryCacheStays)) {
 return memoryCacheStays;
 }
 try {
 const cached =
 sessionStorage.getItem('stayin_stays_cache') ||
 sessionStorage.getItem('stayhub_stays_cache');
 if (cached) {
 const parsed = JSON.parse(cached);
 if (Array.isArray(parsed) && parsed.length > 0) {
 memoryCacheStays = parsed;
 return parsed;
 }
 }
 } catch {
 // ignore
 }
 return [];
 });

 const [isLoadingStays, setIsLoadingStays] = useState(
 () => !memoryCacheStays || memoryCacheStays.length === 0
 );
 const [isBackgroundRefreshing, setIsBackgroundRefreshing] = useState(false);

 // Pagination state
 const [currentPage, setCurrentPage] = useState(1);
 const [itemsPerPage, setItemsPerPage] = useState(8);

 const [filters, setFilters] = useState({
 query: '',
 location: '',
 type: 'All',
 gender: 'All',
 when: '',
 who: '',
 checkIn: '',
 checkOut: '',
 minPrice: null,
 maxPrice: null,
 minRating: 0,
 selectedAmenities: [],
 sortOrder: 'price-desc',
 });
 const [availableStayIdsForDates, setAvailableStayIdsForDates] = useState(null);

 // Fetch verified host stays from backend database API with SWR
 const fetchStaysFromAPI = useCallback(async (isForced = false) => {
 const now = Date.now();
 const isCacheFresh = memoryCacheStays && now - lastFetchTimestamp < CACHE_TTL_MS;

 if (isCacheFresh && !isForced) {
 setIsLoadingStays(false);
 return;
 }

 if (memoryCacheStays && memoryCacheStays.length > 0) {
 setIsBackgroundRefreshing(true);
 } else {
 setIsLoadingStays(true);
 }

 try {
 const data = await staysAPI.getStays();
 let staysList = [];

 if (Array.isArray(data)) {
 staysList = data;
 } else if (data && Array.isArray(data.stays)) {
 staysList = data.stays;
 }

 memoryCacheStays = staysList;
 lastFetchTimestamp = Date.now();
 setAllStays(staysList);

 try {
 sessionStorage.setItem('stayin_stays_cache', JSON.stringify(staysList));
 sessionStorage.removeItem('stayhub_stays_cache');
 } catch {
 // quota exceeded or private browsing
 }
 } catch (e) {
 console.warn('API stay fetch warning:', e.message);
 if (!memoryCacheStays) {
 setAllStays([]);
 }
 } finally {
 setIsLoadingStays(false);
 setIsBackgroundRefreshing(false);
 }
 }, []);

  useEffect(() => {
    let cancelled = false;
    let idleTimerId = null;

    const runInitialFetch = () => {
      if (!cancelled) {
        fetchStaysFromAPI();
      }
    };

    if (isSearchRoute || (memoryCacheStays && memoryCacheStays.length > 0)) {
      Promise.resolve().then(runInitialFetch);
    } else {
      // Defer background catalog warm-up on landing routes so RecentlyAdded & public-stats load first
      idleTimerId = window.setTimeout(runInitialFetch, 900);
    }

    const handleForceSync = () => {
      memoryCacheStays = null;
      lastFetchTimestamp = 0;
      fetchStaysFromAPI(true);
    };

    const handlePassiveSync = () => {
      fetchStaysFromAPI(false);
    };

    // ── Instant 0ms WebSocket Real-Time Listener ──
    const socket = getSocket();
    const handleRealtimeStaySync = () => {
      handleForceSync();
    };

    socket.on('stay:updated', handleRealtimeStaySync);
    socket.on('stay:availability_changed', handleRealtimeStaySync);
    socket.on('host:approved', handleRealtimeStaySync);

    window.addEventListener('stayhub_rooms_updated', handleForceSync);
    window.addEventListener('stayhub_admin_sync', handleForceSync);
    window.addEventListener('focus', handlePassiveSync);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') handlePassiveSync();
    };
    document.addEventListener('visibilitychange', handleVisibility);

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
      cancelled = true;
      if (idleTimerId !== null) window.clearTimeout(idleTimerId);
      socket.off('stay:updated', handleRealtimeStaySync);
      socket.off('stay:availability_changed', handleRealtimeStaySync);
      socket.off('host:approved', handleRealtimeStaySync);
      window.removeEventListener('stayhub_rooms_updated', handleForceSync);
      window.removeEventListener('stayhub_admin_sync', handleForceSync);
      window.removeEventListener('focus', handlePassiveSync);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (bc) bc.close();
    };
  }, [fetchStaysFromAPI, isSearchRoute]);

 // Insert or update newly published stay directly in state & memory cache
 const addNewStay = (newStay) => {
 if (!newStay) return;
 const newId = String(newStay._id);

 setAllStays((prev) => {
 const exists = prev.some((s) => String(s._id) === newId);
 let updated;
 if (exists) {
 updated = prev.map((s) => (String(s._id) === newId ? { ...s, ...newStay } : s));
 } else {
 updated = [newStay, ...prev];
 }
 memoryCacheStays = updated;
 return updated;
 });
 };

 const handleSearchSubmit = (searchData = {}) => {
 const rawLocation = searchData.location || '';
 const cleanLocation =
 rawLocation.toLowerCase().includes('enter location') ||
 rawLocation.toLowerCase().includes('all locations')
 ? ''
 : rawLocation.trim().toLowerCase();

 setFilters((prev) => ({
 ...prev,
 query: (searchData.query || '').toLowerCase().trim(),
 location: cleanLocation,
 type: searchData.type || prev.type || 'All',
 gender: searchData.gender || prev.gender || 'All',
 when: searchData.when || prev.when || '',
 who: searchData.who || prev.who || '',
 checkIn: searchData.checkIn !== undefined ? searchData.checkIn : prev.checkIn,
 checkOut: searchData.checkOut !== undefined ? searchData.checkOut : prev.checkOut,
 minPrice:
 searchData.minPrice !== undefined && searchData.minPrice !== null
 ? Number(searchData.minPrice)
 : prev.minPrice,
 maxPrice:
 searchData.maxPrice !== undefined && searchData.maxPrice !== null
 ? Number(searchData.maxPrice)
 : prev.maxPrice,
 }));
 setCurrentPage(1);
 };

 const setCategoryFilter = (type) => {
 setFilters((prev) => ({ ...prev, type }));
 setCurrentPage(1);
 };

 const setGenderFilter = (gender) => {
 setFilters((prev) => ({ ...prev, gender }));
 setCurrentPage(1);
 };

 const setSortOrder = (sortOrder) => {
 setFilters((prev) => ({ ...prev, sortOrder }));
 };

 const setMinRating = (minRating) => {
 setFilters((prev) => ({ ...prev, minRating }));
 setCurrentPage(1);
 };

 const setPriceRange = (min, max) => {
 setFilters((prev) => ({ ...prev, minPrice: min, maxPrice: max }));
 setCurrentPage(1);
 };

 const toggleAmenity = (amenity) => {
 setFilters((prev) => {
 const exists = prev.selectedAmenities.includes(amenity);
 return {
 ...prev,
 selectedAmenities: exists
 ? prev.selectedAmenities.filter((a) => a !== amenity)
 : [...prev.selectedAmenities, amenity],
 };
 });
 setCurrentPage(1);
 };

 const resetFilters = () => {
 setFilters({
 query: '',
 location: '',
 type: 'All',
 gender: 'All',
 when: '',
 who: '',
 checkIn: '',
 checkOut: '',
 minPrice: null,
 maxPrice: null,
 minRating: 0,
 selectedAmenities: [],
 sortOrder: 'price-desc',
 });
 setCurrentPage(1);
 };

 // Fetch date-range availability IDs whenever checkIn & checkOut are both set (per-night stays)
 useEffect(() => {
 const inStr = String(filters.checkIn || '').trim();
 const outStr = String(filters.checkOut || '').trim();
 if (!inStr || !outStr || inStr >= outStr) {
 setAvailableStayIdsForDates(null);
 return;
 }
 let cancelled = false;
 staysAPI
 .getStays({ checkIn: inStr, checkOut: outStr })
 .then((data) => {
 if (cancelled) return;
 const list = Array.isArray(data) ? data : Array.isArray(data?.stays) ? data.stays : [];
 setAvailableStayIdsForDates(new Set(list.map((s) => String(s._id))));
 })
 .catch(() => {
 if (!cancelled) setAvailableStayIdsForDates(null);
 });
 return () => {
 cancelled = true;
 };
 }, [filters.checkIn, filters.checkOut]);

 // Compute filtered & sorted stays
 const filteredStays = useMemo(() => {
 let result = allStays.filter((stay) => {
 if (availableStayIdsForDates instanceof Set && !availableStayIdsForDates.has(String(stay._id))) {
 return false;
 }
 // 1. Location match
 const stayLoc = (stay.location || '').toLowerCase();
 const stayCity = (stay.city || '').toLowerCase();
 const stayAddress = (stay.address || '').toLowerCase();

 const matchesLocation =
 !filters.location ||
 stayLoc.includes(filters.location) ||
 stayCity.includes(filters.location) ||
 stayAddress.includes(filters.location);

 // 2. Type / Category match
 const stayType = (stay.type || stay.propertyType || '').toLowerCase();
 const targetType = (filters.type || '').toLowerCase();
 const matchesType =
 !filters.type ||
 filters.type === 'All' ||
 filters.type === 'All Types' ||
 stayType === targetType ||
 (targetType === 'stays & villas' && (stayType === 'villa' || stayType === 'resort')) ||
 (targetType === 'flat' && (stayType === 'flat' || stayType === 'apartment')) ||
 (targetType === 'homestay' && (stayType === 'homestay' || stayType === 'home stay' || stayType === 'home_stay')) ||
 (targetType === 'independent room' && (stayType === 'independent room' || stayType === 'independent' || stayType.includes('independent')));

 // 3. Gender / Occupancy match
 const stayGender = (stay.genderType || '').toLowerCase();
 const stayTitle = (stay.title || '').toLowerCase();
 const allTags = [
 ...(Array.isArray(stay.tags) ? stay.tags : []),
 ...(Array.isArray(stay.facilities) ? stay.facilities : []),
 ];

 const matchesGender =
 filters.gender === 'All' ||
 stayGender === filters.gender.toLowerCase() ||
 stayGender === 'both' ||
 stayGender === 'unisex' ||
 (filters.gender.toLowerCase() === 'male' && (stayGender === 'boys' || stayGender === 'male')) ||
 (filters.gender.toLowerCase() === 'female' && (stayGender === 'girls' || stayGender === 'female')) ||
 (filters.gender.toLowerCase() === 'boys' && (stayGender === 'boys' || stayGender === 'male')) ||
 (filters.gender.toLowerCase() === 'girls' && (stayGender === 'girls' || stayGender === 'female')) ||
 stayTitle.includes(filters.gender.toLowerCase()) ||
 allTags.some((t) => t.toLowerCase().includes(filters.gender.toLowerCase()));

 // 4. Price match (with safe string- stripping)
 const stayPrice = parseNumericPrice(stay.price);
 const matchesMinPrice = filters.minPrice === null || stayPrice >= filters.minPrice;
 const matchesMaxPrice = filters.maxPrice === null || stayPrice <= filters.maxPrice;
 const matchesPrice = matchesMinPrice && matchesMaxPrice;

 // 5. Rating match
 const stayRatingVal = computeStayRating(stay).rating;
 const matchesRating = (Number(filters.minRating) || 0) <= 0 || stayRatingVal >= filters.minRating;

 // 6. Amenities match (checks both facilities and tags)
 const matchesAmenities =
 filters.selectedAmenities.length === 0 ||
 filters.selectedAmenities.every((amenity) =>
 allTags.some((t) => t.toLowerCase().includes(amenity.toLowerCase()))
 );

 // 7. Text Query match
 const matchesQuery =
 !filters.query ||
 stayTitle.includes(filters.query) ||
 stayLoc.includes(filters.query) ||
 stayCity.includes(filters.query) ||
 stayAddress.includes(filters.query) ||
 stayType.includes(filters.query);

 return (
 matchesLocation &&
 matchesType &&
 matchesGender &&
 matchesPrice &&
 matchesRating &&
 matchesAmenities &&
 matchesQuery
 );
 });

 // Apply Sorting (Compulsory priority: fastest host response time first)
 return result.sort((a, b) => {
 const respA = getHostResponseTimeMs(a);
 const respB = getHostResponseTimeMs(b);
 if (respA !== respB) {
 return respA - respB;
 }

 const priceA = parseNumericPrice(a.price);
 const priceB = parseNumericPrice(b.price);

 if (filters.sortOrder === 'price-asc') {
 return priceA - priceB;
 } else if (filters.sortOrder === 'rating-desc') {
 const statsB = computeStayRating(b);
 const statsA = computeStayRating(a);
 return (statsB.numeric - statsA.numeric) || (statsB.reviewsCount - statsA.reviewsCount);
 } else if (filters.sortOrder === 'title-asc') {
 return (a.title || '').localeCompare(b.title || '');
 } else if (filters.sortOrder === 'recent') {
 const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
 const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
 return timeB - timeA;
 } else {
 // Default: price-desc
 return priceB - priceA;
 }
 });
 }, [allStays, filters, availableStayIdsForDates]);

 // Paginated stays slice
 const totalCount = filteredStays.length;
 const totalPages = Math.ceil(totalCount / itemsPerPage) || 1;
 const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

 const paginatedStays = useMemo(() => {
 const startIndex = (safeCurrentPage - 1) * itemsPerPage;
 return filteredStays.slice(startIndex, startIndex + itemsPerPage);
 }, [filteredStays, safeCurrentPage, itemsPerPage]);

 return {
 allStays,
 filters,
 handleSearchSubmit,
 setCategoryFilter,
 setGenderFilter,
 setSortOrder,
 setMinRating,
 setPriceRange,
 toggleAmenity,
 resetFilters,
 filteredStays,
 paginatedStays,
 pagination: {
 currentPage: safeCurrentPage,
 setCurrentPage,
 itemsPerPage,
 setItemsPerPage,
 totalPages,
 totalCount,
 },
 addNewStay,
 isLoadingStays,
 isBackgroundRefreshing,
 refetchStays: () => fetchStaysFromAPI(true),
 };
}

export default useStaySearch;