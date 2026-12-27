# Strategy 8: Gold lead at minute 20

If one team leads by 4,000 gold at minute 20, bet that team on the map.

Sample: 237 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. Wait until game minute 20.
2. Keep the map only if one team leads by at least 4,000 gold.
3. Wait 5 more minutes, then take the live map-winner price of the leader.
4. Skip the map if it already ended before minute 25.
5. Keep the bet only if that live price updated at or after minute 20 and is no older than 90 seconds.
6. Bet 1 unit on the leader.
7. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 237 | 209 | +74.43 | **+31.4%** |
| Before 2026-11-24 | 143 | 129 | +56.06 | +39.2% |
| After 2026-11-24 | 94 | 80 | +18.38 | +19.5% |

- Hit rate: 88.2%
- Average odds: 1.51
- Worst drawdown: 2.88 units
- Profitable tournaments: 9 of 9

## Explanation

A 4,000 gold lead at 20 minutes won 88.2% of maps. After the 5-minute wait, average odds were still 1.51, which imply about 66%. The holdout stayed positive, but ROI fell from 39.2% to 19.5%.
