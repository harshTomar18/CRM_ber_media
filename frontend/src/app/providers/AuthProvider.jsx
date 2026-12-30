import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import { apiClient, setAccessToken, setAuthFailureHandler } from '../../services/api/apiClient';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const socketRef = useRef(null);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setPermissions([]);
    setUnreadCount(0);
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  }, []);

  const connectSocket = useCallback((token) => {
    if (socketRef.current) {
      socketRef.current.disconnect();
    }
    const socket = io('/', {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socket.on('notification:new', () => {
      setUnreadCount((c) => c + 1);
    });
    socketRef.current = socket;
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/notifications?limit=1&unreadOnly=true');
      setUnreadCount(data?.data?.unreadCount || 0);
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
          connectSocket(payload.accessToken);
          fetchUnreadCount();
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
  }, [clearSession, connectSocket, fetchUnreadCount]);

  const applyAuthData = useCallback((payload) => {
    setAccessToken(payload.accessToken);
    setUser(payload.user);
    setPermissions(payload.permissions || []);
    connectSocket(payload.accessToken);
    fetchUnreadCount();
  }, [connectSocket, fetchUnreadCount]);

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
        fetchUnreadCount,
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
