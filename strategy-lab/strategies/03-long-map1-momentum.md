# Strategy 3: Long map 1 momentum

If map 1 lasted 40 minutes or more, bet the map 1 winner on map 2.

Sample: 149 qualifying series, OpenDota duration + OddsPapi Pinnacle map 2 winner odds, 2026-09-19 to 2026-12-25. Stake: 1 unit flat. ROI = profit / units staked.

Market: `1649` Second Map Winner.

## Algorithm

1. After map 1, read the OpenDota map duration.
2. Keep the series only if map 1 lasted **40 minutes or more**.
3. At map 2 start, take the map 2 winner price of the map 1 winner.
4. Bet 1 unit on the map 1 winner.
5. Hold to the map 2 result.

No favorite filter. A long map 1 winner can be the map 2 favorite or the map 2 underdog.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 149 | 90 | +14.10 | **+9.5%** |
| Before 2026-11-24 | 80 | 49 | +8.28 | +10.4% |
| After 2026-11-24 | 69 | 41 | +5.82 | +8.4% |

- Hit rate: 60.4%
- Average odds: 1.90
- Worst drawdown: 7.94 units
- 2% of bank from $1,000: **$1,286**, max drawdown 15.0%
- Profitable tournaments: 7 of 9

| Tournament | Bets | Wins | ROI |
|---|---:|---:|---:|
| DreamLeague Season 30 | 51 | 31 | +7.6% |
| PGL Wallachia Season 9 | 22 | 15 | +16.1% |
| BLAST SLAM VIII | 20 | 7 | −39.3% |
| PARI Universe | 17 | 11 | −1.2% |
| BLAST SLAM IX | 10 | 6 | +17.9% |
| EPL Masters IV | 10 | 6 | +13.3% |
| 1win Essence III | 8 | 3 | +10.2% |
| EPL Masters III | 6 | 6 | +105.4% |
| DreamLeague Division 2 Series 5 | 5 | 5 | +89.6% |

Nearby duration cuts:

| Map 1 length | Bets | ROI |
|---|---:|---:|
| ≥ 35 min | 218 | +2.6% |
| ≥ 40 min | 149 | +9.5% |
| ≥ 45 min | 100 | +13.1% |

## Explanation

A 40-minute map 1 is a long, contested game. In this sample the winner of that map won map 2 60.4% of the time at average odds 1.90. Fair odds at 1.90 imply about 52.6%. The extra wins are the edge.

The 35-minute cut is weaker, so the rule needs a truly long first map. BLAST SLAM VIII lost 39.3%, so the pattern is not stable in every event. Holdout stayed positive.
