# Strategy 7: Gold lead at minute 15

If one team leads by 3,000 gold at minute 15, bet that team on the map.

Sample: 237 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. Wait until game minute 15.
2. Keep the map only if one team leads by at least 3,000 gold.
3. Wait 3 more minutes, then take the live map-winner price of the leader.
4. Keep the bet only if that live price updated at or after minute 15 and is no older than 90 seconds.
5. Bet 1 unit on the leader.
6. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 237 | 189 | +74.74 | **+31.5%** |
| Before 2026-11-24 | 148 | 115 | +40.48 | +27.4% |
| After 2026-11-24 | 89 | 74 | +34.26 | +38.5% |

- Hit rate: 79.7%
- Average odds: 1.80
- Worst drawdown: 5.58 units
- Profitable tournaments: 9 of 9

## Explanation

A 3,000 gold lead at 15 minutes won 79.7% of maps. Odds of 1.80 imply about 56%. Every tournament in this sample finished positive. The 3-minute delay and the fresh-price check keep the bet after the gold snapshot.
