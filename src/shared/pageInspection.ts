import { normalizeDomain } from './dedupe';
import { validatePublicHttpUrl } from './validation';
import type { AnimatedCounterFinding, IssueClassification } from './types';

export interface PageExtractInput {
  url: string;
  markdown: string;
  html?: string;
}

export interface PageExtractedFacts {
  url: string;
  phones: string[];
  addresses: string[];
  postcodes: string[];
  hoursSnippets: string[];
}

const INTERNAL_PAGE_PRIORITY: Array<{ pattern: RegExp; weight: number }> = [
  { pattern: /^\/(contact|contact-us|locations?|find-us)\/?$/i, weight: 100 },
  { pattern: /^\/(appointments?|book|book-online|booking|schedule)\/?$/i, weight: 90 },
  { pattern: /^\/(about|about-us|team|doctors?|our-clinic|our-practice)\/?$/i, weight: 80 },
  { pattern: /^\/(hours|office-hours|patient-info|new-patients?)\/?$/i, weight: 70 },
  { pattern: /^\/(services|treatments)\/?$/i, weight: 50 },
];

const IGNORED_PATH_PATTERN =
  /\.(pdf|jpg|jpeg|png|gif|webp|svg|css|js|xml|zip)$|\/(wp-content|wp-admin|privacy|terms|cookie|cart|checkout|login|account|feed|tag|category)\b/i;

export function selectSecondaryInternalUrls(
  baseUrl: string,
  links: string[],
  maxSecondary = 2,
): string[] {
  const baseCheck = validatePublicHttpUrl(baseUrl);
  if (!baseCheck.valid || !baseCheck.normalizedUrl) return [];

  const baseParsed = new URL(baseCheck.normalizedUrl);
  const baseDomain = normalizeDomain(baseParsed.origin);
  const scored: Array<{ url: string; weight: number }> = [];
  const seenPaths = new Set<string>([baseParsed.pathname.replace(/\/+$/, '') || '/']);

  for (const raw of links) {
    let candidate: URL;
    try {
      candidate = raw.startsWith('http://') || raw.startsWith('https://')
        ? new URL(raw)
        : new URL(raw, baseParsed.origin);
    } catch {
      continue;
    }

    const candDomain = normalizeDomain(candidate.origin);
    if (candDomain !== baseDomain) continue;

    const cleanPath = candidate.pathname.replace(/\/+$/, '') || '/';
    if (seenPaths.has(cleanPath)) continue;
    if (IGNORED_PATH_PATTERN.test(cleanPath)) continue;

    let weight = 0;
    for (const rule of INTERNAL_PAGE_PRIORITY) {
      if (rule.pattern.test(cleanPath)) {
        weight = Math.max(weight, rule.weight);
      }
    }

    if (weight === 0 && /contact|about|location|book|appointment|hour/i.test(cleanPath)) {
      weight = 40;
    }

    if (weight > 0) {
      seenPaths.add(cleanPath);
      scored.push({
        url: `${candidate.origin}${candidate.pathname}`,
        weight,
      });
    }
  }

  scored.sort((a, b) => b.weight - a.weight);
  return scored.slice(0, maxSecondary).map((s) => s.url);
}

