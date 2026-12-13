import { precheckDiscoveryCandidate } from './businessClassifier';
import { normalizeDomain } from './dedupe';
import { validatePublicHttpUrl } from './validation';

export interface SearchCandidateInput {
  url: string;
  title?: string;
  description?: string;
  osmCategory?: string;
  osmType?: string;
  osmTags?: Record<string, string>;
  structuredAddress?: string;
  discoverySource?: string;
}

export interface RankedBusinessCandidate {
  businessName: string;
  website: string;
  sourceUrl: string;
  domain: string;
  score: number;
  snippet?: string;
  structuredAddress?: string;
  osmCategory?: string;
  osmType?: string;
  osmTags?: Record<string, string>;
  discoverySource?: string;
  businessTypeGuess?: string;
}

export const EXCLUDED_AGGREGATOR_DOMAINS = [
  'yelp.com',
  'facebook.com',
  'instagram.com',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'tiktok.com',
  'pinterest.com',
  'reddit.com',
  'wikipedia.org',
  'yellowpages.com',
  'superpages.com',
  'whitepages.com',
  'thumbtack.com',
  'angi.com',
  'homeadvisor.com',
  'bbb.org',
  'mapquest.com',
  'tripadvisor.com',
  'foursquare.com',
  'nextdoor.com',
  'chamberofcommerce.com',
  'manta.com',
  'dnb.com',
  'zoominfo.com',
  'bloomberg.com',
  'crunchbase.com',
  'glassdoor.com',
  'indeed.com',
  'trustpilot.com',
  'bark.com',
  'clutch.co',
  'upcity.com',
  'sortlist.com',
  'expertise.com',
  'threebestrated.com',
  'zocdoc.com',
  'healthgrades.com',
  'webmd.com',
  'vitals.com',
  'doctolib.fr',
  'practo.com',
  'justdial.com',
  'sulekha.com',
  'opencare.com',
  '1800dentist.com',
  'avvo.com',
  'findlaw.com',
  'justia.com',
  'superlawyers.com',
  'lawyers.com',
  'martindale.com',
  'houzz.com',
  'google.com',
  'apple.com',
  'bing.com',
] as const;

const LISTICLE_TITLE_PATTERN =
  /^(the\s+)?(top|best)\s+\d+|\b\d+\s+best\b|\bbest\s+\w+\s+in\b|\bdirectory\b|\bnear me\b/i;

const LISTICLE_PATH_PATTERN =
  /\/(top-\d+|best-\d+|\d+-best|best-[a-z-]+-in-|directory|category|listings|reviews\/|blog\/|news\/)/i;

export function isAggregatorDomain(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/^www\./, '');
  return EXCLUDED_AGGREGATOR_DOMAINS.some(
    (agg) => clean === agg || clean.endsWith(`.${agg}`),
  );
}

export function cleanBusinessTitle(rawTitle: string | undefined, domain: string): string {
  if (!rawTitle || !rawTitle.trim()) return domain;
  const firstSegment = rawTitle
    .split(/\s*[|—–]\s*|\s+-\s+/)[0]
    .trim();
  const cleaned = firstSegment || rawTitle.trim();
  return cleaned.slice(0, 120) || domain;
}

