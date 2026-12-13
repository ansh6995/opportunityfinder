import { isDentalNiche } from '../../src/shared/businessClassifier';
import { clampText, validatePublicHttpUrl } from '../../src/shared/validation';
import type { ResearchQueryInput } from '../../src/shared/types';

export interface StructuredBusinessRecord {
  businessName: string;
  osmIdKey?: string;
  osmCategory: string;
  osmType: string;
  osmTags: Record<string, string>;
  structuredAddress: string;
  city: string;
  country: string;
  website?: string;
  phone?: string;
  openingHours?: string;
  discoverySource: string;
}

interface NominatimAddress {
  house_number?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state?: string;
  postcode?: string;
  country?: string;
  country_code?: string;
}

interface NominatimPlace {
  place_id?: number;
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  category?: string;
  type?: string;
  name?: string;
  display_name?: string;
  address?: NominatimAddress;
  extratags?: Record<string, string> | null;
}

interface PhotonFeature {
  properties?: {
    osm_type?: string;
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    housenumber?: string;
    street?: string;
    locality?: string;
    district?: string;
    city?: string;
    state?: string;
    postcode?: string;
    country?: string;
    countrycode?: string;
  };
}

const OSM_USER_AGENT = 'NicheSignal-Research/1.0 (https://github.com/nichesignal)';

function osmTypePrefix(osmType?: string): string | null {
  if (!osmType) return null;
  const t = osmType.toLowerCase();
  if (t === 'node' || t === 'n') return 'N';
  if (t === 'way' || t === 'w') return 'W';
  if (t === 'relation' || t === 'r') return 'R';
  return null;
}

export function formatStructuredAddress(addr?: NominatimAddress, fallbackDisplay?: string): string {
  if (!addr) {
    return clampText(fallbackDisplay || '', 240);
  }
  const street = [addr.house_number, addr.road].filter(Boolean).join(' ').trim();
  const locality = addr.city || addr.town || addr.village || addr.suburb || addr.county || '';
  const parts = [street, locality, addr.state, addr.postcode, addr.country]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  if (parts.length > 0) {
    return clampText(parts.join(', '), 240);
  }
  return clampText(fallbackDisplay || '', 240);
}

function formatPhotonAddress(p: NonNullable<PhotonFeature['properties']>): string {
  const street = [p.housenumber, p.street].filter(Boolean).join(' ').trim();
  const parts = [street, p.city || p.locality || p.district, p.state, p.postcode, p.country]
    .map((x) => (x || '').trim())
    .filter(Boolean);
  return clampText(parts.join(', '), 240);
}

function getNicheSearchPlan(niche: string, includeDentalHospitals: boolean): {
  nominatimQueries: string[];
  photonQueries: Array<{ q: string; osmTag?: string }>;
} {
  if (isDentalNiche(niche)) {
    const nominatimQueries = ['dentist', 'dental clinic'];
    const photonQueries: Array<{ q: string; osmTag?: string }> = [
      { q: 'dental', osmTag: 'amenity:dentist' },
      { q: 'dentist', osmTag: 'healthcare:dentist' },
    ];
    if (includeDentalHospitals) {
      nominatimQueries.push('dental hospital');
      photonQueries.push({ q: 'dental hospital', osmTag: 'amenity:hospital' });
    }
    return { nominatimQueries, photonQueries };
  }

  const lower = niche.toLowerCase();
  if (/law|legal|attorney|solicitor/.test(lower)) {
    return {
      nominatimQueries: ['law firm', 'attorney'],
      photonQueries: [{ q: 'law', osmTag: 'office:lawyer' }],
    };
  }
  if (/coffee|roast|cafe/.test(lower)) {
    return {
      nominatimQueries: ['coffee shop', 'coffee roaster'],
      photonQueries: [{ q: 'coffee', osmTag: 'amenity:cafe' }],
    };
  }
  if (/physio|therapy|chiro/.test(lower)) {
    return {
      nominatimQueries: ['physiotherapy', 'physical therapy'],
      photonQueries: [{ q: 'physiotherapy', osmTag: 'healthcare:physiotherapist' }],
    };
  }
  return {
    nominatimQueries: [niche],
    photonQueries: [{ q: niche }],
  };
}

