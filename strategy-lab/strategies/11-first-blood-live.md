# Strategy 11: First blood live

After first blood, bet the team that got it.

Sample: 146 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. Wait for first blood. Skip the map if first-blood time is missing or recorded as 0.
2. Identify the team of the player who claimed it.
3. Wait 45 seconds, then take that team's live map-winner price.
4. Keep the bet only if that live price updated at or after first blood and is no older than 90 seconds.
5. Bet 1 unit on the first-blood team.
6. Hold to the map result.

The 45-second wait covers the 30-second `pinnacle+30` delay.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 146 | 83 | +0.11 | **+0.1%** |
| Before 2026-11-24 | 75 | 43 | −1.27 | −1.7% |
| After 2026-11-24 | 71 | 40 | +1.39 | +2.0% |

- Hit rate: 56.8%
- Average odds: 2.06
- Worst drawdown: 7.08 units
- Profitable tournaments: 4 of 9

## Explanation

The first-blood team won 56.8% of maps at average odds 2.06. After waiting for a fresh live price, the result is flat. First blood did not leave a usable lag in this sample.
