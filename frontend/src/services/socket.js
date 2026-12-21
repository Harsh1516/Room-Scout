import { io } from 'socket.io-client';
import { API_BASE_URL } from './api';

let socketInstance = null;
let currentAuthPayload = null;

const SOCKET_SERVER_URL = API_BASE_URL.replace(/\/api\/?$/, '');

/**
 * Initializes and returns the shared Socket.io client instance.
 */
export function getSocket() {
  if (socketInstance) return socketInstance;

  socketInstance = io(SOCKET_SERVER_URL, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: 15,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    autoConnect: true,
  });

  socketInstance.on('connect', () => {
    // Re-authenticate on connect / reconnect
    if (currentAuthPayload) {
      socketInstance.emit('authenticate', currentAuthPayload);
    } else {
      // Auto-extract from localStorage
      try {
        const token = localStorage.getItem('stayin_token') || localStorage.getItem('stayhub_jwt_token');
        const rawUser = localStorage.getItem('stayin_user') || localStorage.getItem('stayhub_auth_user');
        const user = rawUser ? JSON.parse(rawUser) : null;
        if (user || token) {
          authenticateSocket(user);
        }
      } catch {
        /* ignore */
      }
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('stayhub_socket_reconnected'));
    }
  });

  return socketInstance;
}

/**
 * Resets socket authentication and disconnects from private rooms on logout.
 */
export function resetSocketAuth() {
  currentAuthPayload = null;
  if (socketInstance) {
    try {
      socketInstance.disconnect();
    } catch {
      /* ignore */
    }
    socketInstance = null;
  }
}

/**
 * Authenticates the socket connection with the logged-in user / host credentials.
 * Passing null clears private rooms and resets the socket session.
 */
export function authenticateSocket(user) {
  const token = localStorage.getItem('stayin_token') || localStorage.getItem('stayhub_jwt_token');
  const adminKey = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('stayin_admin_key') : null;

  if (!user && !token && !adminKey) {
    resetSocketAuth();
    return;
  }

  const socket = getSocket();
  currentAuthPayload = {
    token: token || null,
    email: user?.email || '',
    userId: user?._id || user?.id || '',
    role: user?.role || (adminKey ? 'admin' : 'guest'),
    isAdmin: Boolean(adminKey || user?.role === 'admin' || user?.isAdmin),
  };

  if (socket.connected) {
    socket.emit('authenticate', currentAuthPayload);
  }
}

/**
 * Subscribes to a socket event and returns an unsubscribe function.
 */
export function onSocketEvent(eventName, callback) {
  const socket = getSocket();
  socket.on(eventName, callback);

  return () => {
    socket.off(eventName, callback);
  };
}

/**
 * Custom React hook to subscribe to real-time events.
 */
import { useEffect } from 'react';

export function useSocketEvent(eventName, callback) {
  useEffect(() => {
    if (!eventName || typeof callback !== 'function') return;
    const socket = getSocket();
    socket.on(eventName, callback);

    return () => {
      socket.off(eventName, callback);
    };
  }, [eventName, callback]);
}
