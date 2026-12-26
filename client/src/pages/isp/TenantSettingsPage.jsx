import { useEffect, useState } from 'react';
import { Alert } from '../../components/common/Alert';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { Spinner } from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError, tokenStorage } from '../../services/api';
import { authService } from '../../services/authService';
import { tenantService } from '../../services/tenantService';

export default function TenantSettingsPage() {
  const { hasPermission, refreshUser } = useAuth();
  const canUpdate = hasPermission('TENANT_UPDATE');

  const [form, setForm] = useState({
    name: '',
    contactEmail: '',
    contactPhone: '',
    timezone: 'Africa/Nairobi',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tenantMsg, setTenantMsg] = useState({ type: '', text: '' });

  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState({ type: '', text: '' });

  useEffect(() => {
    async function load() {
      try {
        const data = await tenantService.getMyTenant();
        setForm({
          name: data.name || '',
          contactEmail: data.contactEmail || '',
          contactPhone: data.contactPhone || '',
          timezone: data.timezone || 'Africa/Nairobi',
        });
      } catch (err) {
        setTenantMsg({ type: 'error', text: extractApiError(err, 'Failed to load settings') });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const handleSaveTenant = async (e) => {
    e.preventDefault();
    setSaving(true);
    setTenantMsg({ type: '', text: '' });
    try {
      await tenantService.updateMyTenant({
        name: form.name.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
        timezone: form.timezone.trim(),
      });
      await refreshUser();
      setTenantMsg({ type: 'success', text: 'ISP profile updated successfully.' });
    } catch (err) {
      setTenantMsg({ type: 'error', text: extractApiError(err, 'Failed to update settings') });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwSaving(true);
    setPwMsg({ type: '', text: '' });
    try {
      const data = await authService.changePassword(pwForm);
      tokenStorage.setTokens(data.accessToken, data.refreshToken);
      setPwForm({ currentPassword: '', newPassword: '' });
      setPwMsg({
        type: 'success',
        text: 'Password updated. All other active sessions have been signed out.',
      });
    } catch (err) {
      setPwMsg({ type: 'error', text: extractApiError(err, 'Failed to update password') });
    } finally {
      setPwSaving(false);
    }
  };

  if (loading) return <Spinner label="Loading settings..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">ISP Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Update your business details and manage your account security.
        </p>
      </div>

      <form onSubmit={handleSaveTenant} className="card space-y-4 p-6">
        <h2 className="text-base font-semibold text-slate-900">Business Profile</h2>
        {tenantMsg.text && <Alert variant={tenantMsg.type}>{tenantMsg.text}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            id="name"
            label="Business Name"
            disabled={!canUpdate}
            required
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Input
            id="contactEmail"
            label="Contact Email"
            type="email"
            disabled={!canUpdate}
            required
            value={form.contactEmail}
            onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
          />
          <Input
            id="contactPhone"
            label="Contact Phone"
            disabled={!canUpdate}
            value={form.contactPhone}
            onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
          />
          <Input
            id="timezone"
            label="Timezone"
            disabled={!canUpdate}
            value={form.timezone}
            onChange={(e) => setForm({ ...form, timezone: e.target.value })}
          />
        </div>
        {canUpdate && (
          <div className="flex justify-end">
            <Button type="submit" loading={saving}>
              Save profile
            </Button>
          </div>
        )}
      </form>

      <form onSubmit={handleChangePassword} className="card space-y-4 p-6">
        <h2 className="text-base font-semibold text-slate-900">Change Password</h2>
        {pwMsg.text && <Alert variant={pwMsg.type}>{pwMsg.text}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            id="currentPassword"
            label="Current Password"
            type="password"
            required
            value={pwForm.currentPassword}
            onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
          />
          <Input
            id="newPassword"
            label="New Password"
            type="password"
            required
            hint="8+ chars, uppercase, lowercase, and number."
            value={pwForm.newPassword}
            onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
          />
        </div>
        <div className="flex justify-end">
          <Button type="submit" loading={pwSaving}>
            Update password
          </Button>
        </div>
      </form>
    </div>
  );
}
