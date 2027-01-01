import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { bookingsAPI } from '../services/api';
import { useAuth } from './AuthContext';
import { getSocket } from '../services/socket';

const BookingsContext = createContext();

export function BookingsProvider({ children }) {
 const { isAuthenticated, user } = useAuth();
 const userId = user?._id || '';
 const userEmail = user?.email || '';
 const hasUserIdentity = Boolean(isAuthenticated && (userId || userEmail));

 const [isBookingsOpen, setIsBookingsOpen] = useState(false);
 const [loading, setLoading] = useState(false);
 const [bookings, setBookings] = useState([]);
 const lastFetchAtRef = useRef(0);
 const fetchSeqRef = useRef(0);
 const activeIdentityRef = useRef('');
 const currentIdentityKey = hasUserIdentity ? `${String(userId)}|${String(userEmail).toLowerCase().trim()}` : '';

 // Clear legacy localStorage keys to ensure bookings are strictly in the database
 useEffect(() => {
 try {
 if (typeof window !== 'undefined') {
 Object.keys(localStorage).forEach((key) => {
 if (key.startsWith('mal_practice_bookings')) {
 localStorage.removeItem(key);
 }
 });
 }
 } catch {
 // ignore
 }
 }, []);

 const fetchBookings = useCallback(async (force = false) => {
 if (!hasUserIdentity) {
 fetchSeqRef.current += 1;
 activeIdentityRef.current = '';
 lastFetchAtRef.current = 0;
 setBookings([]);
 try {
 sessionStorage.removeItem('stayhub_recent_bookings');
 } catch {
 // ignore
 }
 return;
 }

 const now = Date.now();
 if (!force && lastFetchAtRef.current > 0 && now - lastFetchAtRef.current < 30 * 1000) {
 return;
 }

 const requestSeq = ++fetchSeqRef.current;
 const requestIdentity = currentIdentityKey;
 activeIdentityRef.current = requestIdentity;

 setLoading(true);
 try {
 const res = await bookingsAPI.getMyBookings();
 if (requestSeq !== fetchSeqRef.current || activeIdentityRef.current !== requestIdentity) {
 return;
 }
 // Handle both direct array and backend envelope { success: true, bookings: [...] }
 const list = Array.isArray(res)
 ? res
 : (Array.isArray(res?.bookings) ? res.bookings : (Array.isArray(res?.data) ? res.data : []));

 let recentFallback = [];
 try {
 recentFallback = JSON.parse(sessionStorage.getItem('stayhub_recent_bookings') || '[]');
 } catch {
 // ignore storage parse error
 }

 const normalizedUserId = String(userId || '').trim();
 const normalizedUserEmail = String(userEmail || '').toLowerCase().trim();
 const ownedRecent = (Array.isArray(recentFallback) ? recentFallback : []).filter((rb) => {
 if (!rb) return false;
 const rbUserId = String(rb.userId?._id || rb.userId || '').trim();
 const rbEmail = String(rb.email || '').toLowerCase().trim();
 if (normalizedUserId && rbUserId && rbUserId === normalizedUserId) return true;
 if (normalizedUserEmail && rbEmail && rbEmail === normalizedUserEmail) return true;
 return false;
 });

 const map = new Map();
 list.forEach((b) => {
 const k = String(b.bookingReferenceId || b._id || '');
 if (k) map.set(k, b);
 });

 // Merge only current user's recent bookings that haven't been indexed by DB query yet
 const combined = [...list];
 ownedRecent.forEach((rb) => {
 const rk = String(rb.bookingReferenceId || rb._id || '');
 if (rk && !map.has(rk)) {
 combined.push(rb);
 map.set(rk, rb);
 }
 });

 lastFetchAtRef.current = Date.now();
 setBookings(combined);
 } catch (err) {
 console.warn('Failed to fetch personal bookings from database:', err);
 } finally {
 if (requestSeq === fetchSeqRef.current) {
 setLoading(false);
 }
 }
 }, [hasUserIdentity, currentIdentityKey, userId, userEmail]);

 // Whenever authenticated identity changes (login, logout, account switch), clear stale state and fetch fresh database records
 useEffect(() => {
 let cancelled = false;
 fetchSeqRef.current += 1;
 lastFetchAtRef.current = 0;
 Promise.resolve().then(() => {
 if (!cancelled) {
 setBookings([]);
 fetchBookings(true);
 }
 });
 return () => {
 cancelled = true;
 };
 }, [fetchBookings, userId, userEmail]);

 // Refresh bookings whenever the Booked Places drawer is opened (skip if refreshed within 5s)
 useEffect(() => {
 if (!isBookingsOpen || !hasUserIdentity) return undefined;
 if (Date.now() - lastFetchAtRef.current < 5 * 1000) return undefined;
 let cancelled = false;
 Promise.resolve().then(() => {
 if (!cancelled) fetchBookings(true);
 });
 return () => {
 cancelled = true;
 };
 }, [isBookingsOpen, hasUserIdentity, fetchBookings]);

  // Real-time synchronization across WebSockets, tabs, and host actions (approvals/rejections/payments)
  useEffect(() => {
    if (!hasUserIdentity) return;

    const handleSync = () => {
      fetchBookings(true);
    };

    const handleFocus = () => {
      if (typeof window !== 'undefined' && window.location.pathname.startsWith('/host/upload')) return;
      fetchBookings(false);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (typeof window !== 'undefined' && window.location.pathname.startsWith('/host/upload')) return;
        fetchBookings(false);
      }
    };

    // ── Instant 0ms WebSocket Real-Time Listeners ──
    const socket = getSocket();
    const onRealtimeBookingChange = (payload) => {
      if (payload && (payload.booking || payload.bookingId || payload.bookingReferenceId)) {
        const targetIds = new Set(
          [
            payload.booking?._id,
            payload.booking?.bookingReferenceId,
            payload.bookingId,
            payload.bookingReferenceId,
          ]
            .filter(Boolean)
            .map(String)
        );
        if (targetIds.size > 0) {
          setBookings((prev) =>
            prev.map((item) => {
              const itemId = String(item._id || '');
              const itemRef = String(item.bookingReferenceId || '');
              if (!targetIds.has(itemId) && !targetIds.has(itemRef)) return item;
              return {
                ...item,
                ...(payload.booking || {}),
                status: payload.status || payload.booking?.status || item.status,
                paymentStatus: payload.paymentStatus || payload.booking?.paymentStatus || item.paymentStatus,
                paymentDeadline:
                  payload.paymentDeadline !== undefined
                    ? payload.paymentDeadline
                    : payload.booking?.paymentDeadline !== undefined
                    ? payload.booking.paymentDeadline
                    : item.paymentDeadline,
              };
            })
          );
        }
      }
      fetchBookings(true);
      window.dispatchEvent(new CustomEvent('stayhub_my_bookings_updated', { detail: payload }));
    };

    socket.on('booking:status_changed', onRealtimeBookingChange);
    socket.on('booking:confirmed', onRealtimeBookingChange);
    socket.on('booking:checked_out', onRealtimeBookingChange);
    socket.on('payment:status_updated', onRealtimeBookingChange);
    socket.on('payment:verified', onRealtimeBookingChange);
    socket.on('payment:rejected', onRealtimeBookingChange);

    window.addEventListener('stayhub_slots_updated', handleSync);
    window.addEventListener('stayhub_rooms_updated', handleSync);
    window.addEventListener('stayhub_my_bookings_updated', handleSync);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Fallback heartbeat poll (safe relaxed interval since sockets handle instant 0ms updates)
    const pollInterval = setInterval(() => {
      if (document.hidden) return;
      fetchBookings(false);
    }, isBookingsOpen ? 20000 : 60000);

    let bc = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('stayhub_live_channel');
        bc.onmessage = () => {
          fetchBookings(true);
        };
      }
    } catch {
      // ignore BroadcastChannel errors
    }

    return () => {
      socket.off('booking:status_changed', onRealtimeBookingChange);
      socket.off('booking:confirmed', onRealtimeBookingChange);
      socket.off('booking:checked_out', onRealtimeBookingChange);
      socket.off('payment:status_updated', onRealtimeBookingChange);
      socket.off('payment:verified', onRealtimeBookingChange);
      socket.off('payment:rejected', onRealtimeBookingChange);
      window.removeEventListener('stayhub_slots_updated', handleSync);
      window.removeEventListener('stayhub_rooms_updated', handleSync);
      window.removeEventListener('stayhub_my_bookings_updated', handleSync);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(pollInterval);
      if (bc) {
        try {
          bc.close();
        } catch {
          // ignore
        }
      }
    };
  }, [hasUserIdentity, isBookingsOpen, fetchBookings]);

 const addBooking = (newBooking) => {
 if (!newBooking) return;

 try {
 const existingRecent = JSON.parse(sessionStorage.getItem('stayhub_recent_bookings') || '[]');
 const updatedRecent = [
 newBooking,
 ...existingRecent.filter(
 (b) =>
 String(b.bookingReferenceId || b._id || '') !==
 String(newBooking.bookingReferenceId || newBooking._id || '')
 ),
 ].slice(0, 10);
 sessionStorage.setItem('stayhub_recent_bookings', JSON.stringify(updatedRecent));
 } catch {
 // ignore storage error
 }

 const resolveStayId = (item) =>
 String(item?.stayId?._id || item?.stayId || item?.stay?._id || item?.stay || '');

 const newStayId = resolveStayId(newBooking);
 const newRoomNum = String(newBooking.roomNumber || '').trim();
 const newRefId = String(newBooking.bookingReferenceId || newBooking._id || '');

 setBookings((prev) => {
 // Prevent duplicate booking entry in state
 const isDuplicate = prev.some((b) => {
 const existingStayId = resolveStayId(b);
 const existingRoomNum = String(b.roomNumber || '').trim();
 const existingRefId = String(b.bookingReferenceId || b._id || '');

 if (newRefId && existingRefId && newRefId === existingRefId) return true;
 const bStatus = String(b?.status || '').toUpperCase();
 if (bStatus === 'CHECKED_OUT' || bStatus === 'COMPLETED' || bStatus === 'CANCELLED' || bStatus === 'REJECTED') {
 return false;
 }
 return (
 existingStayId === newStayId &&
 existingRoomNum === newRoomNum &&
 b.checkIn === newBooking.checkIn
 );
 });

 if (isDuplicate) {
 return prev;
 }
 return [newBooking, ...prev];
 });
 };

 const updateBookingStatus = async (bookingId, status) => {
 setBookings((prev) =>
 prev.map((b) => {
 if (String(b._id || b.bookingReferenceId) === String(bookingId)) {
 return { ...b, status };
 }
 return b;
 })
 );

 try {
 await bookingsAPI.updateBookingStatus(bookingId, { status });
 } catch (err) {
 console.error('Failed to sync booking status to database:', err);
 fetchBookings(true);
 }
 };

 const deleteBooking = async (bookingId) => {
 if (!bookingId) return false;
 const strBookingId = String(bookingId);

 try {
 const existingRecent = JSON.parse(sessionStorage.getItem('stayhub_recent_bookings') || '[]');
 const updatedRecent = existingRecent.filter(
 (b) =>
 String(b._id || b.bookingReferenceId || b.slotBookingId || '') !== strBookingId
 );
 sessionStorage.setItem('stayhub_recent_bookings', JSON.stringify(updatedRecent));
 } catch {
 // ignore storage error
 }

 // Keep snapshot for state rollback if deletion fails
 const prevBookings = [...bookings];

 // Optimistically remove from state across all possible booking identifier fields
 setBookings((prev) =>
 prev.filter((b) => {
 const bId = b._id ? (typeof b._id === 'object' ? String(b._id._id || b._id) : String(b._id)) : '';
 const bRef = b.bookingReferenceId ? String(b.bookingReferenceId) : '';
 const bSlot = b.slotBookingId ? String(b.slotBookingId) : '';
 return (
 bId !== strBookingId &&
 bRef !== strBookingId &&
 bSlot !== strBookingId
 );
 })
 );

 try {
 await bookingsAPI.deleteBooking(bookingId);
 window.dispatchEvent(new Event('stayhub_slots_updated'));
 return true;
 } catch (err) {
 console.error('Failed to delete booking from database:', err);
 // Rollback to prior state
 setBookings(prevBookings);
 fetchBookings(true);
 throw err;
 }
 };

 return (
 <BookingsContext.Provider
 value={{
 bookings,
 isBookingsOpen,
 setIsBookingsOpen,
 addBooking,
 updateBookingStatus,
 deleteBooking,
 refreshBookings: fetchBookings,
 loading,
 }}
 >
 {children}
 </BookingsContext.Provider>
 );
}

export function useBookings() {
 const context = useContext(BookingsContext);
 if (!context) {
 throw new Error('useBookings must be used within a BookingsProvider');
 }
 return context;
}

export default BookingsProvider;