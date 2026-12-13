import { generateDemoOpportunities } from '../data/demoOpportunities';
import {
  evaluateGeographyMatch,
  precheckDiscoveryCandidate,
} from '../../src/shared/businessClassifier';
import { normalizeDomain } from '../../src/shared/dedupe';
import {
  EXCLUDED_AGGREGATOR_DOMAINS,
  selectOfficialBusinessCandidates,
  type SearchCandidateInput,
} from '../../src/shared/discoveryRanker';
import { clampText, validatePublicHttpUrl } from '../../src/shared/validation';
import { OsmStructuredDiscoveryProvider } from './structuredDiscovery';
import type { ResearchCard, ResearchQueryInput } from '../../src/shared/types';

export interface DiscoveredBusiness {
  businessName: string;
  website: string;
  sourceUrl: string;
  snippet?: string;
  structuredAddress?: string;
  osmCategory?: string;
  osmType?: string;
  osmTags?: Record<string, string>;
  discoverySource?: string;
  businessTypeGuess?: string;
  phone?: string;
  openingHours?: string;
}

export interface BusinessDiscoveryProvider {
  id: string;
  name: string;
  isConfigured(): boolean;
  discover(query: ResearchQueryInput): Promise<{
    businesses: DiscoveredBusiness[];
    demoCards?: ResearchCard[];
    duplicatesSkipped?: number;
    warnings: string[];
  }>;
}

export const LIVE_MAX_SCRAPES_PER_RUN = 5;

export class DemoDirectoryProvider implements BusinessDiscoveryProvider {
  readonly id = 'demo_directory';
  readonly name = 'Demo Sample Directory Provider';

  isConfigured(): boolean {
    return true;
  }

  async discover(query: ResearchQueryInput) {
    const demoCards = generateDemoOpportunities({
      niche: query.niche,
      city: query.city,
      country: query.country,
      maxBusinesses: query.maxBusinesses,
      includeDentalHospitals: query.includeDentalHospitals,
    });

    return {
      businesses: demoCards.map((c) => ({
        businessName: c.businessName,
        website: c.website,
        sourceUrl: c.sourceUrl,
        snippet: c.evidence,
        structuredAddress: c.verifiedAddress,
        discoverySource: this.name,
        businessTypeGuess: c.verifiedBusinessType,
      })),
      demoCards,
      warnings: [
        'Demo Mode active: Results below are clearly labelled sample fixtures demonstrating strict classification, result statuses, and outreach safeguards.',
      ],
    };
  }
}

export class ManualUrlDiscoveryProvider implements BusinessDiscoveryProvider {
  readonly id = 'manual_urls';
  readonly name = 'Direct Target URL Provider';

  isConfigured(): boolean {
    return true;
  }

  async discover(query: ResearchQueryInput) {
    const urls = query.targetUrls ?? [];
    const businesses: DiscoveredBusiness[] = [];
    const warnings: string[] = [];
    const seenDomains = new Set<string>();
    const existingSet = new Set(query.existingDedupeKeys ?? []);
    let duplicatesSkipped = 0;

    const cap = Math.min(query.maxBusinesses, LIVE_MAX_SCRAPES_PER_RUN);

    for (const raw of urls) {
      if (businesses.length >= cap) break;
      const checked = validatePublicHttpUrl(raw);
      if (!checked.valid || !checked.normalizedUrl) {
        warnings.push(`Skipped invalid URL "${raw}": ${checked.error}`);
        continue;
      }
      const parsed = new URL(checked.normalizedUrl);
      const domain = normalizeDomain(checked.normalizedUrl);
      const domKey = `dom_${domain}`.replace(/[^a-z0-9._-]/g, '_');

      if (seenDomains.has(domain) || existingSet.has(domKey)) {
        duplicatesSkipped += 1;
        continue;
      }
      seenDomains.add(domain);

      businesses.push({
        businessName: domain || checked.normalizedUrl,
        website: parsed.origin,
        sourceUrl: checked.normalizedUrl,
        discoverySource: this.name,
      });
    }

    if (duplicatesSkipped > 0) {
      warnings.push(
        `Deduplicated ${duplicatesSkipped} duplicate or already-saved business URL(s) before scraping.`,
      );
    }

    return {
      businesses,
      duplicatesSkipped,
      warnings,
    };
  }
}

interface FirecrawlSearchItem {
  url?: string;
  title?: string;
  description?: string;
}

