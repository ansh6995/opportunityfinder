import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  DemoDirectoryProvider,
  FirecrawlSearchDiscoveryProvider,
  LIVE_MAX_SCRAPES_PER_RUN,
  ManualUrlDiscoveryProvider,
} from './server/providers/discovery';
import { FirecrawlExtractionProvider } from './server/providers/firecrawl';
import {
  analyzeExtractedWebsiteWithThinking,
  draftOutreachWithLite,
  generateSolutionsWithThinking,
  quickTriageWithLite,
} from './server/providers/gemini';
import { OsmStructuredDiscoveryProvider } from './server/providers/structuredDiscovery';
import { enforceOutreachSafeguard } from './src/shared/businessClassifier';
import { buildDedupeKey, deduplicateResearchCards } from './src/shared/dedupe';
import { SlidingWindowRateLimiter } from './src/shared/rateLimiter';
import {
  BLUEPRINT_LIMITS,
  OUTREACH_CHANNELS,
  clampText,
  validatePublicHttpUrl,
  validateResearchQuery,
} from './src/shared/validation';
import type {
  FailedSiteAttempt,
  OutreachChannel,
  ProviderStatus,
  ResearchCard,
  VerificationStatus,
} from './src/shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

const demoProvider = new DemoDirectoryProvider();
const structuredDirectoryProvider = new OsmStructuredDiscoveryProvider();
const manualUrlProvider = new ManualUrlDiscoveryProvider();
const firecrawlSearchProvider = new FirecrawlSearchDiscoveryProvider();
const firecrawlProvider = new FirecrawlExtractionProvider();

// Rate limiters per client IP
const researchLimiter = new SlidingWindowRateLimiter(10, 60_000);
const aiLimiter = new SlidingWindowRateLimiter(20, 60_000);

const STATUS_SORT_ORDER: Record<VerificationStatus, number> = {
  'Verified Match': 0,
  'Related Business': 1,
  'Rejected/Unverified': 2,
};

