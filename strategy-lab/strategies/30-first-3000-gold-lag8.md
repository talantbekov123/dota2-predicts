# Strategy 30: First 3,000 gold lead, wait 8 extra minutes

Bet the first team to lead by 3,000 gold, then wait 8 extra minutes before taking the price.

Sample: 591 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. From minute 10 onward, find the first minute where one team leads by at least 3,000 gold.
2. Wait 8 extra minutes, then wait 2 more minutes.
3. Take the gold leader's live map-winner price, with the same freshness check as Strategy 29.
4. Bet 1 unit on that leader.
5. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 591 | 456 | +141.99 | **+24.0%** |
| Before 2026-11-24 | 350 | 271 | +85.47 | +24.4% |
| After 2026-11-24 | 241 | 185 | +56.52 | +23.5% |

- Hit rate: 77.2%
- Average odds: 1.73
- Worst drawdown: 4.38 units
- Profitable tournaments: 9 of 9

## Explanation

The 3,000 gold trigger fires on more maps than the 4,000 trigger. After the 8-minute wait, ROI is +24.0% on 591 bets. Volume is high. ROI is lower than Strategy 29.