export function scoreOfficialCandidate(
  candidate: SearchCandidateInput,
  context: { niche: string; city: string; country: string; includeDentalHospitals?: boolean },
): { accepted: boolean; score: number; ranked?: RankedBusinessCandidate; exclusionReason?: string } {
  const urlCheck = validatePublicHttpUrl(candidate.url);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    return { accepted: false, score: -100, exclusionReason: 'Invalid public URL' };
  }

  const parsed = new URL(urlCheck.normalizedUrl);
  const domain = normalizeDomain(urlCheck.normalizedUrl);
  if (!domain || isAggregatorDomain(domain)) {
    return { accepted: false, score: -100, exclusionReason: 'Directory or aggregator domain' };
  }

  // Filter out non-commercial educational/gov portals
  if (parsed.hostname.endsWith('.gov')) {
    return { accepted: false, score: -60, exclusionReason: 'Government portal excluded' };
  }

  const title = (candidate.title || '').trim();
  const path = parsed.pathname.toLowerCase();

  // Reject clear directory/listicle pages
  if (LISTICLE_TITLE_PATTERN.test(title) || LISTICLE_PATH_PATTERN.test(path)) {
    return { accepted: false, score: -40, exclusionReason: 'Directory/listicle page' };
  }

  const cleanedName = cleanBusinessTitle(title, domain);
  const precheck = precheckDiscoveryCandidate({
    businessName: cleanedName,
    url: urlCheck.normalizedUrl,
    description: candidate.description,
    osmCategory: candidate.osmCategory,
    osmType: candidate.osmType,
    osmTags: candidate.osmTags,
    niche: context.niche,
    includeDentalHospitals: context.includeDentalHospitals,
  });

  if (!precheck.allowed) {
    return {
      accepted: false,
      score: -80,
      exclusionReason: precheck.reason || `Excluded category (${precheck.businessTypeGuess})`,
    };
  }

  let score = 50;

  // Strongly boost candidates verified via a structured local-business directory with category + address
  if (candidate.structuredAddress) {
    score += 35;
  }
  if (candidate.osmCategory && candidate.osmType) {
    score += 20;
  }

  // Prefer official root homepage or clean primary landing pages
  if (path === '' || path === '/') {
    score += 40;
  } else if (/^\/(home|about|about-us|services|contact|appointments|book|locations?)\/?$/.test(path)) {
    score += 20;
  } else if (path.split('/').filter(Boolean).length >= 3) {
    score -= 20;
  }

  // Boost if domain, title, or structured address reflects niche/city words
  const tokens = `${context.niche} ${context.city}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const haystack = `${domain} ${title.toLowerCase()} ${(candidate.description || '').toLowerCase()} ${(candidate.structuredAddress || '').toLowerCase()}`;
  for (const token of tokens) {
    if (haystack.includes(token)) {
      score += 6;
    }
  }

  return {
    accepted: true,
    score,
    ranked: {
      businessName: cleanedName,
      website: parsed.origin,
      sourceUrl: urlCheck.normalizedUrl,
      domain,
      score,
      snippet: candidate.description,
      structuredAddress: candidate.structuredAddress,
      osmCategory: candidate.osmCategory,
      osmType: candidate.osmType,
      osmTags: candidate.osmTags,
      discoverySource: candidate.discoverySource,
      businessTypeGuess: precheck.businessTypeGuess,
    },
  };
}

export function selectOfficialBusinessCandidates(
  rawItems: SearchCandidateInput[],
  context: { niche: string; city: string; country: string; includeDentalHospitals?: boolean },
  options: { maxSelect: number; existingDedupeKeys?: string[] },
): {
  selected: RankedBusinessCandidate[];
  duplicatesSkipped: number;
  filteredOutCount: number;
  exclusionReasons: string[];
} {
  const cap = Math.max(1, Math.min(5, Math.floor(options.maxSelect)));
  const existingSet = new Set(options.existingDedupeKeys ?? []);

  const scored: RankedBusinessCandidate[] = [];
  let filteredOutCount = 0;
  const reasonSet = new Set<string>();

  for (const item of rawItems) {
    const evaluated = scoreOfficialCandidate(item, context);
    if (!evaluated.accepted || !evaluated.ranked) {
      filteredOutCount += 1;
      if (evaluated.exclusionReason) reasonSet.add(evaluated.exclusionReason);
      continue;
    }
    scored.push(evaluated.ranked);
  }

  // Sort highest official-website + structured-directory score first
  scored.sort((a, b) => b.score - a.score);

  const seenDomains = new Set<string>();
  const deduped: RankedBusinessCandidate[] = [];
  let duplicatesSkipped = 0;

  for (const candidate of scored) {
    const domKey = `dom_${candidate.domain}`.replace(/[^a-z0-9._-]/g, '_');
    if (seenDomains.has(candidate.domain)) {
      duplicatesSkipped += 1;
      continue;
    }
    seenDomains.add(candidate.domain);

    if (existingSet.has(domKey)) {
      duplicatesSkipped += 1;
      continue;
    }

    deduped.push(candidate);
  }

  return {
    selected: deduped.slice(0, cap),
    duplicatesSkipped,
    filteredOutCount,
    exclusionReasons: Array.from(reasonSet),
  };
}
