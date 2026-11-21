#!/usr/bin/env node
const { ClobClient, Chain } = require('@polymarket/clob-client-v2');
const { createWalletClient, http } = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { polygon } = require('viem/chains');
const { config } = require('./config');

/**
 * create-api-key.js — derive Polymarket CLOB API credentials from wallet
 *
 * Usage:
 *   node polymarket-sdk/create-api-key.js
 */

async function main() {
  if (!config.privateKey) {
    console.error(
      'Нет POLYMARKET_PRIVATE_KEY. Скопируй .env.example → .env и вставь ключ.'
    );
    process.exit(1);
  }

  const key = config.privateKey.startsWith('0x')
    ? config.privateKey
    : `0x${config.privateKey}`;

  const account = privateKeyToAccount(key);
  const signer = createWalletClient({
    account,
    chain: polygon,
    transport: http(),
  });

  console.log('wallet:', account.address);
  console.log('host:', config.clobBase);
  console.log('deriving API key...\n');

  const client = new ClobClient({
    host: config.clobBase,
    chain: Chain.POLYGON,
    signer,
  });
  const creds = await client.createOrDeriveApiKey();

  console.log('Скопируй в polymarket-sdk/.env:\n');
  console.log(`POLYMARKET_API_KEY=${creds.key || creds.apiKey || ''}`);
  console.log(`POLYMARKET_API_SECRET=${creds.secret || creds.apiSecret || ''}`);
  console.log(
    `POLYMARKET_API_PASSPHRASE=${creds.passphrase || creds.apiPassphrase || ''}`
  );
  console.log(`\n# MetaMask proxy → usually 2`);
  console.log(`# POLYMARKET_SIGNATURE_TYPE=2`);
  console.log(`# POLYMARKET_FUNDER_ADDRESS=<your polymarket profile address>`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
