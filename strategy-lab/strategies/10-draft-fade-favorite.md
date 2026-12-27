# Strategy 10: Draft score fades the favorite

If a walk-forward draft score disagrees with the map favorite, bet the draft side.

Sample: 73 maps. Stake: 1 unit flat. ROI = profit / units staked. History uses only matches that started earlier. Odds are map-start prices, after the draft is known.

## Algorithm

1. Before the map, score each side from earlier matches only:
   - hero win rate
   - each player's win rate on that hero
   - each player's overall win rate
2. Combine those as 35% hero, 40% comfort, 25% form.
3. At map start, keep the map only if the two scores differ by at least 0.03 and the higher score is the map underdog.
4. Bet 1 unit on the draft side at the map-start map-winner price.
5. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 73 | 36 | +12.15 | **+16.6%** |
| Before 2026-11-24 | 40 | 17 | −1.78 | −4.5% |
| After 2026-11-24 | 33 | 19 | +13.93 | +42.2% |

- Hit rate: 49.3%
- Average odds: 2.46
- Worst drawdown: 11.37 units
- Profitable tournaments: 4 of 8

## Explanation

The full sample is positive because the later maps paid well. The first half lost 4.5%. This rule is unstable. Use it only as a research draft filter, not as a confirmed edge.
