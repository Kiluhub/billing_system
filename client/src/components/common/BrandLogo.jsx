import { Wifi } from 'lucide-react';

export function BrandLogo({ dark = false, subtitle = 'ISP Billing SaaS' }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-white shadow-sm">
        <Wifi className="h-5 w-5" />
      </div>
      <div className="leading-tight">
        <div className={`text-sm font-bold tracking-tight ${dark ? 'text-white' : 'text-slate-900'}`}>
          NetFlow Billing
        </div>
        {subtitle && (
          <div className={`text-[11px] font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
            {subtitle}
          </div>
        )}
      </div>
    </div>
  );
}
