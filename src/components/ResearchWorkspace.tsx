import React, { useMemo, useState } from 'react';
import { AlertCircle, Search } from 'lucide-react';
import { ResearchCardItem } from './ResearchCardItem';
import { isDentalNiche } from '../shared/businessClassifier';
import { validateResearchQuery } from '../shared/validation';
import type {
  ConfidenceLevel,
  ResearchCard,
  ResearchMode,
  ResearchResponse,
  VerificationStatus,
} from '../shared/types';

interface ResearchWorkspaceProps {
  savedDedupeKeys: Set<string>;
  onRunComplete: (response: ResearchResponse) => void;
  onInspectCard: (card: ResearchCard) => void;
  onSaveLead: (card: ResearchCard) => void;
  lastResponse: ResearchResponse | null;
}

const PRESET_NICHES = [
  'Dental Clinics',
  'HVAC & Home Services',
  'Boutique Law Firms',
  'Specialty Coffee Roasters',
  'Physiotherapy Clinics',
];

export function ResearchWorkspace({
  savedDedupeKeys,
  onRunComplete,
  onInspectCard,
  onSaveLead,
  lastResponse,
}: ResearchWorkspaceProps) {
  const [niche, setNiche] = useState('Dental Clinics');
  const [city, setCity] = useState('Austin');
  const [country, setCountry] = useState('United States');
  const [maxBusinesses, setMaxBusinesses] = useState('4');
  const [mode, setMode] = useState<ResearchMode>('demo');
  const [includeDentalHospitals, setIncludeDentalHospitals] = useState(false);
  const [targetUrlsText, setTargetUrlsText] = useState('');
  const [confidenceFilter, setConfidenceFilter] = useState<'All' | ConfidenceLevel>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | VerificationStatus>('All');

  const [isLoading, setIsLoading] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);

  const dentalMode = isDentalNiche(niche);

  const filteredResults = useMemo(() => {
    const items = lastResponse?.results ?? [];
    return items.filter((item) => {
      if (confidenceFilter !== 'All' && item.confidence !== confidenceFilter) return false;
      if (statusFilter !== 'All' && item.verificationStatus !== statusFilter) return false;
      return true;
    });
  }, [lastResponse, confidenceFilter, statusFilter]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setApiError(null);

    const parsedUrls = targetUrlsText
      .split(/\n|,/)
      .map((u) => u.trim())
      .filter(Boolean);

    const effectiveMax = mode === 'live' ? Math.min(5, Math.max(1, Number(maxBusinesses) || 5)) : Number(maxBusinesses);

    const validation = validateResearchQuery({
      niche,
      city,
      country,
      maxBusinesses: effectiveMax,
      mode,
      includeDentalHospitals: dentalMode ? includeDentalHospitals : false,
      targetUrls: mode === 'live' ? parsedUrls : [],
      existingDedupeKeys: Array.from(savedDedupeKeys),
    });

    if (!validation.valid || !validation.sanitized) {
      setFieldErrors(validation.errors);
      return;
    }

    setFieldErrors({});
    setIsLoading(true);

    try {
      const res = await fetch('/api/research/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validation.sanitized),
      });

      const payload = await res.json();
      if (!res.ok) {
        if (payload.fieldErrors) {
          setFieldErrors(payload.fieldErrors);
        }
        throw new Error(payload.error || `Research failed (${res.status}).`);
      }

      onRunComplete(payload as ResearchResponse);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Unable to execute research.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-amber-50/80 border border-amber-200 rounded-xl px-4 py-3 text-xs sm:text-sm text-amber-950 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <span className="font-semibold">Live Firecrawl vs. Demo Sample:</span>{' '}
          Live Firecrawl uses server-side <code className="font-mono text-xs">FIRECRAWL_API_KEY</code> to discover and scrape up to 5 official business websites per run with Gemini analysis—never generating fake businesses or hiding access errors.
        </div>
        <span className="text-xs font-medium text-amber-800 whitespace-nowrap shrink-0">
          Manual 1-to-1 outreach only
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Research configuration"
          className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-5"
        >
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-slate-900">Opportunity Discovery</h1>
            <p className="text-xs text-slate-500">
              Define a niche and geography to surface verifiable website and workflow gaps.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="research-mode" className="block text-xs font-medium text-slate-700">
                Research Mode
              </label>
              <div
                id="research-mode"
                role="group"
                aria-label="Research Mode"
                className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
              >
                <button
                  type="button"
                  onClick={() => setMode('demo')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'demo'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Demo Sample
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('live');
                    if (Number(maxBusinesses) > 5) setMaxBusinesses('5');
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mode === 'live'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Live Firecrawl
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="niche-input" className="block text-xs font-medium text-slate-700">
                Business Niche
              </label>
              <input
                id="niche-input"
                type="text"
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                placeholder="e.g., Dental Clinics"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600"
              />
              {fieldErrors.niche && (
                <p className="text-xs text-rose-600">{fieldErrors.niche}</p>
              )}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-xs text-slate-500">
                <span>Try:</span>
                {PRESET_NICHES.map((preset, idx) => (
                  <span key={preset} className="inline-flex items-center gap-2">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <button
                      type="button"
                      onClick={() => setNiche(preset)}
                      className={`hover:text-indigo-700 hover:underline transition-colors ${
                        niche === preset ? 'text-indigo-700 font-medium' : 'text-slate-600'
                      }`}
                    >
                      {preset}
                    </button>
                  </span>
                ))}
              </div>
              {dentalMode && (
                <label className="flex items-start gap-2 pt-1.5 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    id="include-dental-hospitals"
                    type="checkbox"
                    checked={includeDentalHospitals}
                    onChange={(e) => setIncludeDentalHospitals(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                  />
                  <span>
                    Include dental hospitals and college hospitals{' '}
                    <span className="text-slate-500">(regulators, councils, labs & suppliers remain excluded)</span>
                  </span>
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="city-input" className="block text-xs font-medium text-slate-700">
                  City
                </label>
                <input
                  id="city-input"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g., Austin"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600"
                />
                {fieldErrors.city && (
                  <p className="text-xs text-rose-600">{fieldErrors.city}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="country-input" className="block text-xs font-medium text-slate-700">
                  Country
                </label>
                <input
                  id="country-input"
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  placeholder="e.g., United States"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600"
                />
                {fieldErrors.country && (
                  <p className="text-xs text-rose-600">{fieldErrors.country}</p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="max-businesses-input" className="block text-xs font-medium text-slate-700">
                {mode === 'live'
                  ? 'Maximum Official Websites to Scrape (1–5)'
                  : 'Maximum Businesses to Research (1–20)'}
              </label>
              <input
                id="max-businesses-input"
                type="number"
                min={1}
                max={mode === 'live' ? 5 : 20}
                value={mode === 'live' && Number(maxBusinesses) > 5 ? '5' : maxBusinesses}
                onChange={(e) => setMaxBusinesses(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-indigo-600"
              />
              {fieldErrors.maxBusinesses && (
                <p className="text-xs text-rose-600">{fieldErrors.maxBusinesses}</p>
              )}
            </div>

            {mode === 'live' && (
              <div className="space-y-1.5">
                <label htmlFor="target-urls-input" className="block text-xs font-medium text-slate-700">
                  Specific Target URLs (optional — leave blank for Firecrawl Search)
                </label>
                <textarea
                  id="target-urls-input"
                  rows={3}
                  value={targetUrlsText}
                  onChange={(e) => setTargetUrlsText(e.target.value)}
                  placeholder="Leave blank to search automatically by Niche + City + Country, or paste up to 5 official URLs"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600"
                />
                {fieldErrors.targetUrls && (
                  <p className="text-xs text-rose-600">{fieldErrors.targetUrls}</p>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>{isLoading ? 'Researching Opportunities...' : 'Run Opportunity Research'}</span>
            </button>
          </form>
        </section>

        <section aria-label="Research results" className="lg:col-span-8 space-y-4">
          {apiError && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3 text-sm text-rose-900"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-medium">Research could not run</p>
                <p className="text-xs text-rose-800 mt-0.5">{apiError}</p>
              </div>
            </div>
          )}

          {lastResponse && (
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
                  <span className="font-semibold text-slate-900">
                    {lastResponse.results.length} opportunities found
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{lastResponse.providerUsed}</span>
                  <span aria-hidden="true">·</span>
                  <span>{lastResponse.duplicatesSkipped} batch duplicates skipped</span>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
                  {(['All', 'High', 'Medium', 'Low'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setConfidenceFilter(level)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        confidenceFilter === level
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                <span className="text-xs font-medium text-slate-500">Result Status:</span>
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['All', 'Verified Match', 'Related Business', 'Rejected/Unverified'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setStatusFilter(status)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        statusFilter === status
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {lastResponse && lastResponse.warnings.length > 0 && (
            <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-700 space-y-1">
              {lastResponse.warnings.map((w, idx) => (
                <p key={idx}>{w}</p>
              ))}
            </div>
          )}

          {lastResponse && lastResponse.failedSites && lastResponse.failedSites.length > 0 && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-900 space-y-1.5"
            >
              <p className="font-semibold">
                {lastResponse.failedSites.length} website(s) could not be accessed or analyzed:
              </p>
              <ul className="list-disc list-inside space-y-0.5 text-rose-800">
                {lastResponse.failedSites.map((f, idx) => (
                  <li key={idx} className="break-words">
                    <span className="font-mono">{f.url}</span>: {f.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {isLoading && (
            <div className="grid grid-cols-1 gap-4" aria-busy="true">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 animate-pulse"
                >
                  <div className="h-5 w-1/3 bg-slate-200 rounded" />
                  <div className="h-3 w-1/2 bg-slate-100 rounded" />
                  <div className="h-16 w-full bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          )}

          {!isLoading && !lastResponse && !apiError && (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <h2 className="text-base font-semibold text-slate-900">Ready to surface business gaps</h2>
              <p className="text-sm text-slate-600 max-w-md mx-auto">
                Enter a niche, city, country, and maximum count on the left, then run research to inspect evidence-backed opportunity cards.
              </p>
            </div>
          )}

          {!isLoading && lastResponse && filteredResults.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">No opportunities match the active filter</p>
              <p className="text-xs text-slate-500">
                Switch the confidence filter back to All or run another search.
              </p>
            </div>
          )}

          {!isLoading && filteredResults.length > 0 && (
            <div className="grid grid-cols-1 gap-4" data-testid="research-results-list">
              {filteredResults.map((card) => (
                <ResearchCardItem
                  key={card.id}
                  card={card}
                  isSaved={savedDedupeKeys.has(card.dedupeKey)}
                  onInspect={onInspectCard}
                  onSaveLead={onSaveLead}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
