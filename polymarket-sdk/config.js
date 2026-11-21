const fs = require('fs');
const path = require('path');

/**
 * config.js — Polymarket env + endpoints
 *
 * Load .env from polymarket-sdk/.env (optional). Read-only calls work
 * without credentials. Place-bet stubs will need the wallet + API keys later.
 */

const ENV_PATH = path.join(__dirname, '.env');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const text = fs.readFileSync(filePath, 'utf8');
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(ENV_PATH);

const config = {
  gammaBase: process.env.POLYMARKET_GAMMA_HOST || 'https://gamma-api.polymarket.com',
  clobBase: process.env.POLYMARKET_CLOB_HOST || 'https://clob.polymarket.com',
  chainId: Number(process.env.POLYMARKET_CHAIN_ID || 137),
  /** Polygon wallet private key (hex). Needed only when place-bet is wired. */
  privateKey: process.env.POLYMARKET_PRIVATE_KEY || '',
  /** Polymarket profile / funder address (where USDC lives). */
  funderAddress: process.env.POLYMARKET_FUNDER_ADDRESS || '',
  /** CLOB API credentials (createOrDerive later). */
  apiKey: process.env.POLYMARKET_API_KEY || '',
  apiSecret: process.env.POLYMARKET_API_SECRET || '',
  apiPassphrase: process.env.POLYMARKET_API_PASSPHRASE || '',
  /**
   * 0 = browser wallet, 1 = Magic/email login.
   * See @polymarket/clob-client docs when enabling live orders.
   */
  signatureType: Number(process.env.POLYMARKET_SIGNATURE_TYPE || 0),
};

function hasTradingCreds() {
  return Boolean(
    config.privateKey &&
      config.apiKey &&
      config.apiSecret &&
      config.apiPassphrase
  );
}

module.exports = { config, hasTradingCreds, ENV_PATH };
