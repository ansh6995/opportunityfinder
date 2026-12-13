import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  classifyAndVerifyBusiness,
  isDentalNiche,
} from '../../src/shared/businessClassifier';
import { sanitizeProblemAnalysis } from '../../src/shared/pageInspection';
import { BLUEPRINT_LIMITS, clampText } from '../../src/shared/validation';
import type {
  AnimatedCounterFinding,
  ConfidenceLevel,
  IssueClassification,
  OutreachChannel,
  ResearchCard,
  SolutionOption,
  VerificationChecks,
  VerificationStatus,
} from '../../src/shared/types';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      const isTransient =
        message.includes('503') ||
        message.includes('500') ||
        message.includes('UNAVAILABLE') ||
        message.includes('DEADLINE_EXCEEDED');
      if (!isTransient || attempt === maxRetries) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
    }
  }
  throw lastError;
}

export interface AnalyzedWebsiteOpportunity {
  businessName: string;
  verifiedBusinessType: string;
  verifiedAddress: string;
  verificationStatus: VerificationStatus;
  verificationReason: string;
  verificationChecks: VerificationChecks;
  evidence: string;
  issueClassification: IssueClassification;
  confirmedIssues: string[];
  suspectedProblems: string[];
  observedIssue: string;
  possibleImpact: string;
  confidence: ConfidenceLevel;
  aiSolutionSummary: string;
  automationSolutionSummary: string;
  nonAiSolutionSummary: string;
  outreachSubject: string;
  outreachBody: string;
  outreachDisabledReason?: string;
}