export class OsmStructuredDiscoveryProvider {
  readonly id = 'osm_structured';
  readonly name = 'Structured Local Directory (OpenStreetMap Nominatim + Photon)';

  isConfigured(): boolean {
    return true;
  }

  async geocodeCity(city: string, country: string): Promise<{
    lat: number;
    lon: number;
    countryCode?: string;
  } | null> {
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(`${city}, ${country}`)}&format=jsonv2&limit=1&addressdetails=1`;
      const res = await fetch(url, {
        headers: { 'User-Agent': OSM_USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(7_000),
      });
      if (!res.ok) return null;
      const rows = (await res.json()) as NominatimPlace[];
      const first = rows[0];
      if (!first?.lat || !first?.lon) return null;
      return {
        lat: Number(first.lat),
        lon: Number(first.lon),
        countryCode: first.address?.country_code?.toLowerCase(),
      };
    } catch {
      return null;
    }
  }

  async discoverStructured(query: ResearchQueryInput): Promise<{
    records: StructuredBusinessRecord[];
    warnings: string[];
  }> {
    const warnings: string[] = [];
    const plan = getNicheSearchPlan(query.niche, Boolean(query.includeDentalHospitals));
    const geo = await this.geocodeCity(query.city, query.country);

    const byOsmKey = new Map<string, StructuredBusinessRecord>();
    const lookupIds: string[] = [];

    // 1. Photon biased local search (fast, tag-filtered)
    if (geo && Number.isFinite(geo.lat) && Number.isFinite(geo.lon)) {
      const photonCalls = plan.photonQueries.slice(0, 3).map(async (pq) => {
        try {
          const tagParam = pq.osmTag ? `&osm_tag=${encodeURIComponent(pq.osmTag)}` : '';
          const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(pq.q)}&lat=${geo.lat}&lon=${geo.lon}&limit=12${tagParam}`;
          const res = await fetch(url, {
            headers: { 'User-Agent': OSM_USER_AGENT, Accept: 'application/json' },
            signal: AbortSignal.timeout(7_000),
          });
          if (!res.ok) return;
          const payload = (await res.json()) as { features?: PhotonFeature[] };
          for (const feat of payload.features ?? []) {
            const p = feat.properties;
            if (!p?.name?.trim()) continue;
            if (geo.countryCode && p.countrycode && p.countrycode.toLowerCase() !== geo.countryCode) {
              continue;
            }
            const prefix = osmTypePrefix(p.osm_type);
            const key = prefix && p.osm_id ? `${prefix}${p.osm_id}` : `ph_${p.name.toLowerCase()}_${p.postcode || ''}`;
            if (prefix && p.osm_id && !byOsmKey.has(key)) {
              lookupIds.push(key);
            }
            if (!byOsmKey.has(key)) {
              byOsmKey.set(key, {
                businessName: clampText(p.name, 140),
                osmIdKey: prefix && p.osm_id ? key : undefined,
                osmCategory: p.osm_key || 'amenity',
                osmType: p.osm_value || 'business',
                osmTags: p.osm_key && p.osm_value ? { [p.osm_key]: p.osm_value } : {},
                structuredAddress: formatPhotonAddress(p),
                city: p.city || p.locality || p.district || query.city,
                country: p.country || query.country,
                discoverySource: this.name,
              });
            }
          }
        } catch {
          // Non-fatal; fallback to Nominatim / Firecrawl
        }
      });
      await Promise.all(photonCalls);
    }

    // 2. Batch Nominatim lookup to enrich structured POIs with website, phone, hours, healthcare extratags
    if (lookupIds.length > 0) {
      try {
        const batchIds = Array.from(new Set(lookupIds)).slice(0, 30).join(',');
        const lookupUrl = `https://nominatim.openstreetmap.org/lookup?osm_ids=${encodeURIComponent(batchIds)}&format=jsonv2&addressdetails=1&extratags=1`;
        const res = await fetch(lookupUrl, {
          headers: { 'User-Agent': OSM_USER_AGENT, Accept: 'application/json' },
          signal: AbortSignal.timeout(8_000),
        });
        if (res.ok) {
          const enrichedRows = (await res.json()) as NominatimPlace[];
          for (const row of enrichedRows) {
            const prefix = osmTypePrefix(row.osm_type);
            if (!prefix || !row.osm_id) continue;
            const key = `${prefix}${row.osm_id}`;
            const existing = byOsmKey.get(key);
            const extratags = row.extratags ?? {};
            const rawWebsite =
              extratags.website ||
              extratags['contact:website'] ||
              extratags.url ||
              '';
            const checkedSite = rawWebsite ? validatePublicHttpUrl(rawWebsite) : { valid: false };
            const formattedAddr = formatStructuredAddress(row.address, row.display_name);

            byOsmKey.set(key, {
              businessName: clampText(row.name || existing?.businessName || '', 140),
              osmIdKey: key,
              osmCategory: row.category || existing?.osmCategory || 'amenity',
              osmType: row.type || existing?.osmType || 'business',
              osmTags: { ...(existing?.osmTags ?? {}), ...extratags },
              structuredAddress: formattedAddr || existing?.structuredAddress || '',
              city:
                row.address?.city ||
                row.address?.town ||
                row.address?.village ||
                existing?.city ||
                query.city,
              country: row.address?.country || existing?.country || query.country,
              website: checkedSite.valid ? checkedSite.normalizedUrl : existing?.website,
              phone: extratags.phone || extratags['contact:phone'] || existing?.phone,
              openingHours: extratags.opening_hours || existing?.openingHours,
              discoverySource: this.name,
            });
          }
        }
      } catch {
        // Non-fatal
      }
    }

    // 3. Direct Nominatim POI query as supplemental structured source (adds entries with extratags.website directly)
    try {
      const qTerm = plan.nominatimQueries[0];
      const searchUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(`${qTerm} ${query.city} ${query.country}`)}&format=jsonv2&limit=12&addressdetails=1&extratags=1`;
      const res = await fetch(searchUrl, {
        headers: { 'User-Agent': OSM_USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(7_000),
      });
      if (res.ok) {
        const rows = (await res.json()) as NominatimPlace[];
        for (const row of rows) {
          if (!row.name?.trim()) continue;
          const prefix = osmTypePrefix(row.osm_type);
          const key = prefix && row.osm_id ? `${prefix}${row.osm_id}` : `nom_${row.name.toLowerCase()}`;
          const extratags = row.extratags ?? {};
          const rawWebsite = extratags.website || extratags['contact:website'] || '';
          const checkedSite = rawWebsite ? validatePublicHttpUrl(rawWebsite) : { valid: false };
          const prev = byOsmKey.get(key);
          byOsmKey.set(key, {
            businessName: clampText(row.name, 140),
            osmIdKey: prefix && row.osm_id ? key : prev?.osmIdKey,
            osmCategory: row.category || prev?.osmCategory || 'amenity',
            osmType: row.type || prev?.osmType || 'business',
            osmTags: { ...(prev?.osmTags ?? {}), ...extratags },
            structuredAddress:
              formatStructuredAddress(row.address, row.display_name) || prev?.structuredAddress || '',
            city: row.address?.city || row.address?.town || prev?.city || query.city,
            country: row.address?.country || prev?.country || query.country,
            website: checkedSite.valid ? checkedSite.normalizedUrl : prev?.website,
            phone: extratags.phone || extratags['contact:phone'] || prev?.phone,
            openingHours: extratags.opening_hours || prev?.openingHours,
            discoverySource: this.name,
          });
        }
      }
    } catch {
      // Non-fatal
    }

    const records = Array.from(byOsmKey.values()).filter((r) => Boolean(r.businessName.trim()));
    if (records.length === 0) {
      warnings.push(
        `Structured OpenStreetMap directory returned 0 matching POIs in ${query.city}, ${query.country}; supplementing discovery with Firecrawl Search.`,
      );
    }

    return { records, warnings };
  }
}
