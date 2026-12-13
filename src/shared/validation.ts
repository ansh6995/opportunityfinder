import type {
  ConfidenceLevel,
  DataOrigin,
  IssueClassification,
  LeadReviewStatus,
  OutreachChannel,
  ResearchQueryInput,
  VerificationStatus,
} from './types';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  UID_MAX: 128,
  DEDUPE_KEY_MAX: 200,
  BUSINESS_NAME_MAX: 200,
  NICHE_MIN: 2,
  NICHE_MAX: 120,
  CITY_MIN: 2,
  CITY_MAX: 100,
  COUNTRY_MIN: 2,
  COUNTRY_MAX: 100,
  MAX_BUSINESSES_MIN: 1,
  MAX_BUSINESSES_MAX: 20,
  URL_MAX: 500,
  EVIDENCE_MIN: 5,
  EVIDENCE_MAX: 2000,
  ISSUE_MIN: 5,
  ISSUE_MAX: 1000,
  IMPACT_MIN: 5,
  IMPACT_MAX: 1000,
  SOLUTION_SUMMARY_MAX: 2000,
  OUTREACH_SUBJECT_MAX: 250,
  OUTREACH_BODY_MAX: 4000,
  NOTES_MAX: 2000,
  VERIFIED_TYPE_MAX: 120,
  VERIFIED_ADDRESS_MAX: 300,
  VERIFICATION_REASON_MAX: 500,
} as const;

export const DEDUPE_KEY_PATTERN = /^[a-z0-9._-]+$/;
export const DOC_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const CONFIDENCE_LEVELS: readonly ConfidenceLevel[] = ['High', 'Medium', 'Low'];
export const DATA_ORIGINS: readonly DataOrigin[] = ['demo_sample', 'live_firecrawl'];
export const OUTREACH_CHANNELS: readonly OutreachChannel[] = ['email', 'linkedin', 'contact_form'];
export const REVIEW_STATUSES: readonly LeadReviewStatus[] = [
  'new',
  'reviewed',
  'outreach_ready',
  'sent_manually',
  'archived',
];
export const VERIFICATION_STATUSES: readonly VerificationStatus[] = [
  'Verified Match',
  'Related Business',
  'Rejected/Unverified',
];
export const ISSUE_CLASSIFICATIONS: readonly IssueClassification[] = [
  'Confirmed Issue',
  'Suspected Problem',
  'No Clear Issue Found',
];

export function clampText(value: unknown, maxLength: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

export function isPrivateOrUnsafeHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }

  // IPv4 private / loopback / link-local / metadata ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, aStr, bStr, cStr, dStr] = ipv4Match;
    const [a, b, c, d] = [Number(aStr), Number(bStr), Number(cStr), Number(dStr)];
    if ([a, b, c, d].some((n) => n < 0 || n > 255)) return true;
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

export function validatePublicHttpUrl(rawUrl: string): { valid: boolean; normalizedUrl?: string; error?: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, error: 'URL is required.' };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length > BLUEPRINT_LIMITS.URL_MAX) {
    return { valid: false, error: `URL must be at most ${BLUEPRINT_LIMITS.URL_MAX} characters.` };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http://') || trimmed.startsWith('https://') ? trimmed : `https://${trimmed}`);
  } catch {
    return { valid: false, error: 'Invalid URL format.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only http and https URLs are permitted.' };
  }

  if (isPrivateOrUnsafeHost(parsed.hostname)) {
    return { valid: false, error: 'Private, loopback, or internal network URLs are blocked.' };
  }

  if (!parsed.hostname.includes('.')) {
    return { valid: false, error: 'Website URL must include a valid public domain.' };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  sanitized?: ResearchQueryInput;
}

export function validateResearchQuery(input: Partial<ResearchQueryInput>): ValidationResult {
  const errors: Record<string, string> = {};

  const niche = typeof input.niche === 'string' ? input.niche.trim() : '';
  const city = typeof input.city === 'string' ? input.city.trim() : '';
  const country = typeof input.country === 'string' ? input.country.trim() : '';
  const maxBusinesses = Number(input.maxBusinesses);
  const mode = input.mode === 'live' ? 'live' : 'demo';
  const includeDentalHospitals = Boolean(input.includeDentalHospitals);

  if (niche.length < BLUEPRINT_LIMITS.NICHE_MIN || niche.length > BLUEPRINT_LIMITS.NICHE_MAX) {
    errors.niche = `Niche must be between ${BLUEPRINT_LIMITS.NICHE_MIN} and ${BLUEPRINT_LIMITS.NICHE_MAX} characters.`;
  }
  if (city.length < BLUEPRINT_LIMITS.CITY_MIN || city.length > BLUEPRINT_LIMITS.CITY_MAX) {
    errors.city = `City must be between ${BLUEPRINT_LIMITS.CITY_MIN} and ${BLUEPRINT_LIMITS.CITY_MAX} characters.`;
  }
  if (country.length < BLUEPRINT_LIMITS.COUNTRY_MIN || country.length > BLUEPRINT_LIMITS.COUNTRY_MAX) {
    errors.country = `Country must be between ${BLUEPRINT_LIMITS.COUNTRY_MIN} and ${BLUEPRINT_LIMITS.COUNTRY_MAX} characters.`;
  }
  if (
    !Number.isInteger(maxBusinesses) ||
    maxBusinesses < BLUEPRINT_LIMITS.MAX_BUSINESSES_MIN ||
    maxBusinesses > BLUEPRINT_LIMITS.MAX_BUSINESSES_MAX
  ) {
    errors.maxBusinesses = `Max businesses must be a whole number between ${BLUEPRINT_LIMITS.MAX_BUSINESSES_MIN} and ${BLUEPRINT_LIMITS.MAX_BUSINESSES_MAX}.`;
  }

  const targetUrls: string[] = [];
  if (Array.isArray(input.targetUrls)) {
    for (const raw of input.targetUrls.slice(0, BLUEPRINT_LIMITS.MAX_BUSINESSES_MAX)) {
      if (typeof raw === 'string' && raw.trim()) {
        const checked = validatePublicHttpUrl(raw);
        if (!checked.valid || !checked.normalizedUrl) {
          errors.targetUrls = checked.error || 'One or more target URLs are invalid.';
          break;
        }
        targetUrls.push(checked.normalizedUrl);
      }
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const existingDedupeKeys = Array.isArray(input.existingDedupeKeys)
    ? input.existingDedupeKeys
        .filter((k): k is string => typeof k === 'string' && DEDUPE_KEY_PATTERN.test(k))
        .slice(0, 500)
    : [];

  return {
    valid: true,
    errors: {},
    sanitized: {
      niche: clampText(niche, BLUEPRINT_LIMITS.NICHE_MAX),
      city: clampText(city, BLUEPRINT_LIMITS.CITY_MAX),
      country: clampText(country, BLUEPRINT_LIMITS.COUNTRY_MAX),
      maxBusinesses,
      mode,
      includeDentalHospitals,
      targetUrls,
      existingDedupeKeys,
    },
  };
}
