# Strategy 5: Series underdog wins map 1, ride map 2

If the prematch series underdog wins map 1, bet that team on map 2.

Sample: 99 qualifying series, OpenDota + OddsPapi Pinnacle, 2026-09-19 to 2026-12-25. Stake: 1 unit flat. ROI = profit / units staked.

Series price: market `161`, taken at map 1 start. Map 2 price: market `1649`, taken at map 2 start.

## Algorithm

1. At map 1 start, read series winner odds.
2. Series underdog = the longer series price.
3. Keep the series only if that underdog wins map 1.
4. At map 2 start, bet 1 unit on the same team at the **map 2 winner** price.
5. Hold to the map 2 result.

This is an underdog rule. The team is the series underdog before the series, then leads 1-0.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 99 | 46 | +9.79 | **+9.9%** |
| Before 2026-11-24 | 57 | 26 | +4.55 | +8.0% |
| After 2026-11-24 | 42 | 20 | +5.24 | +12.5% |

- Hit rate: 46.5%
- Average map 2 odds: 2.39
- Worst drawdown: 9.57 units
- Profitable tournaments: 6 of 9

| Tournament | Bets | Wins | ROI |
|---|---:|---:|---:|
| DreamLeague Season 30 | 28 | 13 | +9.7% |
| PGL Wallachia Season 9 | 16 | 5 | −32.7% |
| PARI Universe | 12 | 7 | +19.9% |
| BLAST SLAM VIII | 9 | 2 | −48.2% |
| BLAST SLAM IX | 8 | 5 | +48.2% |
| EPL Masters IV | 8 | 3 | −10.2% |
| 1win Essence III | 7 | 2 | +2.9% |
| EPL Masters III | 6 | 5 | +107.9% |
| DreamLeague Division 2 Series 5 | 5 | 4 | +90.6% |

## Explanation

A series underdog that wins map 1 has already beaten the prematch favorite once. Betting them again on map 2 won 46.5% at average odds 2.39. Fair odds at 2.39 imply about 41.8%.

The edge is smaller than Strategy 2. Strategy 2 waits until the map 2 market still has the map 1 winner as underdog. This rule uses the prematch series price, so it also bets some teams that became map 2 favorites after the upset.

Holdout stayed positive. Wallachia Season 9 and BLAST SLAM VIII were the main losing events.
