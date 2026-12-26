import { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Trash2, Server, Activity, Copy, Link as LinkIcon } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { Spinner } from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';
import { routerService } from '../../services/routerService';

const EMPTY = {
  name: '',
  host: '',
  protocol: 'ROUTEROS_REST',
  apiPort: '8728',
  restPort: '443',
  useTls: true,
  vpnPeerName: '',
  username: '',
  password: '',
};

const STATUS_TONE = {
  ONLINE: 'green',
  OFFLINE: 'red',
  UNREACHABLE: 'red',
  UNKNOWN: 'amber',
  DISABLED: 'slate',
};

export default function RoutersPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission('ROUTERS_WRITE');

  const [routers, setRouters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState(null);
  const [portalLoadingId, setPortalLoadingId] = useState(null);
  const [portalLinks, setPortalLinks] = useState({});
  const [agentLoadingId, setAgentLoadingId] = useState(null);
  const [installCommands, setInstallCommands] = useState({});
  const [selectedOps, setSelectedOps] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await routerService.list();
      setRouters(data.items || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load routers'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      await routerService.create({
        name: form.name.trim(),
        host: form.host.trim(),
        protocol: form.protocol,
        apiPort: Number(form.apiPort),
        restPort: Number(form.restPort),
        useTls: form.useTls,
        vpnPeerName: form.vpnPeerName.trim() || undefined,
        username: form.username,
        password: form.password,
      });
      setSuccess('Router registered with encrypted credentials.');
      setForm(EMPTY);
      setShowCreate(false);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to register router'));
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (router) => {
    setTestingId(router.id);
    setError('');
    setSuccess('');
    try {
      const res = await routerService.test(router.id);
      if (res.reachable) {
        setSuccess(
          `${router.name} is ONLINE — RouterOS ${res.info?.version} (${res.info?.boardName || 'MikroTik'})`,
        );
      } else {
        setError(`${router.name} is unreachable: ${res.error}`);
      }
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Connectivity test failed'));
    } finally {
      setTestingId(null);
    }
  };

  const handlePortalLink = async (router) => {
    setPortalLoadingId(router.id);
    setError('');
    setSuccess('');

    try {
      let token = router.portalToken;

      // Existing routers may not have a token yet.
      if (!token) {
        const result = await routerService.generatePortalToken(router.id);
        token = result.portalToken;
        setRouters((current) =>
          current.map((item) =>
            item.id === router.id ? { ...item, portalToken: token } : item,
          ),
        );
      }

      if (!token) throw new Error('The server did not return a portal token.');

      const url = `${window.location.origin}/connect/${token}`;
      setPortalLinks((current) => ({ ...current, [router.id]: url }));

      try {
        await navigator.clipboard.writeText(url);
        setSuccess(`Portal link copied for ${router.name}.`);
      } catch {
        setSuccess(`Portal link generated for ${router.name}. Copy it from the field below.`);
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to generate portal link'));
    } finally {
      setPortalLoadingId(null);
    }
  };

  const copyPortalLink = async (router) => {
    const url = portalLinks[router.id];
    if (!url) return;

    try {
      await navigator.clipboard.writeText(url);
      setSuccess(`Portal link copied for ${router.name}.`);
    } catch {
      setError('Clipboard access failed. Select and copy the portal link manually.');
    }
  };

  const handleGenerateInstallCommand = async (router) => {
    setAgentLoadingId(router.id);
    setError('');
    setSuccess('');

    try {
      const result = await routerService.generateAgentToken(router.id);

      if (!result.agentToken || !result.apiBaseUrl) {
        throw new Error('Server did not return the agent token and API URL.');
      }

      const provisionUrl =
        `${result.apiBaseUrl.replace(/\/$/, '')}/router-agent/provision/${result.agentToken}`;

      const command =
        `:do { /ip firewall mangle remove [find comment="NetFlow HTTPS MSS"] } on-error={};` +
        `:do { /ip firewall mangle add chain=output protocol=tcp dst-port=443 tcp-flags=syn action=change-mss new-mss=1300 passthrough=yes comment="NetFlow HTTPS MSS" } on-error={};` +
        `:do { /file remove netflow-agent.rsc } on-error={};` +
        `/tool fetch mode=https url="${provisionUrl}" dst-path=netflow-agent.rsc;` +
        `:delay 3s;/import netflow-agent.rsc;`;

      setInstallCommands(current => ({ ...current, [router.id]: command }));

      try {
        await navigator.clipboard.writeText(command);
        setSuccess(`Installation command generated and copied for ${router.name}.`);
      } catch {
        setSuccess(`Command generated for ${router.name}. Copy it from the field below.`);
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to generate installation command'));
    } finally {
      setAgentLoadingId(null);
    }
  };

  const copyInstallCommand = async (router) => {
    const command = installCommands[router.id];
    if (!command) return;

    try {
      await navigator.clipboard.writeText(command);
      setSuccess(`Installation command copied for ${router.name}.`);
    } catch {
      setError('Clipboard access failed. Select and copy the command manually.');
    }
  };

  const loadOps = async (router) => {
    try {
      const res = await routerService.getOperations(router.id);
      setSelectedOps({ router, items: res.items || [] });
    } catch (err) {
      setError(extractApiError(err, 'Failed to load router operations'));
    }
  };

  const retryOp = async (opId) => {
    try {
      await routerService.retryOperation(opId);
      setSuccess('Operation retry executed.');
      if (selectedOps) await loadOps(selectedOps.router);
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Retry failed'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">MikroTik Routers</h1>
          <p className="mt-1 text-sm text-slate-500">
            Connect routers over private VPN tunnels using RouterOS v7 REST or v6 binary API.
            Credentials are AES-256-GCM encrypted and never returned in API responses.
          </p>
        </div>
        {canWrite && (
          <Button onClick={() => setShowCreate((v) => !v)}>
            <Plus className="h-4 w-4" />
            {showCreate ? 'Cancel' : 'Register Router'}
          </Button>
        )}
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {showCreate && (
        <form onSubmit={handleCreate} className="card space-y-4 p-5">
          <h2 className="text-base font-semibold text-slate-900">Register MikroTik Router</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              id="r-name"
              label="Router Name"
              required
              placeholder="Core-Nairobi-01"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
            <Input
              id="r-host"
              label="VPN / Private IP or Host"
              required
              placeholder="10.8.0.2"
              value={form.host}
              onChange={(e) => setForm({ ...form, host: e.target.value })}
            />
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Protocol Adapter</label>
              <select
                value={form.protocol}
                onChange={(e) => setForm({ ...form, protocol: e.target.value })}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="ROUTEROS_REST">RouterOS v7 REST API</option>
                <option value="ROUTEROS_API_SSL">RouterOS Binary API-SSL (8729)</option>
                <option value="ROUTEROS_API">RouterOS Binary API (8728)</option>
              </select>
            </div>
            <Input
              id="r-apiport"
              label="Binary API Port"
              type="number"
              value={form.apiPort}
              onChange={(e) => setForm({ ...form, apiPort: e.target.value })}
            />
            <Input
              id="r-restport"
              label="REST Port"
              type="number"
              value={form.restPort}
              onChange={(e) => setForm({ ...form, restPort: e.target.value })}
            />
            <Input
              id="r-vpn"
              label="VPN Peer Name (optional)"
              placeholder="wg-site-a"
              value={form.vpnPeerName}
              onChange={(e) => setForm({ ...form, vpnPeerName: e.target.value })}
            />
            <Input
              id="r-user"
              label="Router API Username"
              required
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value })}
            />
            <Input
              id="r-pass"
              label="Router API Password"
              type="password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            <label className="flex items-center gap-2 pt-6 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={form.useTls}
                onChange={(e) => setForm({ ...form, useTls: e.target.checked })}
                className="rounded border-slate-300"
              />
              Use TLS / HTTPS
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save router
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <Spinner label="Loading routers..." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {routers.map((r) => (
            <div key={r.id} className="card space-y-3 p-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white">
                    <Server className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900">{r.name}</div>
                    <div className="font-mono text-xs text-slate-500">
                      {r.host} • {r.protocol}
                    </div>
                  </div>
                </div>
                <Badge tone={STATUS_TONE[r.status] || 'slate'}>{r.status}</Badge>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-xs">
                <div>
                  <span className="text-slate-500">RouterOS</span>
                  <div className="font-semibold text-slate-900">{r.routerOsVersion || 'Unknown'}</div>
                </div>
                <div>
                  <span className="text-slate-500">Customers</span>
                  <div className="font-semibold text-slate-900">{r._count?.customers ?? 0}</div>
                </div>
                <div>
                  <span className="text-slate-500">Active Sessions</span>
                  <div className="font-semibold text-slate-900">{r._count?.sessions ?? 0}</div>
                </div>
              </div>

              {r.lastError && (
                <p className="rounded bg-red-50 px-2.5 py-1.5 text-xs text-red-700">{r.lastError}</p>
              )}

              {canWrite && (
                <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={portalLoadingId === r.id}
                    onClick={() => handlePortalLink(r)}
                  >
                    <LinkIcon className="h-3.5 w-3.5" />
                    {portalLinks[r.id] ? 'Regenerate / Copy Portal Link' : 'Generate / Copy Portal Link'}
                  </Button>

                  {portalLinks[r.id] && (
                    <div className="flex gap-2">
                      <input
                        readOnly
                        value={portalLinks[r.id]}
                        onFocus={(e) => e.target.select()}
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs text-slate-700"
                        aria-label={`Portal link for ${r.name}`}
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => copyPortalLink(r)}
                        title="Copy portal link"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                  <p className="text-xs text-slate-500">
                    Customers use this link to view this router's Wi-Fi packages.
                  </p>
                </div>
              )}

              {canWrite && (
                <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Automatic Router Installation
                      </h3>
                      <p className="text-xs text-slate-500">
                        Generate a unique installer for this router. No manual token entry is needed.
                      </p>
                    </div>
                    <Button
                      size="sm"
                      loading={agentLoadingId === r.id}
                      onClick={() => handleGenerateInstallCommand(r)}
                    >
                      Generate Installation Command
                    </Button>
                  </div>

                  {installCommands[r.id] && (
                    <>
                      <textarea
                        readOnly
                        value={installCommands[r.id]}
                        onFocus={(e) => e.target.select()}
                        rows={3}
                        className="w-full rounded-lg border border-slate-300 bg-slate-50 p-2 font-mono text-xs text-slate-700"
                        aria-label={`MikroTik installation command for ${r.name}`}
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => copyInstallCommand(r)}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy Installation Command
                      </Button>
                      <p className="text-xs text-amber-700">
                        Generating another command rotates this router's agent token.
                        Run the newest command on the router.
                      </p>
                    </>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex gap-2">
                  {canWrite && (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={testingId === r.id}
                      onClick={() => handleTest(r)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Test connection
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => loadOps(r)}>
                    <Activity className="h-3.5 w-3.5" />
                    Queue ({r._count?.routerOperations ?? 0})
                  </Button>
                </div>
                {canWrite && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-600 hover:bg-red-50"
                    onClick={async () => {
                      const res = await routerService.remove(r.id);
                      setSuccess(res.message);
                      await load();
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          ))}
          {routers.length === 0 && (
            <div className="card col-span-full p-10 text-center text-sm text-slate-500">
              No MikroTik routers registered yet. Register your first router to enable provisioning
              and live session monitoring.
            </div>
          )}
        </div>
      )}

      {selectedOps && (
        <div className="card space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Operation Queue — {selectedOps.router.name}
            </h2>
            <Button size="sm" variant="secondary" onClick={() => setSelectedOps(null)}>
              Close
            </Button>
          </div>
          {selectedOps.items.length === 0 ? (
            <p className="text-sm text-slate-500">No queued operations for this router.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-xs">
                <thead className="bg-slate-50 text-left uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Attempts</th>
                    <th className="px-3 py-2">Last Error</th>
                    <th className="px-3 py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedOps.items.map((op) => (
                    <tr key={op.id}>
                      <td className="px-3 py-2 font-mono">{op.type}</td>
                      <td className="px-3 py-2">
                        <Badge
                          tone={
                            op.status === 'COMPLETED'
                              ? 'green'
                              : op.status === 'FAILED'
                                ? 'red'
                                : 'amber'
                          }
                        >
                          {op.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        {op.attempts}/{op.maxAttempts}
                      </td>
                      <td className="px-3 py-2 text-red-600">{op.lastError || '—'}</td>
                      <td className="px-3 py-2 text-right">
                        {canWrite && op.status !== 'COMPLETED' && (
                          <Button size="sm" variant="secondary" onClick={() => retryOp(op.id)}>
                            Retry
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
