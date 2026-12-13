import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAndVerifyBusiness,
  enforceOutreachSafeguard,
  precheckDiscoveryCandidate,
} from './businessClassifier';
import { buildDedupeKey, deduplicateResearchCards, normalizeDomain } from './dedupe';
import {
  isAggregatorDomain,
  selectOfficialBusinessCandidates,
} from './discoveryRanker';
import {
  detectAnimatedCounters,
  detectCrossPageContradictions,
  sanitizeProblemAnalysis,
  selectSecondaryInternalUrls,
} from './pageInspection';
import { SlidingWindowRateLimiter } from './rateLimiter';
import { clampText, validatePublicHttpUrl, validateResearchQuery } from './validation';
import type { ResearchCard } from './types';

function makeCard(overrides: Partial<ResearchCard>): ResearchCard {
  return {
    id: 'card-1',
    dedupeKey: '',
    businessName: 'BrightSmile Dental',
    niche: 'Dental Clinics',
    city: 'Austin',
    country: 'United States',
    website: 'https://www.brightsmileaustin.com/contact',
    sourceUrl: 'https://www.brightsmileaustin.com/contact',
    evidence: 'Contact page only lists a phone number and generic contact form with no online booking.',
    observedIssue: 'Manual appointment scheduling increases missed after-hours patient inquiries.',
    possibleImpact: 'Potential front-desk follow-up overhead.',
    confidence: 'High',
    dataOrigin: 'demo_sample',
    verificationStatus: 'Verified Match',
    verifiedBusinessType: 'Private Dental Clinic',
    verifiedAddress: '100 Main St, Austin, TX, United States',
    issueClassification: 'Suspected Problem',
    aiSolutionSummary: 'AI booking triage assistant.',
    automationSolutionSummary: 'Automated SMS recall & form routing.',
    nonAiSolutionSummary: 'Direct callback notice on top-bar CTA.',
    outreachSubject: 'Quick observation on BrightSmile Dental booking flow',
    outreachBody: 'Hi team, noticed on your contact page...',
    outreachChannel: 'email',
    ...overrides,
  };
}

test('normalizeDomain strips protocol, www, path, and casing', () => {
  assert.equal(normalizeDomain('https://WWW.BrightSmileAustin.com/appointments?ref=1'), 'brightsmileaustin.com');
  assert.equal(normalizeDomain('acme-hvac.co.uk/service'), 'acme-hvac.co.uk');
});

test('deduplicateResearchCards removes intra-batch duplicates and flags saved leads', () => {
  const c1 = makeCard({ id: '1', website: 'https://www.oakridge.com' });
  const c2 = makeCard({ id: '2', website: 'http://oakridge.com/about' });
  const c3 = makeCard({ id: '3', businessName: 'Cedar Dental', website: 'https://cedardental.com' });

  const existingKey = buildDedupeKey('Cedar Dental', 'https://cedardental.com', 'Austin');
  const res = deduplicateResearchCards([c1, c2, c3], [existingKey]);

  assert.equal(res.uniqueCards.length, 2);
  assert.equal(res.duplicatesSkippedInBatch, 1);
  assert.equal(res.alreadySavedCount, 1);
  assert.equal(res.uniqueCards[0].isDuplicate, false);
  assert.equal(res.uniqueCards[1].isDuplicate, true);
});

test('validatePublicHttpUrl blocks SSRF private, loopback, and non-http schemes', () => {
  assert.equal(validatePublicHttpUrl('http://127.0.0.1:3000').valid, false);
  assert.equal(validatePublicHttpUrl('http://169.254.169.254/latest/meta-data').valid, false);
  assert.equal(validatePublicHttpUrl('http://192.168.1.10').valid, false);
  assert.equal(validatePublicHttpUrl('javascript:alert(1)').valid, false);
  assert.equal(validatePublicHttpUrl('https://austinroasters.example.com').valid, true);
});

