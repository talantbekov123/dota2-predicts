const { clob } = require('./client');

/**
 * prices.js — CLOB order book / prices (read-only, no auth)
 *
 * BUY  → best ask (what you pay to buy the outcome token)
 * SELL → best bid (what you get selling the outcome token)
 */

/**
 * @param {string} tokenId
 * @param {'BUY'|'SELL'} [side]
 * @returns {Promise<{ price: number }>}
 */
async function getPrice(tokenId, side = 'BUY') {
  if (!tokenId) throw new Error('getPrice: tokenId required');
  const data = await clob('/price', {
    query: { token_id: tokenId, side: String(side).toUpperCase() },
  });
  return {
    tokenId,
    side: String(side).toUpperCase(),
    price: data?.price != null ? Number(data.price) : null,
    raw: data,
  };
}

/**
 * Midpoint between best bid and ask.
 * @param {string} tokenId
 */
async function getMidpoint(tokenId) {
  if (!tokenId) throw new Error('getMidpoint: tokenId required');
  const data = await clob('/midpoint', { query: { token_id: tokenId } });
  return {
    tokenId,
    midpoint: data?.mid != null ? Number(data.mid) : data?.midpoint != null ? Number(data.midpoint) : null,
    raw: data,
  };
}

/**
 * Full order book for a token.
 * @param {string} tokenId
 */
async function getOrderBook(tokenId) {
  if (!tokenId) throw new Error('getOrderBook: tokenId required');
  return clob('/book', { query: { token_id: tokenId } });
}

/**
 * Last trade price for a token.
 * @param {string} tokenId
 */
async function getLastTradePrice(tokenId) {
  if (!tokenId) throw new Error('getLastTradePrice: tokenId required');
  const data = await clob('/last-trade-price', { query: { token_id: tokenId } });
  return {
    tokenId,
    price: data?.price != null ? Number(data.price) : null,
    raw: data,
  };
}

/**
 * Safe price read — closed / expired books often 404.
 * @param {string} tokenId
 * @param {'BUY'|'SELL'} side
 */
async function tryGetPrice(tokenId, side) {
  try {
    return await getPrice(tokenId, side);
  } catch (err) {
    return { tokenId, side, price: null, error: err.message };
  }
}

/**
 * Convenience: BUY/SELL price for every outcome on a parsed market.
 * Missing order books (closed markets) return null prices instead of throwing.
 * @param {{ outcomes: Array<{ name: string, tokenId: string|null }> }} parsedMarket
 */
async function getMarketPrices(parsedMarket) {
  const rows = [];
  for (const outcome of parsedMarket.outcomes || []) {
    if (!outcome.tokenId) {
      rows.push({ name: outcome.name, tokenId: null, buy: null, sell: null });
      continue;
    }
    const [buy, sell] = await Promise.all([
      tryGetPrice(outcome.tokenId, 'BUY'),
      tryGetPrice(outcome.tokenId, 'SELL'),
    ]);
    rows.push({
      name: outcome.name,
      tokenId: outcome.tokenId,
      buy: buy.price,
      sell: sell.price,
      error: buy.error || sell.error || undefined,
    });
  }
  return rows;
}

/**
 * Polymarket price (0–1) → bookmaker-style decimal odds.
 * buy 0.40 → ~2.50
 * @param {number|null|undefined} price
 */
function toDecimalOdds(price) {
  const p = Number(price);
  if (!Number.isFinite(p) || p <= 0) return null;
  return Number((1 / p).toFixed(3));
}

/**
 * Attach decimal odds to getMarketPrices rows.
 * @param {Array<{ name: string, buy: number|null, sell: number|null }>} rows
 */
function withDecimalOdds(rows) {
  return (rows || []).map((row) => ({
    ...row,
    buyOdds: toDecimalOdds(row.buy),
    sellOdds: toDecimalOdds(row.sell),
    impliedProb: row.buy != null ? Number(row.buy) : null,
  }));
}

module.exports = {
  getPrice,
  getMidpoint,
  getOrderBook,
  getLastTradePrice,
  getMarketPrices,
  toDecimalOdds,
  withDecimalOdds,
};
