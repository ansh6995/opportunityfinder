import { normalizeDomain } from './dedupe';
import { isAggregatorDomain } from './discoveryRanker';
import type {
  ResearchCard,
  VerificationChecks,
  VerificationStatus,
} from './types';

export function isDentalNiche(niche: string): boolean {
  return /\b(dental|dentist|dentistry|orthodont|endodont|periodont|prosthodont|implant)\b/i.test(
    niche,
  );
}

const COUNTRY_ALIASES: Record<string, string[]> = {
  'united states': ['united states', 'usa', 'u.s.a.', 'u.s.', 'us', 'america'],
  'united kingdom': ['united kingdom', 'uk', 'u.k.', 'great britain', 'england', 'scotland', 'wales'],
  'united arab emirates': ['united arab emirates', 'uae', 'u.a.e.'],
  india: ['india', 'in', 'bharat'],
  canada: ['canada', 'ca'],
  australia: ['australia', 'au'],
  germany: ['germany', 'deutschland', 'de'],
  france: ['france', 'fr'],
  singapore: ['singapore', 'sg'],
};

const CITY_ALIASES: Record<string, string[]> = {
  bengaluru: ['bengaluru', 'bangalore'],
  mumbai: ['mumbai', 'bombay'],
  chennai: ['chennai', 'madras'],
  kolkata: ['kolkata', 'calcutta'],
  'new york': ['new york', 'nyc', 'manhattan', 'brooklyn', 'queens'],
  'los angeles': ['los angeles', 'la'],
  'san francisco': ['san francisco', 'sf'],
};

const REGULATOR_OR_COUNCIL_PATTERN =
  /\b(dental\s+(council|commission|board|regulator|regulatory|authority|licensing)|board\s+of\s+dentistry|state\s+dental\s+board|ministry\s+of\s+health|department\s+of\s+health|dental\s+(association|society|academy|federation|guild)|academy\s+of\s+general\s+dentistry|american\s+dental\s+association|indian\s+dental\s+association|british\s+dental\s+association|general\s+dental\s+council)\b/i;

const EQUIPMENT_OR_SUPPLIER_PATTERN =
  /\b(dental\s+(equipment|supply|supplies|depot|instruments|products|distributor|wholesale|machinery|manufacturer|consumables|chair|imaging\s+systems)|b2b\s+dental|dental\s+dealers?)\b/i;

const DENTAL_LAB_PATTERN =
  /\b(dental\s+(lab|laboratory|laboratories|ceramics|milling\s+cent(er|re))|prosthetic\s+lab|crown\s+(and|&)\s+bridge\s+lab|orthodontic\s+lab)\b/i;

const DENTAL_COLLEGE_PATTERN =
  /\b(dental\s+(college|school|university|faculty|institute\s+of\s+dental)|college\s+of\s+dental\s+(sciences?|surgery)|school\s+of\s+dentistry|faculty\s+of\s+dentistry|bds\s+admission|mds\s+program)\b/i;

const DENTAL_HOSPITAL_PATTERN =
  /\b(dental\s+(hospital|college\s*(&|and)\s*hospital|college\s+hospital|infirmary)|university\s+dental\s+hospital|teaching\s+dental\s+hospital)\b/i;

const PRIVATE_DENTAL_CLINIC_PATTERN =
  /\b(dental\s+(clinic|care|cent(er|re)|studio|practice|office|associates|group|specialists?|arts)|dentist|dentistry|orthodonti(cs|st)|endodonti(cs|st)|periodonti(cs|st)|pediatric\s+dentist|cosmetic\s+dentist|implant\s+(clinic|cent(er|re))|dds|dmd|bds)\b/i;

const RELATED_HEALTHCARE_PATTERN =
  /\b(medical\s+(clinic|cent(er|re))|polyclinic|multi[- ]specialty\s+(clinic|hospital)|health\s+cent(er|re)|healthcare\s+clinic|oral\s+(&|and)\s+maxillofacial)\b/i;

export interface ClassificationInput {
  businessName: string;
  website: string;
  sourceUrl: string;
  snippet?: string;
  osmCategory?: string;
  osmType?: string;
  osmTags?: Record<string, string>;
  pageText?: string;
  niche: string;
  city: string;
  country: string;
  includeDentalHospitals?: boolean;
  verifiedAddress?: string;
  structuredAddress?: string;
}