export async function analyzeExtractedWebsiteWithThinking(input: {
  businessName: string;
  niche: string;
  city: string;
  country: string;
  includeDentalHospitals?: boolean;
  website: string;
  sourceUrl: string;
  structuredAddress?: string;
  osmCategory?: string;
  osmType?: string;
  osmTags?: Record<string, string>;
  discoverySource?: string;
  combinedMarkdown: string;
  crossPageContradictions: string[];
  animatedCounters: AnimatedCounterFinding;
  inspectedUrls: string[];
}): Promise<AnalyzedWebsiteOpportunity> {
  const ai = getGeminiClient();
  const dentalMode = isDentalNiche(input.niche);

  const hospitalPolicy = input.includeDentalHospitals
    ? 'Dental hospitals and dental college hospitals providing patient-facing dental care ARE allowed in Dental Clinics mode.'
    : 'Dental hospitals and dental college hospitals are EXCLUDED by default unless toggled on.';

  const prompt = [
    `Verify identity and analyze rendered multi-page website content for "${input.businessName}".`,
    `Target Niche: ${input.niche} | Expected Geography: ${input.city}, ${input.country}`,
    `Website Origin: ${input.website} | Primary Source URL: ${input.sourceUrl}`,
    `Inspected Pages (${input.inspectedUrls.length}): ${input.inspectedUrls.join(', ')}`,
    input.discoverySource ? `Discovery Authority: ${input.discoverySource}` : '',
    input.osmCategory || input.osmType
      ? `Structured Directory Category: ${input.osmCategory || ''}:${input.osmType || ''}`
      : '',
    input.structuredAddress
      ? `Structured Directory Address: ${input.structuredAddress}`
      : 'Structured Directory Address: Not pre-populated (must verify from rendered pages).',
    dentalMode
      ? `Dental Classification Policy: Include private dental clinics, independent dentists, and dental care centres. Exclude dental regulators, commissions, councils, associations, academic dental colleges/universities, directories, aggregators, equipment suppliers, and dental laboratories. ${hospitalPolicy}`
      : '',
    input.crossPageContradictions.length > 0
      ? `Pre-detected Cross-Page Contradictions:\n- ${input.crossPageContradictions.join('\n- ')}`
      : 'Pre-detected Cross-Page Contradictions: None triggered automatically; check rendered text carefully across pages.',
    input.animatedCounters.detected
      ? `ANIMATED COUNTER NOTICE: Animated counter markup was detected (${input.animatedCounters.indicators.join(', ')}${input.animatedCounters.targetValuesFound.length > 0 ? `; target values: ${input.animatedCounters.targetValuesFound.join(', ')}` : ''}). Do NOT report a "0" count or stat widget number as a broken or incorrect number.`
      : '',
    '',
    'Rendered Multi-Page Public Website Content:',
    input.combinedMarkdown.slice(0, 12000),
  ]
    .filter(Boolean)
    .join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        systemInstruction:
          'You are a strict business verification analyst and operations researcher. ' +
          'STEP 1 — VERIFY IDENTITY: Verify from both the structured directory info (if present) and rendered website pages: ' +
          '(a) Exact business type (e.g. Private Dental Clinic, Independent Dentist, Dental Care Centre, Dental Hospital, Dental College Hospital, General Medical Clinic with Dental, Dental Regulator/Council, Dental Association, Dental Laboratory, Dental Equipment Supplier, Directory/Aggregator); ' +
          '(b) Full verified street/city/country address from the website or structured directory; ' +
          '(c) Whether it provides patient-facing treatment/services matching the niche; ' +
          '(d) Whether geography matches the target city & country ("exact", "nearby_metro", "mismatch", or "unverified"); ' +
          '(e) Whether this website truly belongs to that business ("websiteBelongsToBusiness"). ' +
          'STEP 2 — STRICT PROBLEM DETECTION: ' +
          '- Check for contradictory information across the inspected pages (differing phones, addresses, hours, or conflicting service claims). ' +
          '- NEVER flag an animated counter number (especially 0) as an error if animated counter markup is present. ' +
          '- Distinguish CONFIRMED ISSUES (directly verified contradictions, broken flows, or factual errors in rendered text) from SUSPECTED PROBLEMS (cautious workflow friction worth manual review). ' +
          '- NEVER assume a missing feature (like no online booking, no live chat, or phone booking) means the clinic is "losing customers" or losing revenue. ' +
          '- NEVER invent problems! If the website is clear and consistent across pages, return empty confirmedIssues [] and empty suspectedProblems []. ' +
          'STEP 3 — SOLUTIONS & OUTREACH: ' +
          '- Only generate outreachSubject and outreachBody if the business is a valid patient-facing clinic/business matching the niche & geography; if it is excluded or unverified, leave outreachSubject and outreachBody as empty strings "".',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            businessName: { type: Type.STRING },
            verifiedBusinessType: { type: Type.STRING },
            verifiedAddress: { type: Type.STRING },
            providesPatientCare: { type: Type.BOOLEAN },
            geographyMatch: {
              type: Type.STRING,
              enum: ['exact', 'nearby_metro', 'mismatch', 'unverified'],
            },
            websiteBelongsToBusiness: { type: Type.BOOLEAN },
            nicheMatch: {
              type: Type.STRING,
              enum: ['exact', 'related', 'excluded', 'mismatch'],
            },
            verificationReason: { type: Type.STRING },
            evidence: { type: Type.STRING },
            confirmedIssues: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            suspectedProblems: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            observedIssue: { type: Type.STRING },
            possibleImpact: { type: Type.STRING },
            confidence: { type: Type.STRING, enum: ['High', 'Medium', 'Low'] },
            aiSolutionSummary: { type: Type.STRING },
            automationSolutionSummary: { type: Type.STRING },
            nonAiSolutionSummary: { type: Type.STRING },
            outreachSubject: { type: Type.STRING },
            outreachBody: { type: Type.STRING },
          },
          required: [
            'businessName',
            'verifiedBusinessType',
            'verifiedAddress',
            'providesPatientCare',
            'geographyMatch',
            'websiteBelongsToBusiness',
            'nicheMatch',
            'verificationReason',
            'evidence',
            'confirmedIssues',
            'suspectedProblems',
            'observedIssue',
            'possibleImpact',
            'confidence',
            'aiSolutionSummary',
            'automationSolutionSummary',
            'nonAiSolutionSummary',
            'outreachSubject',
            'outreachBody',
          ],
        },
      },
    }),
  );

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw) as Partial<{
    businessName: string;
    verifiedBusinessType: string;
    verifiedAddress: string;
    providesPatientCare: boolean;
    geographyMatch: 'exact' | 'nearby_metro' | 'mismatch' | 'unverified';
    websiteBelongsToBusiness: boolean;
    nicheMatch: 'exact' | 'related' | 'excluded' | 'mismatch';
    verificationReason: string;
    evidence: string;
    confirmedIssues: string[];
    suspectedProblems: string[];
    observedIssue: string;
    possibleImpact: string;
    confidence: ConfidenceLevel;
    aiSolutionSummary: string;
    automationSolutionSummary: string;
    nonAiSolutionSummary: string;
    outreachSubject: string;
    outreachBody: string;
  }>;

  const finalBusinessName = clampText(
    parsed.businessName || input.businessName,
    BLUEPRINT_LIMITS.BUSINESS_NAME_MAX,
    input.businessName,
  );
  const resolvedAddress = clampText(
    parsed.verifiedAddress || input.structuredAddress || 'Address not listed on inspected pages',
    BLUEPRINT_LIMITS.VERIFIED_ADDRESS_MAX,
    input.structuredAddress || 'Address not listed on inspected pages',
  );

  // Deterministic server-side verification gate overrides / enforces all 4 rules
  const classification = classifyAndVerifyBusiness(
    {
      businessName: finalBusinessName,
      website: input.website,
      sourceUrl: input.sourceUrl,
      osmCategory: input.osmCategory,
      osmType: input.osmType,
      osmTags: input.osmTags,
      pageText: input.combinedMarkdown,
      niche: input.niche,
      city: input.city,
      country: input.country,
      includeDentalHospitals: input.includeDentalHospitals,
      verifiedAddress: resolvedAddress,
      structuredAddress: input.structuredAddress,
    },
    {
      verifiedBusinessType: parsed.verifiedBusinessType,
      providesPatientCare: parsed.providesPatientCare,
      geographyMatch: parsed.geographyMatch,
      websiteBelongsToBusiness: parsed.websiteBelongsToBusiness,
      nicheMatch: parsed.nicheMatch,
      verificationReason: parsed.verificationReason,
    },
  );

  // Deterministic problem sanitizer (separates confirmed vs suspected, blocks lost-customer assumptions & counter false alarms)
  const problemSummary = sanitizeProblemAnalysis({
    confirmedIssues: Array.isArray(parsed.confirmedIssues) ? parsed.confirmedIssues : [],
    suspectedProblems: Array.isArray(parsed.suspectedProblems) ? parsed.suspectedProblems : [],
    crossPageContradictions: input.crossPageContradictions,
    animatedCounters: input.animatedCounters,
    observedIssue: parsed.observedIssue,
    possibleImpact: parsed.possibleImpact,
  });

  const confidence: ConfidenceLevel =
    parsed.confidence === 'High' || parsed.confidence === 'Medium' || parsed.confidence === 'Low'
      ? parsed.confidence
      : 'Medium';

  const isRejected = classification.verificationStatus === 'Rejected/Unverified';

  return {
    businessName: finalBusinessName,
    verifiedBusinessType: clampText(
      classification.verifiedBusinessType,
      BLUEPRINT_LIMITS.VERIFIED_TYPE_MAX,
      input.niche,
    ),
    verifiedAddress: resolvedAddress,
    verificationStatus: classification.verificationStatus,
    verificationReason: clampText(
      classification.exclusionReason ||
        parsed.verificationReason ||
        classification.verificationChecks.notes,
      BLUEPRINT_LIMITS.VERIFICATION_REASON_MAX,
    ),
    verificationChecks: classification.verificationChecks,
    evidence: clampText(
      parsed.evidence || 'Rendered public pages inspected.',
      BLUEPRINT_LIMITS.EVIDENCE_MAX,
    ),
    issueClassification: problemSummary.issueClassification,
    confirmedIssues: problemSummary.confirmedIssues,
    suspectedProblems: problemSummary.suspectedProblems,
    observedIssue: clampText(problemSummary.observedIssue, BLUEPRINT_LIMITS.ISSUE_MAX),
    possibleImpact: clampText(problemSummary.possibleImpact, BLUEPRINT_LIMITS.IMPACT_MAX),
    confidence,
    aiSolutionSummary: isRejected
      ? ''
      : clampText(parsed.aiSolutionSummary || '', BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX),
    automationSolutionSummary: isRejected
      ? ''
      : clampText(parsed.automationSolutionSummary || '', BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX),
    nonAiSolutionSummary: isRejected
      ? ''
      : clampText(parsed.nonAiSolutionSummary || '', BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX),
    outreachSubject: isRejected
      ? ''
      : clampText(
          parsed.outreachSubject || `Quick observation on ${finalBusinessName}`,
          BLUEPRINT_LIMITS.OUTREACH_SUBJECT_MAX,
        ),
    outreachBody: isRejected
      ? ''
      : clampText(parsed.outreachBody || '', BLUEPRINT_LIMITS.OUTREACH_BODY_MAX),
    outreachDisabledReason: isRejected
      ? classification.exclusionReason ||
        'Outreach generation is disabled for Rejected/Unverified businesses.'
      : undefined,
  };
}

