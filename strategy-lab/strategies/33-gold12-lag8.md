# Strategy 33: Gold lead at minute 12, wait 8 extra minutes

If one team leads by 2,000 gold at minute 12, wait until minute 22 to bet.

Sample: 245 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. At minute 12, keep the map only if one team leads by at least 2,000 gold.
2. Wait 8 extra minutes, then wait 2 more minutes, so the bet is at minute 22.
3. Take the original leader's live map-winner price, with the same freshness check as Strategy 29.
4. Bet 1 unit on that team.
5. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 245 | 195 | +49.89 | **+20.4%** |
| Before 2026-11-24 | 143 | 111 | +24.86 | +17.4% |
| After 2026-11-24 | 102 | 84 | +25.04 | +24.5% |

- Hit rate: 79.6%
- Average odds: 1.61
- Worst drawdown: 4.18 units
- Profitable tournaments: 9 of 9

## Explanation

This is the delayed version of Strategy 26. The gold leader still wins 79.6% of maps, but average odds fall from 1.82 to 1.61. ROI falls from +36.2% to +20.4%.
