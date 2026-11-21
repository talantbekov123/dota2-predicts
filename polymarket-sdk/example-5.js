#!/usr/bin/env node
const { createTradingClient } = require('./trading');

/**
 * example-5.js — show recent fills / open orders (to verify bets)
 *
 * Usage:
 *   node polymarket-sdk/example-5.js
 */

async function main() {
  const { client, address } = createTradingClient();
  console.log('signer:', address);
  console.log('');

  const open = await client.getOpenOrders({});
  console.log('open orders:', Array.isArray(open) ? open.length : open);
  if (Array.isArray(open) && open.length) {
    console.log(JSON.stringify(open.slice(0, 5), null, 2));
  }

  const trades = await client.getTrades({}, true);
  console.log('\nrecent trades:', (trades || []).length);
  for (const t of (trades || []).slice(0, 8)) {
    console.log(
      `- ${t.outcome} ${t.side} size=${t.size} @ ${t.price} status=${t.status} order=${String(t.taker_order_id || '').slice(0, 12)}…`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
