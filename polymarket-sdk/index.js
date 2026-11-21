/**
 * polymarket-sdk — Polymarket markets, prices, and (stubbed) bets
 *
 * Read-only today. placeBet / cancelOrder throw until live CLOB trading is added.
 *
 * Usage from repo root:
 *   const pm = require('./polymarket-sdk');
 *   const hits = await pm.searchMarkets('dota');
 */

const { config, hasTradingCreds } = require('./config');
const markets = require('./markets');
const prices = require('./prices');
const orders = require('./orders');
const { createTradingClient } = require('./trading');

module.exports = {
  config,
  hasTradingCreds,
  createTradingClient,
  ...markets,
  ...prices,
  ...orders,
};
