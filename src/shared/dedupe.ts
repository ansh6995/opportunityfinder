import { BLUEPRINT_LIMITS, clampText } from './validation';
import type { ResearchCard } from './types';

export function normalizeDomain(websiteUrl: string): string {
  try {
    const withScheme =
      websiteUrl.startsWith('http://') || websiteUrl.startsWith('https://')
        ? websiteUrl
        : `https://${websiteUrl}`;
    const parsed = new URL(withScheme);
    return parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9.-]/g, '');
  } catch {
    return websiteUrl
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]
      .replace(/[^a-z0-9.-]/g, '');
  }
}

export function buildDedupeKey(businessName: string, website: string, city: string): string {
  const domain = normalizeDomain(website);
  if (domain && domain.includes('.')) {
    return clampText(`dom_${domain}`, BLUEPRINT_LIMITS.DEDUPE_KEY_MAX).replace(/[^a-z0-9._-]/g, '_');
  }
  const slug = `${businessName}_${city}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clampText(`biz_${slug || 'unknown'}`, BLUEPRINT_LIMITS.DEDUPE_KEY_MAX);
}

export function deduplicateResearchCards(
  candidates: ResearchCard[],
  existingKeys: Iterable<string> = [],
): {
  uniqueCards: ResearchCard[];
  flaggedCards: ResearchCard[];
  duplicatesSkippedInBatch: number;
  alreadySavedCount: number;
} {
  const seenInBatch = new Set<string>();
  const savedSet = new Set(existingKeys);

  const uniqueCards: ResearchCard[] = [];
  const flaggedCards: ResearchCard[] = [];
  let duplicatesSkippedInBatch = 0;
  let alreadySavedCount = 0;

  for (const card of candidates) {
    const key = card.dedupeKey || buildDedupeKey(card.businessName, card.website, card.city);
    if (seenInBatch.has(key)) {
      duplicatesSkippedInBatch += 1;
      continue;
    }
    seenInBatch.add(key);

    const isAlreadySaved = savedSet.has(key);
    if (isAlreadySaved) {
      alreadySavedCount += 1;
    }

    const enriched: ResearchCard = {
      ...card,
      dedupeKey: key,
      isDuplicate: isAlreadySaved,
    };

    uniqueCards.push(enriched);
    flaggedCards.push(enriched);
  }

  return {
    uniqueCards,
    flaggedCards,
    duplicatesSkippedInBatch,
    alreadySavedCount,
  };
}