test('validateResearchQuery rejects empty fields and preserves includeDentalHospitals', () => {
  const invalid = validateResearchQuery({
    niche: ' ',
    city: 'A',
    country: '',
    maxBusinesses: 50,
    mode: 'demo',
  });
  assert.equal(invalid.valid, false);

  const valid = validateResearchQuery({
    niche: 'Dental Clinics',
    city: 'Austin',
    country: 'United States',
    maxBusinesses: 4,
    mode: 'live',
    includeDentalHospitals: true,
  });
  assert.equal(valid.valid, true);
  assert.equal(valid.sanitized?.includeDentalHospitals, true);
});

test('SlidingWindowRateLimiter enforces request ceiling and recovers after window', () => {
  const limiter = new SlidingWindowRateLimiter(2, 10_000);
  const t0 = 100_000;
  assert.equal(limiter.check('ip1', t0).allowed, true);
  assert.equal(limiter.check('ip1', t0 + 100).allowed, true);
  const blocked = limiter.check('ip1', t0 + 200);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(limiter.check('ip1', t0 + 10_500).allowed, true);
});

test('clampText and isAggregatorDomain enforce bounds and directory exclusions', () => {
  assert.equal(clampText('A'.repeat(250), 100).length, 100);
  assert.equal(isAggregatorDomain('www.yelp.com'), true);
  assert.equal(isAggregatorDomain('brightsmileaustin.com'), false);
});

test('selectOfficialBusinessCandidates prioritizes official sites, filters dental exclusions, and caps at 5', () => {
  const raw = [
    { url: 'https://www.yelp.com/biz/austin-dental', title: 'Top 10 Dentists in Austin | Yelp' },
    { url: 'https://txdentalboard.org/', title: 'State Board of Dentistry Dental Council' },
    { url: 'https://austindentallab.com/', title: 'Austin Crown & Bridge Dental Laboratory' },
    { url: 'https://dentalsuppliesdirect.com/', title: 'Direct Dental Equipment Supplier' },
    { url: 'https://oakridgedental.com/contact', title: 'Contact - Oakridge Dental' },
    { url: 'https://oakridgedental.com/', title: 'Oakridge Family Dental | Austin TX' },
    { url: 'https://cedardental.com', title: 'Cedar Park Dental Clinic' },
    { url: 'https://bartonfamilydental.com', title: 'Barton Family Dental' },
    { url: 'https://zilkerdental.com', title: 'Zilker Dental Studio' },
    { url: 'https://travisdental.com', title: 'Travis Dental Care' },
    { url: 'https://sixthstreetdental.com', title: 'Sixth Street Dental' },
  ];

  const result = selectOfficialBusinessCandidates(
    raw,
    { niche: 'Dental Clinics', city: 'Austin', country: 'United States', includeDentalHospitals: false },
    { maxSelect: 10, existingDedupeKeys: ['dom_zilkerdental.com'] },
  );

  assert.equal(result.selected.length, 5);
  assert.equal(result.selected[0].domain, 'oakridgedental.com');
  assert.equal(result.duplicatesSkipped, 2);
  // Filtered out Yelp, State Board, Dental Lab, Dental Equipment Supplier
  assert.equal(result.filteredOutCount, 4);
});

test('precheckDiscoveryCandidate excludes dental hospitals by default and allows when toggled on', () => {
  const excluded = precheckDiscoveryCandidate({
    businessName: 'Austin Dental College and Hospital',
    url: 'https://austindentalhospital.com',
    niche: 'Dental Clinics',
    includeDentalHospitals: false,
  });
  assert.equal(excluded.allowed, false);

  const included = precheckDiscoveryCandidate({
    businessName: 'Austin Dental College and Hospital',
    url: 'https://austindentalhospital.com',
    niche: 'Dental Clinics',
    includeDentalHospitals: true,
  });
  assert.equal(included.allowed, true);
  assert.equal(included.businessTypeGuess, 'Dental College Hospital');
});

