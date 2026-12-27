# Strategy 9: Series favorite when map price disagrees

If the map favorite and the series favorite are different teams, bet the series favorite on the map.

Sample: 90 maps. Stake: 1 unit flat. ROI = profit / units staked.

Both prices are taken at map start. Map markets: `1647` / `1649` / `1651`. Series market: `161`.

## Algorithm

1. At map start, mark the map favorite as the shorter map-winner price.
2. At the same time, mark the series favorite as the shorter series-winner price.
3. Keep the map only if those two favorites are different teams.
4. Bet 1 unit on the series favorite at the map-winner price.
5. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 90 | 46 | +16.05 | **+17.8%** |
| Before 2026-11-24 | 47 | 25 | +9.53 | +20.3% |
| After 2026-11-24 | 43 | 21 | +6.52 | +15.2% |

- Hit rate: 51.1%
- Average odds: 2.28
- Worst drawdown: 7 units
- Profitable tournaments: 6 of 9

## Explanation

When the map market and the series market pick different favorites at map start, the series favorite won the map 51.1% of the time at average odds 2.28. Fair odds at 2.28 imply about 44%. Holdout stayed positive.
