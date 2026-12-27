# Strategy 2: Upset continuation on map 2

If the map 1 winner is still the map 2 underdog, bet that team on map 2.

Sample: 92 qualifying series, OpenDota + OddsPapi Pinnacle map-winner odds, 2026-09-19 to 2026-12-25. Stake: 1 unit flat. ROI = profit / units staked.

Market: `1649` Second Map Winner.

## Algorithm

1. Record the map 1 winner.
2. At map 2 start, read both map 2 winner prices.
3. Keep the series only if the map 1 winner has the **longer** map 2 price.
4. Bet 1 unit on the map 1 winner at that map 2 price.
5. Hold to the map 2 result.

The map 1 winner does not have to be the prematch favorite. The filter is the map 2 price: the market still rates them as the underdog after they won map 1.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 92 | 45 | +15.55 | **+16.9%** |
| Before 2026-11-24 | 51 | 25 | +9.30 | +18.2% |
| After 2026-11-24 | 41 | 20 | +6.24 | +15.2% |

- Hit rate: 48.9%
- Average odds: 2.45
- Worst drawdown: 6.03 units
- 2% of bank from $1,000: **$1,326**, max drawdown 11.7%
- Profitable tournaments: 7 of 9

| Tournament | Bets | Wins | ROI |
|---|---:|---:|---:|
| DreamLeague Season 30 | 28 | 13 | +9.7% |
| PGL Wallachia Season 9 | 13 | 6 | −3.0% |
| PARI Universe | 10 | 5 | +10.4% |
| BLAST SLAM VIII | 9 | 2 | −48.2% |
| BLAST SLAM IX | 8 | 5 | +48.2% |
| 1win Essence III | 7 | 3 | +33.6% |
| EPL Masters IV | 7 | 3 | +2.6% |
| DreamLeague Division 2 Series 5 | 5 | 4 | +90.6% |
| EPL Masters III | 5 | 4 | +111.6% |

## Explanation

A map 1 win that does not make the team the map 2 favorite is often an upset. In this sample those teams won map 2 48.9% of the time at average odds 2.45. A fair coin at 2.45 would win about 40.8%. The extra wins are the edge.

The related rule "series underdog won map 1, bet them on map 2" made +9.9% on 99 bets. Upset continuation is the cleaner version, because it uses the live map 2 price instead of the prematch series price.

Holdout stayed positive. BLAST SLAM VIII was the large losing tournament, so the edge is not uniform.
