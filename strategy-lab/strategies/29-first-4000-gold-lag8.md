# Strategy 29: First 4,000 gold lead, wait 8 extra minutes

Same signal as Strategy 28, but bet 8 minutes later so the live price has more time to catch up.

Sample: 519 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. From minute 10 onward, find the first minute where one team leads by at least 4,000 gold.
2. Wait 8 extra minutes, then wait 2 more minutes.
3. Take the gold leader's live map-winner price.
4. Keep the bet only if that price updated after the delayed signal and is no older than 90 seconds.
5. Skip the map if it ends before the delayed bet time.
6. Bet 1 unit on the original gold leader.
7. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 519 | 422 | +148.76 | **+28.7%** |
| Before 2026-11-24 | 313 | 252 | +88.58 | +28.3% |
| After 2026-11-24 | 206 | 170 | +60.18 | +29.2% |

- Hit rate: 81.3%
- Average odds: 1.64
- Worst drawdown: 4.50 units
- Profitable tournaments: 9 of 9

## Explanation

Waiting 8 extra minutes cuts average odds from 1.85 to 1.64. ROI falls from 45.1% to 28.7%, but bet count stays high at 519. Both halves stay near +29%. This is the conservative high-volume version of Strategy 28.