test('classifyAndVerifyBusiness enforces Verified Match, Related Business, Rejected/Unverified and outreach block', () => {
  const verified = classifyAndVerifyBusiness({
    businessName: 'North Austin Dentistry',
    website: 'https://www.northaustindentist.com',
    sourceUrl: 'https://www.northaustindentist.com/',
    osmCategory: 'amenity',
    osmType: 'dentist',
    structuredAddress: '6500 North Mopac Expressway, Austin, Texas, 78731, United States',
    pageText: 'North Austin Dentistry provides family dental care and cosmetic dentistry in Austin, TX.',
    niche: 'Dental Clinics',
    city: 'Austin',
    country: 'United States',
  });
  assert.equal(verified.verificationStatus, 'Verified Match');

  const wrongCity = classifyAndVerifyBusiness({
    businessName: 'Miami Beach Dental Clinic',
    website: 'https://miamibeachdental.com',
    sourceUrl: 'https://miamibeachdental.com/',
    structuredAddress: '100 Ocean Dr, Miami Beach, Florida, United States',
    pageText: 'Dentist serving Miami Beach, Florida.',
    niche: 'Dental Clinics',
    city: 'Austin',
    country: 'United States',
  });
  assert.equal(wrongCity.verificationStatus, 'Related Business');

  const wrongCountry = classifyAndVerifyBusiness({
    businessName: 'Toronto Dental Care',
    website: 'https://torontodental.ca',
    sourceUrl: 'https://torontodental.ca/',
    structuredAddress: '250 Dundas St W, Toronto, Ontario, Canada',
    pageText: 'Dental clinic in Toronto, Canada.',
    niche: 'Dental Clinics',
    city: 'Austin',
    country: 'United States',
  });
  assert.equal(wrongCountry.verificationStatus, 'Rejected/Unverified');

  const rejectedCard = enforceOutreachSafeguard(
    makeCard({
      verificationStatus: 'Rejected/Unverified',
      outreachSubject: 'Should be cleared',
      outreachBody: 'Should be cleared',
    }),
  );
  assert.equal(rejectedCard.outreachSubject, '');
  assert.equal(rejectedCard.outreachBody, '');
  assert.ok(rejectedCard.outreachDisabledReason);
});

test('pageInspection detects animated counters, cross-page contradictions, and suppresses lost-customer assumptions', () => {
  const secondary = selectSecondaryInternalUrls('https://oakridgedental.com/', [
    'https://oakridgedental.com/privacy-policy',
    'https://oakridgedental.com/contact',
    'https://oakridgedental.com/about-us',
    'https://external-site.com/contact',
  ]);
  assert.deepEqual(secondary, [
    'https://oakridgedental.com/contact',
    'https://oakridgedental.com/about-us',
  ]);

  const animated = detectAnimatedCounters(
    '<span class="elementor-counter-number" data-to-value="15000">0</span>',
    '0+ Happy Patients served in Austin',
  );
  assert.equal(animated.detected, true);
  assert.deepEqual(animated.targetValuesFound, ['15000']);

  const contradictions = detectCrossPageContradictions(
    [
      { url: 'https://oakridgedental.com/', markdown: 'Call us at (512) 555-0100. Open Mon-Fri 8am-5pm.' },
      { url: 'https://oakridgedental.com/contact', markdown: 'Phone: (512) 555-0199. Friday: Closed.' },
    ],
    '100 Main St, Austin, TX 78701',
  );
  assert.equal(contradictions.length, 2);

  const sanitized = sanitizeProblemAnalysis({
    confirmedIssues: ['Website displays 0 patients due to broken counter'],
    suspectedProblems: ['Phone-only booking means losing patients to competitors'],
    crossPageContradictions: contradictions,
    animatedCounters: animated,
    possibleImpact: 'Clinic is losing customers every evening.',
  });
  assert.equal(sanitized.issueClassification, 'Confirmed Issue');
  assert.ok(sanitized.confirmedIssues.every((c) => !c.includes('0 patients')));
  assert.ok(!sanitized.suspectedProblems[0].includes('losing patients'));
  assert.ok(!sanitized.possibleImpact.includes('losing customers'));
});
