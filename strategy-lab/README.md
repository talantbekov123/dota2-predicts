# Strategy Lab

Separate server for running and testing prediction strategies.

## Agent task

Goal: measure the Pinnacle favorite-comeback pattern on **50 valid favorites**.

API:
- Use OddsPapi key already configured in `comeback.js` / `ODDSPAPI_KEY`.
- Sport is Dota only (`sportId=16`).
- Bookmaker slug is `pinnacle+30`. Plain `pinnacle` is not available on this key.
- Live `/odds` is not available. Use `/historical-odds` for prematch and in-match prices.
- Respect rate limits: historical odds about 3s, scores about 0.5s.

Scope:
- Scan finished Dota fixtures newest first.
- Keep going until **50 valid favorites** are found, or fixtures run out.
- A valid favorite has Pinnacle history, live in-match odds, closing odds `<= 1.35`, and a known winner.
- Analyze **only those 50 favorites**. Ignore games with no Pinnacle line and games that are not 1.35 favorites.

For each candidate game:
1. Load fixture teams, start time, tournament, fixtureId.
2. Load Pinnacle moneyline history when it exists (`market 161`, outcomes `161`/`162`).
3. Closing odds = last price before series start.
4. Favorite = side with closing odds `<= 1.35`.
5. Live max = highest price for that favorite after start.
6. Drift = favorite live max `>= 2.00`.
7. Winner from `/scores` series result.

Two values to report:
1. How often a `1.35` favorite loses the early game, proxied by live odds drifting to `2.00+`.
2. After that drift, how often the original favorite still wins.

Storage:
- `data/comeback-cache.json` stores raw historical odds and scores. Reuse cache and skip repeat API calls.
- `data/comeback-favorites50.json` stores the analyzed 50-favorite result.

UI:
- Show summary cards and charts for the two values.
- Show the 50 favorite cards, with a filter for drift to `2+`.

Done when:
- Scan finds 50 valid favorites, or reports how many it could find.
- Both JSON files are written.
- README/UI show the two summary values from those favorites.

```bash
cd strategy-lab
node server.js
```

Open http://localhost:3010

## Pinnacle comeback test

```bash
node run_comeback.js
```

Or click **Scan until 50 favorites** in the UI.

Two values this test is for:

1. How often a favorite at **1.35 or shorter** loses the early game, shown by live odds drifting to **2.00+**.
2. After that drift, how often the original favorite **still wins** the match.

Latest scan (`2026-12-25T14:05:33.648Z`):
- Valid favorites analyzed: **50**
- Fixtures checked: **425**
- Favorite win rate: **37/50 = 74%**
- Value 1, early trouble / drift to `2+`: **17/50 = 34%**
- Value 2, favorite still won after drift: **4/17 = 23.5%**
