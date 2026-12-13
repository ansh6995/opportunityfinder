export type ConfidenceLevel = 'High' | 'Medium' | 'Low';
export type DataOrigin = 'demo_sample' | 'live_firecrawl';
export type ResearchMode = 'demo' | 'live';
export type OutreachChannel = 'email' | 'linkedin' | 'contact_form';
export type LeadReviewStatus =
  | 'new'
  | 'reviewed'
  | 'outreach_ready'
  | 'sent_manually'
  | 'archived';

export type VerificationStatus =
  | 'Verified Match'
  | 'Related Business'
  | 'Rejected/Unverified';

export type IssueClassification =
  | 'Confirmed Issue'
  | 'Suspected Problem'
  | 'No Clear Issue Found';

export interface VerificationChecks {
  patientFacingCare: boolean;
  geographyMatch: 'exact' | 'nearby_metro' | 'mismatch' | 'unverified';
  websiteBelongsToBusiness: boolean;
  nicheMatch: 'exact' | 'related' | 'excluded' | 'mismatch';
  notes: string;
}

export interface AnimatedCounterFinding {
  detected: boolean;
  waitedForRender: boolean;
  indicators: string[];
  targetValuesFound: string[];
}

export interface SolutionOption {
  category: 'ai' | 'automation' | 'non_ai';
  title: string;
  summary: string;
  implementationSteps: string[];
  estimatedEffort: string;
  expectedOutcome: string;
}

export interface ResearchCard {
  id: string;
  dedupeKey: string;
  businessName: string;
  niche: string;
  city: string;
  country: string;
  website: string;
  sourceUrl: string;
  evidence: string;
  observedIssue: string;
  possibleImpact: string;
  confidence: ConfidenceLevel;
  dataOrigin: DataOrigin;
  verificationStatus: VerificationStatus;
  verifiedBusinessType: string;
  verifiedAddress: string;
  verificationReason?: string;
  verificationChecks?: VerificationChecks;
  discoverySource?: string;
  issueClassification: IssueClassification;
  confirmedIssues?: string[];
  suspectedProblems?: string[];
  crossPageContradictions?: string[];
  animatedCounters?: AnimatedCounterFinding;
  outreachDisabledReason?: string;
  isDuplicate?: boolean;
  aiSolutionSummary: string;
  automationSolutionSummary: string;
  nonAiSolutionSummary: string;
  outreachSubject: string;
  outreachBody: string;
  outreachChannel: OutreachChannel;
  extractedSnapshot?: string;
}

export interface SavedLead extends ResearchCard {
  ownerId: string;
  reviewStatus: LeadReviewStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchQueryInput {
  niche: string;
  city: string;
  country: string;
  maxBusinesses: number;
  mode: ResearchMode;
  includeDentalHospitals?: boolean;
  targetUrls?: string[];
  existingDedupeKeys?: string[];
}

export interface ProviderStatus {
  id: string;
  name: string;
  role: 'discovery' | 'extraction' | 'analysis' | 'outreach';
  configured: boolean;
  modeLabel: string;
  detail: string;
  modelName?: string;
}

export interface FailedSiteAttempt {
  url: string;
  reason: string;
}

export interface ResearchResponse {
  mode: ResearchMode;
  isSampleData: boolean;
  providerUsed: string;
  extractionProvider: string;
  results: ResearchCard[];
  duplicatesSkipped: number;
  scrapedCount?: number;
  failedSites?: FailedSiteAttempt[];
  warnings: string[];
}
