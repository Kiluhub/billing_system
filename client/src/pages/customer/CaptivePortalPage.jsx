import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api, { extractApiError } from '../../services/api';
import { Button } from '../../components/common/Button';

function formatDuration(value, unit) {
  if (!value || !unit) return '';
  const label = String(unit).toLowerCase();
  return `${value} ${label}${value === 1 ? '' : 's'}`;
}

function formatSpeed(kbps) {
  if (!kbps) return 'Standard speed';
  return kbps >= 1000
    ? `${(kbps / 1000).toFixed(kbps % 1000 === 0 ? 0 : 1)} Mbps`
    : `${kbps} Kbps`;
}

export default function CaptivePortalPage() {
  const { token } = useParams();
  const [portal, setPortal] = useState(null);
  const [selectedPackage, setSelectedPackage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function loadPortal() {
      try {
        setLoading(true);
        setError('');
        const { data } = await api.get(`/portal/${encodeURIComponent(token)}`);
        if (active) setPortal(data);
      } catch (err) {
        if (active) setError(extractApiError(err, 'Unable to load this Wi-Fi portal.'));
      } finally {
        if (active) setLoading(false);
      }
    }

    loadPortal();
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-brand-600 border-t-transparent" />
          <p className="mt-4 text-sm text-slate-600">Loading Wi-Fi packages...</p>
        </div>
      </main>
    );
  }

  if (error || !portal) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-slate-900">Wi-Fi portal unavailable</h1>
          <p className="mt-3 text-sm text-slate-600">{error || 'This portal link is invalid or inactive.'}</p>
          <Button className="mt-6" onClick={() => window.location.reload()}>
            Try again
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <header className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-2xl font-bold text-white">
            Wi
          </div>
          <p className="text-xs font-semibold uppercase tracking-widest text-brand-600">
            Wi-Fi access
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">
            {portal.router?.name || 'Welcome'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Choose an internet package to get connected.
          </p>
        </header>

        {!portal.packages?.length ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
            <h2 className="font-semibold text-slate-900">No packages available</h2>
            <p className="mt-2 text-sm text-slate-600">
              There are currently no active HotSpot packages for this network.
            </p>
          </div>
        ) : (
          <section>
            <div className="grid gap-4 sm:grid-cols-2">
              {portal.packages.map((item) => {
                const selected = selectedPackage === item.id;

                return (
                  <article
                    key={item.id}
                    className={`rounded-2xl border bg-white p-5 shadow-sm transition ${
                      selected
                        ? 'border-brand-600 ring-2 ring-brand-600/20'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">{item.name}</h2>
                        {item.description && (
                          <p className="mt-1 text-sm text-slate-500">{item.description}</p>
                        )}
                      </div>
                      {selected && (
                        <span className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
                          Selected
                        </span>
                      )}
                    </div>

                    <p className="mt-5 text-3xl font-bold text-slate-900">
                      KSh {Number(item.priceKes).toLocaleString('en-KE')}
                    </p>

                    <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm text-slate-600">
                      <p>Duration: {formatDuration(item.durationValue, item.durationUnit)}</p>
                      <p>Download: {formatSpeed(item.downloadSpeedKbps)}</p>
                      <p>Upload: {formatSpeed(item.uploadSpeedKbps)}</p>
                      {item.dataAllowanceMb && (
                        <p>Data allowance: {(
                          Number(item.dataAllowanceMb) / 1024
                        ).toFixed(2)} GB</p>
                      )}
                    </div>

                    <Button
                      block
                      className="mt-5 w-full"
                      variant={selected ? 'secondary' : 'primary'}
                      onClick={() => setSelectedPackage(item.id)}
                    >
                      {selected ? 'Package selected' : 'Select package'}
                    </Button>
                  </article>
                );
              })}
            </div>

            {selectedPackage && (
              <div className="mt-6 rounded-xl border border-brand-200 bg-white p-5 text-center">
                <p className="font-semibold text-slate-900">Package selected</p>
                <p className="mt-1 text-sm text-slate-600">
                  M-Pesa checkout will be available in the next setup stage.
                </p>
                <Button
                  variant="secondary"
                  className="mt-3"
                  onClick={() => setSelectedPackage(null)}
                >
                  Change package
                </Button>
              </div>
            )}
          </section>
        )}

        <footer className="mt-10 text-center text-xs text-slate-400">
          Internet access provided by {portal.router?.name || 'this network'}.
        </footer>
      </div>
    </main>
  );
}
