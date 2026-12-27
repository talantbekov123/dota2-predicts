# Strategy 32: Gold lead at minute 10, wait 8 extra minutes

If one team leads by 1,500 gold at minute 10, wait until minute 20 to bet.

Sample: 262 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. At minute 10, keep the map only if one team leads by at least 1,500 gold.
2. Wait 8 extra minutes, then wait 2 more minutes, so the bet is at minute 20.
3. Take the original leader's live map-winner price, with the same freshness check as Strategy 29.
4. Bet 1 unit on that team.
5. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 262 | 198 | +53.87 | **+20.6%** |
| Before 2026-11-24 | 157 | 119 | +30.59 | +19.5% |
| After 2026-11-24 | 105 | 79 | +23.29 | +22.2% |

- Hit rate: 75.6%
- Average odds: 1.70
- Worst drawdown: 4.26 units
- Profitable tournaments: 8 of 9

## Explanation

This is the delayed version of Strategy 6. Bet count rises from 230 to 262 because more maps last until minute 20. ROI falls from +31.5% to +20.6% as the live price catches up. Both halves stay positive.
