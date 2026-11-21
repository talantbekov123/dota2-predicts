const { Side, OrderType, AssetType } = require('@polymarket/clob-client-v2');
const { hasTradingCreds } = require('./config');
const { createTradingClient } = require('./trading');
const { getMarket, parseMarketTokens, listEvents } = require('./markets');
const { getPrice, getOrderBook } = require('./prices');

/**
 * orders.js — live Polymarket bets via CLOB v2
 */

function normalizeName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findOutcome(parsed, team) {
  const want = normalizeName(team);
  const outcomes = parsed.outcomes || [];
  const hit =
    outcomes.find((o) => normalizeName(o.name) === want) ||
    outcomes.find((o) => normalizeName(o.name).includes(want)) ||
    outcomes.find((o) => want.includes(normalizeName(o.name)));
  if (!hit?.tokenId) {
    const names = outcomes.map((o) => o.name).join(' | ');
    throw new Error(`Team/outcome not found: "${team}". Available: ${names}`);
  }
  return hit;
}

async function tryExplainEventId(id) {
  try {
    const events = await listEvents({ id, limit: 1 });
    const event = Array.isArray(events) ? events[0] : null;
    if (!event) return null;
    const open = (event.markets || []).filter((m) => m && !m.closed);
    const lines = open.slice(0, 8).map((m) => `  marketId ${m.id}  ${m.question}`);
    return {
      title: event.title,
      openMarkets: open,
      hint:
        `"${id}" looks like an eventId (${event.title}). ` +
        `example-4 needs a marketId.\nOpen markets:\n${lines.join('\n') || '  (none open)'}`,
    };
  } catch {
    return null;
  }
}

/**
 * Resolve marketId + team → token + live buy price.
 * @param {string} marketId
 * @param {string} team
 */
async function resolveBetTarget(marketId, team) {
  let market;
  try {
    market = await getMarket(String(marketId));
  } catch (err) {
    const asEvent = await tryExplainEventId(marketId);
    if (asEvent) throw new Error(asEvent.hint);
    throw err;
  }

  if (market.closed) {
    const asEvent = await tryExplainEventId(marketId);
    if (asEvent?.openMarkets?.length) {
      throw new Error(
        `Market/id ${marketId} is closed.\n${asEvent.hint}`
      );
    }
    throw new Error(
      `Market ${marketId} is closed. Use a marketId from: node polymarket-sdk/example-2.js`
    );
  }

  const parsed = parseMarketTokens(market);
  const outcome = findOutcome(parsed, team);
  const quote = await getPrice(outcome.tokenId, 'BUY');
  return {
    market,
    parsed,
    outcome,
    buyPrice: quote.price,
    negRisk: Boolean(market.negRisk),
  };
}

/**
 * Market BUY: spend `amountUsd` pUSD on a team in a market.
 *
 * Sports markets often return status "delayed" first (match delay).
 * Settlement is polled via getOrder + getTrades.
 */
async function placeMarketBet(params) {
  const marketId = params?.marketId;
  const team = params?.team;
  let amountUsd = Number(params?.amountUsd);
  const dryRun = Boolean(params?.dryRun);
  // FAK is more reliable for live sports books than FOK
  const orderType = params?.orderType === 'FOK' ? OrderType.FOK : OrderType.FAK;

  if (!marketId) throw new Error('placeMarketBet: marketId required');
  if (!team) throw new Error('placeMarketBet: team required');
  if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
    throw new Error('placeMarketBet: amountUsd must be > 0');
  }
  if (!hasTradingCreds()) {
    throw new Error('Missing trading creds in .env');
  }

  const target = await resolveBetTarget(marketId, team);
  if (target.buyPrice == null || target.buyPrice <= 0) {
    throw new Error('No BUY price / order book for this outcome');
  }

  const book = await getOrderBook(target.outcome.tokenId);
  const minShares = Number(book?.min_order_size || 5);
  const approxShares = amountUsd / target.buyPrice;
  const minUsd = Number((minShares * target.buyPrice * 1.02).toFixed(4)); // small buffer

  if (approxShares + 1e-9 < minShares) {
    throw new Error(
      `Amount too small for this market. ` +
        `Need at least ~${minShares} shares (min_order_size). ` +
        `At buy≈${target.buyPrice} that is about $${minUsd}+. ` +
        `You passed $${amountUsd} (~${approxShares.toFixed(2)} shares).`
    );
  }

  const preview = {
    marketId: String(marketId),
    question: target.parsed.question,
    team: target.outcome.name,
    tokenId: target.outcome.tokenId,
    amountUsd,
    buyPrice: target.buyPrice,
    approxShares: Number(approxShares.toFixed(4)),
    minShares,
    minUsdSuggested: minUsd,
    negRisk: target.negRisk,
    orderType: orderType === OrderType.FOK ? 'FOK' : 'FAK',
    dryRun,
  };

  if (dryRun) {
    return { ok: true, dryRun: true, preview, response: null, settlement: null };
  }

  const { client } = createTradingClient();
  try {
    await client.updateBalanceAllowance({ asset_type: AssetType.COLLATERAL });
  } catch {
    // continue
  }

  const tickSize = await client.getTickSize(target.outcome.tokenId);
  let negRisk = target.negRisk;
  try {
    if (typeof client.getNegRisk === 'function') {
      negRisk = await client.getNegRisk(target.outcome.tokenId);
    }
  } catch {
    // keep gamma flag
  }

  // Do NOT pass price — SDK walks the book (passing a stale ask causes bad fills / misses)
  const response = await client.createAndPostMarketOrder(
    {
      tokenID: target.outcome.tokenId,
      amount: amountUsd,
      side: Side.BUY,
      orderType,
    },
    { tickSize, negRisk },
    orderType
  );

  const settlement = await waitForOrderFill(client, response, {
    timeoutMs: params.timeoutMs ?? 90000,
    intervalMs: params.intervalMs ?? 2000,
  });

  return { ok: true, dryRun: false, preview, response, settlement };
}

