# Strategy 34: Minute-12 gold lead, only if the book already agrees

Bet the minute-12 gold leader only when that team is already the live map favorite.

Sample: 173 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. At minute 12, keep the map only if one team leads by at least 2,000 gold.
2. Wait 2 more minutes.
3. Read both live map-winner prices.
4. Keep the map only if the gold leader has the shorter live price.
5. Bet 1 unit on the gold leader.
6. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 173 | 153 | +51.05 | **+29.5%** |
| Before 2026-11-24 | 102 | 91 | +30.43 | +29.8% |
| After 2026-11-24 | 71 | 62 | +20.61 | +29.0% |

- Hit rate: 88.4%
- Average odds: 1.48
- Worst drawdown: 3.00 units
- Profitable tournaments: 9 of 9

## Explanation

Requiring the book to already agree cuts the sample from 260 to 173 and cuts average odds from 1.82 to 1.48. ROI stays +29.5%, and both halves are almost the same. This filter removes the maps where gold and the live price disagree.
