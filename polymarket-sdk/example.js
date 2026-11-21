#!/usr/bin/env node
const pm = require('./index');

/**
 * example.js — smoke-test read-only Polymarket calls
 *
 * Usage:
 *   node polymarket-sdk/example.js
 *   node polymarket-sdk/example.js "dota"
 *   node polymarket-sdk/example.js --slug some-market-slug
 */

async function main() {
  const args = process.argv.slice(2);
  const slugIdx = args.indexOf('--slug');
  const slug = slugIdx >= 0 ? args[slugIdx + 1] : null;
  const query = args.find((a, i) => !a.startsWith('--') && i !== slugIdx + 1) || 'dota';

  console.log('creds ready for future trading:', pm.hasTradingCreds());

  if (slug) {
    const market = await pm.getMarket(slug);
    const parsed = pm.parseMarketTokens(market);
    console.log(JSON.stringify(parsed, null, 2));
    const bookPrices = await pm.getMarketPrices(parsed);
    console.log(JSON.stringify(bookPrices, null, 2));
    return;
  }

  const hits = await pm.searchMarkets(query, { limit: 5 });
  const events = hits?.events || [];
  console.log(`search "${query}": ${events.length} events`);

  for (const event of events.slice(0, 3)) {
    console.log(`- ${event.title || event.slug} (${(event.markets || []).length} markets)`);
  }

  // Prefer an open market so CLOB /price has an order book
  let firstMarket = null;
  for (const event of events) {
    for (const m of event.markets || []) {
      if (m.closed) continue;
      firstMarket = m;
      break;
    }
    if (firstMarket) break;
  }
  if (!firstMarket) firstMarket = events[0]?.markets?.[0];
  if (!firstMarket) {
    console.log('Нет рынков в выдаче — попробуй другой query');
    return;
  }

  // public-search markets are often slim; re-fetch full market when possible
  let market = firstMarket;
  if (firstMarket.id || firstMarket.slug) {
    try {
      market = await pm.getMarket(firstMarket.id || firstMarket.slug);
    } catch (err) {
      console.warn('getMarket fallback:', err.message);
    }
  }

  const parsed = pm.parseMarketTokens(market);
  console.log('\nfirst market:');
  console.log(JSON.stringify(parsed, null, 2));

  if (parsed.outcomes.some((o) => o.tokenId)) {
    const bookPrices = await pm.getMarketPrices(parsed);
    console.log('\nCLOB prices:');
    console.log(JSON.stringify(bookPrices, null, 2));
  }

  // Demonstrate stub (does not send money)
  try {
    await pm.placeBet({
      tokenId: parsed.outcomes[0]?.tokenId || 'TOKEN',
      side: 'BUY',
      price: 0.5,
      size: 1,
    });
  } catch (err) {
    if (err.code === 'POLYMARKET_ORDER_STUB') {
      console.log('\nplaceBet stub ok:', err.message);
    } else {
      throw err;
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
