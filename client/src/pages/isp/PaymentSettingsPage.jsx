import { useEffect, useState } from 'react';
import { CheckCircle2, Clock3, ShieldCheck, Wallet } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Spinner } from '../../components/common/Spinner';
import { extractApiError } from '../../services/api';
import { paymentsService } from '../../services/platformService';

const methods = [
  { name: 'PayHero', detail: 'M-Pesa STK Push integration', active: true },
  { name: 'M-Pesa Direct', detail: 'Direct Safaricom Daraja integration', active: false },
  { name: 'Manual Cash', detail: 'Record cash payments', active: false },
  { name: 'Bank Transfer', detail: 'Bank payment reconciliation', active: false },
  { name: 'Airtel Money', detail: 'Airtel Money collections', active: false },
];

export default function PaymentSettingsPage() {
  const [config, setConfig] = useState(null);
  const [channelId, setChannelId] = useState('');
  const [apiUsername, setApiUsername] = useState('');
  const [apiPassword, setApiPassword] = useState('');
  const [callbackUrl, setCallbackUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    paymentsService.getConfiguration()
      .then((result) => {
        setConfig(result);
        setChannelId(result.channelId || '');
        setCallbackUrl(result.callbackUrl || '');
      })
      .catch((err) => setError(extractApiError(err, 'Could not load payment settings')))
      .finally(() => setLoading(false));
  }, []);

  async function save(event) {
    event.preventDefault();
    setError('');
    setMessage('');
    setSaving(true);
    try {
      const result = await paymentsService.configurePayHero({
        channelId,
        apiUsername,
        apiPassword,
        ...(callbackUrl.trim() ? { callbackUrl: callbackUrl.trim() } : {}),
      });
      setMessage(result.message || 'PayHero settings saved.');
      setConfig((current) => ({ ...current, configured: true, isActive: true, channelId, callbackUrl }));
      setApiUsername('');
      setApiPassword('');
    } catch (err) {
      setError(extractApiError(err, 'Could not save PayHero settings'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Spinner label="Loading payment settings..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Payment Methods</h1>
        <p className="mt-1 text-sm text-slate-500">Configure how your customers pay for internet services.</p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {methods.map((method) => (
          <div key={method.name} className={`card p-4 ${method.active ? 'border-brand-300' : ''}`}>
            <div className="flex items-center justify-between">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <Wallet className="h-5 w-5" />
              </div>
              {method.active ? (
                <span className="rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-700">
                  Available
                </span>
              ) : (
                <span className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  <Clock3 className="h-3 w-3" /> Coming soon
                </span>
              )}
            </div>
            <h2 className="mt-3 font-semibold text-slate-900">{method.name}</h2>
            <p className="mt-1 text-sm text-slate-500">{method.detail}</p>
          </div>
        ))}
      </div>

      <form onSubmit={save} className="card max-w-3xl space-y-5 p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-green-50 p-2 text-green-700"><ShieldCheck className="h-5 w-5" /></div>
          <div>
            <h2 className="font-semibold text-slate-900">PayHero Configuration</h2>
            <p className="mt-1 text-sm text-slate-500">
              Your API credentials are encrypted before being stored. They are never displayed again.
            </p>
            <p className="mt-2 text-xs font-medium text-slate-600">
              {config?.configured ? 'PayHero credentials are configured.' : 'PayHero has not been configured yet.'}
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            PayHero Channel ID
            <input required value={channelId} onChange={(e) => setChannelId(e.target.value)}
              inputMode="numeric" pattern="[0-9]+" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              placeholder="Enter channel ID" />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            API Username
            <input required value={apiUsername} onChange={(e) => setApiUsername(e.target.value)}
              autoComplete="off" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              placeholder="PayHero API username" />
          </label>
          <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
            API Password
            <input required type="password" value={apiPassword} onChange={(e) => setApiPassword(e.target.value)}
              autoComplete="new-password" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              placeholder="Enter API password" />
          </label>
          <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
            Callback URL (optional)
            <input type="url" value={callbackUrl} onChange={(e) => setCallbackUrl(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              placeholder="https://your-domain.example/callback" />
          </label>
        </div>

        <p className="text-xs text-slate-500">
          To update an existing configuration, enter the channel ID and both API credentials again.
        </p>
        <button disabled={saving} className="rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60">
          {saving ? 'Saving...' : 'Save PayHero Configuration'}
        </button>
      </form>
    </div>
  );
}
