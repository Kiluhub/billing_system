import { useEffect, useState } from 'react';
import { Wifi } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { Badge } from '../../components/common/Badge';
import { Spinner } from '../../components/common/Spinner';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';
import { packageService } from '../../services/packageService';

function formatSpeed(kbps) {
  return kbps >= 1024 ? `${(kbps / 1024).toFixed(kbps % 1024 === 0 ? 0 : 1)} Mbps` : `${kbps} Kbps`;
}

export default function CustomerHomePage() {
  const { user } = useAuth();
  const [packages, setPackages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    packageService
      .listAvailable()
      .then((res) => setPackages(res.items || []))
      .catch((err) => setError(extractApiError(err, 'Failed to load internet packages')))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="card p-6">
        <h1 className="text-xl font-bold text-slate-900">Hello, {user?.fullName}</h1>
        <p className="mt-1 text-sm text-slate-500">
          ISP Provider: {user?.tenant?.name || '—'} • {user?.email}
        </p>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold text-slate-900">Available Internet Packages</h2>
        {error && <Alert variant="error">{error}</Alert>}
        {loading ? (
          <Spinner label="Loading packages..." />
        ) : packages.length === 0 ? (
          <div className="card p-8 text-center text-sm text-slate-500">
            No active packages published by your ISP yet.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {packages.map((pkg) => (
              <div key={pkg.id} className="card space-y-2 p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <Wifi className="h-4 w-4 text-brand-600" />
                    {pkg.name}
                  </div>
                  <Badge tone={pkg.connectionType === 'PPPOE' ? 'blue' : 'amber'}>
                    {pkg.connectionType}
                  </Badge>
                </div>
                {pkg.description && <p className="text-xs text-slate-500">{pkg.description}</p>}
                <div className="flex items-baseline justify-between pt-2">
                  <span className="text-lg font-bold text-slate-900">
                    KES {pkg.priceKes.toLocaleString()}
                  </span>
                  <span className="text-xs text-slate-500">
                    {formatSpeed(pkg.downloadSpeedKbps)} / {formatSpeed(pkg.uploadSpeedKbps)} •{' '}
                    {pkg.durationValue} {pkg.durationUnit.toLowerCase()}
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  Data: {pkg.isUnlimitedData ? 'Unlimited' : `${pkg.dataAllowanceMb} MB`}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
