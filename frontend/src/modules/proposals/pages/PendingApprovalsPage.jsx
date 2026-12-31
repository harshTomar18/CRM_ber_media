import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Save } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';

export function PendingApprovalsPage({ proposalsBasePath }) {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [policy, setPolicy] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, polRes] = await Promise.all([
        apiClient.get(`/proposals?status=pending_approval&page=${page}&limit=20`),
        apiClient.get('/proposals/approval-policy'),
      ]);
      setItems(pRes.data?.data?.items || []);
      setPagination(pRes.data?.data?.pagination || null);
      setPolicy(polRes.data?.data?.policy || null);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [page, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const savePolicy = async () => {
    try {
      await apiClient.patch('/proposals/approval-policy', {
        alwaysRequireApproval: Boolean(policy.alwaysRequireApproval),
        discountThresholdPercent: Number(policy.discountThresholdPercent) || 0,
        valueThresholdAmount: Number(policy.valueThresholdAmount) || 0,
        allowManagerSelfApprove: Boolean(policy.allowManagerSelfApprove),
      });
      toast.success('Approval policy updated');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Pending Approvals" description="Review pricing, discounts, and terms before proposals are sent to clients." />

      <SectionCard bodyClassName="p-0">
        <DataTable
          rows={items}
          loading={loading}
          emptyTitle="No proposals pending approval"
          emptyDescription="Proposals submitted by your team will appear here for review."
          onRowClick={(r) => navigate(`${proposalsBasePath}/${r._id}`)}
          columns={[
            { key: 'num', label: 'Number', render: (r) => <span className="font-mono text-xs font-semibold">{r.proposalNumber}</span> },
            { key: 'title', label: 'Proposal', render: (r) => r.title },
            { key: 'owner', label: 'Salesperson', render: (r) => r.ownerId?.name || '—' },
            { key: 'disc', label: 'Max Disc.', render: (r) => `${r.effectiveDiscountPercent || 0}%` },
            { key: 'total', label: 'Total', render: (r) => formatCurrency(r.grandTotal, r.currency) },
            { key: 'date', label: 'Submitted', render: (r) => formatDate(r.updatedAt) },
            {
              key: 'actions',
              label: '',
              render: (r) => (
                <Button
                  size="sm"
                  icon={Check}
                  onClick={async (e) => {
                    e.stopPropagation();
                    try {
                      await apiClient.post(`/proposals/${r._id}/approve`);
                      toast.success('Approved');
                      load();
                    } catch (err) {
                      toast.error(extractErrorMessage(err));
                    }
                  }}
                >
                  Approve
                </Button>
              ),
            },
          ]}
        />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>

      {user?.role === 'ADMIN' && policy && (
        <SectionCard title="Approval Policy Settings" action={<Button size="sm" icon={Save} onClick={savePolicy}>Save Policy</Button>}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={Boolean(policy.alwaysRequireApproval)} onChange={(e) => setPolicy((p) => ({ ...p, alwaysRequireApproval: e.target.checked }))} className="rounded border-slate-300 text-indigo-600" />
              Always require approval before sending
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={Boolean(policy.allowManagerSelfApprove)} onChange={(e) => setPolicy((p) => ({ ...p, allowManagerSelfApprove: e.target.checked }))} className="rounded border-slate-300 text-indigo-600" />
              Allow managers to self-approve their own proposals
            </label>
            <Input label="Discount threshold (%)" type="number" value={policy.discountThresholdPercent} onChange={(e) => setPolicy((p) => ({ ...p, discountThresholdPercent: e.target.value }))} />
            <Input label="Value threshold amount" type="number" value={policy.valueThresholdAmount} onChange={(e) => setPolicy((p) => ({ ...p, valueThresholdAmount: e.target.value }))} />
          </div>
        </SectionCard>
      )}
    </div>
  );
}
