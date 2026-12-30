import React, { useEffect, useState, useCallback } from 'react';
import { Mail, History } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { SectionCard } from '../../../components/ui/Card';
import { LoadingSkeleton } from '../../../components/feedback/LoadingSkeleton';
import { EmailComposer } from './EmailComposer';
import { CommunicationTimeline } from './CommunicationTimeline';
import { extractErrorMessage } from '../../../utils/format';

export function LeadCommunicationTab({ lead }) {
  const { hasPermission } = useAuth();
  const toast = useToast();
  const canRetry = hasPermission('comm:retry');

  const [tab, setTab] = useState('history');
  const [timeline, setTimeline] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadTimeline = useCallback(async () => {
    if (!lead?._id) return;
    setLoading(true);
    try {
      const { data } = await apiClient.get(`/communications/lead/${lead._id}`);
      setTimeline(data?.data?.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [lead?._id, toast]);

  useEffect(() => {
    loadTimeline();
  }, [loadTimeline]);

  const handleRetry = async (comm) => {
    try {
      await apiClient.post(`/communications/${comm._id}/retry`);
      toast.success('Retry triggered');
      loadTimeline();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const tabs = [
    { id: 'history', label: `Email History (${timeline.length})`, icon: History },
    { id: 'email', label: 'Send Email', icon: Mail },
  ];

  return (
    <SectionCard bodyClassName="p-0">
      <div className="flex flex-wrap gap-1 border-b border-slate-100 px-4 pt-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-indigo-600 text-indigo-700 bg-indigo-50/40'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      <div className="p-5">
        {tab === 'email' && (
          <EmailComposer
            lead={lead}
            onSent={() => {
              loadTimeline();
              setTab('history');
            }}
          />
        )}
        {tab === 'history' && (
          loading ? (
            <div className="space-y-3">
              {[1, 2].map((i) => <LoadingSkeleton key={i} className="h-20 w-full" />)}
            </div>
          ) : (
            <CommunicationTimeline items={timeline} canRetry={canRetry} onRetry={handleRetry} />
          )
        )}
      </div>
    </SectionCard>
  );
}
