import { useCallback, useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { Spinner } from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';
import { userService } from '../../services/userService';

const EMPTY_FORM = {
  fullName: '',
  email: '',
  phone: '',
  password: '',
  roleCode: 'ISP_STAFF',
};

export default function StaffUsersPage() {
  const { user: currentUser, hasPermission } = useAuth();
  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const canCreate = hasPermission('USERS_CREATE');
  const canDelete = hasPermission('USERS_DELETE');

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await userService.list({ limit: 50 });
      setUsers(data.items || []);
      setMeta(data.meta || { total: 0 });
    } catch (err) {
      setError(extractApiError(err, 'Failed to load staff users'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await userService.create({
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        ...(form.phone.trim() ? { phone: form.phone.trim() } : {}),
        password: form.password,
        roleCode: form.roleCode,
      });
      setSuccess('Staff account created successfully.');
      setForm(EMPTY_FORM);
      setShowCreate(false);
      await fetchUsers();
    } catch (err) {
      setError(extractApiError(err, 'Failed to create staff account'));
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (targetUser) => {
    setError('');
    setSuccess('');
    try {
      await userService.deactivate(targetUser.id);
      setSuccess(`${targetUser.fullName} has been deactivated.`);
      await fetchUsers();
    } catch (err) {
      setError(extractApiError(err, 'Failed to deactivate user'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Staff &amp; Roles</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage users inside your isolated ISP tenant ({meta.total} total).
          </p>
        </div>
        {canCreate && (
          <Button onClick={() => setShowCreate((v) => !v)}>
            <UserPlus className="h-4 w-4" />
            {showCreate ? 'Cancel' : 'Add Staff User'}
          </Button>
        )}
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {showCreate && (
        <form onSubmit={handleCreate} className="card space-y-4 p-5">
          <h2 className="text-base font-semibold text-slate-900">New Staff Account</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              id="fullName"
              label="Full Name"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            <Input
              id="email"
              label="Email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <Input
              id="phone"
              label="Phone (optional)"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
            <Input
              id="password"
              label="Temporary Password"
              type="password"
              required
              hint="8+ chars, uppercase, lowercase, number."
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="roleCode" className="mb-1 block text-sm font-medium text-slate-700">
              Role
            </label>
            <select
              id="roleCode"
              value={form.roleCode}
              onChange={(e) => setForm({ ...form, roleCode: e.target.value })}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:w-64"
            >
              <option value="ISP_STAFF">ISP Staff</option>
              <option value="ISP_ADMIN">ISP Administrator</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create account
            </Button>
          </div>
        </form>
      )}

      <div className="card overflow-hidden">
        {loading ? (
          <Spinner label="Loading users..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{u.fullName}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="blue">{u.role?.code}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.status === 'ACTIVE' ? 'green' : 'slate'}>{u.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canDelete && u.id !== currentUser?.id && u.status === 'ACTIVE' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          onClick={() => handleDeactivate(u)}
                        >
                          Deactivate
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {users.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No users found in this tenant.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
