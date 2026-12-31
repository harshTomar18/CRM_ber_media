import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import { apiClient, setAccessToken, getAccessToken, setAuthFailureHandler } from '../../services/api/apiClient';
import { useToast } from './ToastProvider';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState([]);
  const [socketConnected, setSocketConnected] = useState(false);

  const socketRef = useRef(null);
  const listenersRef = useRef(new Set());

  const notifySubscribers = useCallback((eventType, payload) => {
    listenersRef.current.forEach((cb) => {
      try {
        cb(eventType, payload);
      } catch {
        // ignore subscriber errors
      }
    });
  }, []);

  const subscribeNotifications = useCallback((cb) => {
    listenersRef.current.add(cb);
    return () => {
      listenersRef.current.delete(cb);
    };
  }, []);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setPermissions([]);
    setUnreadCount(0);
    setRecentNotifications([]);
    setSocketConnected(false);
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  }, []);

  const fetchInitialNotifications = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/notifications?limit=15');
      setRecentNotifications(data?.data?.items || []);
      setUnreadCount(data?.data?.unreadCount || 0);
    } catch {
      // silent
    }
  }, []);

  const connectSocket = useCallback(() => {
    if (socketRef.current) {
      socketRef.current.disconnect();
    }
    const socket = io('/', {
      // Dynamic auth callback ensures reconnects always send the latest refreshed access token
      auth: (cb) => cb({ token: getAccessToken() }),
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 15000,
    });

    socket.on('connect', () => {
      setSocketConnected(true);
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('connect_error', () => {
      setSocketConnected(false);
    });

    socket.on('notification:new', (payload) => {
      if (!payload) return;
      if (typeof payload.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount);
      } else {
        setUnreadCount((c) => c + 1);
      }
      setRecentNotifications((prev) => {
        if (prev.some((n) => n._id === payload._id)) return prev;
        return [payload, ...prev].slice(0, 15);
      });
      notifySubscribers('new', payload);

      // Instant live in-app toast alert
      toastRef.current?.info?.(payload.title || 'New notification');

      // Native desktop notification when tab is in background (if user allowed)
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted' &&
        document.hidden
      ) {
        try {
          new window.Notification(payload.title || 'BER CRM', {
            body: payload.message || '',
            icon: '/favicon2.png',
          });
        } catch {
          // ignore browser notification errors
        }
      }
    });

    socket.on('notification:read', (payload) => {
      if (!payload) return;
      if (typeof payload.unreadCount === 'number') {
        setUnreadCount(payload.unreadCount);
      }
      setRecentNotifications((prev) =>
        prev.map((n) => (n._id === payload.id ? { ...n, isRead: true } : n))
      );
      notifySubscribers('read', payload);
    });

    socket.on('notification:read-all', () => {
      setUnreadCount(0);
      setRecentNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      notifySubscribers('read-all', { unreadCount: 0 });
    });

    socketRef.current = socket;
  }, [notifySubscribers]);

  const markNotificationRead = useCallback(async (notifId) => {
    try {
      const { data } = await apiClient.patch(`/notifications/${notifId}/read`);
      const nextUnread = data?.data?.unreadCount;
      if (typeof nextUnread === 'number') setUnreadCount(nextUnread);
      setRecentNotifications((prev) =>
        prev.map((n) => (n._id === notifId ? { ...n, isRead: true } : n))
      );
    } catch {
      // silent
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    try {
      await apiClient.patch('/notifications/read-all');
      setUnreadCount(0);
      setRecentNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // silent
    }
  }, []);

  useEffect(() => {
    setAuthFailureHandler(clearSession);
  }, [clearSession]);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const refreshRes = await apiClient.post('/auth/refresh');
        if (cancelled) return;
        const payload = refreshRes.data?.data;
        if (payload?.accessToken && payload?.user) {
          setAccessToken(payload.accessToken);
          setUser(payload.user);
          setPermissions(payload.permissions || []);
          connectSocket();
          fetchInitialNotifications();
        }
      } catch {
        clearSession();
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
      if (socketRef.current) socketRef.current.disconnect();
    };
  }, [clearSession, connectSocket, fetchInitialNotifications]);

  const applyAuthData = useCallback((payload) => {
    setAccessToken(payload.accessToken);
    setUser(payload.user);
    setPermissions(payload.permissions || []);
    connectSocket();
    fetchInitialNotifications();
  }, [connectSocket, fetchInitialNotifications]);

  const login = useCallback(async (credentials) => {
    const { data } = await apiClient.post('/auth/login', credentials);
    applyAuthData(data.data);
    return data.data.user;
  }, [applyAuthData]);

  const logout = useCallback(async () => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const hasPermission = useCallback(
    (perm) => permissions.includes(perm),
    [permissions]
  );

  const refreshPermissions = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/auth/me');
      if (data?.data?.permissions) {
        setPermissions(data.data.permissions);
      }
    } catch {
      // silent
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        permissions,
        loading,
        unreadCount,
        setUnreadCount,
        recentNotifications,
        socketConnected,
        fetchUnreadCount: fetchInitialNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        subscribeNotifications,
        login,
        logout,
        hasPermission,
        refreshPermissions,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
