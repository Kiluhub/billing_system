import { useCallback, useEffect, useState } from 'react';
import { UploadCloud, Power } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Spinner } from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';
import { networkService } from '../../services/networkService';

export default function PppoePage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('CUSTOMERS_WRITE');

  const [subscribers, setSubscribers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await networkService.listPppoeSubscribers();
      setSubscribers(res.items || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load PPPoE subscribers'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleProvision = async (sub) => {
    setError('');
    setSuccess('');
    try {
      const res = await networkService.provisionPppoe(sub.id);
      if (res.status === 'COMPLETED') {
        setSuccess(`PPPoE secret provisioned on router for ${sub.username}.`);
      } else {
        setError(`Operation status: ${res.status}${res.lastError ? ` — ${res.lastError}` : ''}`);
      }
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Provisioning failed'));
    }
  };

  const handleToggle = async (sub) => {
    setError('');
    setSuccess('');
    try {
      const enable = sub.status !== 'ACTIVE';
      const res = await networkService.togglePppoe(sub.id, enable);
      setSuccess(
        `${sub.username} marked ${enable ? 'ACTIVE' : 'SUSPENDED'} (router op: ${res.operationStatus}).`,
      );
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to toggle subscriber'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">PPPoE Subscribers</h1>
        <p className="mt-1 text-sm text-slate-500">
          Provision PPPoE secrets, enable/disable accounts, and inspect active tunnel IP addresses.
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      <div className="card overflow-hidden">
        {loading ? (
          <Spinner label="Loading PPPoE subscribers..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Subscriber</th>
                  <th className="px-4 py-3">PPPoE Username</th>
                  <th className="px-4 py-3">Router</th>
                  <th className="px-4 py-3">Package</th>
                  <th className="px-4 py-3">Live Session</th>
                  <th className="px-4 py-3">Status</th>
                  {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {subscribers.map((sub) => {
                  const activeSession = sub.sessions?.[0];
                  return (
                    <tr key={sub.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{sub.fullName}</div>
                        <div className="text-xs text-slate-500">{sub.phone}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-800">{sub.username}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {sub.router?.name || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {sub.package?.name || 'Unassigned'}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {activeSession ? (
                          <Badge tone="green">{activeSession.ipAddress || 'Online'}</Badge>
                        ) : (
                          <span className="text-slate-400">Offline</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={sub.status === 'ACTIVE' ? 'green' : 'amber'}>
                          {sub.status}
                        </Badge>
                      </td>
                      {canWrite && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex gap-1">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => handleProvision(sub)}
                            >
                              <UploadCloud className="h-3.5 w-3.5" />
                              Push
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => handleToggle(sub)}>
                              <Power className="h-3.5 w-3.5" />
                              {sub.status === 'ACTIVE' ? 'Disable' : 'Enable'}
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {subscribers.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No PPPoE subscribers yet. Add a customer with connection type PPPOE.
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
