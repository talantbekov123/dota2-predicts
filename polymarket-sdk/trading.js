const { ClobClient, Chain, SignatureTypeV2 } = require('@polymarket/clob-client-v2');
const { createWalletClient, http } = require('viem');
const { privateKeyToAccount } = require('viem/accounts');
const { polygon } = require('viem/chains');
const { config, hasTradingCreds } = require('./config');

/**
 * trading.js — authenticated CLOB v2 client from .env
 */

function normalizeKey(privateKey) {
  return (privateKey.startsWith('0x') ? privateKey : `0x${privateKey}`);
}

function mapSignatureType(value) {
  const n = Number(value);
  if (n === SignatureTypeV2.POLY_PROXY) return SignatureTypeV2.POLY_PROXY;
  if (n === SignatureTypeV2.POLY_GNOSIS_SAFE) return SignatureTypeV2.POLY_GNOSIS_SAFE;
  if (n === SignatureTypeV2.POLY_1271) return SignatureTypeV2.POLY_1271;
  return SignatureTypeV2.EOA;
}

function createTradingClient(signatureType = config.signatureType) {
  if (!config.privateKey) {
    throw new Error('Нет POLYMARKET_PRIVATE_KEY в .env');
  }
  if (!hasTradingCreds()) {
    throw new Error(
      'Нет API creds. Сначала: node polymarket-sdk/create-api-key.js'
    );
  }

  const account = privateKeyToAccount(normalizeKey(config.privateKey));
  const signer = createWalletClient({
    account,
    chain: polygon,
    transport: http(),
  });

  const creds = {
    key: config.apiKey,
    secret: config.apiSecret,
    passphrase: config.apiPassphrase,
  };

  const mappedType = mapSignatureType(signatureType);
  const client = new ClobClient({
    host: config.clobBase,
    chain: Chain.POLYGON,
    signer,
    creds,
    signatureType: mappedType,
    funderAddress: config.funderAddress || undefined,
  });

  return {
    client,
    signer,
    address: account.address,
    signatureType: mappedType,
  };
}

module.exports = { createTradingClient, normalizeKey, mapSignatureType };
