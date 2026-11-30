import type { GoogleSnapshot } from './google';

export function assessSnapshot(snapshot: GoogleSnapshot) {
  const dates = new Set(snapshot.search.days.map((row) => row.keys[0]));
  if (dates.size < 7 || !dates.has(snapshot.end)) {
    return {
      freshness: 'stale',
      reason: 'Search Console did not return a complete finalized window.',
    } as const;
  }
  if (!snapshot.adSense.rows.length) {
    return { freshness: 'unknown', reason: 'AdSense did not return site-scoped metrics.' } as const;
  }
  return { freshness: 'fresh' } as const;
}

export function rankOpportunity(
  snapshot: GoogleSnapshot,
  options: { minImpressions: number; maxCtr: number; maxPosition: number },
) {
  const opportunity = snapshot.search.opportunities
    .filter(
      ({ keys: [page, query], impressions, ctr, position }) =>
        page.startsWith('https://') &&
        Boolean(query) &&
        impressions >= options.minImpressions &&
        ctr <= options.maxCtr &&
        position >= 1 &&
        position <= options.maxPosition,
    )
    .sort((a, b) => b.impressions - a.impressions || a.ctr - b.ctr)[0];
  if (!opportunity) return;
  const [page, query] = opportunity.keys;
  return {
    page,
    query,
    baseline: {
      clicks: opportunity.clicks,
      impressions: opportunity.impressions,
      ctr: opportunity.ctr,
      position: opportunity.position,
    },
    window: { from: snapshot.start, until: snapshot.end },
    recommendation:
      'Review the page and query for a search-intent mismatch. Compare CTR in a complete follow-up window with similar average position.',
    nextAction:
      'Editorial review. Check whether a distinct story fits a Newsroom beat and has verifiable sources.',
  };
}
