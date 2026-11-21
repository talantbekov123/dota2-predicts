const { gamma } = require('./client');

/**
 * markets.js — discover Polymarket events / markets (read-only)
 *
 * Gamma API is public; no wallet or API key required.
 *
 * Typical flow for Dota later:
 *   searchMarkets('Team A vs Team B') → pick market → token ids → prices.js
 */

/**
 * Free-text search across events/markets.
 * @param {string} query
 * @param {{ limit?: number }} [opts]
 */
async function searchMarkets(query, opts = {}) {
  const limit = opts.limit ?? 20;
  const data = await gamma('/public-search', {
    query: { q: query, limit_per_type: limit },
  });
  return data;
}

/**
 * List markets with Gamma filters.
 * Docs: https://gamma-api.polymarket.com/markets
 *
 * @param {{
 *   limit?: number,
 *   offset?: number,
 *   active?: boolean,
 *   closed?: boolean,
 *   slug?: string,
 *   condition_ids?: string,
 *   clob_token_ids?: string,
 * }} [params]
 */
async function listMarkets(params = {}) {
  return gamma('/markets', {
    query: {
      limit: params.limit ?? 20,
      offset: params.offset ?? 0,
      active: params.active,
      closed: params.closed,
      slug: params.slug,
      condition_ids: params.condition_ids,
      clob_token_ids: params.clob_token_ids,
    },
  });
}

/**
 * Fetch a single market by Gamma id or slug.
 * @param {string} idOrSlug
 */
async function getMarket(idOrSlug) {
  if (!idOrSlug) throw new Error('getMarket: idOrSlug required');

  // Numeric / id-looking → /markets/:id; otherwise try slug filter.
  if (/^\d+$/.test(String(idOrSlug))) {
    return gamma(`/markets/${idOrSlug}`);
  }

  const found = await listMarkets({ slug: idOrSlug, limit: 1 });
  if (Array.isArray(found) && found.length) return found[0];
  throw new Error(`Market not found for slug: ${idOrSlug}`);
}

/**
 * List events (group of related markets).
 * @param {{
 *   limit?: number,
 *   offset?: number,
 *   active?: boolean,
 *   closed?: boolean,
 *   slug?: string,
 *   id?: number|string,
 *   tag_id?: number|string,
 *   tag_slug?: string,
 *   order?: string,
 *   ascending?: boolean,
 *   end_date_min?: string,
 *   end_date_max?: string,
 *   start_date_min?: string,
 *   start_date_max?: string,
 * }} [params]
 */
async function listEvents(params = {}) {
  return gamma('/events', {
    query: {
      limit: params.limit ?? 20,
      offset: params.offset ?? 0,
      id: params.id,
      active: params.active,
      closed: params.closed,
      slug: params.slug,
      tag_id: params.tag_id,
      tag_slug: params.tag_slug,
      order: params.order,
      ascending: params.ascending,
      end_date_min: params.end_date_min,
      end_date_max: params.end_date_max,
      start_date_min: params.start_date_min,
      start_date_max: params.start_date_max,
    },
  });
}

/**
 * Open / soon Dota 2 events on Polymarket.
 *
 * Prefer Gamma tag `dota-2`, then keep events that still have open markets.
 * Optional `withinHours` keeps events whose endDate is within that window
 * (ongoing + starting soon). Pass null to skip the time filter.
 *
 * @param {{ limit?: number, withinHours?: number|null, query?: string }} [opts]
 */
async function listOpenDotaEvents(opts = {}) {
  const limit = opts.limit ?? 30;
  const withinHours = opts.withinHours === undefined ? 24 : opts.withinHours;
  const now = Date.now();
  const maxTs =
    withinHours == null ? null : now + withinHours * 60 * 60 * 1000;

  let events = await listEvents({
    tag_slug: 'dota-2',
    active: true,
    closed: false,
    limit,
    order: 'endDate',
    ascending: true,
  });

  // Fallback: public search (often fresher for live BLAST / DL matches)
  if (!Array.isArray(events) || events.length === 0) {
    const hits = await searchMarkets(opts.query || 'dota 2', { limit });
    events = hits?.events || [];
  }

  const open = [];
  for (const event of events) {
    const markets = (event.markets || []).filter((m) => m && m.closed !== true);
    if (!markets.length) continue;

    const endTs = event.endDate ? Date.parse(event.endDate) : NaN;
    if (maxTs != null && Number.isFinite(endTs) && endTs > maxTs) continue;
    // drop clearly stale ends far in the past (> 6h ago)
    if (Number.isFinite(endTs) && endTs < now - 6 * 60 * 60 * 1000) continue;

    open.push({
      id: event.id,
      title: event.title,
      slug: event.slug,
      startDate: event.startDate || null,
      endDate: event.endDate || null,
      markets: markets.map((m) => ({
        id: m.id,
        question: m.question,
        slug: m.slug,
        endDate: m.endDate || null,
        closed: Boolean(m.closed),
      })),
    });
  }

  return open;
}

/**
 * Normalize a Gamma market into token outcomes for pricing / later bets.
 * @param {object} market
 * @returns {{ question: string, conditionId: string, outcomes: Array<{ name: string, tokenId: string, price?: number }> }}
 */
function parseMarketTokens(market) {
  if (!market) throw new Error('parseMarketTokens: market required');

  let outcomes = [];
  let tokenIds = [];
  let prices = [];

  try {
    outcomes = typeof market.outcomes === 'string' ? JSON.parse(market.outcomes) : market.outcomes || [];
  } catch {
    outcomes = [];
  }
  try {
    tokenIds =
      typeof market.clobTokenIds === 'string'
        ? JSON.parse(market.clobTokenIds)
        : market.clobTokenIds || [];
  } catch {
    tokenIds = [];
  }
  try {
    prices =
      typeof market.outcomePrices === 'string'
        ? JSON.parse(market.outcomePrices)
        : market.outcomePrices || [];
  } catch {
    prices = [];
  }

  const parsed = [];
  const len = Math.max(outcomes.length, tokenIds.length);
  for (let i = 0; i < len; i++) {
    parsed.push({
      name: outcomes[i] ?? `outcome_${i}`,
      tokenId: tokenIds[i] ?? null,
      price: prices[i] != null ? Number(prices[i]) : undefined,
    });
  }

  return {
    id: market.id,
    slug: market.slug,
    question: market.question,
    conditionId: market.conditionId,
    active: market.active,
    closed: market.closed,
    outcomes: parsed,
  };
}

module.exports = {
  searchMarkets,
  listMarkets,
  getMarket,
  listEvents,
  listOpenDotaEvents,
  parseMarketTokens,
};
