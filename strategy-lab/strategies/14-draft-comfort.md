# Strategy 14: Draft comfort score

Bet the side with the higher walk-forward draft score.

Sample: 369 maps. Stake: 1 unit flat. ROI = profit / units staked. History uses only earlier matches. Odds are map-start prices, after the draft is known.

## Algorithm

1. Score each side from earlier matches: hero win rate, player comfort on the hero, and player form.
2. Keep the map only if the scores differ by at least 0.03.
3. At map start, bet 1 unit on the higher score.
4. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 369 | 244 | +9.44 | **+2.6%** |
| Before 2026-11-24 | 237 | 153 | −10.64 | −4.5% |
| After 2026-11-24 | 132 | 91 | +20.08 | +15.2% |

- Hit rate: 66.1%
- Average odds: 1.65
- Worst drawdown: 33.18 units
- Profitable tournaments: 4 of 9

## Explanation

The draft side won 66.1% of maps, but average odds were 1.65, so the hit rate barely covered the price. The first half lost money. The later maps carried the full-sample profit.