function getClientIp(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function applyRateLimit(
  limiter: SlidingWindowRateLimiter,
  req: express.Request,
  res: express.Response,
): boolean {
  const result = limiter.check(getClientIp(req));
  res.setHeader('X-RateLimit-Limit', String(result.limit));
  res.setHeader('X-RateLimit-Remaining', String(result.remaining));
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
    res.status(429).json({
      error: `Rate limit exceeded. Try again in ${result.retryAfterSeconds}s.`,
      retryAfterSeconds: result.retryAfterSeconds,
    });
    return false;
  }
  return true;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/providers/status', (_req, res) => {
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const firecrawlConfigured = firecrawlProvider.isConfigured();

    const providers: ProviderStatus[] = [
      {
        id: demoProvider.id,
        name: demoProvider.name,
        role: 'discovery',
        configured: true,
        modeLabel: 'Demo Mode Ready',
        detail: 'Provides clearly labelled sample research records for testing classification, status badges, and workflows safely.',
      },
      {
        id: structuredDirectoryProvider.id,
        name: structuredDirectoryProvider.name,
        role: 'discovery',
        configured: true,
        modeLabel: 'Connected',
        detail: 'Primary local-business authority returning structured categories, addresses, and tagged websites before website research.',
      },
      {
        id: firecrawlSearchProvider.id,
        name: 'Firecrawl Search Website Resolver',
        role: 'discovery',
        configured: firecrawlConfigured,
        modeLabel: firecrawlConfigured ? 'Connected' : 'Awaiting Server Key',
        detail: firecrawlConfigured
          ? 'Resolves missing official clinic websites from structured directory records and supplements search with strict exclusions.'
          : 'Requires FIRECRAWL_API_KEY in server Secrets for live website discovery.',
      },
      {
        id: firecrawlProvider.id,
        name: firecrawlProvider.name,
        role: 'extraction',
        configured: firecrawlConfigured,
        modeLabel: firecrawlConfigured ? 'Connected' : 'Awaiting Server Key',
        detail: firecrawlConfigured
          ? 'Scrapes rendered full pages (including subpages for cross-page contradiction checks and animated-counter wait checks) using FIRECRAWL_API_KEY.'
          : 'Live website scraping requires FIRECRAWL_API_KEY in server Secrets. Never simulated when absent.',
      },
      {
        id: 'gemini_thinking',
        name: 'Gemini Verification, Problem & Solution Engine',
        role: 'analysis',
        configured: geminiConfigured,
        modeLabel: geminiConfigured ? 'Connected (High Thinking)' : 'Awaiting GEMINI_API_KEY',
        modelName: 'Deep Thinking Mode',
        detail: 'Verifies business type, patient care, geography, and website ownership; separates confirmed vs suspected issues; generates AI, Automation, and Non-AI solutions.',
      },
      {
        id: 'gemini_lite',
        name: 'Gemini Fast Outreach & Triage',
        role: 'outreach',
        configured: geminiConfigured,
        modeLabel: geminiConfigured ? 'Connected (Low Latency)' : 'Awaiting GEMINI_API_KEY',
        modelName: 'Low-Latency Mode',
        detail: 'Drafts 1-to-1 outreach messages strictly for Verified Match & Related Business leads (blocked for Rejected/Unverified).',
      },
    ];

    res.json({
      providers,
      rateLimits: {
        researchPerMinute: 10,
        aiActionsPerMinute: 20,
      },
      safeguards: {
        automatedBulkMessaging: false,
        ssrfProtection: true,
        duplicateDetection: true,
      },
    });
  });

  app.post('/api/research/run', async (req, res) => {
    if (!applyRateLimit(researchLimiter, req, res)) return;

    const validation = validateResearchQuery(req.body ?? {});
    if (!validation.valid || !validation.sanitized) {
      res.status(400).json({
        error: 'Invalid research parameters.',
        fieldErrors: validation.errors,
      });
      return;
    }

    const query = validation.sanitized;

    try {
      if (query.mode === 'demo') {
        const discovered = await demoProvider.discover(query);
        const cards = (discovered.demoCards ?? []).map(enforceOutreachSafeguard);
        const deduped = deduplicateResearchCards(cards, query.existingDedupeKeys);

        res.json({
          mode: 'demo',
          isSampleData: true,
          providerUsed: demoProvider.name,
          extractionProvider: 'Pre-verified Demo Snapshots (Sample)',
          results: deduped.uniqueCards,
          duplicatesSkipped: deduped.duplicatesSkippedInBatch,
          warnings: [
            ...discovered.warnings,
            ...(deduped.alreadySavedCount > 0
              ? [`${deduped.alreadySavedCount} business(es) already exist in your saved Leads and are marked as saved.`]
              : []),
          ],
        });
        return;
      }

      // Live Mode: never generate fictional businesses or fall back to sample data
      if (!firecrawlProvider.isConfigured()) {
        res.status(503).json({
          error:
            'Live Firecrawl research requires FIRECRAWL_API_KEY on the server. Add FIRECRAWL_API_KEY in Settings > Secrets to enable live Firecrawl Search and Scrape.',
        });
        return;
      }

      const hasManualUrls = (query.targetUrls?.length ?? 0) > 0;
      const activeDiscoveryProvider = hasManualUrls ? manualUrlProvider : firecrawlSearchProvider;
      const discovered = await activeDiscoveryProvider.discover(query);
      const warnings = [...discovered.warnings];

      const targets = discovered.businesses.slice(0, LIVE_MAX_SCRAPES_PER_RUN);
      if (query.maxBusinesses > LIVE_MAX_SCRAPES_PER_RUN) {
        warnings.push(
          `Live Firecrawl scrapes up to ${LIVE_MAX_SCRAPES_PER_RUN} official websites per research run.`,
        );
      }

      const cards: ResearchCard[] = [];
      const failedSites: FailedSiteAttempt[] = [];

      for (const biz of targets) {
        try {
          const multiExtracted = await firecrawlProvider.extractWithCrossPageVerification(
            biz.sourceUrl,
            biz.structuredAddress,
          );

          const analyzed = await analyzeExtractedWebsiteWithThinking({
            businessName: biz.businessName,
            niche: query.niche,
            city: query.city,
            country: query.country,
            includeDentalHospitals: query.includeDentalHospitals,
            website: biz.website,
            sourceUrl: multiExtracted.primary.url,
            structuredAddress: biz.structuredAddress,
            osmCategory: biz.osmCategory,
            osmType: biz.osmType,
            osmTags: biz.osmTags,
            discoverySource: biz.discoverySource,
            combinedMarkdown: multiExtracted.combinedMarkdown,
            crossPageContradictions: multiExtracted.crossPageContradictions,
            animatedCounters: multiExtracted.animatedCounters,
            inspectedUrls: multiExtracted.inspectedUrls,
          });

          const card = enforceOutreachSafeguard({
            id: `live_${Date.now()}_${cards.length + 1}`,
            dedupeKey: buildDedupeKey(analyzed.businessName, biz.website, query.city),
            businessName: analyzed.businessName,
            niche: query.niche,
            city: query.city,
            country: query.country,
            website: biz.website,
            sourceUrl: multiExtracted.primary.url,
            evidence: analyzed.evidence,
            observedIssue: analyzed.observedIssue,
            possibleImpact: analyzed.possibleImpact,
            confidence: analyzed.confidence,
            dataOrigin: 'live_firecrawl',
            verificationStatus: analyzed.verificationStatus,
            verifiedBusinessType: analyzed.verifiedBusinessType,
            verifiedAddress: analyzed.verifiedAddress,
            verificationReason: analyzed.verificationReason,
            verificationChecks: analyzed.verificationChecks,
            discoverySource: biz.discoverySource || activeDiscoveryProvider.name,
            issueClassification: analyzed.issueClassification,
            confirmedIssues: analyzed.confirmedIssues,
            suspectedProblems: analyzed.suspectedProblems,
            crossPageContradictions: multiExtracted.crossPageContradictions,
            animatedCounters: multiExtracted.animatedCounters,
            outreachDisabledReason: analyzed.outreachDisabledReason,
            aiSolutionSummary: analyzed.aiSolutionSummary,
            automationSolutionSummary: analyzed.automationSolutionSummary,
            nonAiSolutionSummary: analyzed.nonAiSolutionSummary,
            outreachSubject: analyzed.outreachSubject,
            outreachBody: analyzed.outreachBody,
            outreachChannel: 'email',
            extractedSnapshot: multiExtracted.primary.excerpt,
          });

          cards.push(card);
        } catch (err) {
          const reason = err instanceof Error ? err.message : 'Website extraction or analysis failed.';
          failedSites.push({ url: biz.sourceUrl, reason });
        }
      }

      if (cards.length === 0 && failedSites.length > 0) {
        const failureSummary = failedSites
          .map((f) => `${f.url}: ${f.reason}`)
          .join(' | ');
        res.status(502).json({
          error: `Live research could not extract any discovered websites. ${failureSummary}`,
          failedSites,
        });
        return;
      }

      const deduped = deduplicateResearchCards(cards, query.existingDedupeKeys);
      deduped.uniqueCards.sort(
        (a, b) => STATUS_SORT_ORDER[a.verificationStatus] - STATUS_SORT_ORDER[b.verificationStatus],
      );

      res.json({
        mode: 'live',
        isSampleData: false,
        providerUsed: activeDiscoveryProvider.name,
        extractionProvider: firecrawlProvider.name,
        results: deduped.uniqueCards,
        duplicatesSkipped: (discovered.duplicatesSkipped ?? 0) + deduped.duplicatesSkippedInBatch,
        scrapedCount: targets.length,
        failedSites,
        warnings,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Live research execution failed.';
      const statusCode =
        message.includes('unauthorized') || message.includes('rejected')
          ? 401
          : message.includes('rate limit')
            ? 429
            : message.includes('No eligible official business websites') || message.includes('No official business websites')
              ? 404
              : 502;
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/solutions/generate', async (req, res) => {
    if (!applyRateLimit(aiLimiter, req, res)) return;

    const body = req.body ?? {};
    if (body.verificationStatus === 'Rejected/Unverified') {
      res.status(400).json({
        error: 'Solution proposals are only generated for Verified Match or Related Business results.',
      });
      return;
    }

    const businessName = clampText(body.businessName, BLUEPRINT_LIMITS.BUSINESS_NAME_MAX);
    const evidence = clampText(body.evidence, BLUEPRINT_LIMITS.EVIDENCE_MAX);
    const observedIssue = clampText(body.observedIssue, BLUEPRINT_LIMITS.ISSUE_MAX);
    const possibleImpact = clampText(body.possibleImpact, BLUEPRINT_LIMITS.IMPACT_MAX);
    const sourceUrlCheck = validatePublicHttpUrl(String(body.sourceUrl || ''));

    if (!businessName || !evidence || !observedIssue || !sourceUrlCheck.valid) {
      res.status(400).json({
        error: 'Business name, verified evidence, observed issue, and valid source URL are required.',
      });
      return;
    }

    try {
      const result = await generateSolutionsWithThinking({
        businessName,
        niche: clampText(body.niche, BLUEPRINT_LIMITS.NICHE_MAX, 'Local Business'),
        city: clampText(body.city, BLUEPRINT_LIMITS.CITY_MAX, 'Unknown City'),
        country: clampText(body.country, BLUEPRINT_LIMITS.COUNTRY_MAX, 'Unknown Country'),
        website: clampText(body.website, BLUEPRINT_LIMITS.URL_MAX, sourceUrlCheck.normalizedUrl!),
        sourceUrl: sourceUrlCheck.normalizedUrl!,
        evidence,
        observedIssue,
        possibleImpact: possibleImpact || 'Potential operational or navigation friction.',
      });
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to generate solutions.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/outreach/draft', async (req, res) => {
    if (!applyRateLimit(aiLimiter, req, res)) return;

    const body = req.body ?? {};
    // Enforce single-business outreach only (no bulk messaging)
    if (Array.isArray(body.leads) || Array.isArray(body.recipients)) {
      res.status(400).json({
        error: 'Automated bulk messaging is disabled. Generate and review outreach for one verified business at a time.',
      });
      return;
    }

    // Strict safeguard: never generate outreach for Rejected/Unverified businesses
    if (body.verificationStatus === 'Rejected/Unverified') {
      res.status(400).json({
        error: 'Outreach generation is blocked for Rejected/Unverified businesses.',
      });
      return;
    }

    const businessName = clampText(body.businessName, BLUEPRINT_LIMITS.BUSINESS_NAME_MAX);
    const evidence = clampText(body.evidence, BLUEPRINT_LIMITS.EVIDENCE_MAX);
    const observedIssue = clampText(body.observedIssue, BLUEPRINT_LIMITS.ISSUE_MAX);
    const recommendedSolution = clampText(body.recommendedSolution, BLUEPRINT_LIMITS.SOLUTION_SUMMARY_MAX);
    const channel: OutreachChannel = OUTREACH_CHANNELS.includes(body.channel) ? body.channel : 'email';
    const sourceUrlCheck = validatePublicHttpUrl(String(body.sourceUrl || ''));

    if (!businessName || !evidence || !observedIssue || !sourceUrlCheck.valid) {
      res.status(400).json({
        error: 'Verified business details, evidence, and valid source URL are required.',
      });
      return;
    }

    try {
      const draft = await draftOutreachWithLite({
        businessName,
        niche: clampText(body.niche, BLUEPRINT_LIMITS.NICHE_MAX, 'Business'),
        city: clampText(body.city, BLUEPRINT_LIMITS.CITY_MAX, ''),
        sourceUrl: sourceUrlCheck.normalizedUrl!,
        evidence,
        observedIssue,
        recommendedSolution: recommendedSolution || observedIssue,
        channel,
        toneNote: clampText(body.toneNote, 280),
      });
      res.json(draft);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to draft outreach.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/research/quick-triage', async (req, res) => {
    if (!applyRateLimit(aiLimiter, req, res)) return;

    const body = req.body ?? {};
    const businessName = clampText(body.businessName, BLUEPRINT_LIMITS.BUSINESS_NAME_MAX);
    const evidence = clampText(body.evidence, BLUEPRINT_LIMITS.EVIDENCE_MAX);
    const observedIssue = clampText(body.observedIssue, BLUEPRINT_LIMITS.ISSUE_MAX);
    const question = clampText(body.question, 400);

    if (!businessName || !evidence || !question) {
      res.status(400).json({ error: 'Business name, verified evidence, and a question are required.' });
      return;
    }

    try {
      const triage = await quickTriageWithLite({
        businessName,
        evidence,
        observedIssue: observedIssue || evidence,
        question,
      });
      res.json(triage);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Quick triage failed.';
      res.status(502).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NicheSignal server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NicheSignal server:', err);
  process.exit(1);
});
