# Strategy 39: Map 1 lasted 45+ minutes, ride the winner

If map 1 lasted 45 minutes or longer, bet the map 1 winner on map 2.

Sample: 100 series. Stake: 1 unit flat. ROI = profit / units staked. Market: `1649`.

## Algorithm

1. After map 1, keep the series only if map 1 duration is at least 45 minutes.
2. At map 2 start, bet 1 unit on the map 1 winner at the map 2 winner price.
3. Hold to the map 2 result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 100 | 60 | +13.13 | **+13.1%** |
| Before 2026-11-24 | 52 | 34 | +12.21 | +23.5% |
| After 2026-11-24 | 48 | 26 | +0.92 | +1.9% |

- Hit rate: 60.0%
- Average odds: 1.94
- Worst drawdown: 7.90 units
- Profitable tournaments: 6 of 9

## Explanation

After a long map 1, the winner won map 2 60% of the time at average odds 1.94. Full-sample ROI is +13.1%, but the holdout is only +1.9%. The first half carried most of the profit. This is a weaker follow-up than Strategy 38.
