import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, RotateCcw, Save, Lock } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { extractErrorMessage } from '../../../utils/format';

const ROLE_LABELS = {
  ADMIN: 'Admin',
  SALES_MANAGER: 'Sales Manager',
  SALESPERSON: 'Salesperson',
};

export function RolesPermissionsPage() {
  const { refreshPermissions } = useAuth();
  const toast = useToast();
  const [matrix, setMatrix] = useState(null);
  const [draft, setDraft] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingRole, setSavingRole] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get('/roles-permissions');
      const m = data.data;
      setMatrix(m);
      const nextDraft = {};
      for (const entry of m.roles) {
        nextDraft[entry.role] = new Set(entry.configurablePermissions || []);
      }
      setDraft(nextDraft);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = (role, permKey) => {
    if (role === 'ADMIN' && (matrix?.lockedAdminPermissions || []).includes(permKey)) {
      return;
    }
    setDraft((prev) => {
      const next = new Set(prev[role] || []);
      if (next.has(permKey)) next.delete(permKey);
      else next.add(permKey);
      return { ...prev, [role]: next };
    });
  };

  const handleSave = async (role) => {
    setSavingRole(role);
    try {
      const permissions = Array.from(draft[role] || []);
      await apiClient.patch(`/roles-permissions/${role}`, { permissions });
      toast.success(`Saved permissions for ${ROLE_LABELS[role] || role}`);
      if (role === 'ADMIN' && refreshPermissions) await refreshPermissions();
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingRole('');
    }
  };

  const handleReset = async () => {
    if (!window.confirm('Reset Sales, Billing & Invoices, and Payment access for ALL roles back to safe defaults?')) return;
    setSavingRole('ALL');
    try {
      await apiClient.post('/roles-permissions/reset', {});
      toast.success('Permissions reset to safe defaults');
      if (refreshPermissions) await refreshPermissions();
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSavingRole('');
    }
  };

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!matrix) return null;

  const roles = ['ADMIN', 'SALES_MANAGER', 'SALESPERSON'];
  const lockedSet = new Set(matrix.lockedAdminPermissions || []);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Access Control"
        description="Control which roles can access Sales, Billing & Invoices, and Payments. Changes apply immediately on the server."
        actions={
          <Button variant="secondary" icon={RotateCcw} loading={savingRole === 'ALL'} onClick={handleReset}>
            Reset Defaults
          </Button>
        }
      />

      <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 flex items-start gap-3 text-xs text-indigo-900">
        <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">Scope-based enforcement always remains active</p>
          <p className="mt-0.5 text-indigo-800">
            Even when a permission is enabled, Salespeople can only access their own assigned records, and Sales Managers can only access their authorized team and websites. Core Admin access is locked to prevent accidental lockout.
          </p>
        </div>
      </div>

      {/* Save bar per role */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {roles.map((role) => (
          <div key={role} className="rounded-xl border border-slate-200 bg-white p-3 flex items-center justify-between">
            <div>
              <p className="text-xs font-bold text-slate-900">{ROLE_LABELS[role]}</p>
              <p className="text-[11px] text-slate-500">{draft[role]?.size || 0} permissions enabled</p>
            </div>
            <Button size="sm" icon={Save} loading={savingRole === role} onClick={() => handleSave(role)}>
              Save
            </Button>
          </div>
        ))}
      </div>

      {matrix.groups.map((group) => (
        <SectionCard key={group.key} title={group.label} subtitle={group.description}>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2.5 text-left font-semibold text-slate-600">Permission</th>
                  {roles.map((role) => (
                    <th key={role} className="px-3 py-2.5 text-center font-semibold text-slate-600 w-32">
                      {ROLE_LABELS[role]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {group.permissions.map((perm) => (
                  <tr key={perm.key} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">{perm.label}</p>
                      <p className="text-[11px] text-slate-500">{perm.description} · <code className="text-[10px] text-slate-400">{perm.key}</code></p>
                    </td>
                    {roles.map((role) => {
                      const isLocked = role === 'ADMIN' && lockedSet.has(perm.key);
                      const checked = Boolean(draft[role]?.has(perm.key));
                      return (
                        <td key={role} className="px-3 py-2.5 text-center">
                          <label className={`inline-flex items-center justify-center gap-1 ${isLocked ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={isLocked}
                              onChange={() => toggle(role, perm.key)}
                              className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            {isLocked && <Lock className="w-3 h-3 text-slate-400" />}
                          </label>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      ))}
    </div>
  );
}
