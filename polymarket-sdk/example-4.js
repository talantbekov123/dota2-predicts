#!/usr/bin/env node
const pm = require('./index');

/**
 * example-4.js — bet on a market by marketId + team + $ amount
 *
 * Dry-run (default, no money):
 *   node polymarket-sdk/example-4.js <marketId> "<team>" <amountUsd>
 *
 * Live bet (spends pUSD):
 *   node polymarket-sdk/example-4.js <marketId> "<team>" <amountUsd> --confirm
 *
 * Notes:
 *   - Uses FAK by default (partial fill ok). Pass --fok for all-or-nothing.
 *   - Sports markets return "delayed" first; script waits up to ~90s for MATCHED.
 *   - Markets often require min ~5 shares → amount must be large enough
 *     (e.g. price 0.50 → need about $2.50+).
 *
 * Use marketId from example-2 (NOT eventId).
 */

function usage() {
  console.log(`Usage:
  node polymarket-sdk/example-4.js <marketId> "<team>" <amountUsd> [--confirm] [--fok]

  --confirm   actually place the order (default is dry-run)
  --fok       Fill-Or-Kill (default is FAK = partial ok)
`);
}

async function main() {
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith('--')));

  if (args.length < 3) {
    usage();
    process.exit(1);
  }

  const [marketId, team, amountRaw] = args;
  const amountUsd = Number(amountRaw);
  const confirm = flags.has('--confirm');
  const orderType = flags.has('--fok') ? 'FOK' : 'FAK';

  if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
    console.error('amountUsd must be a positive number');
    process.exit(1);
  }

  console.log(confirm ? 'LIVE BET' : 'DRY RUN (add --confirm to spend pUSD)');
  console.log({ marketId, team, amountUsd, orderType });
  console.log('');

  const result = await pm.placeMarketBet({
    marketId,
    team,
    amountUsd,
    dryRun: !confirm,
    orderType,
  });

  console.log('preview:');
  console.log(JSON.stringify(result.preview, null, 2));

  if (result.dryRun) {
    console.log('\nNo order sent. Re-run with --confirm to place.');
    if (result.preview?.minUsdSuggested) {
      console.log(
        `Tip: min ~${result.preview.minShares} shares → about $${result.preview.minUsdSuggested}+ at current price.`
      );
    }
    return;
  }

  console.log('\nresponse:');
  console.log(JSON.stringify(result.response, null, 2));

  if (result.settlement) {
    console.log('\nsettlement:');
    console.log(JSON.stringify(result.settlement, null, 2));
    if (result.settlement.filled) {
      console.log(
        `\nFilled: ${result.settlement.sizeMatched} shares` +
          (result.settlement.avgPrice != null
            ? ` @ ${result.settlement.avgPrice}`
            : '')
      );
    } else {
      console.log(
        '\nNot confirmed in poll window. Check Polymarket Activity — delayed sports fills often complete anyway.'
      );
    }
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