async function runFirecrawlSearchRequest(
  apiKey: string,
  searchQuery: string,
  location: string,
  limit: number,
): Promise<{ items: FirecrawlSearchItem[]; warning?: string }> {
  const response = await fetch('https://api.firecrawl.dev/v2/search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      query: searchQuery,
      limit,
      sources: ['web'],
      location,
      excludeDomains: EXCLUDED_AGGREGATOR_DOMAINS.slice(0, 30),
      ignoreInvalidURLs: true,
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (response.status === 401 || response.status === 403) {
    throw new Error('Firecrawl Search rejected FIRECRAWL_API_KEY (unauthorized). Check your server secret.');
  }

  if (response.status === 402) {
    throw new Error('Firecrawl Search failed: Firecrawl API credits exhausted.');
  }

  if (response.status === 429) {
    throw new Error('Firecrawl Search rate limit reached. Wait a moment and retry.');
  }

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(
      `Firecrawl Search failed (HTTP ${response.status})${errorText ? `: ${clampText(errorText, 180)}` : ''}`,
    );
  }

  const payload = (await response.json()) as {
    success?: boolean;
    error?: string;
    warning?: string;
    data?: FirecrawlSearchItem[] | { web?: FirecrawlSearchItem[] };
  };

  if (payload.success === false) {
    throw new Error(payload.error || 'Firecrawl Search returned an unsuccessful response.');
  }

  const rawItems: FirecrawlSearchItem[] = Array.isArray(payload.data)
    ? payload.data
    : Array.isArray(payload.data?.web)
      ? payload.data.web
      : [];

  return { items: rawItems, warning: payload.warning };
}

export class FirecrawlSearchDiscoveryProvider implements BusinessDiscoveryProvider {
  readonly id = 'firecrawl_search';
  readonly name = 'Structured Directory (OSM) + Firecrawl Search';
  private readonly structuredProvider = new OsmStructuredDiscoveryProvider();

  isConfigured(): boolean {
    return Boolean(process.env.FIRECRAWL_API_KEY?.trim());
  }

