import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Spinner } from '../../components/common/Spinner';
import { extractApiError } from '../../services/api';
import { paymentsService } from '../../services/platformService';

const money = (value) => `KES ${Number(value || 0).toLocaleString('en-KE', { minimumFractionDigits: 2 })}`;
const date = (value) => value ? new Date(value).toLocaleString() : '—';

function Status({ value }) {
  const colors = {
    COMPLETED: 'bg-green-100 text-green-700',
    PROCESSING: 'bg-blue-100 text-blue-700',
    PENDING: 'bg-amber-100 text-amber-700',
    FAILED: 'bg-red-100 text-red-700',
    CANCELLED: 'bg-slate-100 text-slate-600',
    REFUNDED: 'bg-purple-100 text-purple-700',
  };
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${colors[value] || colors.PENDING}`}>{value}</span>;
}

export default function TransactionsPage() {
  const [result, setResult] = useState({ items: [], total: 0, page: 1, pages: 1 });
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (page = 1) => {
    setLoading(true);
    setError('');
    try {
      const data = await paymentsService.listTransactions({
        page, ...(status ? { status } : {}), ...(search.trim() ? { search: search.trim() } : {}),
      });
      setResult(data);
    } catch (err) {
      setError(extractApiError(err, 'Could not load transactions'));
    } finally {
      setLoading(false);
    }
  }, [status, search]);

  useEffect(() => { load(1); }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Transactions</h1>
          <p className="mt-1 text-sm text-slate-500">Payment history for your ISP workspace.</p>
        </div>
        <button onClick={() => load(result.page)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <div className="card flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load(1)}
            placeholder="Search reference, receipt or phone"
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm" />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
          <option value="">All statuses</option>
          {['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED', 'REFUNDED'].map((v) => <option key={v}>{v}</option>)}
        </select>
        <button onClick={() => load(1)} className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white">Search</button>
      </div>

      <div className="card overflow-hidden">
        {loading ? <div className="p-8"><Spinner label="Loading transactions..." /></div> : (
          <>
            <div className="border-b border-slate-100 px-5 py-3 text-sm text-slate-500">
              {result.total} transaction(s) found
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Date</th><th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Phone</th><th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Provider</th><th className="px-4 py-3">M-Pesa Receipt</th>
                    <th className="px-4 py-3">Status</th><th className="px-4 py-3">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.items?.map((item) => (
                    <tr key={item.id} className="text-slate-700">
                      <td className="whitespace-nowrap px-4 py-3">{date(item.createdAt)}</td>
                      <td className="px-4 py-3 font-medium">{item.customer?.fullName || '—'}</td>
                      <td className="px-4 py-3">{item.phoneNumber || item.customer?.phone || '—'}</td>
                      <td className="whitespace-nowrap px-4 py-3 font-semibold">{money(item.amountKes)}</td>
                      <td className="px-4 py-3">{item.provider}</td>
                      <td className="px-4 py-3">{item.mpesaReceipt || '—'}</td>
                      <td className="px-4 py-3"><Status value={item.status} /></td>
                      <td className="max-w-[180px] truncate px-4 py-3 font-mono text-xs" title={item.reference}>{item.reference}</td>
                    </tr>
                  ))}
                  {!result.items?.length && <tr><td colSpan="8" className="px-4 py-10 text-center text-slate-500">No transactions found.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-sm">
              <span className="text-slate-500">Page {result.page} of {Math.max(1, result.pages)}</span>
              <div className="flex gap-2">
                <button disabled={result.page <= 1} onClick={() => load(result.page - 1)}
                  className="rounded border px-3 py-1.5 disabled:opacity-40">Previous</button>
                <button disabled={result.page >= result.pages} onClick={() => load(result.page + 1)}
                  className="rounded border px-3 py-1.5 disabled:opacity-40">Next</button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
