# Strategy 31: First 2,000 gold lead, wait 8 extra minutes

Bet the first team to lead by 2,000 gold, then wait 8 extra minutes before taking the price.

Sample: 634 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. From minute 10 onward, find the first minute where one team leads by at least 2,000 gold.
2. Wait 8 extra minutes, then wait 2 more minutes.
3. Take the gold leader's live map-winner price, with the same freshness check as Strategy 29.
4. Bet 1 unit on that leader.
5. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 634 | 469 | +142.38 | **+22.5%** |
| Before 2026-11-24 | 378 | 289 | +96.67 | +25.6% |
| After 2026-11-24 | 256 | 180 | +45.71 | +17.9% |

- Hit rate: 74.0%
- Average odds: 1.79
- Worst drawdown: 7.49 units
- Profitable tournaments: 9 of 9

## Explanation

This is the widest gold-cross rule in the new set: 634 bets. After the 8-minute wait, ROI is +22.5%. Holdout is weaker at +17.9%. Use it if bet count matters more than ROI.