const COUNTER_MARKUP_INDICATORS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Elementor counter widget', regex: /elementor-counter/i },
  { label: 'Counter target attribute (data-to-value / data-target / data-count)', regex: /data-(to-value|to|target|count|end|number|stop)=["']?\d+/i },
  { label: 'CountUp / Odometer / PureCounter library', regex: /\b(countup|odometer|purecounter|counter-up|counterup|stat-counter|animate-number)\b/i },
];

export function detectAnimatedCounters(html: string, markdown: string): AnimatedCounterFinding {
  const indicators: string[] = [];
  const targetValuesFound: string[] = [];

  for (const rule of COUNTER_MARKUP_INDICATORS) {
    if (rule.regex.test(html)) {
      indicators.push(rule.label);
    }
  }

  // Extract explicit target numbers from animated counter data attributes
  const attrMatches = html.matchAll(/data-(?:to-value|target|count|end|number)=["']?([\d,]+)["']?/gi);
  for (const m of attrMatches) {
    if (m[1] && targetValuesFound.length < 6) {
      targetValuesFound.push(m[1]);
    }
  }

  // Check if markdown shows likely unhydrated/transient zero stat counters
  const zeroStatRegex = /\b0\+?\s+(?:years?|patients?|smiles?|implants?|clinics?|doctors?|dentists?|reviews?|awards?|procedures?)\b/i;
  const zeroMarkdownMatch = zeroStatRegex.test(markdown);
  if (zeroMarkdownMatch && indicators.length === 0) {
    indicators.push('Suspicious "0" metric label matching stat-counter pattern');
  }

  return {
    detected: indicators.length > 0,
    waitedForRender: true,
    indicators,
    targetValuesFound,
  };
}

function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('1')) {
    return digits.slice(1);
  }
  return digits;
}

export function extractPageFacts(page: PageExtractInput): PageExtractedFacts {
  const text = `${page.markdown}\n${page.html ? page.html.replace(/<[^>]+>/g, ' ') : ''}`;
  const phoneMatches = text.match(/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g) ?? [];
  const phoneSet = new Set<string>();
  const phones: string[] = [];
  for (const p of phoneMatches) {
    const norm = normalizePhoneDigits(p);
    if (norm.length >= 10 && norm.length <= 13 && !phoneSet.has(norm)) {
      phoneSet.add(norm);
      phones.push(p.trim());
    }
  }

  const postcodeMatches =
    text.match(/\b\d{5}(?:-\d{4})?\b|\b[A-Z]\d[A-Z]\s?\d[A-Z]\d\b|\b\d{6}\b/g) ?? [];
  const postcodes = Array.from(new Set(postcodeMatches.map((p) => p.trim()))).slice(0, 6);

  const addressLines: string[] = [];
  for (const line of page.markdown.split(/\n+/)) {
    const clean = line.trim();
    if (
      clean.length >= 12 &&
      clean.length <= 160 &&
      /\d+\s+[A-Za-z0-9.\s]+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Way|Pkwy|Parkway|Hwy|Highway|Suite|Ste|Floor|Cross|Main)/i.test(
        clean,
      )
    ) {
      addressLines.push(clean);
    }
  }

  const hoursLines: string[] = [];
  for (const line of page.markdown.split(/\n+/)) {
    const clean = line.trim();
    if (
      clean.length >= 8 &&
      clean.length <= 140 &&
      /(mon|tue|wed|thu|fri|sat|sun|monday|tuesday|wednesday|thursday|friday)/i.test(clean) &&
      /(\d{1,2}(:\d{2})?\s?(am|pm)|closed|\d{2}:\d{2})/i.test(clean)
    ) {
      hoursLines.push(clean);
    }
  }

  return {
    url: page.url,
    phones: phones.slice(0, 5),
    addresses: Array.from(new Set(addressLines)).slice(0, 4),
    postcodes,
    hoursSnippets: Array.from(new Set(hoursLines)).slice(0, 5),
  };
}

export function detectCrossPageContradictions(
  pages: PageExtractInput[],
  structuredAddress?: string,
): string[] {
  if (pages.length === 0) return [];

  const factsByPage = pages.map(extractPageFacts);
  const contradictions: string[] = [];

  // 1. Check differing phone numbers across pages (only if each page clearly lists a single primary phone and they differ)
  const pagesWithSinglePhone = factsByPage.filter((f) => f.phones.length === 1);
  if (pagesWithSinglePhone.length >= 2) {
    const distinctNorms = new Map<string, { url: string; display: string }>();
    for (const entry of pagesWithSinglePhone) {
      const norm = normalizePhoneDigits(entry.phones[0]);
      if (!distinctNorms.has(norm)) {
        distinctNorms.set(norm, { url: entry.url, display: entry.phones[0] });
      }
    }
    if (distinctNorms.size > 1) {
      const items = Array.from(distinctNorms.values())
        .slice(0, 2)
        .map((x) => `${x.display} on ${new URL(x.url).pathname || '/'}`);
      contradictions.push(
        `Different primary phone numbers appear across inspected pages (${items.join(' vs ')}).`,
      );
    }
  }

  // 2. Check conflicting postcodes if website lists single distinct postcodes on different single-location pages
  const pagesWithSinglePostcode = factsByPage.filter((f) => f.postcodes.length === 1 && f.addresses.length <= 1);
  if (pagesWithSinglePostcode.length >= 2) {
    const codes = new Map<string, string>();
    for (const entry of pagesWithSinglePostcode) {
      const code = entry.postcodes[0].toUpperCase().replace(/\s+/g, '');
      if (!codes.has(code)) {
        codes.set(code, new URL(entry.url).pathname || '/');
      }
    }
    if (codes.size > 1) {
      const summary = Array.from(codes.entries())
        .slice(0, 2)
        .map(([code, path]) => `${code} on ${path}`)
        .join(' vs ');
      contradictions.push(`Conflicting postal codes found across pages (${summary}).`);
    }
  }

  // 3. Check opening hours differences across pages
  if (factsByPage.length >= 2) {
    const closedFridayPage = factsByPage.find((f) =>
      f.hoursSnippets.some((h) =>
        /(?:fri(?:day)?[^a-z0-9]{0,12}closed|closed(?:\s+on)?[^a-z0-9]{0,8}fri(?:day)?s?)/i.test(h),
      ),
    );
    const openFridayPage = factsByPage.find((f) =>
      f.hoursSnippets.some((h) => /mon(day)?\s*[-–to]+\s*fri(day)?.*\d/i.test(h)),
    );
    if (closedFridayPage && openFridayPage && closedFridayPage.url !== openFridayPage.url) {
      contradictions.push(
        `Hours conflict across pages: "${new URL(openFridayPage.url).pathname}" indicates Mon–Fri hours while "${new URL(closedFridayPage.url).pathname}" states Friday is closed.`,
      );
    }
  }

  // 4. Compare structured directory postcode against single-location website postcode
  if (structuredAddress) {
    const structPostcodeMatch = structuredAddress.match(/\b(\d{5}|[A-Z]\d[A-Z]\s?\d[A-Z]\d|\d{6})\b/);
    const allSitePostcodes = Array.from(new Set(factsByPage.flatMap((f) => f.postcodes)));
    if (
      structPostcodeMatch &&
      allSitePostcodes.length === 1 &&
      allSitePostcodes[0].replace(/\s+/g, '').toUpperCase() !==
        structPostcodeMatch[1].replace(/\s+/g, '').toUpperCase()
    ) {
      contradictions.push(
        `Directory listing postcode (${structPostcodeMatch[1]}) differs from website postcode (${allSitePostcodes[0]}).`,
      );
    }
  }

  return contradictions;
}

