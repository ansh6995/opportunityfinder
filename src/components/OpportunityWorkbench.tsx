import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Mail, Sparkles, X, Zap } from 'lucide-react';
import { validatePublicHttpUrl } from '../shared/validation';
import type {
  OutreachChannel,
  ResearchCard,
  SolutionOption,
} from '../shared/types';

interface OpportunityWorkbenchProps {
  card: ResearchCard | null;
  isSaved: boolean;
  onClose: () => void;
  onSaveOrUpdateLead: (updated: ResearchCard) => void;
}

type SolutionTab = 'ai' | 'automation' | 'non_ai';

export function OpportunityWorkbench({
  card,
  isSaved,
  onClose,
  onSaveOrUpdateLead,
}: OpportunityWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<SolutionTab>('ai');
  const [aiSummary, setAiSummary] = useState('');
  const [autoSummary, setAutoSummary] = useState('');
  const [nonAiSummary, setNonAiSummary] = useState('');
  const [deepSolutions, setDeepSolutions] = useState<SolutionOption[]>([]);
  const [solutionsModelUsed, setSolutionsModelUsed] = useState<string | null>(null);
  const [isGeneratingSolutions, setIsGeneratingSolutions] = useState(false);

  const [channel, setChannel] = useState<OutreachChannel>('email');
  const [toneNote, setToneNote] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [outreachModelUsed, setOutreachModelUsed] = useState<string | null>(null);
  const [isDraftingOutreach, setIsDraftingOutreach] = useState(false);

  const [triageQuestion, setTriageQuestion] = useState('');
  const [triageAnswer, setTriageAnswer] = useState<string | null>(null);
  const [isTriaging, setIsTriaging] = useState(false);

  const [copied, setCopied] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!card) return;
    setAiSummary(card.aiSolutionSummary);
    setAutoSummary(card.automationSolutionSummary);
    setNonAiSummary(card.nonAiSolutionSummary);
    setSubject(card.outreachSubject);
    setBody(card.outreachBody);
    setChannel(card.outreachChannel || 'email');
    setDeepSolutions([]);
    setSolutionsModelUsed(null);
    setOutreachModelUsed(null);
    setTriageAnswer(null);
    setTriageQuestion('');
    setErrorMsg(null);
    setSaveFeedback(null);
  }, [card]);

  if (!card) return null;

  const safeSource = validatePublicHttpUrl(card.sourceUrl).normalizedUrl ?? '#';

  const currentSummary =
    activeTab === 'ai' ? aiSummary : activeTab === 'automation' ? autoSummary : nonAiSummary;

  const activeDeepSolution = deepSolutions.find((s) => s.category === activeTab);

  const isRejected = card.verificationStatus === 'Rejected/Unverified';

  async function handleGenerateSolutions() {
    if (!card || isRejected) return;
    setErrorMsg(null);
    setIsGeneratingSolutions(true);
    try {
      const res = await fetch('/api/solutions/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: card.businessName,
          niche: card.niche,
          city: card.city,
          country: card.country,
          website: card.website,
          sourceUrl: card.sourceUrl,
          evidence: card.evidence,
          observedIssue: card.observedIssue,
          possibleImpact: card.possibleImpact,
          verificationStatus: card.verificationStatus,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Solution generation failed.');

      const list: SolutionOption[] = payload.solutions ?? [];
      setDeepSolutions(list);
      setSolutionsModelUsed(payload.modelUsed || 'Deep Thinking Mode');

      const ai = list.find((s) => s.category === 'ai');
      const auto = list.find((s) => s.category === 'automation');
      const nonAi = list.find((s) => s.category === 'non_ai');
      const nextAi = ai ? `${ai.title}: ${ai.summary}` : aiSummary;
      const nextAuto = auto ? `${auto.title}: ${auto.summary}` : autoSummary;
      const nextNonAi = nonAi ? `${nonAi.title}: ${nonAi.summary}` : nonAiSummary;

      setAiSummary(nextAi);
      setAutoSummary(nextAuto);
      setNonAiSummary(nextNonAi);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate deep solutions.');
    } finally {
      setIsGeneratingSolutions(false);
    }
  }

  async function handleDraftOutreach() {
    if (!card || isRejected) return;
    setErrorMsg(null);
    setIsDraftingOutreach(true);
    try {
      const res = await fetch('/api/outreach/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: card.businessName,
          niche: card.niche,
          city: card.city,
          sourceUrl: card.sourceUrl,
          evidence: card.evidence,
          observedIssue: card.observedIssue,
          recommendedSolution: currentSummary,
          channel,
          toneNote,
          verificationStatus: card.verificationStatus,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Outreach drafting failed.');
      setSubject(payload.subject || subject);
      setBody(payload.body || body);
      setOutreachModelUsed(payload.modelUsed || 'Low-Latency Mode');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate outreach draft.');
    } finally {
      setIsDraftingOutreach(false);
    }
  }

  async function handleQuickTriage() {
    if (!card || !triageQuestion.trim()) return;
    setErrorMsg(null);
    setIsTriaging(true);
    try {
      const res = await fetch('/api/research/quick-triage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: card.businessName,
          evidence: card.evidence,
          observedIssue: card.observedIssue,
          question: triageQuestion.trim(),
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || 'Quick triage failed.');
      setTriageAnswer(payload.answer || null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Quick triage failed.');
    } finally {
      setIsTriaging(false);
    }
  }

  async function handleCopyOutreach() {
    const text = channel === 'email' ? `Subject: ${subject}\n\n${body}` : body;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg('Clipboard permission denied. Select and copy the text manually.');
    }
  }

  function handleSaveChanges() {
    if (!card) return;
    onSaveOrUpdateLead({
      ...card,
      aiSolutionSummary: aiSummary,
      automationSolutionSummary: autoSummary,
      nonAiSolutionSummary: nonAiSummary,
      outreachSubject: subject,
      outreachBody: body,
      outreachChannel: channel,
    });
    setSaveFeedback(isSaved ? 'Lead updated' : 'Saved to Leads');
    setTimeout(() => setSaveFeedback(null), 2200);
  }

  const mailtoHref = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="workbench-title"
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex justify-end"
    >
      <div className="w-full max-w-3xl bg-white h-full overflow-y-auto border-l border-slate-200 flex flex-col">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="workbench-title" className="text-lg font-semibold text-slate-900">
                {card.businessName}
              </h2>
              <span
                className={`text-xs font-medium px-2 py-0.5 rounded border ${
                  isRejected
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : card.verificationStatus === 'Related Business'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {card.verificationStatus}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {card.verifiedBusinessType} · {card.verifiedAddress} ·{' '}
              {card.dataOrigin === 'demo_sample' ? 'Demo Sample Data' : 'Live Verified Extract'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close opportunity workbench"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 space-y-6 flex-1">
          {errorMsg && (
            <div role="alert" className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Identity & Evidence Verification Block */}
          <section className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-700">
                Verified Business Identity & Observation ({card.issueClassification})
              </h3>
              <a
                href={safeSource}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-mono text-indigo-700 hover:underline"
              >
                <span>Open Source URL</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
            {card.verificationChecks && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-white border border-slate-200 rounded-lg p-2.5">
                <div>
                  <span className="text-slate-500 block">Patient Care</span>
                  <span className="font-medium text-slate-900">
                    {card.verificationChecks.patientFacingCare ? 'Verified' : 'No / Excluded'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Geography</span>
                  <span className="font-medium text-slate-900 capitalize">
                    {card.verificationChecks.geographyMatch.replace('_', ' ')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Official Site</span>
                  <span className="font-medium text-slate-900">
                    {card.verificationChecks.websiteBelongsToBusiness ? 'Confirmed' : 'Unverified'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Niche Fit</span>
                  <span className="font-medium text-slate-900 capitalize">
                    {card.verificationChecks.nicheMatch}
                  </span>
                </div>
              </div>
            )}
            <p className="text-slate-700 leading-relaxed">{card.evidence}</p>
            <p className="text-slate-900 font-medium">{card.observedIssue}</p>
            <p className="text-xs text-slate-600">Possible impact: {card.possibleImpact}</p>
          </section>

          {isRejected ? (
            <section
              aria-label="Outreach blocked notice"
              className="bg-rose-50 border border-rose-200 rounded-xl p-5 space-y-2 text-sm text-rose-900"
            >
              <h3 className="text-sm font-semibold">Outreach & Lead Saving Disabled</h3>
              <p className="text-xs text-rose-800 leading-relaxed">
                {card.outreachDisabledReason ||
                  'This result is classified as Rejected/Unverified. NicheSignal never generates outreach or solution pitches for excluded, non-patient-facing, or unverified businesses.'}
              </p>
            </section>
          ) : (
            <>

          {/* Solution Generator */}
          <section className="space-y-3 border-t border-slate-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Solution Generator</h3>
                <p className="text-xs text-slate-500">
                  Compare AI, automation, and non-AI fixes grounded strictly in the observation above.
                  {solutionsModelUsed ? ` · ${solutionsModelUsed}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateSolutions}
                disabled={isGeneratingSolutions}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isGeneratingSolutions ? 'Thinking Deeply...' : 'Deep Solution Analysis'}</span>
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
              {(
                [
                  { id: 'ai', label: 'AI Solution' },
                  { id: 'automation', label: 'Automation' },
                  { id: 'non_ai', label: 'Non-AI Solution' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              {activeDeepSolution ? (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">{activeDeepSolution.title}</h4>
                    <span className="text-xs text-slate-500 font-mono whitespace-nowrap">
                      Effort: {activeDeepSolution.estimatedEffort}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">{activeDeepSolution.summary}</p>
                  {activeDeepSolution.implementationSteps.length > 0 && (
                    <ol className="list-decimal list-inside space-y-1 text-xs text-slate-700">
                      {activeDeepSolution.implementationSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  )}
                  <p className="text-xs text-slate-600">
                    Expected outcome: {activeDeepSolution.expectedOutcome}
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-700 leading-relaxed">{currentSummary}</p>
              )}
            </div>
          </section>

          {/* Fast Triage Q&A (Low-Latency Gemini) */}
          <section className="space-y-2.5 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">Quick Consultation Prep</h3>
              <span className="text-xs text-slate-500">Low-latency check</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={triageQuestion}
                onChange={(e) => setTriageQuestion(e.target.value)}
                placeholder="Ask e.g., What discovery question should I ask first?"
                aria-label="Quick consultation prep question"
                className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-600"
              />
              <button
                type="button"
                onClick={handleQuickTriage}
                disabled={isTriaging || !triageQuestion.trim()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5 text-indigo-600" aria-hidden="true" />
                <span>{isTriaging ? 'Checking...' : 'Ask Fast Check'}</span>
              </button>
            </div>
            {triageAnswer && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-800 leading-relaxed">
                {triageAnswer}
              </div>
            )}
          </section>

          {/* Personalized Single-Business Outreach Draft */}
          <section className="space-y-3 border-t border-slate-100 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Personalized Outreach Draft</h3>
                <p className="text-xs text-slate-500">
                  Single-business manual review only. Automated bulk messaging is disabled.
                  {outreachModelUsed ? ` · ${outreachModelUsed}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={handleDraftOutreach}
                disabled={isDraftingOutreach}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isDraftingOutreach ? 'Drafting...' : 'Regenerate Draft'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="outreach-channel" className="block text-xs font-medium text-slate-700">
                  Channel
                </label>
                <select
                  id="outreach-channel"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as OutreachChannel)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-600"
                >
                  <option value="email">Direct Email</option>
                  <option value="linkedin">LinkedIn Message</option>
                  <option value="contact_form">Website Contact Form</option>
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="outreach-tone" className="block text-xs font-medium text-slate-700">
                  Focus / Angle Note (Optional)
                </label>
                <input
                  id="outreach-tone"
                  type="text"
                  value={toneNote}
                  onChange={(e) => setToneNote(e.target.value)}
                  placeholder="e.g., Emphasize low-effort non-AI fix first"
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>

            {channel === 'email' && (
              <div className="space-y-1">
                <label htmlFor="outreach-subject" className="block text-xs font-medium text-slate-700">
                  Subject Line
                </label>
                <input
                  id="outreach-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-indigo-600"
                />
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="outreach-body" className="block text-xs font-medium text-slate-700">
                Message Body (Review & edit before copying)
              </label>
              <textarea
                id="outreach-body"
                rows={6}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 leading-relaxed focus:outline-none focus:border-indigo-600"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyOutreach}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Draft</span>
                    </>
                  )}
                </button>
                {channel === 'email' && (
                  <a
                    href={mailtoHref}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Open in Mail App</span>
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={handleSaveChanges}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap"
              >
                <span>{saveFeedback || (isSaved ? 'Save Draft Changes' : 'Save to Leads')}</span>
              </button>
            </div>
          </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
