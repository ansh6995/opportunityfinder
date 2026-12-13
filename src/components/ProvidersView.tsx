import { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { ProviderStatus } from '../shared/types';

interface ProviderStatusPayload {
  providers: ProviderStatus[];
  rateLimits: {
    researchPerMinute: number;
    aiActionsPerMinute: number;
  };
  safeguards: {
    automatedBulkMessaging: boolean;
    ssrfProtection: boolean;
    duplicateDetection: boolean;
  };
}

export function ProvidersView() {
  const [data, setData] = useState<ProviderStatusPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/providers/status')
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to fetch provider status (${r.status})`);
        return r.json();
      })
      .then((payload: ProviderStatusPayload) => {
        if (active) setData(payload);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load provider status.');
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div role="alert" className="bg-rose-50 border border-rose-200 rounded-xl p-5 text-sm text-rose-900">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
        Loading server provider status...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
        <h1 className="text-lg font-semibold text-slate-900">Modular Providers & Safeguards</h1>
        <p className="text-sm text-slate-600">
          All search, Firecrawl extraction, and Gemini keys live exclusively on the Node.js server. Unconfigured live providers never fabricate live results.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.providers.map((provider) => (
          <article key={provider.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">{provider.name}</h2>
                <p className="text-xs text-slate-500 capitalize">
                  {provider.role} provider
                  {provider.modelName ? ` · ${provider.modelName}` : ''}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                  provider.configured ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {provider.configured ? (
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{provider.modeLabel}</span>
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">{provider.detail}</p>
          </article>
        ))}
      </div>

      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-indigo-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">Active Platform Safeguards</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1 text-xs">
          <div className="space-y-1">
            <p className="font-medium text-slate-900">Research Rate Limit</p>
            <p className="text-slate-600 tabular-nums">{data.rateLimits.researchPerMinute} requests / min per IP</p>
          </div>
          <div className="space-y-1">
            <p className="font-medium text-slate-900">AI Action Rate Limit</p>
            <p className="text-slate-600 tabular-nums">{data.rateLimits.aiActionsPerMinute} requests / min per IP</p>
          </div>
          <div className="space-y-1">
            <p className="font-medium text-slate-900">Duplicate Detection</p>
            <p className="text-slate-600">Canonical domain & name+city keys prevent repeat research</p>
          </div>
          <div className="space-y-1">
            <p className="font-medium text-slate-900">No Automated Bulk Sending</p>
            <p className="text-slate-600">Outreach drafts require single-business human review</p>
          </div>
        </div>
      </section>
    </div>
  );
}
