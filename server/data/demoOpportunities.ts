import { buildDedupeKey } from '../../src/shared/dedupe';
import { isDentalNiche } from '../../src/shared/businessClassifier';
import type {
  IssueClassification,
  ResearchCard,
  VerificationStatus,
} from '../../src/shared/types';

interface DemoSeed {
  nicheKeywords: string[];
  nicheLabel: string;
  businessName: string;
  verifiedBusinessType: string;
  streetAddress: string;
  verificationStatus: VerificationStatus;
  requiresHospitalSetting?: boolean;
  domainSlug: string;
  sourcePath: string;
  evidence: string;
  issueClassification: IssueClassification;
  confirmedIssues: string[];
  suspectedProblems: string[];
  observedIssue: string;
  possibleImpact: string;
  confidence: 'High' | 'Medium' | 'Low';
  aiSolutionSummary: string;
  automationSolutionSummary: string;
  nonAiSolutionSummary: string;
  outreachSubject: string;
  outreachBody: string;
  extractedSnapshot: string;
}

const DEMO_SEEDS: DemoSeed[] = [
  {
    nicheKeywords: ['dental', 'dentist', 'orthodont', 'clinic', 'medical', 'health'],
    nicheLabel: 'Dental Clinics',
    businessName: 'Oakridge Family Dental',
    verifiedBusinessType: 'Private Dental Clinic',
    streetAddress: '412 Oakridge Boulevard, Suite 105',
    verificationStatus: 'Verified Match',
    domainSlug: 'oakridgefamilydental-sample',
    sourcePath: '/appointments',
    evidence:
      'Sample /appointments page lists hours "Monday–Thursday 8am–4pm" while the footer and /contact page state "Open Monday–Friday 8am–5pm", alongside a static PDF intake link.',
    issueClassification: 'Confirmed Issue',
    confirmedIssues: [
      'Cross-page hours contradiction: /appointments lists Mon–Thu 8am–4pm while /contact footer lists Mon–Fri 8am–5pm.',
    ],
    suspectedProblems: [
      'Static PDF new-patient form on /appointments may add friction for visitors browsing from mobile devices.',
    ],
    observedIssue:
      'Cross-page clinic hours contradict each other between /appointments (Mon–Thu) and /contact (Mon–Fri).',
    possibleImpact:
      'Patients reading /appointments may call or arrive on inconsistent days unless Friday hours are clarified.',
    confidence: 'High',
    aiSolutionSummary:
      'Deploy an appointment FAQ helper synced with verified clinic hours and insurance rules.',
    automationSolutionSummary:
      'Unify clinic hours across templates and replace the static PDF intake form with automated web confirmation.',
    nonAiSolutionSummary:
      'Correct the conflicting Friday hours notice between /appointments and /contact and add a clear mobile callback form.',
    outreachSubject: 'Quick observation on Oakridge Family Dental hours notice',
    outreachBody:
      'Hi Oakridge team,\n\nWhile reviewing your public website, I noticed /appointments states Monday–Thursday 8am–4pm while /contact lists Monday–Friday 8am–5pm.\n\nAligning those hours across pages and offering a lightweight mobile intake form could save front-desk clarification calls.\n\nHappy to share a brief walkthrough if useful.',
    extractedSnapshot:
      'Oakridge Family Dental — Appointments: Download New Patient PDF Form. Call Monday–Thursday 8:00 AM–4:00 PM.',
  },
  {
    nicheKeywords: ['dental', 'dentist', 'orthodont', 'clinic'],
    nicheLabel: 'Dental Clinics',
    businessName: 'Riverbend Cosmetic & Implant Studio',
    verifiedBusinessType: 'Dental Care Centre',
    streetAddress: '880 Riverbend Crossing, Suite 210',
    verificationStatus: 'Verified Match',
    domainSlug: 'riverbenddental-sample',
    sourcePath: '/services/implants',
    evidence:
      'Sample /services/implants page presents 1,400 words of clinical procedure text without a structured consultation preparation checklist or financing FAQ summary.',
    issueClassification: 'Suspected Problem',
    confirmedIssues: [],
    suspectedProblems: [
      'Consultation prep timelines and financing details are buried deep in long clinical copy rather than summarized clearly.',
    ],
    observedIssue:
      'Suspected UX friction: Prospective implant patients must read long clinical paragraphs before finding consultation prep details.',
    possibleImpact:
      'Visitors may need extra pre-consultation staff phone clarification; verify with front-desk inquiry logs.',
    confidence: 'Medium',
    aiSolutionSummary:
      'Add a scoped consultation prep Q&A helper grounded strictly in the clinic’s published procedure and financing notes.',
    automationSolutionSummary:
      'Trigger an automatic pre-consultation email packet with visit steps right after inquiry submission.',
    nonAiSolutionSummary:
      'Restructure the page with a concise 3-step consultation timeline and collapsible FAQ sections.',
    outreachSubject: 'Consultation clarity note for Riverbend Dental implants page',
    outreachBody:
      'Hello Riverbend team,\n\nWhile reading /services/implants, I noticed consultation prep timelines and financing details are tucked deep within long clinical paragraphs.\n\nAdding a short consultation prep summary above the inquiry button could cut repetitive pre-visit questions.\n\nHappy to share a clean layout sketch if helpful.',
    extractedSnapshot:
      'Riverbend Cosmetic & Implant Studio — Dental Implants Overview: Surgical and restorative plans available upon assessment.',
  },
  {
    nicheKeywords: ['dental', 'dentist', 'clinic'],
    nicheLabel: 'Dental Clinics',
    businessName: 'Barton Creek Multi-Specialty Polyclinic & Dental Wing',
    verifiedBusinessType: 'Multi-Specialty Clinic (Dental Department)',
    streetAddress: '1950 Barton Creek Parkway, Building B',
    verificationStatus: 'Related Business',
    domainSlug: 'bartoncreekpolyclinic-sample',
    sourcePath: '/departments/dental',
    evidence:
      'Sample polyclinic directory lists general medicine, pediatrics, and a secondary dentistry department without direct department phone routing on /departments/dental.',
    issueClassification: 'Suspected Problem',
    confirmedIssues: [],
    suspectedProblems: [
      'Dental department inquiries route through the main hospital switchboard without a department selector.',
    ],
    observedIssue:
      'Dental inquiries appear routed through the general multi-specialty switchboard without direct dental department routing.',
    possibleImpact:
      'Receptionists may spend manual time transferring dental callers to the correct clinic wing.',
    confidence: 'Medium',
    aiSolutionSummary:
      'Add specialty triage routing on the contact portal separating dental bookings from general medicine inquiries.',
    automationSolutionSummary:
      'Route dental web forms straight to the dental wing coordinator calendar and SMS queue.',
    nonAiSolutionSummary:
      'Publish the dental wing extension and direct intake option on /departments/dental.',
    outreachSubject: 'Department routing observation for Barton Creek dental wing',
    outreachBody:
      'Hi Barton Creek team,\n\nI noticed /departments/dental shares the general switchboard without a dedicated dental inquiry route.\n\nAdding direct department routing on the booking form can reduce manual front-desk call transfers.\n\nLet me know if a 2-step routing note would be helpful.',
    extractedSnapshot:
      'Barton Creek Multi-Specialty Polyclinic — General Medicine, Pediatrics & Dental Wing.',
  },
  {
    nicheKeywords: ['dental', 'dentist', 'clinic'],
    nicheLabel: 'Dental Clinics',
    businessName: 'Metro Teaching Dental Hospital & Clinic',
    verifiedBusinessType: 'Dental Hospital / College Hospital',
    streetAddress: '310 University Medical Plaza',
    verificationStatus: 'Verified Match',
    requiresHospitalSetting: true,
    domainSlug: 'metrodentalhospital-sample',
    sourcePath: '/patient-care',
    evidence:
      'Sample /patient-care page lists outpatient emergency hours on the homepage banner that differ from the OPD registration desk hours inside /patient-care.',
    issueClassification: 'Confirmed Issue',
    confirmedIssues: [
      'Outpatient dental emergency hours listed on the homepage (until 8:00 PM) conflict with /patient-care (registration closes at 4:30 PM).',
    ],
    suspectedProblems: [],
    observedIssue:
      'Confirmed hours discrepancy between the homepage OPD banner and the /patient-care registration schedule.',
    possibleImpact:
      'Walk-in dental hospital patients arriving after 4:30 PM may encounter closed registration desks.',
    confidence: 'High',
    aiSolutionSummary:
      'Provide a verified OPD triage assistant stating exact registration cutoff times and emergency dental rules.',
    automationSolutionSummary:
      'Sync OPD clinic schedules from a single CMS block into both homepage banners and /patient-care.',
    nonAiSolutionSummary:
      'Standardize OPD registration hours and post-hours emergency triage numbers across all header and subpage notices.',
    outreachSubject: 'OPD registration hours alignment note',
    outreachBody:
      'Hello Metro Dental Hospital team,\n\nI noticed your homepage banner lists dental OPD hours until 8:00 PM while /patient-care states registration closes at 4:30 PM.\n\nAligning both schedules from a single notice could prevent late walk-in confusion.\n\nHappy to share a brief fix summary if helpful.',
    extractedSnapshot:
      'Metro Teaching Dental Hospital & Clinic — Patient Care OPD & Outpatient Dental Surgery.',
  },
  {
    nicheKeywords: ['hvac', 'plumb', 'roof', 'home service', 'repair', 'electric'],
    nicheLabel: 'HVAC & Home Services',
    businessName: 'Summit Climate & Mechanical',
    verifiedBusinessType: 'Residential & Commercial HVAC Contractor',
    streetAddress: '740 Industrial Way, Unit 4',
    verificationStatus: 'Verified Match',
    domainSlug: 'summitclimate-sample',
    sourcePath: '/emergency-service',
    evidence:
      'Sample /emergency-service page embeds a 9-field contact form lacking postcode service-area verification while the header claims "30-minute dispatch" and the form says "1–2 business days".',
    issueClassification: 'Confirmed Issue',
    confirmedIssues: [
      'Response-time contradiction: header promotes 30-minute emergency dispatch while the emergency form auto-text says "1–2 business days".',
    ],
    suspectedProblems: [
      'Urgent breakdown calls share the same general form queue as routine seasonal maintenance.',
    ],
    observedIssue:
      'Contradictory response expectations on /emergency-service (30-min banner vs 1–2 business day form reply).',
    possibleImpact:
      'Emergency callers may feel uncertain whether the web form reaches on-call dispatch.',
    confidence: 'High',
    aiSolutionSummary:
      'Classify incoming service requests by urgency and equipment type to generate immediate dispatcher briefs.',
    automationSolutionSummary:
      'Add postcode eligibility routing and send urgent breakdown alerts directly to on-call dispatch SMS.',
    nonAiSolutionSummary:
      'Update the emergency form confirmation text to match live dispatch SLAs and separate routine tune-ups.',
    outreachSubject: 'Dispatch SLA mismatch note for Summit Climate',
    outreachBody:
      'Hi Summit Climate team,\n\nOn /emergency-service, your banner promises 30-minute dispatch while the form below states a 1–2 business day reply.\n\nAligning that form copy and separating urgent breakdowns from routine tune-ups can cut dispatcher sorting time.\n\nOpen to a quick 3-bullet breakdown?',
    extractedSnapshot:
      'Summit Climate & Mechanical — Emergency HVAC Service & Dispatch.',
  },
  {
    nicheKeywords: ['law', 'legal', 'attorney', 'solicitor', 'firm'],
    nicheLabel: 'Boutique Law Firms',
    businessName: 'Harborview Employment Law',
    verifiedBusinessType: 'Employment Law Firm',
    streetAddress: '200 Congress Avenue, Floor 12',
    verificationStatus: 'Verified Match',
    domainSlug: 'harborviewlegal-sample',
    sourcePath: '/contact',
    evidence:
      'Sample /contact page places a "Do not send confidential details" warning below an open free-text message box with no practice-area selector.',
    issueClassification: 'Suspected Problem',
    confirmedIssues: [],
    suspectedProblems: [
      'Unstructured contact box without matter-type screening may increase paralegal time spent sorting out-of-scope inquiries.',
    ],
    observedIssue:
      'Suspected intake screening overhead: free-text contact box lacks matter-type or jurisdiction pre-screening.',
    possibleImpact:
      'Paralegals may spend manual administrative time reviewing out-of-practice messages.',
    confidence: 'Medium',
    aiSolutionSummary:
      'Implement a non-advisory intake summarizer converting structured responses into a conflict-check brief.',
    automationSolutionSummary:
      'Route matter-type and jurisdiction fields into case management intake folders automatically.',
    nonAiSolutionSummary:
      'Add a 4-question practice-area selector above the contact form with clear scope guidance.',
    outreachSubject: 'Intake screening observation on Harborview Employment Law',
    outreachBody:
      'Hello Harborview team,\n\nOn /contact, I noticed the warning against confidential details appears below an open message box with no practice-area selector.\n\nA brief 4-question matter pre-screener can cut out-of-scope intake review time.\n\nHappy to share an example if helpful.',
    extractedSnapshot:
      'Harborview Employment Law — Contact Us: Employment litigation and advisory.',
  },
  {
    nicheKeywords: ['coffee', 'bakery', 'roast', 'restaurant', 'cafe', 'hospitality'],
    nicheLabel: 'Specialty Coffee Roasters',
    businessName: 'Foundry Street Roasters',
    verifiedBusinessType: 'Specialty Coffee Roastery & Cafe',
    streetAddress: '518 East 5th Street',
    verificationStatus: 'Verified Match',
    domainSlug: 'foundrystreetroasters-sample',
    sourcePath: '/wholesale',
    evidence:
      'Sample /wholesale page links to a broken /wholesale-pricelist.pdf URL while asking buyers to email wholesale@.',
    issueClassification: 'Confirmed Issue',
    confirmedIssues: [
      'Broken PDF link on /wholesale (/wholesale-pricelist.pdf) paired with manual email-only onboarding.',
    ],
    suspectedProblems: [],
    observedIssue:
      'Confirmed broken wholesale price list link on /wholesale requiring manual email requests.',
    possibleImpact:
      'Evaluating cafe buyers must email manually for basic roast minimums and schedules.',
    confidence: 'High',
    aiSolutionSummary:
      'Create a wholesale blend recommender suggesting bag volumes from espresso menu specs.',
    automationSolutionSummary:
      'Automate sample-kit fulfillment requests and roast-schedule email delivery.',
    nonAiSolutionSummary:
      'Fix or replace the PDF link with HTML roast minimums, dispatch days, and a sample-box request form.',
    outreachSubject: 'Quick note on Foundry Street Roasters wholesale page',
    outreachBody:
      'Hi Foundry Street team,\n\nI noticed the pricelist link on /wholesale isn’t resolving cleanly while buyers are asked to email for minimums.\n\nPublishing minimums and roast schedules directly on the page can cut back-and-forth email delays.\n\nHappy to share a short layout note if useful.',
    extractedSnapshot:
      'Foundry Street Roasters — Wholesale Partners & Small-Batch Roasting.',
  },
  {
    nicheKeywords: ['physio', 'chiro', 'fitness', 'wellness', 'salon', 'spa'],
    nicheLabel: 'Physiotherapy & Wellness',
    businessName: 'Meridian Sports Physiotherapy',
    verifiedBusinessType: 'Private Physiotherapy Clinic',
    streetAddress: '1120 South Lamar Boulevard, Suite 3',
    verificationStatus: 'Verified Match',
    domainSlug: 'meridianphysio-sample',
    sourcePath: '/insurance-and-rates',
    evidence:
      'Sample /insurance-and-rates page displays accepted insurers inside a static raster image without alt text or searchable HTML copy.',
    issueClassification: 'Suspected Problem',
    confirmedIssues: [],
    suspectedProblems: [
      'Accepted insurance chart is an unsearchable image, making mobile reading difficult.',
    ],
    observedIssue:
      'Suspected accessibility & usability issue: accepted insurer chart is an unsearchable raster image.',
    possibleImpact:
      'Visitors using screen readers or mobile zoom may have to call reception to verify coverage.',
    confidence: 'Medium',
    aiSolutionSummary:
      'Add a clinic-policy Q&A helper answering insurer coverage and preparation questions from verified clinic text.',
    automationSolutionSummary:
      'Send automated 48-hour appointment reminders with policy links and one-tap confirmation.',
    nonAiSolutionSummary:
      'Convert the insurer image into accessible HTML text with clear cancellation policy windows.',
    outreachSubject: 'Mobile readability note on Meridian Sports Physiotherapy',
    outreachBody:
      'Hi Meridian team,\n\nI noticed your accepted insurers chart on /insurance-and-rates is embedded as an unsearchable image.\n\nConverting it to clean HTML text makes coverage easy to check on mobile without calling reception.\n\nHappy to send a quick checklist if useful.',
    extractedSnapshot:
      'Meridian Sports Physiotherapy — Insurance & Rates.',
  },
];

