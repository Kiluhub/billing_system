import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '../../components/common/Alert';
import { BrandLogo } from '../../components/common/BrandLogo';
import { Button } from '../../components/common/Button';
import { Input } from '../../components/common/Input';
import { useAuth } from '../../hooks/useAuth';
import { extractApiError } from '../../services/api';

export default function RegisterIspPage() {
  const { registerIsp } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    businessName: '',
    slug: '',
    contactEmail: '',
    contactPhone: '',
    adminName: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const payload = {
        businessName: form.businessName.trim(),
        ...(form.slug.trim() ? { slug: form.slug.trim().toLowerCase() } : {}),
        contactEmail: form.contactEmail.trim(),
        ...(form.contactPhone.trim() ? { contactPhone: form.contactPhone.trim() } : {}),
        adminName: form.adminName.trim(),
        password: form.password,
      };
      await registerIsp(payload);
      navigate('/isp', { replace: true });
    } catch (err) {
      setError(extractApiError(err, 'Unable to register ISP workspace'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex justify-center">
          <BrandLogo subtitle="ISP Onboarding" />
        </div>

        <div className="card p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="text-xl font-bold text-slate-900">Register your ISP workspace</h1>
            <p className="mt-1 text-sm text-slate-500">
              Creates an isolated multi-tenant workspace and assigns your ISP Admin account.
            </p>
          </div>

          {error && (
            <Alert variant="error" className="mb-4">
              {error}
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              id="businessName"
              label="ISP Business Name"
              required
              placeholder="Safari Fiber Networks Ltd"
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
            />
            <Input
              id="slug"
              label="Workspace Slug (optional)"
              placeholder="safari-fiber"
              hint="Lowercase letters, numbers, and hyphens only. Auto-generated if omitted."
              value={form.slug}
              onChange={(e) => setForm({ ...form, slug: e.target.value })}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                id="adminName"
                label="Admin Full Name"
                required
                placeholder="Jane Doe"
                value={form.adminName}
                onChange={(e) => setForm({ ...form, adminName: e.target.value })}
              />
              <Input
                id="contactPhone"
                label="Phone Number"
                placeholder="+254712345678"
                value={form.contactPhone}
                onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              />
            </div>
            <Input
              id="contactEmail"
              label="Business / Admin Email"
              type="email"
              required
              placeholder="admin@safarifiber.co.ke"
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
            />
            <Input
              id="password"
              label="Admin Password"
              type="password"
              required
              hint="Minimum 8 characters with uppercase, lowercase, and a number."
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />

            <Button type="submit" className="w-full" size="lg" loading={submitting}>
              Create ISP workspace
            </Button>
          </form>

          <p className="mt-5 text-center text-sm text-slate-600">
            Already registered?{' '}
            <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
