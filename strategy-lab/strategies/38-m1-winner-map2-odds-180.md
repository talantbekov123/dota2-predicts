# Strategy 38: Map 1 winner on map 2, odds 1.80 or higher

If the map 1 winner is 1.80 or longer on map 2, bet that team on map 2.

Sample: 103 series. Stake: 1 unit flat. ROI = profit / units staked. Market: `1649`.

## Algorithm

1. Record the map 1 winner.
2. At map 2 start, read that team's map 2 winner price.
3. Keep the series only if that price is 1.80 or higher.
4. Bet 1 unit on the map 1 winner.
5. Hold to the map 2 result.

This uses map 2 odds and settles on the map 2 result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 103 | 51 | +15.62 | **+15.2%** |
| Before 2026-11-24 | 54 | 26 | +8.20 | +15.2% |
| After 2026-11-24 | 49 | 25 | +7.43 | +15.2% |

- Hit rate: 49.5%
- Average odds: 2.38
- Worst drawdown: 7.03 units
- Profitable tournaments: 6 of 9

## Explanation

When the map 1 winner is still 1.80 or longer on map 2, they won map 2 49.5% of the time at average odds 2.38. Fair odds at 2.38 imply about 42%. Train and holdout ROI are both +15.2%. This is the correctly settled map 2 follow-up to the map 1 loser idea.
