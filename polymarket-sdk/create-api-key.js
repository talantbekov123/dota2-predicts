#!/usr/bin/env node
const { ClobClient } = require('@polymarket/clob-client');
const { Wallet } = require('@ethersproject/wallet');
const { config } = require('./config');

/**
 * create-api-key.js — derive Polymarket CLOB API credentials from wallet
 *
 * Prerequisites:
 *   cd polymarket-sdk && npm install
 *   cp .env.example .env   # set POLYMARKET_PRIVATE_KEY
 *
 * Usage:
 *   node polymarket-sdk/create-api-key.js
 *
 * Paste the printed values into polymarket-sdk/.env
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

  const signer = new Wallet(key);
  console.log('wallet:', signer.address);
  console.log('host:', config.clobBase);
  console.log('chainId:', config.chainId);
  console.log('deriving API key...\n');

  const client = new ClobClient(config.clobBase, config.chainId, signer);
  const creds = await client.createOrDeriveApiKey();

  console.log('Скопируй в polymarket-sdk/.env:\n');
  console.log(`POLYMARKET_API_KEY=${creds.key || creds.apiKey || ''}`);
  console.log(`POLYMARKET_API_SECRET=${creds.secret || creds.apiSecret || ''}`);
  console.log(
    `POLYMARKET_API_PASSPHRASE=${creds.passphrase || creds.apiPassphrase || ''}`
  );
  console.log(`\n# optional — Polymarket profile address (USDC deposit)`);
  console.log(`# POLYMARKET_FUNDER_ADDRESS=${signer.address}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
