import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, CheckCheck, ChevronDown } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { StatusBadge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { LoadingSkeleton } from '../../../components/feedback/LoadingSkeleton';
import { formatRelative, extractErrorMessage } from '../../../utils/format';

const PAGE_SIZE = 15;

export function NotificationsView({ leadBasePath }) {
  const {
    setUnreadCount,
    socketConnected,
    subscribeNotifications,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [desktopPerm, setDesktopPerm] = useState(() =>
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'unsupported'
  );

  const loadPage = useCallback(async (pageNum = 1, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const { data } = await apiClient.get(`/notifications?page=${pageNum}&limit=${PAGE_SIZE}`);
      const rows = data?.data?.items || [];
      setItems((prev) => {
        if (!append) return rows;
        const existingIds = new Set(prev.map((n) => n._id));
        return [...prev, ...rows.filter((n) => !existingIds.has(n._id))];
      });
      setPagination(data?.data?.pagination || null);
      setUnreadCount(data?.data?.unreadCount || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      if (append) setLoadingMore(false);
      else setLoading(false);
    }
  }, [setUnreadCount, toast]);

  useEffect(() => {
    loadPage(1, false);
  }, [loadPage]);

  // Live Socket.IO updates — zero polling required!
  useEffect(() => {
    return subscribeNotifications((eventType, payload) => {
      if (eventType === 'new' && payload) {
        setItems((prev) => (prev.some((n) => n._id === payload._id) ? prev : [payload, ...prev]));
        setPagination((p) => (p ? { ...p, total: (p.total || 0) + 1 } : p));
      } else if (eventType === 'read' && payload?.id) {
        setItems((prev) => prev.map((n) => (n._id === payload.id ? { ...n, isRead: true } : n)));
      } else if (eventType === 'read-all') {
        setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      }
    });
  }, [subscribeNotifications]);

  const enableDesktopAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const res = await window.Notification.requestPermission();
      setDesktopPerm(res);
      if (res === 'granted') toast.success('Desktop alerts enabled!');
    } catch {
      toast.error('Could not enable desktop alerts');
    }
  };

  const markRead = async (n) => {
    if (!n.isRead) {
      await markNotificationRead(n._id);
      setItems((prev) => prev.map((item) => (item._id === n._id ? { ...item, isRead: true } : item)));
    }
    const rootBase = leadBasePath ? leadBasePath.replace(/\/leads$/, '') : '';
    if (n.entityType === 'lead' && n.entityId && rootBase) {
      navigate(`${rootBase}/leads/${n.entityId}`);
    } else if (n.entityType === 'proposal' && n.entityId && rootBase) {
      navigate(`${rootBase}/proposals/${n.entityId}`);
    } else if (n.entityType === 'deal' && n.entityId && rootBase) {
      navigate(`${rootBase}/deals/${n.entityId}`);
    } else if (n.entityType === 'payment' && n.entityId && rootBase) {
      navigate(`${rootBase}/payments/${n.entityId}`);
    } else if (n.entityType === 'campaign' && n.entityId && rootBase) {
      navigate(`${rootBase}/email-marketing/campaigns/${n.entityId}/report`);
    }
  };

  const markAllRead = async () => {
    await markAllNotificationsRead();
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    toast.success('All notifications marked as read');
  };

  const hasMore = Boolean(pagination && pagination.page < pagination.totalPages);

  return (
    <div>
      <PageHeader
        title="Notifications"
        badge={
          <StatusBadge tone={socketConnected ? 'green' : 'amber'}>
            {socketConnected ? 'Live (WebSocket)' : 'Reconnecting...'}
          </StatusBadge>
        }
        description="Delivered instantaneously via real-time WebSocket push — zero polling."
        actions={
          <div className="flex flex-wrap gap-2">
            {desktopPerm === 'default' && (
              <Button variant="soft" icon={BellRing} onClick={enableDesktopAlerts}>
                Enable Desktop Alerts
              </Button>
            )}
            <Button variant="secondary" icon={CheckCheck} onClick={markAllRead}>
              Mark all as read
            </Button>
          </div>
        }
      />

      <SectionCard bodyClassName="p-0">
        {loading ? (
          <div className="p-5 space-y-3">
            {[1, 2, 3].map((i) => <LoadingSkeleton key={i} className="h-14 w-full" />)}
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={Bell} title="You're all caught up" description="Notifications will arrive instantly in real time as activity occurs." />
        ) : (
          <>
            <ul className="divide-y divide-slate-100 dark:divide-white/10">
              {items.map((n) => (
                <li
                  key={n._id}
                  onClick={() => markRead(n)}
                  className={`p-4 flex items-start justify-between gap-3 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-white/5 transition-colors ${
                    !n.isRead ? 'bg-indigo-50/45 dark:bg-indigo-500/10' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${n.isRead ? 'bg-slate-300 dark:bg-slate-600' : 'bg-indigo-600 dark:bg-indigo-400'}`} />
                    <div className="min-w-0">
                      <p className={`text-sm ${n.isRead ? 'font-medium text-slate-700 dark:text-slate-300' : 'font-semibold text-slate-900 dark:text-white'}`}>
                        {n.title}
                      </p>
                      {n.message && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{n.message}</p>}
                    </div>
                  </div>
                  <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">{formatRelative(n.createdAt)}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 dark:border-white/10 px-5 py-3.5 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Showing <strong className="text-slate-700 dark:text-slate-200">{items.length}</strong>
                {pagination?.total ? (
                  <> of <strong className="text-slate-700 dark:text-slate-200">{pagination.total}</strong></>
                ) : null}
              </span>
              {hasMore ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={ChevronDown}
                  loading={loadingMore}
                  onClick={() => loadPage((pagination?.page || 1) + 1, true)}
                >
                  See More
                </Button>
              ) : (
                <span className="text-[11px] text-slate-400">All notifications loaded</span>
              )}
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}
