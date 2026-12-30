import React from 'react';
import { Mail, Settings } from 'lucide-react';
import { StatusBadge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';

export function ProviderStatusCard({ status, onConfigure }) {
  const connected = Boolean(status?.enabled && status?.isConfigured);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-indigo-50 text-indigo-600">
            <Mail className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Email (SMTP)</h3>
            <p className="text-xs text-slate-500">
              {status?.senderEmail || 'No sender configured'}
            </p>
          </div>
        </div>
        <StatusBadge tone={connected ? 'green' : status?.lastTestStatus === 'error' ? 'red' : 'amber'}>
          {connected ? 'Connected' : status?.isConfigured ? 'Disabled' : 'Not Connected'}
        </StatusBadge>
      </div>

      {!connected && (
        <p className="text-xs text-slate-500 leading-relaxed">
          Configure SMTP credentials and sender details in Email Settings to enable real email sending.
        </p>
      )}

      {onConfigure && (
        <div>
          <Button size="sm" variant="secondary" icon={Settings} onClick={onConfigure}>
            Configure Email
          </Button>
        </div>
      )}
    </div>
  );
}