const ASSUMED_CUSTOMER_LOSS_PATTERN =
  /\b(los(ing|e|t)\s+(patients?|customers?|clients?|leads?|revenue|business)|missed\s+revenue|patients?\s+will\s+leave|costing\s+you\s+(clients?|patients?))\b/i;

const TRANSIENT_ZERO_CLAIM_PATTERN =
  /\b(shows?\s+0\+?|displays?\s+0\b|0\s+(patients?|years?|reviews?|clinics?)|broken\s+counter|incorrect\s+number\s+0)\b/i;

export function sanitizeProblemAnalysis(input: {
  confirmedIssues: string[];
  suspectedProblems: string[];
  crossPageContradictions: string[];
  animatedCounters: AnimatedCounterFinding;
  observedIssue?: string;
  possibleImpact?: string;
}): {
  issueClassification: IssueClassification;
  confirmedIssues: string[];
  suspectedProblems: string[];
  observedIssue: string;
  possibleImpact: string;
} {
  const filterZeroCounterFalseAlarm = (text: string) =>
    input.animatedCounters.detected && TRANSIENT_ZERO_CLAIM_PATTERN.test(text);

  const mergedConfirmed = Array.from(
    new Set([
      ...input.crossPageContradictions,
      ...input.confirmedIssues
        .map((s) => s.trim())
        .filter((s) => s.length >= 6 && !filterZeroCounterFalseAlarm(s)),
    ]),
  ).slice(0, 4);

  const sanitizedSuspected = input.suspectedProblems
    .map((s) => s.trim())
    .filter((s) => s.length >= 6 && !filterZeroCounterFalseAlarm(s))
    .map((s) =>
      ASSUMED_CUSTOMER_LOSS_PATTERN.test(s)
        ? s.replace(ASSUMED_CUSTOMER_LOSS_PATTERN, 'may add visitor friction during manual review')
        : s,
    )
    .slice(0, 4);

  const issueClassification: IssueClassification =
    mergedConfirmed.length > 0
      ? 'Confirmed Issue'
      : sanitizedSuspected.length > 0
        ? 'Suspected Problem'
        : 'No Clear Issue Found';

  let observedIssue = (input.observedIssue || '').trim();
  if (filterZeroCounterFalseAlarm(observedIssue)) {
    observedIssue = '';
  }
  if (!observedIssue) {
    observedIssue =
      mergedConfirmed[0] ||
      sanitizedSuspected[0] ||
      'No confirmed website defects or cross-page contradictions were observed in inspected content.';
  }
  if (ASSUMED_CUSTOMER_LOSS_PATTERN.test(observedIssue)) {
    observedIssue = observedIssue.replace(
      ASSUMED_CUSTOMER_LOSS_PATTERN,
      'may create workflow friction worth reviewing manually',
    );
  }

  let possibleImpact = (input.possibleImpact || '').trim();
  if (ASSUMED_CUSTOMER_LOSS_PATTERN.test(possibleImpact)) {
    possibleImpact =
      'Potential operational or visitor navigation friction; verify impact manually with the clinic before assuming conversion loss.';
  }
  if (!possibleImpact) {
    possibleImpact =
      issueClassification === 'No Clear Issue Found'
        ? 'Public clinic details appear consistent across inspected pages.'
        : 'May introduce minor administrative follow-up or visitor confusion; confirm during manual review.';
  }

  return {
    issueClassification,
    confirmedIssues: mergedConfirmed,
    suspectedProblems: sanitizedSuspected,
    observedIssue,
    possibleImpact,
  };
}
