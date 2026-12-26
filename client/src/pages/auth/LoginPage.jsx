import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shield, Router, CreditCard } from 'lucide-react';
import { Alert } from '../../components/common/Alert';
import { BrandLogo } from '../../components/common/BrandLogo';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { getHomePathForRole } from '../../context/AuthContext';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ email: '', password: '', tenantSlug: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        email: form.email.trim(),
        password: form.password,
        ...(form.tenantSlug.trim() ? { tenantSlug: form.tenantSlug.trim().toLowerCase() } : {}),
      };
      const user = await login(payload);
      navigate(getHomePathForRole(user.role?.code), { replace: true });
    } catch (err) {
      setError(extractApiError(err, 'Invalid email or password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-slate-950 p-12 text-white lg:flex">
        <BrandLogo dark subtitle="Universal MikroTik Billing SaaS" />
        <div className="max-w-md space-y-6">
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Run your ISP billing, routers, and M-Pesa collections from one platform.
          </h1>
          <p className="text-sm leading-relaxed text-slate-400">
            Built for independent internet service providers with strict multi-tenant isolation,
            RouterOS v6/v7 adapter architecture, and verified PayHero STK Push reconciliation.
          </p>
          <div className="space-y-3 pt-2 text-sm text-slate-300">
            <div className="flex items-center gap-3">
              <Shield className="h-4 w-4 text-brand-500" />
              <span>Tenant-isolated accounts, RBAC & encrypted credentials</span>
            </div>
            <div className="flex items-center gap-3">
              <Router className="h-4 w-4 text-brand-500" />
              <span>Hotspot vouchers & PPPoE management across MikroTik fleets</span>
            </div>
            <div className="flex items-center gap-3">
              <CreditCard className="h-4 w-4 text-brand-500" />
              <span>Automated M-Pesa PayHero verification & invoicing</span>
            </div>
          </div>
        </div>
        <div className="text-xs text-slate-500">Multi-tenant ISP Billing Platform</div>
      </div>

      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden">
            <BrandLogo subtitle="Universal MikroTik Billing SaaS" />
          </div>

          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Sign in</h2>
            <p className="mt-1 text-sm text-slate-500">
              Access your Super Admin, ISP Admin, Staff, or Customer dashboard.
            </p>
          </div>

          {error && <Alert variant="error">{error}</Alert>}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              id="email"
              label="Email address"
              type="email"
              autoComplete="email"
              required
              placeholder="admin@yourisp.co.ke"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <Input
              id="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              required
              placeholder="Enter your password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            <Input
              id="tenantSlug"
              label="ISP Workspace Slug (optional)"
              type="text"
              placeholder="e.g. safari-fiber"
              hint="Leave blank for Super Admin or direct email sign-in."
              value={form.tenantSlug}
              onChange={(e) => setForm({ ...form, tenantSlug: e.target.value })}
            />
            <Button type="submit" className="w-full" size="lg" loading={submitting}>
              Sign in to dashboard
            </Button>
          </form>

          <p className="text-center text-sm text-slate-600">
            New ISP operator?{' '}
            <Link to="/register" className="font-semibold text-brand-600 hover:text-brand-700">
              Register your ISP workspace
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