export interface ClassificationOutcome {
  verifiedBusinessType: string;
  verificationStatus: VerificationStatus;
  verificationChecks: VerificationChecks;
  isExcludedByDefault: boolean;
  exclusionReason?: string;
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function evaluateGeographyMatch(params: {
  city: string;
  country: string;
  structuredAddress?: string;
  verifiedAddress?: string;
  pageText?: string;
}): 'exact' | 'nearby_metro' | 'mismatch' | 'unverified' {
  const cityNorm = normalizeToken(params.city);
  const countryNorm = normalizeToken(params.country);
  const cityVariants = CITY_ALIASES[cityNorm] ?? [cityNorm];
  const countryVariants = COUNTRY_ALIASES[countryNorm] ?? [countryNorm];

  const primaryAddrText = normalizeToken(
    `${params.structuredAddress || ''} ${params.verifiedAddress || ''}`,
  );
  const fullHaystack = normalizeToken(
    `${primaryAddrText} ${(params.pageText || '').slice(0, 6000)}`,
  );

  if (!fullHaystack) {
    return 'unverified';
  }

  const hasCity = cityVariants.some((c) => c.length >= 2 && fullHaystack.includes(c));
  const hasCountry = countryVariants.some((c) => c.length >= 2 && fullHaystack.includes(c));

  // If a US state abbreviation / postcode or country-specific cue exists alongside exact city
  if (hasCity) {
    // Check if an explicitly conflicting country is listed in primary address
    const conflictingCountry = Object.entries(COUNTRY_ALIASES)
      .filter(([canon]) => canon !== countryNorm && !countryVariants.includes(canon))
      .some(([, aliases]) => aliases.some((a) => a.length > 3 && primaryAddrText.includes(a)));

    if (conflictingCountry && !hasCountry) {
      return 'mismatch';
    }
    return 'exact';
  }

  // City not found in address or page text
  if (primaryAddrText.length > 8) {
    // We have a structured/extracted address, check if it belongs to same country (e.g. neighboring metro suburb)
    if (hasCountry) {
      return 'nearby_metro';
    }
    const conflictingCountry = Object.entries(COUNTRY_ALIASES)
      .filter(([canon]) => canon !== countryNorm)
      .some(([, aliases]) => aliases.some((a) => a.length > 3 && primaryAddrText.includes(a)));
    if (conflictingCountry) {
      return 'mismatch';
    }
    return 'nearby_metro';
  }

  if (hasCountry) {
    return 'unverified';
  }

  return 'unverified';
}

export function precheckDiscoveryCandidate(input: {
  businessName: string;
  url: string;
  description?: string;
  osmCategory?: string;
  osmType?: string;
  osmTags?: Record<string, string>;
  niche: string;
  includeDentalHospitals?: boolean;
}): { allowed: boolean; businessTypeGuess: string; reason?: string } {
  const domain = normalizeDomain(input.url);
  if (isAggregatorDomain(domain)) {
    return { allowed: false, businessTypeGuess: 'Directory / Aggregator', reason: 'Directory or aggregator domain excluded.' };
  }

  if (!isDentalNiche(input.niche)) {
    return { allowed: true, businessTypeGuess: input.niche };
  }

  const combinedHeader = `${input.businessName} ${domain} ${input.description || ''}`;

  if (REGULATOR_OR_COUNCIL_PATTERN.test(combinedHeader)) {
    return {
      allowed: false,
      businessTypeGuess: 'Dental Regulator / Association',
      reason: 'Dental regulators, commissions, councils, and associations are excluded.',
    };
  }

  if (EQUIPMENT_OR_SUPPLIER_PATTERN.test(combinedHeader)) {
    return {
      allowed: false,
      businessTypeGuess: 'Dental Equipment Supplier',
      reason: 'Dental equipment suppliers and manufacturers are excluded.',
    };
  }

  if (DENTAL_LAB_PATTERN.test(combinedHeader)) {
    return {
      allowed: false,
      businessTypeGuess: 'Dental Laboratory',
      reason: 'Commercial dental laboratories are excluded by default.',
    };
  }

  const isHospitalOrCollegeHospital =
    DENTAL_HOSPITAL_PATTERN.test(combinedHeader) ||
    input.osmType === 'hospital' ||
    input.osmTags?.amenity === 'hospital';

  const isCollegeOrUni =
    DENTAL_COLLEGE_PATTERN.test(combinedHeader) ||
    domain.endsWith('.edu') ||
    /\.ac\.[a-z]{2,}$/.test(domain) ||
    input.osmType === 'university' ||
    input.osmType === 'college';

  if (isHospitalOrCollegeHospital) {
    if (!input.includeDentalHospitals) {
      return {
        allowed: false,
        businessTypeGuess: isCollegeOrUni ? 'Dental College Hospital' : 'Dental Hospital',
        reason: 'Dental hospitals and college hospitals are excluded unless enabled in settings.',
      };
    }
    return {
      allowed: true,
      businessTypeGuess: isCollegeOrUni ? 'Dental College Hospital' : 'Dental Hospital',
    };
  }

  if (isCollegeOrUni) {
    return {
      allowed: false,
      businessTypeGuess: 'Dental College / University',
      reason: 'Academic dental colleges and universities without patient hospital inclusion are excluded.',
    };
  }

  return {
    allowed: true,
    businessTypeGuess: 'Private Dental Clinic',
  };
}

export function classifyAndVerifyBusiness(
  input: ClassificationInput,
  modelAssessment?: {
    verifiedBusinessType?: string;
    providesPatientCare?: boolean;
    geographyMatch?: 'exact' | 'nearby_metro' | 'mismatch' | 'unverified';
    websiteBelongsToBusiness?: boolean;
    nicheMatch?: 'exact' | 'related' | 'excluded' | 'mismatch';
    verificationReason?: string;
  },
): ClassificationOutcome {
  const domain = normalizeDomain(input.website || input.sourceUrl);
  const headerText = `${input.businessName} ${domain} ${input.snippet || ''}`;
  const fullText = `${headerText} ${(input.pageText || '').slice(0, 7000)}`;
  const dentalMode = isDentalNiche(input.niche);

  // 1. Check website ownership & non-aggregator rule
  let websiteBelongsToBusiness =
    !isAggregatorDomain(domain) &&
    (modelAssessment?.websiteBelongsToBusiness !== false);

  if (!domain || !domain.includes('.')) {
    websiteBelongsToBusiness = false;
  }

  // 2. Geography match
  const computedGeo = evaluateGeographyMatch({
    city: input.city,
    country: input.country,
    structuredAddress: input.structuredAddress,
    verifiedAddress: input.verifiedAddress,
    pageText: fullText,
  });

  // Never upgrade 'mismatch' from structured data into 'exact', otherwise combine thoughtfully
  const geographyMatch: VerificationChecks['geographyMatch'] =
    computedGeo === 'mismatch'
      ? 'mismatch'
      : computedGeo === 'exact'
        ? 'exact'
        : modelAssessment?.geographyMatch && computedGeo === 'unverified'
          ? modelAssessment.geographyMatch
          : computedGeo;

  // 3. Strict Dental Classification
  if (dentalMode) {
    if (isAggregatorDomain(domain)) {
      return {
        verifiedBusinessType: 'Directory / Aggregator',
        verificationStatus: 'Rejected/Unverified',
        isExcludedByDefault: true,
        exclusionReason: 'Excluded directory or aggregator listing rather than an official clinic website.',
        verificationChecks: {
          patientFacingCare: false,
          geographyMatch,
          websiteBelongsToBusiness: false,
          nicheMatch: 'excluded',
          notes: 'Third-party directory or aggregator domain.',
        },
      };
    }

    if (REGULATOR_OR_COUNCIL_PATTERN.test(headerText) || (modelAssessment?.verifiedBusinessType && /regulator|council|commission|association|board/i.test(modelAssessment.verifiedBusinessType))) {
      return {
        verifiedBusinessType: 'Dental Regulator / Council / Association',
        verificationStatus: 'Rejected/Unverified',
        isExcludedByDefault: true,
        exclusionReason: 'Dental regulators, commissions, councils, and associations are excluded.',
        verificationChecks: {
          patientFacingCare: false,
          geographyMatch,
          websiteBelongsToBusiness,
          nicheMatch: 'excluded',
          notes: 'Identified as regulatory body, commission, council, or association.',
        },
      };
    }

    if (EQUIPMENT_OR_SUPPLIER_PATTERN.test(headerText) || (modelAssessment?.verifiedBusinessType && /supplier|equipment|manufacturer|wholesaler/i.test(modelAssessment.verifiedBusinessType))) {
      return {
        verifiedBusinessType: 'Dental Equipment Supplier',
        verificationStatus: 'Rejected/Unverified',
        isExcludedByDefault: true,
        exclusionReason: 'Dental equipment suppliers and manufacturers are excluded.',
        verificationChecks: {
          patientFacingCare: false,
          geographyMatch,
          websiteBelongsToBusiness,
          nicheMatch: 'excluded',
          notes: 'Commercial dental equipment supplier or B2B vendor.',
        },
      };
    }

    if (DENTAL_LAB_PATTERN.test(headerText) || (modelAssessment?.verifiedBusinessType && /dental lab|laboratory/i.test(modelAssessment.verifiedBusinessType))) {
      return {
        verifiedBusinessType: 'Dental Laboratory',
        verificationStatus: 'Rejected/Unverified',
        isExcludedByDefault: true,
        exclusionReason: 'Dental laboratories are excluded by default.',
        verificationChecks: {
          patientFacingCare: false,
          geographyMatch,
          websiteBelongsToBusiness,
          nicheMatch: 'excluded',
          notes: 'Dental laboratory rather than patient-facing clinic.',
        },
      };
    }

    const isHospitalEntity =
      DENTAL_HOSPITAL_PATTERN.test(headerText) ||
      input.osmType === 'hospital' ||
      input.osmTags?.amenity === 'hospital' ||
      (modelAssessment?.verifiedBusinessType ? /hospital/i.test(modelAssessment.verifiedBusinessType) : false);

    const isCollegeEntity =
      DENTAL_COLLEGE_PATTERN.test(headerText) ||
      domain.endsWith('.edu') ||
      /\.ac\.[a-z]{2,}$/.test(domain) ||
      input.osmType === 'university' ||
      input.osmType === 'college' ||
      (modelAssessment?.verifiedBusinessType ? /college|university/i.test(modelAssessment.verifiedBusinessType) : false);

    if (isHospitalEntity) {
      const label = isCollegeEntity ? 'Dental College Hospital' : 'Dental Hospital';
      if (!input.includeDentalHospitals) {
        return {
          verifiedBusinessType: label,
          verificationStatus: 'Rejected/Unverified',
          isExcludedByDefault: true,
          exclusionReason: 'Dental hospitals and college hospitals are excluded unless enabled in settings.',
          verificationChecks: {
            patientFacingCare: modelAssessment?.providesPatientCare ?? true,
            geographyMatch,
            websiteBelongsToBusiness,
            nicheMatch: 'excluded',
            notes: 'Excluded by default dental hospital setting.',
          },
        };
      }
      const patientCare = modelAssessment?.providesPatientCare !== false;
      const status = resolveStatusFromChecks({
        patientFacingCare: patientCare,
        geographyMatch,
        websiteBelongsToBusiness,
        nicheMatch: patientCare ? 'exact' : 'excluded',
      });
      return {
        verifiedBusinessType: label,
        verificationStatus: status,
        isExcludedByDefault: false,
        verificationChecks: {
          patientFacingCare: patientCare,
          geographyMatch,
          websiteBelongsToBusiness,
          nicheMatch: patientCare ? 'exact' : 'excluded',
          notes: modelAssessment?.verificationReason || 'Dental hospital included by optional setting.',
        },
      };
    }

    if (isCollegeEntity) {
      return {
        verifiedBusinessType: 'Dental College / University',
        verificationStatus: 'Rejected/Unverified',
        isExcludedByDefault: true,
        exclusionReason: 'Academic dental colleges and universities are excluded.',
        verificationChecks: {
          patientFacingCare: false,
          geographyMatch,
          websiteBelongsToBusiness,
          nicheMatch: 'excluded',
          notes: 'Academic dental college or university.',
        },
      };
    }

    // Check patient-facing dental care signals
    const hasDentalCareCue =
      PRIVATE_DENTAL_CLINIC_PATTERN.test(fullText) ||
      input.osmType === 'dentist' ||
      input.osmTags?.healthcare === 'dentist';

    const hasGeneralMedicalCue = RELATED_HEALTHCARE_PATTERN.test(headerText) && !PRIVATE_DENTAL_CLINIC_PATTERN.test(headerText);

    const patientFacingCare =
      modelAssessment?.providesPatientCare !== undefined
        ? modelAssessment.providesPatientCare && (hasDentalCareCue || hasGeneralMedicalCue)
        : hasDentalCareCue || hasGeneralMedicalCue;

    const nicheMatch: VerificationChecks['nicheMatch'] = !patientFacingCare
      ? 'mismatch'
      : modelAssessment?.nicheMatch === 'excluded'
        ? 'excluded'
        : hasGeneralMedicalCue || modelAssessment?.nicheMatch === 'related'
          ? 'related'
          : hasDentalCareCue
            ? 'exact'
            : 'mismatch';

    const verifiedBusinessType =
      modelAssessment?.verifiedBusinessType?.trim() ||
      (nicheMatch === 'related'
        ? 'Multi-Specialty / Related Healthcare Centre'
        : /\bcare\s+cent(er|re)\b/i.test(headerText)
          ? 'Dental Care Centre'
          : /\bdr\.?\b|independent/i.test(headerText)
            ? 'Independent Dentist'
            : 'Private Dental Clinic');

    const status = resolveStatusFromChecks({
      patientFacingCare,
      geographyMatch,
      websiteBelongsToBusiness,
      nicheMatch,
    });

    return {
      verifiedBusinessType,
      verificationStatus: status,
      isExcludedByDefault: false,
      verificationChecks: {
        patientFacingCare,
        geographyMatch,
        websiteBelongsToBusiness,
        nicheMatch,
        notes:
          modelAssessment?.verificationReason ||
          buildChecksSummary({ patientFacingCare, geographyMatch, websiteBelongsToBusiness, nicheMatch }),
      },
    };
  }

  // Non-dental niche general strict verification
  const patientFacingCare = modelAssessment?.providesPatientCare !== false;
  const nicheMatch: VerificationChecks['nicheMatch'] =
    modelAssessment?.nicheMatch ?? (patientFacingCare ? 'exact' : 'mismatch');
  const verifiedBusinessType =
    modelAssessment?.verifiedBusinessType?.trim() || `${input.niche} Provider`;

  const status = resolveStatusFromChecks({
    patientFacingCare,
    geographyMatch,
    websiteBelongsToBusiness,
    nicheMatch,
  });

  return {
    verifiedBusinessType,
    verificationStatus: status,
    isExcludedByDefault: false,
    verificationChecks: {
      patientFacingCare,
      geographyMatch,
      websiteBelongsToBusiness,
      nicheMatch,
      notes:
        modelAssessment?.verificationReason ||
        buildChecksSummary({ patientFacingCare, geographyMatch, websiteBelongsToBusiness, nicheMatch }),
    },
  };
}

export function resolveStatusFromChecks(checks: {
  patientFacingCare: boolean;
  geographyMatch: VerificationChecks['geographyMatch'];
  websiteBelongsToBusiness: boolean;
  nicheMatch: VerificationChecks['nicheMatch'];
}): VerificationStatus {
  if (
    !checks.patientFacingCare ||
    !checks.websiteBelongsToBusiness ||
    checks.nicheMatch === 'excluded' ||
    checks.nicheMatch === 'mismatch' ||
    checks.geographyMatch === 'mismatch' ||
    checks.geographyMatch === 'unverified'
  ) {
    return 'Rejected/Unverified';
  }

  if (checks.nicheMatch === 'exact' && checks.geographyMatch === 'exact') {
    return 'Verified Match';
  }

  return 'Related Business';
}

function buildChecksSummary(checks: Omit<VerificationChecks, 'notes'>): string {
  const parts = [
    checks.patientFacingCare ? 'Patient-facing service verified' : 'Not patient-facing care',
    `Geography: ${checks.geographyMatch}`,
    checks.websiteBelongsToBusiness ? 'Official website verified' : 'Website ownership unverified',
    `Niche fit: ${checks.nicheMatch}`,
  ];
  return parts.join(' · ');
}

export function enforceOutreachSafeguard(card: ResearchCard): ResearchCard {
  if (card.verificationStatus === 'Rejected/Unverified') {
    return {
      ...card,
      outreachSubject: '',
      outreachBody: '',
      outreachDisabledReason:
        card.outreachDisabledReason ||
        'Outreach generation is disabled for Rejected/Unverified businesses.',
    };
  }
  return card;
}
