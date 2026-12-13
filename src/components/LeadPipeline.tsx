import { useMemo, useState } from 'react';
import { Cloud, Download, ExternalLink, FileText, HardDrive, Trash2 } from 'lucide-react';
import { validatePublicHttpUrl } from '../shared/validation';
import type { LeadReviewStatus, SavedLead } from '../shared/types';

interface LeadPipelineProps {
  leads: SavedLead[];
  isSignedIn: boolean;
  localPendingSyncCount: number;
  onSyncLocalToCloud: () => void;
  onOpenWorkbench: (lead: SavedLead) => void;
  onUpdateReview: (leadId: string, reviewStatus: LeadReviewStatus, notes: string) => void;
  onDeleteLead: (leadId: string) => void;
  onGoToResearch: () => void;
}

const STATUS_LABELS: Record<LeadReviewStatus, string> = {
  new: 'New',
  reviewed: 'Reviewed',
  outreach_ready: 'Outreach Ready',
  sent_manually: 'Sent Manually',
  archived: 'Archived',
};

export function LeadPipeline({
  leads,
  isSignedIn,
  localPendingSyncCount,
  onSyncLocalToCloud,
  onOpenWorkbench,
  onUpdateReview,
  onDeleteLead,
  onGoToResearch,
}: LeadPipelineProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | LeadReviewStatus>('all');
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  const filteredLeads = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return leads.filter((lead) => {
      if (statusFilter !== 'all' && lead.reviewStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        lead.businessName.toLowerCase().includes(q) ||
        lead.niche.toLowerCase().includes(q) ||
        lead.city.toLowerCase().includes(q) ||
        lead.observedIssue.toLowerCase().includes(q)
      );
    });
  }, [leads, searchTerm, statusFilter]);

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(filteredLeads, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nichesignal-leads-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-slate-700">
          {isSignedIn ? (
            <>
              <Cloud className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">Firestore Cloud Sync Active</strong> ·{' '}
                Your saved leads, research runs, and outreach drafts persist securely in Firebase Firestore.
              </span>
            </>
          ) : (
            <>
              <HardDrive className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
              <span>
                <strong className="font-semibold text-slate-900">Local Demo Storage</strong> ·{' '}
                Sign in with Google in the top bar to persist leads to Firebase Firestore across devices.
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isSignedIn && localPendingSyncCount > 0 && (
            <button
              type="button"
              onClick={onSyncLocalToCloud}
              className="px-3 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors whitespace-nowrap"
            >
              Sync {localPendingSyncCount} Local Lead{localPendingSyncCount === 1 ? '' : 's'}
            </button>
          )}
          <button
            type="button"
            onClick={handleExportJson}
            disabled={filteredLeads.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex-1 max-w-sm">
          <label htmlFor="lead-search" className="sr-only">
            Search saved leads
          </label>
          <input
            id="lead-search"
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter by business, niche, city, or issue..."
            className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'new', 'reviewed', 'outreach_ready', 'sent_manually', 'archived'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === status
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {status === 'all' ? `All (${leads.length})` : STATUS_LABELS[status]}
            </button>
          ))}
        </div>
      </div>

      {leads.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Your Lead Pipeline is empty</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Run a niche discovery scan and save promising opportunities to review evidence, tailor solutions, and manage outreach drafts here.
          </p>
          <button
            type="button"
            onClick={onGoToResearch}
            className="inline-flex items-center px-4 py-2 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
          >
            Go to Opportunity Discovery
          </button>
        </div>
      ) : filteredLeads.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">No leads match your filter</p>
          <p className="text-xs text-slate-500">Clear the search box or switch status filter to All.</p>
        </div>
      ) : (
        <div className="space-y-3" data-testid="saved-leads-list">
          {filteredLeads.map((lead) => {
            const safeSource = validatePublicHttpUrl(lead.sourceUrl).normalizedUrl ?? '#';
            const isArchived = lead.reviewStatus === 'archived';
            const currentNote = draftNotes[lead.id] ?? lead.notes;

            return (
              <article
                key={lead.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <h3 className="text-base font-semibold text-slate-900">{lead.businessName}</h3>
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded border ${
                          lead.verificationStatus === 'Related Business'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        {lead.verificationStatus}
                      </span>
                      <span className="text-xs text-slate-500">
                        {lead.verifiedBusinessType || lead.niche} · {lead.verifiedAddress || `${lead.city}, ${lead.country}`} ·{' '}
                        {lead.dataOrigin === 'demo_sample' ? 'Sample Data' : 'Live Verified'} ·{' '}
                        {lead.confidence} confidence
                      </span>
                    </div>

                    <p className="text-sm text-slate-800 font-medium">
                      <span className="text-xs font-semibold text-slate-500 mr-1.5">
                        [{lead.issueClassification || 'Observed'}]
                      </span>
                      {lead.observedIssue}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <a
                        href={safeSource}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-indigo-700 hover:underline"
                      >
                        <span>Source: {lead.sourceUrl.replace(/^https?:\/\//, '')}</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                      <span className="tabular-nums">
                        Updated {new Date(lead.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <label htmlFor={`status-${lead.id}`} className="sr-only">
                      Review status for {lead.businessName}
                    </label>
                    <select
                      id={`status-${lead.id}`}
                      value={lead.reviewStatus}
                      disabled={isArchived}
                      onChange={(e) =>
                        onUpdateReview(lead.id, e.target.value as LeadReviewStatus, currentNote)
                      }
                      className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:border-indigo-600"
                    >
                      {Object.entries(STATUS_LABELS).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => onOpenWorkbench(lead)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Review & Draft</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteLead(lead.id)}
                      aria-label={`Delete '${lead.businessName}'`}
                      className="p-2 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg border border-slate-200 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-3 grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div className="lg:col-span-6 space-y-1">
                    <p className="text-xs font-medium text-slate-500">Outreach Draft Preview ({lead.outreachChannel})</p>
                    <p className="text-xs font-medium text-slate-900 truncate">
                      {lead.outreachSubject || 'No subject drafted yet'}
                    </p>
                    <p className="text-xs text-slate-600 line-clamp-2">{lead.outreachBody}</p>
                  </div>

                  <div className="lg:col-span-6 space-y-1.5">
                    <label htmlFor={`notes-${lead.id}`} className="block text-xs font-medium text-slate-500">
                      Consultant Notes {isArchived ? '(Archived lead locked)' : '(Saves on blur)'}
                    </label>
                    <input
                      id={`notes-${lead.id}`}
                      type="text"
                      disabled={isArchived}
                      value={currentNote}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [lead.id]: e.target.value }))
                      }
                      onBlur={() => {
                        if (!isArchived && currentNote !== lead.notes) {
                          onUpdateReview(lead.id, lead.reviewStatus, currentNote);
                        }
                      }}
                      placeholder="Add qualification notes or next manual follow-up step..."
                      className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-indigo-600 disabled:opacity-60"
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
