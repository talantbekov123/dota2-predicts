#!/usr/bin/env node
const { AssetType } = require('@polymarket/clob-client-v2');
const { config } = require('./config');
const { createTradingClient } = require('./trading');

/**
 * example-3.js — check Polymarket trading balance (pUSD collateral)
 *
 * MetaMask + Polymarket proxy usually needs:
 *   POLYMARKET_SIGNATURE_TYPE=2
 *
 * Usage:
 *   node polymarket-sdk/example-3.js
 */

async function readCollateral(client) {
  try {
    await client.updateBalanceAllowance({ asset_type: AssetType.COLLATERAL });
  } catch {
    // ignore
  }
  const bal = await client.getBalanceAllowance({
    asset_type: AssetType.COLLATERAL,
  });
  const raw = bal?.balance != null ? String(bal.balance) : '0';
  return { bal, amount: Number(raw) / 1e6 };
}

async function main() {
  const preferred = config.signatureType;
  const { client, address, signatureType } = createTradingClient(preferred);

  console.log('signer (MetaMask):', address);
  console.log('funder (profile): ', config.funderAddress || '(same as signer)');
  console.log('signatureType:    ', signatureType, `(env ${preferred})`);
  console.log('host:             ', config.clobBase);
  console.log('');

  let { bal, amount } = await readCollateral(client);

  if (amount === 0 && config.funderAddress) {
    console.log('Balance 0 with type', preferred, '— trying 2 / 1 / 0 / 3...\n');
    for (const t of [2, 1, 0, 3]) {
      if (t === preferred) continue;
      try {
        const probe = createTradingClient(t);
        const got = await readCollateral(probe.client);
        console.log(`  type ${t}: ${got.amount.toFixed(6)} pUSD`);
        if (got.amount > 0) {
          amount = got.amount;
          bal = got.bal;
          console.log(
            `\n→ Use this in .env:\nPOLYMARKET_SIGNATURE_TYPE=${t}\n`
          );
          break;
        }
      } catch (err) {
        console.log(`  type ${t}: error ${err.message}`);
      }
    }
  }

  console.log('Collateral balance (pUSD):', amount.toFixed(6));
  console.log('\nraw response:', bal);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
