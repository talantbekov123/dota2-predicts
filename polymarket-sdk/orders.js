const { hasTradingCreds } = require('./config');

/**
 * orders.js — place / cancel bet stubs
 *
 * Pipeline you described:
 *   OpenDota + OddsAPI → pick side / size → placeBet(...)
 *
 * Live posting is intentionally not implemented yet. Fill these in later
 * with @polymarket/clob-client (createAndPostOrder) once creds are ready.
 */

function stub(name, payload) {
  const err = new Error(
    `[polymarket-sdk] ${name} is a stub — live orders not wired yet. ` +
      `Pass tokenId/side/size from your OpenDota+OddsAPI signal; implement with CLOB client next.`
  );
  err.code = 'POLYMARKET_ORDER_STUB';
  err.payload = payload;
  err.hasTradingCreds = hasTradingCreds();
  throw err;
}

/**
 * Place a market bet (stub).
 *
 * @param {{
 *   tokenId: string,
 *   side: 'BUY'|'SELL',
 *   price: number,
 *   size: number,
 *   tickSize?: string,
 *   negRisk?: boolean,
 *   orderType?: string,
 * }} params
 */
async function placeBet(params) {
  if (!params?.tokenId) throw new Error('placeBet: tokenId required');
  if (!params?.side) throw new Error('placeBet: side required (BUY|SELL)');
  if (params.price == null) throw new Error('placeBet: price required');
  if (params.size == null) throw new Error('placeBet: size required');
  return stub('placeBet', params);
}

/**
 * Cancel an open order (stub).
 * @param {string} orderId
 */
async function cancelOrder(orderId) {
  if (!orderId) throw new Error('cancelOrder: orderId required');
  return stub('cancelOrder', { orderId });
}

/**
 * List open orders (stub).
 * @param {{ market?: string }} [params]
 */
async function listOpenOrders(params = {}) {
  return stub('listOpenOrders', params);
}

module.exports = {
  placeBet,
  cancelOrder,
  listOpenOrders,
};
