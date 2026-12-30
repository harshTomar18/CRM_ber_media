import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../../components/feedback/EmptyState';
import { LoadingSkeleton } from '../../../components/feedback/LoadingSkeleton';
import { formatRelative, extractErrorMessage } from '../../../utils/format';

export function NotificationsView({ leadBasePath }) {
  const { setUnreadCount } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/notifications?limit=50');
      setItems(data?.data?.items || []);
      setUnreadCount(data?.data?.unreadCount || 0);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [setUnreadCount, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (n) => {
    try {
      if (!n.isRead) {
        await apiClient.patch(`/notifications/${n._id}/read`);
      }
      if (n.entityType === 'lead' && n.entityId && leadBasePath) {
        navigate(`${leadBasePath}/${n.entityId}`);
      } else {
        load();
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const markAllRead = async () => {
    try {
      await apiClient.patch('/notifications/read-all');
      toast.success('All notifications marked as read');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Real-time updates for new leads, assignments, and reminders."
        actions={
          <Button variant="secondary" icon={CheckCheck} onClick={markAllRead}>
            Mark all as read
          </Button>
        }
      />

      <SectionCard bodyClassName="p-0">
        {loading ? (
          <div className="p-5 space-y-3">
            {[1, 2, 3].map((i) => <LoadingSkeleton key={i} className="h-14 w-full" />)}
          </div>
        ) : items.length === 0 ? (
          <EmptyState icon={Bell} title="You're all caught up" description="Notifications will arrive in real time as activity occurs." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((n) => (
              <li
                key={n._id}
                onClick={() => markRead(n)}
                className={`p-4 flex items-start justify-between gap-3 cursor-pointer hover:bg-slate-50 transition-colors ${
                  !n.isRead ? 'bg-indigo-50/40' : ''
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${n.isRead ? 'bg-slate-300' : 'bg-indigo-600'}`} />
                  <div className="min-w-0">
                    <p className={`text-sm ${n.isRead ? 'font-medium text-slate-700' : 'font-semibold text-slate-900'}`}>
                      {n.title}
                    </p>
                    {n.message && <p className="text-xs text-slate-500 mt-0.5">{n.message}</p>}
                  </div>
                </div>
                <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">{formatRelative(n.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