  async discover(query: ResearchQueryInput) {
    const apiKey = process.env.FIRECRAWL_API_KEY?.trim();
    if (!apiKey) {
      throw new Error(
        'Firecrawl Search is not configured (FIRECRAWL_API_KEY is missing on the server). Add FIRECRAWL_API_KEY in Settings > Secrets.',
      );
    }

    const cap = Math.min(query.maxBusinesses, LIVE_MAX_SCRAPES_PER_RUN);
    const warnings: string[] = [];
    const candidatePool: SearchCandidateInput[] = [];
    const structuredMapByDomain = new Map<
      string,
      {
        businessName: string;
        structuredAddress: string;
        osmCategory: string;
        osmType: string;
        osmTags: Record<string, string>;
        phone?: string;
        openingHours?: string;
      }
    >();

    // Step 1: Structured local-business discovery (OSM Nominatim + Photon) with categories & addresses
    let structuredWithWebsite = 0;
    let structuredWithoutWebsite: typeof structuredRecords = [];
    let structuredRecords: Awaited<ReturnType<OsmStructuredDiscoveryProvider['discoverStructured']>>['records'] = [];

    try {
      const structured = await this.structuredProvider.discoverStructured(query);
      structuredRecords = structured.records;
      warnings.push(...structured.warnings);

      for (const rec of structuredRecords) {
        const pre = precheckDiscoveryCandidate({
          businessName: rec.businessName,
          url: rec.website || 'https://placeholder.invalid',
          description: rec.structuredAddress,
          osmCategory: rec.osmCategory,
          osmType: rec.osmType,
          osmTags: rec.osmTags,
          niche: query.niche,
          includeDentalHospitals: query.includeDentalHospitals,
        });

        const geo = evaluateGeographyMatch({
          city: query.city,
          country: query.country,
          structuredAddress: rec.structuredAddress,
        });

        if (!pre.allowed || geo === 'mismatch') {
          continue;
        }

        if (rec.website) {
          structuredWithWebsite += 1;
          const domain = normalizeDomain(rec.website);
          structuredMapByDomain.set(domain, {
            businessName: rec.businessName,
            structuredAddress: rec.structuredAddress,
            osmCategory: rec.osmCategory,
            osmType: rec.osmType,
            osmTags: rec.osmTags,
            phone: rec.phone,
            openingHours: rec.openingHours,
          });
          candidatePool.push({
            url: rec.website,
            title: rec.businessName,
            description: `${rec.osmCategory}:${rec.osmType} · ${rec.structuredAddress}`,
            osmCategory: rec.osmCategory,
            osmType: rec.osmType,
            osmTags: rec.osmTags,
            structuredAddress: rec.structuredAddress,
            discoverySource: 'Structured Directory (OSM) + Firecrawl',
          });
        } else {
          structuredWithoutWebsite.push(rec);
        }
      }
    } catch {
      warnings.push('Structured directory lookup timed out; falling back to Firecrawl Search with strict post-scrape verification.');
    }

    // Step 2: If structured directory POIs lack tagged websites and we need more candidates, resolve up to 3 via Firecrawl Search
    if (structuredWithWebsite < cap && structuredWithoutWebsite.length > 0) {
      const toResolve = structuredWithoutWebsite.slice(0, Math.min(3, cap + 1 - structuredWithWebsite));
      const lookups = await Promise.allSettled(
        toResolve.map((rec) =>
          runFirecrawlSearchRequest(
            apiKey,
            `"${rec.businessName}" "${query.city}" official website`,
            `${query.city}, ${query.country}`,
            3,
          ).then((res) => ({ rec, res })),
        ),
      );
      for (const settled of lookups) {
        if (settled.status !== 'fulfilled') continue;
        const { rec, res } = settled.value;
        const bestItem = res.items.find(
          (i) => typeof i.url === 'string' && validatePublicHttpUrl(i.url).valid,
        );
        if (bestItem?.url) {
          const domain = normalizeDomain(bestItem.url);
          structuredMapByDomain.set(domain, {
            businessName: rec.businessName,
            structuredAddress: rec.structuredAddress,
            osmCategory: rec.osmCategory,
            osmType: rec.osmType,
            osmTags: rec.osmTags,
            phone: rec.phone,
            openingHours: rec.openingHours,
          });
          candidatePool.push({
            url: bestItem.url,
            title: rec.businessName,
            description: bestItem.description || rec.structuredAddress,
            osmCategory: rec.osmCategory,
            osmType: rec.osmType,
            osmTags: rec.osmTags,
            structuredAddress: rec.structuredAddress,
            discoverySource: 'Structured Directory (OSM) + Firecrawl Search',
          });
        }
      }
    }

    // Step 3: Supplement via Firecrawl Search so broad/custom niches still fill up to cap
    const locationStr = `${query.city}, ${query.country}`;
    const hospitalExclusionTerms = query.includeDentalHospitals
      ? ''
      : ' -council -commission -association -college -university -laboratory -supplies';
    const searchQuery = `${query.niche} ${query.city} ${query.country} official website${hospitalExclusionTerms}`;

    const fcSearch = await runFirecrawlSearchRequest(apiKey, searchQuery, locationStr, 15);
    if (fcSearch.warning) {
      warnings.push(fcSearch.warning);
    }

    for (const item of fcSearch.items) {
      if (typeof item.url !== 'string' || !item.url.trim()) continue;
      const domain = normalizeDomain(item.url);
      const matchedStructured = structuredMapByDomain.get(domain);
      candidatePool.push({
        url: item.url,
        title: matchedStructured?.businessName || item.title,
        description: item.description,
        structuredAddress: matchedStructured?.structuredAddress,
        osmCategory: matchedStructured?.osmCategory,
        osmType: matchedStructured?.osmType,
        osmTags: matchedStructured?.osmTags,
        discoverySource: matchedStructured
          ? 'Structured Directory (OSM) + Firecrawl'
          : 'Firecrawl Search (Website Verified)',
      });
    }

    const ranked = selectOfficialBusinessCandidates(
      candidatePool,
      {
        niche: query.niche,
        city: query.city,
        country: query.country,
        includeDentalHospitals: query.includeDentalHospitals,
      },
      { maxSelect: cap, existingDedupeKeys: query.existingDedupeKeys },
    );

    if (structuredRecords.length > 0) {
      warnings.push(
        `Structured directory found ${structuredRecords.length} local business record(s); combining category & address identity with Firecrawl website extraction.`,
      );
    }
    if (ranked.filteredOutCount > 0) {
      warnings.push(
        `Filtered out ${ranked.filteredOutCount} excluded result(s) (directories, regulators, associations, dental labs, suppliers${query.includeDentalHospitals ? '' : ', or colleges/hospitals'}).`,
      );
    }
    if (ranked.duplicatesSkipped > 0) {
      warnings.push(
        `Skipped ${ranked.duplicatesSkipped} duplicate or already-saved business domain(s) before scraping.`,
      );
    }

    if (ranked.selected.length === 0) {
      throw new Error(
        `No eligible official business websites were found for "${query.niche}" in ${query.city}, ${query.country}. Try adjusting the niche or enabling dental hospitals if applicable.`,
      );
    }

    return {
      businesses: ranked.selected.map((b) => {
        const extra = structuredMapByDomain.get(b.domain);
        return {
          businessName: b.businessName,
          website: b.website,
          sourceUrl: b.sourceUrl,
          snippet: b.snippet,
          structuredAddress: b.structuredAddress ?? extra?.structuredAddress,
          osmCategory: b.osmCategory ?? extra?.osmCategory,
          osmType: b.osmType ?? extra?.osmType,
          osmTags: b.osmTags ?? extra?.osmTags,
          discoverySource: b.discoverySource || 'Firecrawl Search',
          businessTypeGuess: b.businessTypeGuess,
          phone: extra?.phone,
          openingHours: extra?.openingHours,
        };
      }),
      duplicatesSkipped: ranked.duplicatesSkipped,
      warnings,
    };
  }
}
