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
 * @param {{ limit?: number, offset?: number, active?: boolean, closed?: boolean, slug?: string }} [params]
 */
async function listEvents(params = {}) {
  return gamma('/events', {
    query: {
      limit: params.limit ?? 20,
      offset: params.offset ?? 0,
      active: params.active,
      closed: params.closed,
      slug: params.slug,
    },
  });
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
  parseMarketTokens,
};
