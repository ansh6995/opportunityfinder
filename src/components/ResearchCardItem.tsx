import {
  AlertTriangle,
  BookmarkCheck,
  BookmarkPlus,
  Building2,
  CheckCircle2,
  ExternalLink,
  MapPin,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { validatePublicHttpUrl } from '../shared/validation';
import type {
  ConfidenceLevel,
  IssueClassification,
  ResearchCard,
  VerificationStatus,
} from '../shared/types';

interface ResearchCardItemProps {
  card: ResearchCard;
  isSaved: boolean;
  onInspect: (card: ResearchCard) => void;
  onSaveLead: (card: ResearchCard) => void;
}

function getConfidenceStyle(level: ConfidenceLevel): string {
  switch (level) {
    case 'High':
      return 'text-emerald-700 font-medium';
    case 'Medium':
      return 'text-amber-700 font-medium';
    case 'Low':
      return 'text-rose-700 font-medium';
  }
}

function getStatusBadge(status: VerificationStatus): {
  classes: string;
  Icon: typeof CheckCircle2;
} {
  switch (status) {
    case 'Verified Match':
      return {
        classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        Icon: CheckCircle2,
      };
    case 'Related Business':
      return {
        classes: 'bg-amber-50 text-amber-800 border-amber-200',
        Icon: AlertTriangle,
      };
    case 'Rejected/Unverified':
      return {
        classes: 'bg-rose-50 text-rose-800 border-rose-200',
        Icon: ShieldAlert,
      };
  }
}

function getIssueLabelStyle(classification: IssueClassification): string {
  switch (classification) {
    case 'Confirmed Issue':
      return 'text-rose-700 font-semibold';
    case 'Suspected Problem':
      return 'text-amber-700 font-semibold';
    case 'No Clear Issue Found':
      return 'text-emerald-700 font-medium';
  }
}

export function ResearchCardItem({
  card,
  isSaved,
  onInspect,
  onSaveLead,
}: ResearchCardItemProps) {
  const safeWebsite = validatePublicHttpUrl(card.website).normalizedUrl ?? '#';
  const safeSource = validatePublicHttpUrl(card.sourceUrl).normalizedUrl ?? safeWebsite;
  const isSample = card.dataOrigin === 'demo_sample';
  const isRejected = card.verificationStatus === 'Rejected/Unverified';
  const statusMeta = getStatusBadge(card.verificationStatus);
  const StatusIcon = statusMeta.Icon;

  const confirmedList = card.confirmedIssues ?? [];
  const suspectedList = card.suspectedProblems ?? [];

  return (
    <article
      data-testid="research-card"
      className={`bg-white border rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
        isRejected
          ? 'border-rose-200 bg-rose-50/20'
          : 'border-slate-200 hover:border-slate-300'
      }`}
    >
      <div className="space-y-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-slate-900 leading-snug">
                {card.businessName}
              </h3>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-md whitespace-nowrap ${statusMeta.classes}`}
              >
                <StatusIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{card.verificationStatus}</span>
              </span>
            </div>
            <span className={`text-xs whitespace-nowrap shrink-0 ${getConfidenceStyle(card.confidence)}`}>
              {card.confidence} confidence
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
            <div className="flex items-start gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                <span className="text-slate-500">Verified Type:</span>{' '}
                <span className="font-medium text-slate-900">{card.verifiedBusinessType}</span>
              </span>
            </div>
            <div className="flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                <span className="text-slate-500">Verified Address:</span>{' '}
                <span className="font-medium text-slate-900">{card.verifiedAddress}</span>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span>{card.niche}</span>
            <span aria-hidden="true">·</span>
            <span>
              {card.city}, {card.country}
            </span>
            <span aria-hidden="true">·</span>
            <span className={isSample ? 'text-amber-700 font-medium' : 'text-emerald-700 font-medium'}>
              {isSample ? 'Sample Data (Demo)' : 'Live Verified Extract'}
            </span>
            {card.discoverySource && (
              <>
                <span aria-hidden="true">·</span>
                <span>{card.discoverySource}</span>
              </>
            )}
            {(card.isDuplicate || isSaved) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-indigo-700 font-medium">Saved in Leads</span>
              </>
            )}
          </div>

          {card.verificationReason && (
            <p className={`text-xs ${isRejected ? 'text-rose-800 font-medium' : 'text-slate-600'}`}>
              {card.verificationReason}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <a
            href={safeWebsite}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-indigo-700 hover:underline font-mono truncate max-w-[260px]"
          >
            <span>Website</span>
            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
          </a>
          <a
            href={safeSource}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 hover:underline font-mono truncate max-w-[320px]"
          >
            <span>Source: {card.sourceUrl.replace(/^https?:\/\//, '')}</span>
            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
          </a>
        </div>

        <div className="border-t border-slate-100 pt-3 space-y-2.5 text-sm">
          <div>
            <p className="text-xs font-medium text-slate-500 mb-0.5">Verified Rendered Evidence</p>
            <p className="text-slate-700 leading-relaxed">{card.evidence}</p>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <p className="text-xs font-medium text-slate-500">Problem Assessment</p>
              <span className={`text-xs ${getIssueLabelStyle(card.issueClassification)}`}>
                {card.issueClassification}
              </span>
            </div>
            <p className="text-slate-900 font-medium leading-relaxed">{card.observedIssue}</p>

            {confirmedList.length > 0 && (
              <div className="mt-1.5 text-xs text-rose-900 bg-rose-50/70 border border-rose-200/80 rounded-lg px-2.5 py-1.5 space-y-0.5">
                <p className="font-semibold">Confirmed Issues:</p>
                <ul className="list-disc list-inside space-y-0.5">
                  {confirmedList.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {suspectedList.length > 0 && (
              <div className="mt-1.5 text-xs text-amber-900 bg-amber-50/70 border border-amber-200/80 rounded-lg px-2.5 py-1.5 space-y-0.5">
                <p className="font-semibold">Suspected Problems (Verify Manually):</p>
                <ul className="list-disc list-inside space-y-0.5">
                  {suspectedList.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            )}

            {card.animatedCounters?.detected && (
              <p className="mt-1 text-xs text-slate-500">
                Animated counter widgets detected and waited for render; transient 0 metrics ignored.
              </p>
            )}
          </div>

          <div>
            <p className="text-xs font-medium text-slate-500 mb-0.5">Possible Operational Impact</p>
            <p className="text-slate-600 leading-relaxed">{card.possibleImpact}</p>
          </div>

          {!isRejected && (card.nonAiSolutionSummary || card.automationSolutionSummary || card.aiSolutionSummary) && (
            <div>
              <p className="text-xs font-medium text-slate-500 mb-0.5">Suggested Solution</p>
              <p className="text-slate-700 leading-relaxed">
                {card.nonAiSolutionSummary || card.automationSolutionSummary || card.aiSolutionSummary}
              </p>
            </div>
          )}

          {isRejected && (
            <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 font-medium">
              Outreach disabled: {card.outreachDisabledReason || 'Rejected/Unverified businesses are excluded from outreach generation.'}
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onInspect(card)}
          aria-label={
            isRejected
              ? `Inspect verification details for ${card.businessName}`
              : `Open solutions and outreach for ${card.businessName}`
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isRejected ? 'Verification Details' : 'Solutions & Outreach'}</span>
        </button>

        <button
          type="button"
          onClick={() => onSaveLead(card)}
          disabled={isSaved || isRejected}
          aria-label={
            isRejected
              ? `${card.businessName} cannot be saved because it is Rejected/Unverified`
              : isSaved
                ? `${card.businessName} saved in leads`
                : `Save ${card.businessName} to leads`
          }
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
            isRejected
              ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
              : isSaved
                ? 'bg-slate-50 text-slate-500 border-slate-200 cursor-default'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          {isRejected ? (
            <span>Not Eligible for Leads</span>
          ) : isSaved ? (
            <>
              <BookmarkCheck className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              <span>Saved in Leads</span>
            </>
          ) : (
            <>
              <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save to Leads</span>
            </>
          )}
        </button>
      </div>
    </article>
  );
}
