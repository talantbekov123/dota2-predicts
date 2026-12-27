# Strategy 6: Gold lead at minute 10

If one team leads by 1,500 gold at minute 10, bet that team on the map.

Sample: 230 maps, OpenDota gold + Pinnacle map-winner live odds, 2026-09-19 to 2026-12-25. Stake: 1 unit flat. ROI = profit / units staked.

Markets: `1647` / `1649` / `1651`.

## Algorithm

1. After the map starts, wait until game minute 10.
2. Read Radiant gold advantage. Keep the map only if the lead is at least 1,500.
3. Wait 2 more minutes, then take the live map-winner price of the leading team.
4. Keep the bet only if that live price updated at or after minute 10 and is no older than 90 seconds.
5. Bet 1 unit on the leader.
6. Hold to the map result.

The 2-minute wait, the post-signal price, and the 90-second freshness check keep the bet behind the gold snapshot and the 30-second `pinnacle+30` delay.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 230 | 172 | +72.35 | **+31.5%** |
| Before 2026-11-24 | 131 | 98 | +40.34 | +30.8% |
| After 2026-11-24 | 99 | 74 | +32.01 | +32.3% |

- Hit rate: 74.8%
- Average odds: 1.86
- Worst drawdown: 3.56 units
- Profitable tournaments: 7 of 9. EPL Masters III and DreamLeague Division 2 Series 5 lost a little.

## Explanation

A 1,500 gold lead at 10 minutes won the map 74.8% of the time. Average odds were 1.86, which imply about 54%. The live map price lagged the gold lead. Holdout ROI stayed near the first half.
