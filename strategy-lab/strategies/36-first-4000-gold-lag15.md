# Strategy 36: First 4,000 gold lead, wait 15 extra minutes

Same signal as Strategy 28, but bet 15 minutes later.

Sample: 324 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. From minute 10 onward, find the first minute where one team leads by at least 4,000 gold.
2. Wait 15 extra minutes, then wait 2 more minutes.
3. Take the original gold leader's live map-winner price, with the same freshness check as Strategy 29.
4. Skip the map if it ends before the delayed bet time.
5. Bet 1 unit on the original gold leader.
6. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 324 | 239 | −20.92 | **−6.5%** |
| Before 2026-11-24 | 192 | 141 | −11.27 | −5.9% |
| After 2026-11-24 | 132 | 98 | −9.64 | −7.3% |

- Hit rate: 73.8%
- Average odds: 1.33
- Worst drawdown: 25.69 units
- Profitable tournaments: 3 of 9

## Explanation

After 15 extra minutes, average odds on the gold leader fall to 1.33. The 73.8% hit rate no longer covers that price. Both halves lost money. This file is the lag check for Strategy 28: the gold edge depends on betting before the live price fully catches up.
