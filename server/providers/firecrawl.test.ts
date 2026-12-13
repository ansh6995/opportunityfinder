import test from 'node:test';
import assert from 'node:assert/strict';
import { FirecrawlSearchDiscoveryProvider } from './discovery';
import { FirecrawlExtractionProvider } from './firecrawl';

test('FirecrawlSearchDiscoveryProvider combines structured local directory + Firecrawl Search, filters exclusions, deduplicates, and caps at 5', async () => {
  const prevKey = process.env.FIRECRAWL_API_KEY;
  const prevFetch = globalThis.fetch;
  process.env.FIRECRAWL_API_KEY = 'fc-test-key';

  let sawFirecrawlSearch = false;

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('nominatim.openstreetmap.org/search')) {
      return new Response(
        JSON.stringify([
          {
            osm_type: 'relation',
            osm_id: 113314,
            lat: '30.2649',
            lon: '-97.7474',
            name: 'Austin',
            address: { city: 'Austin', country: 'United States', country_code: 'us' },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('photon.komoot.io/api')) {
      return new Response(
        JSON.stringify({
          features: [
            {
              properties: {
                osm_type: 'N',
                osm_id: 1001,
                osm_key: 'amenity',
                osm_value: 'dentist',
                name: 'North Austin Dentistry',
                housenumber: '6500',
                street: 'North Mopac Expressway',
                city: 'Austin',
                state: 'Texas',
                postcode: '78731',
                country: 'United States',
                countrycode: 'US',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('nominatim.openstreetmap.org/lookup')) {
      return new Response(
        JSON.stringify([
          {
            osm_type: 'node',
            osm_id: 1001,
            category: 'amenity',
            type: 'dentist',
            name: 'North Austin Dentistry',
            address: {
              house_number: '6500',
              road: 'North Mopac Expressway',
              city: 'Austin',
              state: 'Texas',
              postcode: '78731',
              country: 'United States',
            },
            extratags: {
              website: 'https://www.northaustindentist.com/',
              healthcare: 'dentist',
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url === 'https://api.firecrawl.dev/v2/search') {
      sawFirecrawlSearch = true;
      const headers = (init?.headers ?? {}) as Record<string, string>;
      assert.equal(headers.Authorization, 'Bearer fc-test-key');

      return new Response(
        JSON.stringify({
          success: true,
          data: [
            { url: 'https://www.yelp.com/biz/austin-dental', title: 'Top 10 Dentists - Yelp' },
            { url: 'https://oakridgedental.com/', title: 'Oakridge Dental | Home', description: 'Family dentist in Austin' },
            { url: 'https://oakridgedental.com/about', title: 'About Oakridge Dental' },
            { url: 'https://cedardental.com/', title: 'Cedar Dental Clinic' },
            { url: 'https://zilkerdental.com/', title: 'Zilker Dental Studio' },
            { url: 'https://bartonfamilydental.com/', title: 'Barton Family Dental' },
            { url: 'https://travisdental.com/', title: 'Travis Dental Care' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response('[]', { status: 200 });
  }) as typeof fetch;

  try {
    const provider = new FirecrawlSearchDiscoveryProvider();
    const res = await provider.discover({
      niche: 'Dental Clinics',
      city: 'Austin',
      country: 'United States',
      maxBusinesses: 10,
      mode: 'live',
      existingDedupeKeys: [],
    });

    assert.equal(sawFirecrawlSearch, true);
    assert.equal(res.businesses.length, 5);
    assert.equal(res.businesses[0].businessName, 'North Austin Dentistry');
    assert.ok(res.businesses[0].structuredAddress?.includes('6500 North Mopac Expressway'));
    assert.equal(res.duplicatesSkipped, 1);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.FIRECRAWL_API_KEY;
    else process.env.FIRECRAWL_API_KEY = prevKey;
  }
});

test('FirecrawlSearchDiscoveryProvider surfaces actual API errors when search fails', async () => {
  const prevKey = process.env.FIRECRAWL_API_KEY;
  const prevFetch = globalThis.fetch;
  process.env.FIRECRAWL_API_KEY = 'fc-invalid-key';

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes('nominatim') || url.includes('photon')) {
      return new Response('[]', { status: 200 });
    }
    return new Response(JSON.stringify({ success: false, error: 'Invalid token' }), {
      status: 401,
    });
  }) as typeof fetch;

  try {
    const provider = new FirecrawlSearchDiscoveryProvider();
    await assert.rejects(
      () =>
        provider.discover({
          niche: 'Dental Clinics',
          city: 'Austin',
          country: 'United States',
          maxBusinesses: 3,
          mode: 'live',
        }),
      /unauthorized/i,
    );
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.FIRECRAWL_API_KEY;
    else process.env.FIRECRAWL_API_KEY = prevKey;
  }
});

test('FirecrawlExtractionProvider renders full pages with waitFor, inspects subpages for contradictions, and rejects blocked HTTP status', async () => {
  const prevKey = process.env.FIRECRAWL_API_KEY;
  const prevFetch = globalThis.fetch;
  process.env.FIRECRAWL_API_KEY = 'fc-test-key';

  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body || '{}')) as {
      url?: string;
      waitFor?: number;
      onlyMainContent?: boolean;
    };

    if (body.url?.includes('blocked-site.com')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: { markdown: 'Forbidden', metadata: { statusCode: 403 } },
        }),
        { status: 200 },
      );
    }

    if (body.url?.endsWith('/contact')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            markdown: '# Contact Oakridge Dental\nCall (512) 555-0199. Closed Friday.',
            html: '<p>Call (512) 555-0199</p>',
            links: [],
            metadata: { title: 'Contact', sourceURL: 'https://oakridgedental.com/contact', statusCode: 200 },
          },
        }),
        { status: 200 },
      );
    }

    assert.equal(body.onlyMainContent, false);
    assert.ok((body.waitFor ?? 0) >= 2000);

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          markdown: '# Oakridge Dental\nCall (512) 555-0100. Open Mon-Fri 8am-5pm.',
          html: '<span class="elementor-counter" data-to-value="4000">4000</span>',
          links: ['https://oakridgedental.com/contact'],
          metadata: { title: 'Oakridge Dental', sourceURL: 'https://oakridgedental.com/', statusCode: 200 },
        },
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  try {
    const extractor = new FirecrawlExtractionProvider();
    const multi = await extractor.extractWithCrossPageVerification('https://oakridgedental.com/');
    assert.equal(multi.primary.title, 'Oakridge Dental');
    assert.equal(multi.secondaryPages.length, 1);
    assert.equal(multi.animatedCounters.detected, true);
    assert.equal(multi.crossPageContradictions.length, 2);

    await assert.rejects(
      () => extractor.extract('https://blocked-site.com/'),
      /HTTP 403/,
    );
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.FIRECRAWL_API_KEY;
    else process.env.FIRECRAWL_API_KEY = prevKey;
  }
});