export async function generateSolutionsWithThinking(card: Pick<
  ResearchCard,
  'businessName' | 'niche' | 'city' | 'country' | 'website' | 'sourceUrl' | 'evidence' | 'observedIssue' | 'possibleImpact'
>): Promise<{ solutions: SolutionOption[]; modelUsed: string }> {
  const ai = getGeminiClient();

  const prompt = [
    `Business: ${card.businessName} (${card.niche} in ${card.city}, ${card.country})`,
    `Source URL: ${card.sourceUrl}`,
    `Verified Evidence: ${card.evidence}`,
    `Observed Issue: ${card.observedIssue}`,
    `Possible Impact: ${card.possibleImpact}`,
    '',
    'Design 3 distinct, practical solution proposals (exactly one each for category: "ai", "automation", "non_ai") tailored strictly to the verified evidence above.',
  ].join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        systemInstruction:
          'You are a pragmatic technical & operations consultant. ' +
          'Generate exactly 3 solutions ("ai", "automation", "non_ai") strictly grounded in the verified evidence provided. ' +
          'Never recommend unnecessary AI where a non-AI or workflow automation fix is faster and higher ROI. ' +
          'Never invent metrics, client names, or assume missing features automatically mean lost customers.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            solutions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING, enum: ['ai', 'automation', 'non_ai'] },
                  title: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  implementationSteps: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  estimatedEffort: { type: Type.STRING },
                  expectedOutcome: { type: Type.STRING },
                },
                required: [
                  'category',
                  'title',
                  'summary',
                  'implementationSteps',
                  'estimatedEffort',
                  'expectedOutcome',
                ],
              },
            },
          },
          required: ['solutions'],
        },
      },
    }),
  );

  const parsed = JSON.parse((response.text ?? '{"solutions":[]}').trim()) as {
    solutions?: SolutionOption[];
  };

  const normalized = (parsed.solutions ?? []).slice(0, 3).map((item) => ({
    category: item.category,
    title: clampText(item.title, 140, 'Recommended Solution'),
    summary: clampText(item.summary, BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX),
    implementationSteps: Array.isArray(item.implementationSteps)
      ? item.implementationSteps.slice(0, 5).map((s) => clampText(s, 240))
      : [],
    estimatedEffort: clampText(item.estimatedEffort, 80, '1–2 weeks'),
    expectedOutcome: clampText(item.expectedOutcome, 300),
  }));

  return {
    solutions: normalized,
    modelUsed: 'Deep Thinking Mode',
  };
}

