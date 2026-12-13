import {
  detectAnimatedCounters,
  detectCrossPageContradictions,
  selectSecondaryInternalUrls,
  type PageExtractInput,
} from '../../src/shared/pageInspection';
import { clampText, validatePublicHttpUrl } from '../../src/shared/validation';
import type { AnimatedCounterFinding } from '../../src/shared/types';

export interface ExtractedWebsiteContent {
  url: string;
  title: string;
  markdown: string;
  html: string;
  excerpt: string;
  links: string[];
  linksCount: number;
}

export interface MultiPageExtractionResult {
  primary: ExtractedWebsiteContent;
  secondaryPages: ExtractedWebsiteContent[];
  combinedMarkdown: string;
  animatedCounters: AnimatedCounterFinding;
  crossPageContradictions: string[];
  inspectedUrls: string[];
}

export interface WebsiteExtractionProvider {
  id: string;
  name: string;
  isConfigured(): boolean;
  extract(url: string, options?: { scrollAndWait?: boolean }): Promise<ExtractedWebsiteContent>;
}

export class FirecrawlExtractionProvider implements WebsiteExtractionProvider {
  readonly id = 'firecrawl';
  readonly name = 'Firecrawl Public Web Extractor';

  isConfigured(): boolean {
    return Boolean(process.env.FIRECRAWL_API_KEY?.trim());
  }

  async extract(
    rawUrl: string,
    options?: { scrollAndWait?: boolean },
  ): Promise<ExtractedWebsiteContent> {
    const apiKey = process.env.FIRECRAWL_API_KEY?.trim();
    if (!apiKey) {
      throw new Error(
        'Firecrawl is not configured on the server (FIRECRAWL_API_KEY is unset). Use Demo Mode to inspect sample research cards.',
      );
    }

    const urlCheck = validatePublicHttpUrl(rawUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      throw new Error(urlCheck.error || 'Target URL failed security validation.');
    }

    const bodyPayload: Record<string, unknown> = {
      url: urlCheck.normalizedUrl,
      formats: ['markdown', 'html', 'links'],
      onlyMainContent: false,
      waitFor: 2500,
      timeout: 22000,
    };

    if (options?.scrollAndWait) {
      bodyPayload.actions = [
        { type: 'scroll', direction: 'down' },
        { type: 'wait', milliseconds: 2500 },
      ];
    }

    const response = await fetch('https://api.firecrawl.dev/v2/scrape', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(bodyPayload),
      signal: AbortSignal.timeout(28_000),
    });

    if (response.status === 401 || response.status === 403) {
      throw new Error('Firecrawl rejected FIRECRAWL_API_KEY (unauthorized). Verify your server secret.');
    }

    if (response.status === 402) {
      throw new Error('Firecrawl credits exhausted for the configured FIRECRAWL_API_KEY.');
    }

    if (response.status === 429) {
      throw new Error('Firecrawl rate limit reached. Wait a moment before retrying.');
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `Firecrawl scrape failed (HTTP ${response.status})${errorText ? `: ${clampText(errorText, 180)}` : ''}`,
      );
    }

    const payload = (await response.json()) as {
      success?: boolean;
      error?: string;
      data?: {
        markdown?: string;
        html?: string;
        links?: string[];
        metadata?: {
          title?: string;
          sourceURL?: string;
          statusCode?: number;
        };
      };
    };

    const statusCode = payload.data?.metadata?.statusCode;
    if (typeof statusCode === 'number' && statusCode >= 400) {
      throw new Error(`Target website returned HTTP ${statusCode} and could not be accessed.`);
    }

    if (!payload.success || !payload.data?.markdown?.trim()) {
      throw new Error(payload.error || 'Website returned empty or inaccessible content.');
    }

    const markdown = clampText(payload.data.markdown, 14000);
    const html = typeof payload.data.html === 'string' ? payload.data.html.slice(0, 80000) : '';
    const title = clampText(payload.data.metadata?.title || urlCheck.normalizedUrl, 160);
    const sourceUrl = payload.data.metadata?.sourceURL || urlCheck.normalizedUrl;
    const links = Array.isArray(payload.data.links) ? payload.data.links : [];

    return {
      url: sourceUrl,
      title,
      markdown,
      html,
      excerpt: clampText(markdown.replace(/\s+/g, ' '), 450),
      links,
      linksCount: links.length,
    };
  }

  async extractWithCrossPageVerification(
    rawUrl: string,
    structuredAddress?: string,
  ): Promise<MultiPageExtractionResult> {
    let primary = await this.extract(rawUrl);

    // Check rendered DOM/markdown for animated counters; if unhydrated zero counters detected, trigger scroll+wait re-scrape
    let animatedCounters = detectAnimatedCounters(primary.html, primary.markdown);
    if (
      animatedCounters.detected &&
      /\b0\+?\s+(?:years?|patients?|smiles?|implants?|clinics?|doctors?|dentists?|reviews?)\b/i.test(
        primary.markdown,
      )
    ) {
      try {
        const scrolled = await this.extract(primary.url, { scrollAndWait: true });
        primary = scrolled;
        animatedCounters = detectAnimatedCounters(primary.html, primary.markdown);
      } catch {
        // Keep primary extract if scroll pass times out
      }
    }

    // Scrape up to 2 key secondary internal pages (e.g., /contact, /about, /appointments) for cross-page verification
    const secondaryUrls = selectSecondaryInternalUrls(primary.url, primary.links, 2);
    const secondaryPages: ExtractedWebsiteContent[] = [];

    if (secondaryUrls.length > 0) {
      const settled = await Promise.allSettled(secondaryUrls.map((u) => this.extract(u)));
      for (const res of settled) {
        if (res.status === 'fulfilled') {
          secondaryPages.push(res.value);
        }
      }
    }

    const allPages: PageExtractInput[] = [primary, ...secondaryPages].map((p) => ({
      url: p.url,
      markdown: p.markdown,
      html: p.html,
    }));

    const crossPageContradictions = detectCrossPageContradictions(allPages, structuredAddress);

    const combinedSections = [
      `=== PRIMARY PAGE (${primary.url}) ===\n${primary.markdown.slice(0, 6500)}`,
      ...secondaryPages.map(
        (sub, idx) =>
          `=== SECONDARY PAGE ${idx + 1} (${sub.url}) ===\n${sub.markdown.slice(0, 3000)}`,
      ),
    ];

    return {
      primary,
      secondaryPages,
      combinedMarkdown: combinedSections.join('\n\n'),
      animatedCounters,
      crossPageContradictions,
      inspectedUrls: [primary.url, ...secondaryPages.map((s) => s.url)],
    };
  }
}
