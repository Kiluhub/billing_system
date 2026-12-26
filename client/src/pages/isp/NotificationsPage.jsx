import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { Spinner } from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';
import { notificationService } from '../../services/platformService';

export default function NotificationsPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('CUSTOMERS_WRITE');

  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ channel: 'IN_APP', recipient: '', subject: '', body: '' });
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await notificationService.list();
      setItems(res.items || []);
      setUnreadCount(res.unreadCount || 0);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load notifications'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSend = async (e) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      await notificationService.create(form);
      setForm({ channel: 'IN_APP', recipient: '', subject: '', body: '' });
      await load();
    } catch (err) {
      setError(extractApiError(err, 'Failed to create notification'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Notifications</h1>
          <p className="mt-1 text-sm text-slate-500">
            In-app messages and queued SMS/email announcements ({unreadCount} unread).
          </p>
        </div>
        {unreadCount > 0 && (
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await notificationService.markAllRead();
              await load();
            }}
          >
            <CheckCheck className="h-4 w-4" />
            Mark all read
          </Button>
        )}
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      {canCreate && (
        <form onSubmit={handleSend} className="card space-y-4 p-5">
          <h2 className="text-base font-semibold text-slate-900">New Notification</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Channel</label>
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value })}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="IN_APP">In-App</option>
                <option value="EMAIL">Email (Queued)</option>
                <option value="SMS">SMS (Queued)</option>
              </select>
            </div>
            <Input
              id="n-rec"
              label="Recipient"
              required
              placeholder="All staff / phone / email"
              value={form.recipient}
              onChange={(e) => setForm({ ...form, recipient: e.target.value })}
            />
            <Input
              id="n-sub"
              label="Subject (optional)"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
            />
          </div>
          <Input
            id="n-body"
            label="Message"
            required
            value={form.body}
            onChange={(e) => setForm({ ...form, body: e.target.value })}
          />
          <div className="flex justify-end">
            <Button type="submit" loading={sending}>
              Send notification
            </Button>
          </div>
        </form>
      )}

      <div className="card divide-y divide-slate-100">
        {loading ? (
          <Spinner label="Loading notifications..." />
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No notifications yet.</div>
        ) : (
          items.map((n) => (
            <div key={n.id} className="flex items-start justify-between gap-4 p-4">
              <div className="flex items-start gap-3">
                <Bell
                  className={`mt-1 h-4 w-4 shrink-0 ${n.readAt ? 'text-slate-300' : 'text-brand-600'}`}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900">
                      {n.subject || n.recipient}
                    </span>
                    <Badge tone="blue">{n.channel}</Badge>
                    <Badge tone={n.status === 'SENT' ? 'green' : 'amber'}>{n.status}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{n.body}</p>
                  <p className="mt-1 text-xs text-slate-400">
                    To: {n.recipient} • {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
              </div>
              {!n.readAt && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    await notificationService.markRead(n.id);
                    await load();
                  }}
                >
                  Mark read
                </Button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