export async function draftOutreachWithLite(input: {
  businessName: string;
  niche: string;
  city: string;
  sourceUrl: string;
  evidence: string;
  observedIssue: string;
  recommendedSolution: string;
  channel: OutreachChannel;
  toneNote?: string;
}): Promise<{ subject: string; body: string; modelUsed: string }> {
  const ai = getGeminiClient();

  const prompt = [
    `Channel: ${input.channel}`,
    `Business: ${input.businessName} (${input.niche}, ${input.city})`,
    `Source URL: ${input.sourceUrl}`,
    `Verified Observation: ${input.evidence}`,
    `Observed Issue: ${input.observedIssue}`,
    `Proposed Solution Focus: ${input.recommendedSolution}`,
    input.toneNote ? `Consultant Note: ${input.toneNote}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
      config: {
        systemInstruction:
          'Write a short, respectful, 1-to-1 outreach message from an independent consultant to one verified business owner. ' +
          'STRICT RULES: Reference ONLY the verified observation and source URL provided. Do not invent fake case studies, customer-loss claims, or automated spam phrases. ' +
          'Keep email under 140 words, LinkedIn under 90 words, contact_form under 100 words. Clear, human, low-pressure CTA.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subject: { type: Type.STRING },
            body: { type: Type.STRING },
          },
          required: ['subject', 'body'],
        },
      },
    }),
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    subject?: string;
    body?: string;
  };

  return {
    subject: clampText(parsed.subject || `Quick note regarding ${input.businessName}`, BLUEPRINT_LIMITS.OUTREACH_SUBJECT_MAX),
    body: clampText(parsed.body || '', BLUEPRINT_LIMITS.OUTREACH_BODY_MAX),
    modelUsed: 'Low-Latency Mode',
  };
}

export async function quickTriageWithLite(input: {
  businessName: string;
  evidence: string;
  observedIssue: string;
  question: string;
}): Promise<{ answer: string; modelUsed: string }> {
  const ai = getGeminiClient();

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        `Business: ${input.businessName}`,
        `Verified Evidence: ${input.evidence}`,
        `Observed Issue: ${input.observedIssue}`,
        `Consultant Question: ${input.question}`,
      ].join('\n'),
      config: {
        systemInstruction:
          'Give a crisp, 2–4 sentence tactical answer grounded strictly in the verified evidence provided. Never invent unverified business details or assume lost customers.',
      },
    }),
  );

  return {
    answer: clampText(response.text || 'Unable to generate triage answer.', 1200),
    modelUsed: 'Low-Latency Mode',
  };
}
