#!/usr/bin/env node
const pm = require('./index');

/**
 * List open / soon Dota markets and print team odds.
 *
 * Usage:
 *   node polymarket-sdk/new-example.js
 *   node polymarket-sdk/new-example.js 12          # within 12 hours
 *   node polymarket-sdk/new-example.js 24 --series # series winner only
 */

function parseArgs(argv) {
  const hoursArg = argv.find((a) => /^\d+(\.\d+)?$/.test(a));
  return {
    withinHours: hoursArg != null ? Number(hoursArg) : 24,
    seriesOnly: argv.includes('--series'),
  };
}

async function main() {
  const { withinHours, seriesOnly } = parseArgs(process.argv.slice(2));

  console.log(`Open Dota events ending within ~${withinHours}h:\n`);

  let events = await pm.listOpenDotaEvents({ withinHours, limit: 40 });

  // tag feed can be stale; merge search open events if thin
  if (events.length < 3) {
    const hits = await pm.searchMarkets('dota 2', { limit: 25 });
    const now = Date.now();
    const maxTs = now + withinHours * 60 * 60 * 1000;
    const fromSearch = [];
    for (const event of hits.events || []) {
      const markets = (event.markets || []).filter((m) => m && !m.closed);
      if (!markets.length) continue;
      const endTs = event.endDate ? Date.parse(event.endDate) : NaN;
      if (Number.isFinite(endTs) && (endTs > maxTs || endTs < now - 6 * 3600 * 1000)) {
        continue;
      }
      fromSearch.push({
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
          closed: false,
        })),
      });
    }
    const seen = new Set(events.map((e) => e.id));
    for (const e of fromSearch) {
      if (!seen.has(e.id)) events.push(e);
    }
  }

  if (!events.length) {
    console.log(
      'Нет открытых Dota рынков в этом окне. Попробуй: node polymarket-sdk/new-example.js 72'
    );
    return;
  }

  for (const event of events.slice(0, 10)) {
    console.log('='.repeat(60));
    console.log(event.title);
    console.log(`eventId: ${event.id}`);
    console.log(`slug:    ${event.slug || '?'}`);
    console.log(`end:     ${event.endDate || '?'}`);

    let markets = event.markets;
    if (seriesOnly) {
      markets = markets.filter((m) => !/Game \d+/i.test(m.question || ''));
    } else {
      markets = [...markets].sort((a, b) => {
        const ag = /Game \d+/i.test(a.question || '') ? 0 : 1;
        const bg = /Game \d+/i.test(b.question || '') ? 0 : 1;
        return ag - bg;
      });
    }

    for (const m of markets.slice(0, 4)) {
      const full = await pm.getMarket(m.id);
      if (full.closed) continue;
      const parsed = pm.parseMarketTokens(full);
      const raw = await pm.getMarketPrices(parsed);
      const rows = pm.withDecimalOdds(raw);

      console.log(`\n  ${parsed.question}`);
      console.log(`  marketId: ${parsed.id}`);
      for (const row of rows) {
        const coef = row.buyOdds != null ? row.buyOdds.toFixed(2) : 'n/a';
        const prob =
          row.impliedProb != null
            ? `${(row.impliedProb * 100).toFixed(1)}%`
            : 'n/a';
        console.log(
          `    ${row.name.padEnd(22)} buy=${row.buy ?? 'n/a'}  →  coef ${coef}  (${prob})`
        );
        if (row.tokenId) {
          console.log(`      tokenId: ${row.tokenId}`);
        }
      }
    }
    console.log('');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