export function generateDemoOpportunities(params: {
  niche: string;
  city: string;
  country: string;
  maxBusinesses: number;
  includeDentalHospitals?: boolean;
}): ResearchCard[] {
  const nicheLower = params.niche.toLowerCase();
  const dentalMode = isDentalNiche(params.niche);
  const citySlug = params.city.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'city';

  const matched = DEMO_SEEDS.filter((seed) => {
    const keywordMatch = seed.nicheKeywords.some((kw) => nicheLower.includes(kw));
    if (!keywordMatch) return false;
    if (seed.requiresHospitalSetting && !params.includeDentalHospitals) return false;
    return true;
  });

  const pool = matched.length > 0 ? matched : [];
  const results: ResearchCard[] = [];

  for (let i = 0; i < params.maxBusinesses; i += 1) {
    if (i < pool.length) {
      const seed = pool[i];
      const website = `https://${seed.domainSlug}-${citySlug}.example.com`;
      const sourceUrl = `${website}${seed.sourcePath}`;
      results.push({
        id: `demo_${i + 1}_${Date.now()}`,
        dedupeKey: buildDedupeKey(seed.businessName, website, params.city),
        businessName: `${seed.businessName} (${params.city} Sample)`,
        niche: params.niche,
        city: params.city,
        country: params.country,
        website,
        sourceUrl,
        evidence: seed.evidence,
        observedIssue: seed.observedIssue,
        possibleImpact: seed.possibleImpact,
        confidence: seed.confidence,
        dataOrigin: 'demo_sample',
        verificationStatus: seed.verificationStatus,
        verifiedBusinessType: seed.verifiedBusinessType,
        verifiedAddress: `${seed.streetAddress}, ${params.city}, ${params.country}`,
        verificationReason:
          seed.verificationStatus === 'Verified Match'
            ? `Verified patient-facing ${seed.verifiedBusinessType.toLowerCase()}, official website, and ${params.city} address match (Demo Sample).`
            : `Adjacent healthcare entity offering a dental department in ${params.city} (Demo Sample).`,
        verificationChecks: {
          patientFacingCare: true,
          geographyMatch: 'exact',
          websiteBelongsToBusiness: true,
          nicheMatch: seed.verificationStatus === 'Related Business' ? 'related' : 'exact',
          notes: 'Sample verification fixture',
        },
        discoverySource: 'Demo Sample Directory Provider',
        issueClassification: seed.issueClassification,
        confirmedIssues: seed.confirmedIssues,
        suspectedProblems: seed.suspectedProblems,
        aiSolutionSummary: seed.aiSolutionSummary,
        automationSolutionSummary: seed.automationSolutionSummary,
        nonAiSolutionSummary: seed.nonAiSolutionSummary,
        outreachSubject: seed.outreachSubject,
        outreachBody: seed.outreachBody,
        outreachChannel: 'email',
        extractedSnapshot: seed.extractedSnapshot,
      });
    } else {
      const idx = i + 1;
      const sampleType = dentalMode ? 'Private Dental Clinic' : `${params.niche} Business`;
      const sampleNames = dentalMode
        ? [
            `${params.city} Horizon Dental Care`,
            `Cedar Ridge Family Dentistry`,
            `Beacon Dental Studio`,
            `Crestview Dental Centre`,
          ]
        : [
            `${params.city} Meridian ${params.niche}`,
            `Northgate ${params.niche} Group`,
            `Harbor ${params.niche} Studio`,
            `Crestline ${params.niche} Partners`,
          ];
      const businessName = `${sampleNames[i % sampleNames.length]} (Sample #${idx})`;
      const slug = businessName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 36);
      const website = `https://${slug}.example.com`;
      const sourcePath = '/contact';
      const sourceUrl = `${website}${sourcePath}`;

      results.push({
        id: `demo_${idx}_${Date.now()}`,
        dedupeKey: buildDedupeKey(businessName, website, params.city),
        businessName,
        niche: params.niche,
        city: params.city,
        country: params.country,
        website,
        sourceUrl,
        evidence: `Sample ${sourcePath} page uses an 8-field contact form without specifying expected reply times or service categories.`,
        observedIssue: `Suspected intake friction: visitors fill an 8-field form without clarity on clinic reply windows.`,
        possibleImpact: 'May increase routine phone follow-ups asking when inquiries receive a response.',
        confidence: 'Medium',
        dataOrigin: 'demo_sample',
        verificationStatus: 'Verified Match',
        verifiedBusinessType: sampleType,
        verifiedAddress: `${100 + idx * 25} Market Street, ${params.city}, ${params.country}`,
        verificationReason: `Verified ${sampleType.toLowerCase()} in ${params.city}, ${params.country} (Demo Sample).`,
        verificationChecks: {
          patientFacingCare: true,
          geographyMatch: 'exact',
          websiteBelongsToBusiness: true,
          nicheMatch: 'exact',
          notes: 'Sample verification fixture',
        },
        discoverySource: 'Demo Sample Directory Provider',
        issueClassification: 'Suspected Problem',
        confirmedIssues: [],
        suspectedProblems: [
          'Generic multi-field contact form omits reply-time expectations.',
        ],
        aiSolutionSummary: `Add an interactive qualification assistant grounded in ${params.niche.toLowerCase()} service scope.`,
        automationSolutionSummary: 'Send instant SMS/email acknowledgment upon form submission.',
        nonAiSolutionSummary: 'Reduce form fields and display response-time hours clearly above the fold.',
        outreachSubject: `Quick observation on ${businessName.replace(/ \(Sample #\d+\)/, '')} (${sourcePath})`,
        outreachBody: `Hi team,\n\nI was reviewing your public ${sourcePath} page and noticed visitors submit an 8-field form without seeing expected reply hours.\n\nAdding a short reply-time note or streamlined form could reduce repetitive confirmation calls.\n\nHappy to share a 1-page note if helpful.`,
        outreachChannel: 'email',
        extractedSnapshot: `${businessName} — Public ${sourcePath} sample snapshot (${params.city}, ${params.country}).`,
      });
    }
  }

  return results;
}