/**
 * Poll order + trades after a "delayed" sports-market response.
 * Delayed can take many seconds before MATCHED shows up.
 */
async function waitForOrderFill(client, response, opts = {}) {
  const orderID = response?.orderID || response?.orderId || response?.id;
  if (!orderID) {
    return { status: 'unknown', reason: 'no orderID in response', order: null, trades: [] };
  }

  const timeoutMs = opts.timeoutMs ?? 90000;
  const intervalMs = opts.intervalMs ?? 2000;
  const deadline = Date.now() + timeoutMs;

  let order = null;
  let trades = [];

  while (Date.now() < deadline) {
    try {
      order = await client.getOrder(orderID);
    } catch {
      order = null;
    }

    try {
      const page = await client.getTrades({}, true);
      trades = (page || []).filter((t) => t.taker_order_id === orderID);
    } catch {
      trades = [];
    }

    const matched = order?.size_matched != null ? Number(order.size_matched) : 0;
    const status = String(order?.status || '').toUpperCase();
    const tradeConfirmed = trades.some((t) =>
      ['CONFIRMED', 'MATCHED', 'MINED'].includes(String(t.status || '').toUpperCase())
    );

    if (matched > 0 || status === 'MATCHED' || tradeConfirmed) {
      const fillSize =
        matched ||
        trades.reduce((s, t) => s + Number(t.size || 0), 0);
      const fillPrice = trades[0]?.price != null ? Number(trades[0].price) : null;
      return {
        status: status || (tradeConfirmed ? 'MATCHED' : 'filled'),
        order,
        trades,
        sizeMatched: fillSize,
        avgPrice: fillPrice,
        filled: true,
        tx: trades[0]?.transaction_hash || null,
      };
    }

    if (['CANCELLED', 'CANCELED', 'DEAD'].includes(status)) {
      return {
        status: status.toLowerCase(),
        order,
        trades,
        sizeMatched: matched,
        filled: false,
        reason: 'order cancelled / dead after delay',
      };
    }

    await new Promise((r) => setTimeout(r, intervalMs));
  }

  try {
    order = await client.getOrder(orderID);
  } catch {
    order = null;
  }
  try {
    const page = await client.getTrades({}, true);
    trades = (page || []).filter((t) => t.taker_order_id === orderID);
  } catch {
    trades = [];
  }

  const matched = order?.size_matched != null ? Number(order.size_matched) : 0;
  const filled = matched > 0 || trades.length > 0;

  return {
    status: String(order?.status || response?.status || 'timeout'),
    order,
    trades,
    sizeMatched: matched || trades.reduce((s, t) => s + Number(t.size || 0), 0),
    filled,
    reason: filled
      ? null
      : 'timeout — sports match delay can be long; check Polymarket Activity (orders may already be filled)',
  };
}

async function placeBet(params) {
  if (!params?.tokenId) throw new Error('placeBet: tokenId required');
  if (!params?.side) throw new Error('placeBet: side required (BUY|SELL)');
  if (params.price == null) throw new Error('placeBet: price required');
  if (params.size == null) throw new Error('placeBet: size required');
  if (!hasTradingCreds()) throw new Error('Missing trading creds in .env');

  const dryRun = Boolean(params.dryRun);
  const side = String(params.side).toUpperCase() === 'SELL' ? Side.SELL : Side.BUY;
  const preview = {
    tokenId: params.tokenId,
    side: side === Side.SELL ? 'SELL' : 'BUY',
    price: Number(params.price),
    size: Number(params.size),
    dryRun,
  };

  if (dryRun) return { ok: true, dryRun: true, preview, response: null };

  const { client } = createTradingClient();
  const tickSize =
    params.tickSize || (await client.getTickSize(params.tokenId));
  let negRisk = params.negRisk != null ? Boolean(params.negRisk) : false;
  try {
    if (typeof client.getNegRisk === 'function') {
      negRisk = await client.getNegRisk(params.tokenId);
    }
  } catch {
    // keep provided
  }

  const response = await client.createAndPostOrder(
    {
      tokenID: params.tokenId,
      price: Number(params.price),
      side,
      size: Number(params.size),
    },
    { tickSize, negRisk },
    OrderType.GTC
  );

  return { ok: true, dryRun: false, preview, response };
}

async function cancelOrder(orderId) {
  if (!orderId) throw new Error('cancelOrder: orderId required');
  const { client } = createTradingClient();
  return client.cancelOrder({ orderID: orderId });
}

async function listOpenOrders(params = {}) {
  const { client } = createTradingClient();
  return client.getOpenOrders(params);
}

module.exports = {
  placeBet,
  placeMarketBet,
  resolveBetTarget,
  waitForOrderFill,
  cancelOrder,
  listOpenOrders,
};
