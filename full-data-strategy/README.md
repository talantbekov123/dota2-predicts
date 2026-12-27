# Full data strategy

OpenDota match dump for 2026 Liquipedia Tier 1, Tier 2, and Tier 3 main events.

Qualifiers are excluded. Existing full match JSON was copied from `strategy backtest` and the root `matches-cache.json` when the match id was already stored. Strategy Lab only has slim gold/XP maps, so those files were not used as full match JSON. Missing matches were fetched from OpenDota.

```bash
cd full-data-strategy
node fetch-matches.js
```

## Current dump

- Year window: 2026-01-01 through 2026-12-26
- Matches saved: **5657 / 5657**
- Tier 1: **1909**
- Tier 2: **931**
- Tier 3: **2817**
- Tournaments in catalog: 52, of which 51 have OpenDota maps

Outputs:

- `data/matches/{match_id}.json` full OpenDota match details
- `data/matches-index.json` match list with tournament and Liquipedia tier
- `data/tournaments.json` tournament match counts
- `data/fetch-progress.json` fetch status
- `data/summary.json` totals by tier
- `tournaments.json` source catalog of league ids and tiers

## OpenDota gaps

These 2026 Tier 3 events are known from Liquipedia, but OpenDota currently has no 2026 maps for them:

- Lunar Horse Trophy 7 / 8 (`Horse Trophy`, league 19937)
- 1xBet Choco Cup
- WINLINE Star Series Season 2 and Season 3
- BetBoom Streamers Battle 14
- 1win Streamers League #2
- European Pro League / EPL SEA / EPL Championship 2026-2027 season leagues

Tier 4 leagues such as Ultras Dota Pro League and Destiny League are excluded. Separate qualifier leagues are also excluded.
