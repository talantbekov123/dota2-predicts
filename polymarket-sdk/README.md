# polymarket-sdk

Polymarket markets + prices for this repo. **Read-only** for now; `placeBet` / `cancelOrder` are stubs until you wire live CLOB trading.

Intended pipeline:

1. OpenDota match data  
2. OddsAPI / your edge signal  
3. Polymarket market + price lookup (this folder)  
4. `placeBet(...)` later with wallet + API creds  

## Setup

```bash
cp polymarket-sdk/.env.example polymarket-sdk/.env
# set POLYMARKET_PRIVATE_KEY, then:
cd polymarket-sdk && npm install
node create-api-key.js
# paste printed API_KEY / SECRET / PASSPHRASE into .env
```

Read-only market/price calls need no npm install (Node `fetch`).
`create-api-key.js` needs `@polymarket/clob-client`.

## Usage

```js
const pm = require('./polymarket-sdk');

const hits = await pm.searchMarkets('Team Liquid vs Falcons');
const market = await pm.getMarket(hits.events[0].markets[0].id);
const parsed = pm.parseMarketTokens(market);
const prices = await pm.getMarketPrices(parsed);

// after your OpenDota + OddsAPI decision:
// await pm.placeBet({ tokenId, side: 'BUY', price, size }); // stub today
```

## CLI smoke test

```bash
node polymarket-sdk/example.js
node polymarket-sdk/example.js "dota"
node polymarket-sdk/example.js --slug some-market-slug
```

## Env

| Variable | Needed for |
|---|---|
| (none) | search / list / prices |
| `POLYMARKET_PRIVATE_KEY` | future live orders |
| `POLYMARKET_FUNDER_ADDRESS` | future live orders |
| `POLYMARKET_API_KEY` / `_SECRET` / `_PASSPHRASE` | future live orders |
