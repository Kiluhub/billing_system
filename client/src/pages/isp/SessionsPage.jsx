import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Spinner } from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';
import { networkService } from '../../services/networkService';
import { routerService } from '../../services/routerService';

function formatBytes(raw) {
  const bytes = Number(raw || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export default function SessionsPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('ROUTERS_WRITE');

  const [sessions, setSessions] = useState([]);
  const [routers, setRouters] = useState([]);
  const [selectedRouter, setSelectedRouter] = useState('');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [sRes, rRes] = await Promise.all([
        networkService.listSessions({
          limit: 50,
          ...(selectedRouter ? { routerId: selectedRouter } : {}),
        }),
        routerService.list().catch(() => ({ items: [] })),
      ]);
      setSessions(sRes.items || []);
      setRouters(rRes.items || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load sessions'));
    } finally {
      setLoading(false);
    }
  }, [selectedRouter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSync = async () => {
    if (!selectedRouter) return;
    setSyncing(true);
    setError('');
    setSuccess('');
    try {
      const res = await networkService.syncSessions(selectedRouter);
      setSuccess(`Synced ${res.syncedActiveSessions} active session(s) from router.`);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to sync sessions from router'));
    } finally {
      setSyncing(false);
    }
  };

  const handleDisconnect = async (s) => {
    try {
      const res = await networkService.disconnectSession(s.id);
      setSuccess(res.message);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Disconnect failed'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Active Sessions</h1>
          <p className="mt-1 text-sm text-slate-500">
            Monitor live Hotspot and PPPoE sessions synced from MikroTik routers or RADIUS.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedRouter}
            onChange={(e) => setSelectedRouter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All routers</option>
            {routers.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          {canWrite && (
            <Button
              variant="secondary"
              disabled={!selectedRouter}
              loading={syncing}
              onClick={handleSync}
            >
              <RefreshCw className="h-4 w-4" />
              Sync live
            </Button>
          )}
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      <div className="card overflow-hidden">
        {loading ? (
          <Spinner label="Loading sessions..." />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Username</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Router</th>
                  <th className="px-4 py-3">IP / MAC</th>
                  <th className="px-4 py-3">Usage (In / Out)</th>
                  <th className="px-4 py-3">Status</th>
                  {canWrite && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-mono font-medium text-slate-900">{s.username}</td>
                    <td className="px-4 py-3">
                      <Badge tone={s.connectionType === 'PPPOE' ? 'blue' : 'amber'}>
                        {s.connectionType}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{s.router?.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      <div>{s.ipAddress || '—'}</div>
                      <div className="text-slate-400">{s.macAddress || ''}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatBytes(s.bytesIn)} / {formatBytes(s.bytesOut)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={s.status === 'ACTIVE' ? 'green' : 'slate'}>{s.status}</Badge>
                    </td>
                    {canWrite && (
                      <td className="px-4 py-3 text-right">
                        {s.status === 'ACTIVE' && (
                          <Button size="sm" variant="ghost" onClick={() => handleDisconnect(s)}>
                            <WifiOff className="h-3.5 w-3.5 text-red-600" />
                            Disconnect
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {sessions.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No sessions recorded yet. Select a router and click &ldquo;Sync live&rdquo; or
                      configure RADIUS accounting.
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
