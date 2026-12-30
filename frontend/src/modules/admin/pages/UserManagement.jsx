import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Edit2, UserCheck, UserX, Globe } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { StatusBadge } from '../../../components/ui/Badge';
import { Modal } from '../../../components/modals/Modal';
import { DataTable } from '../../../components/tables/DataTable';
import { Pagination } from '../../../components/tables/Pagination';
import { SearchBar } from '../../../components/forms/SearchBar';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { ROLE_LABELS } from '../../../constants/roles';
import { formatDate, extractErrorMessage } from '../../../utils/format';

const createSchema = z.object({
  name: z.string().min(2, 'Name is required'),
  email: z.string().email('Valid email required'),
  password: z.string().min(8, 'Minimum 8 characters'),
  phone: z.string().optional(),
  role: z.enum(['ADMIN', 'SALES_MANAGER', 'SALESPERSON']),
  managerId: z.string().optional(),
});

export function UserManagement() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [websites, setWebsites] = useState([]);
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', phone: '', role: 'SALESPERSON', managerId: '', managedWebsiteIds: [] });
  const [saving, setSaving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(createSchema), defaultValues: { role: 'SALESPERSON' } });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      const [uRes, wRes, mRes] = await Promise.all([
        apiClient.get(`/users?${params.toString()}`),
        apiClient.get('/websites/options'),
        apiClient.get('/users?role=SALES_MANAGER&limit=100'),
      ]);
      setUsers(uRes.data?.data?.items || []);
      setPagination(uRes.data?.data?.pagination || null);
      setWebsites(wRes.data?.data?.items || []);
      setManagers(mRes.data?.data?.items || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load users'));
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    if (searchParams.get('create') === 'true') {
      setCreateOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const onCreate = async (values) => {
    try {
      await apiClient.post('/users', {
        ...values,
        managerId: values.managerId || null,
      });
      toast.success('User created');
      setCreateOpen(false);
      reset({ role: 'SALESPERSON' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const openEdit = (u) => {
    setEditUser(u);
    setEditForm({
      name: u.name || '',
      phone: u.phone || '',
      role: u.role,
      managerId: u.managerId?._id || '',
      managedWebsiteIds: (u.managedWebsiteIds || []).map((w) => w._id || w),
    });
  };

  const toggleWebsiteAccess = (wid) => {
    setEditForm((f) => ({
      ...f,
      managedWebsiteIds: f.managedWebsiteIds.includes(wid)
        ? f.managedWebsiteIds.filter((id) => id !== wid)
        : [...f.managedWebsiteIds, wid],
    }));
  };

  const saveEdit = async () => {
    setSaving(true);
    try {
      await apiClient.patch(`/users/${editUser._id}`, {
        name: editForm.name,
        phone: editForm.phone,
        role: editForm.role,
        managerId: editForm.managerId || null,
        managedWebsiteIds: editForm.role === 'SALES_MANAGER' ? editForm.managedWebsiteIds : [],
      });
      toast.success('User updated');
      setEditUser(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u) => {
    try {
      const { data } = await apiClient.patch(`/users/${u._id}`, { isActive: !u.isActive });
      toast.success(u.isActive ? 'User deactivated' : 'User reactivated');
      if (data?.data?.warning) toast.info(data.data.warning);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const columns = [
    {
      key: 'name',
      label: 'User',
      render: (u) => (
        <div>
          <p className="font-semibold text-slate-900">{u.name}</p>
          <p className="text-xs text-slate-500">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'Role',
      render: (u) => (
        <StatusBadge tone={u.role === 'ADMIN' ? 'purple' : u.role === 'SALES_MANAGER' ? 'blue' : 'indigo'}>
          {ROLE_LABELS[u.role] || u.role}
        </StatusBadge>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (u) => <StatusBadge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Active' : 'Deactivated'}</StatusBadge>,
    },
    {
      key: 'counts',
      label: 'Assigned',
      render: (u) => (
        <span className="text-xs text-slate-600">
          {u.assignedWebsiteCount || 0} site(s) · {u.assignedLeadCount || 0} lead(s)
        </span>
      ),
    },
    {
      key: 'createdAt',
      label: 'Created',
      render: (u) => <span className="text-xs text-slate-500">{formatDate(u.createdAt)}</span>,
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (u) => (
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" icon={Edit2} onClick={() => openEdit(u)}>
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={u.isActive ? UserX : UserCheck}
            onClick={() => toggleActive(u)}
          >
            {u.isActive ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="User Management"
        description="Manage administrators, sales managers, and salespersons."
        actions={<Button icon={Plus} onClick={() => setCreateOpen(true)}>Add User</Button>}
      />

      {error && <div className="mb-4"><ErrorBanner message={error} onRetry={load} /></div>}

      <SectionCard bodyClassName="p-0">
        <div className="p-4 border-b border-slate-100">
          <SearchBar
            value={search}
            onChange={(v) => { setSearch(v); setPage(1); }}
            placeholder="Search by name, email, or phone..."
            className="sm:max-w-sm"
          />
        </div>
        <DataTable columns={columns} rows={users} loading={loading} emptyTitle="No users found" />
        <Pagination pagination={pagination} onPageChange={setPage} />
      </SectionCard>

      {/* Create User */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create User"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button loading={isSubmitting} onClick={handleSubmit(onCreate)}>Create User</Button>
          </>
        }
      >
        <form onSubmit={handleSubmit(onCreate)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Full name" required error={errors.name?.message} {...register('name')} />
            <Input label="Email" type="email" required error={errors.email?.message} {...register('email')} />
            <Input label="Password" type="password" required hint="Min 8 characters" error={errors.password?.message} {...register('password')} />
            <Input label="Phone" error={errors.phone?.message} {...register('phone')} />
            <Select
              label="Role"
              required
              options={[
                { value: 'SALESPERSON', label: 'Salesperson' },
                { value: 'SALES_MANAGER', label: 'Sales Manager' },
                { value: 'ADMIN', label: 'Admin' },
              ]}
              {...register('role')}
            />
            <Select
              label="Manager (optional)"
              placeholder="None"
              options={managers.map((m) => ({ value: m._id, label: m.name }))}
              {...register('managerId')}
            />
          </div>
        </form>
      </Modal>

      {/* Edit User */}
      <Modal
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        title={`Edit ${editUser?.name || ''}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditUser(null)}>Cancel</Button>
            <Button loading={saving} onClick={saveEdit}>Save Changes</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Full name" value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} />
            <Input label="Phone" value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} />
            <Select
              label="Role"
              value={editForm.role}
              onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
              options={[
                { value: 'SALESPERSON', label: 'Salesperson' },
                { value: 'SALES_MANAGER', label: 'Sales Manager' },
                { value: 'ADMIN', label: 'Admin' },
              ]}
            />
            <Select
              label="Reports to Manager"
              placeholder="None"
              value={editForm.managerId}
              onChange={(e) => setEditForm((f) => ({ ...f, managerId: e.target.value }))}
              options={managers.filter((m) => m._id !== editUser?._id).map((m) => ({ value: m._id, label: m.name }))}
            />
          </div>
          {editForm.role === 'SALES_MANAGER' && (
            <div>
              <p className="text-sm font-medium text-slate-700 mb-2">Managed Websites</p>
              {websites.length === 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 flex items-center justify-between gap-3">
                  <p className="text-xs text-amber-800">No websites registered yet. Register a website before assigning it to a manager.</p>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={Globe}
                    onClick={() => {
                      toast.info('Please register at least one website first.');
                      setEditUser(null);
                      navigate('/admin/websites');
                    }}
                  >
                    Register Website
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto rounded-lg border border-slate-200 p-3">
                  {websites.map((w) => (
                    <label key={w._id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editForm.managedWebsiteIds.includes(w._id)}
                        onChange={() => toggleWebsiteAccess(w._id)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span className="truncate">{w.name} ({w.domain})</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
