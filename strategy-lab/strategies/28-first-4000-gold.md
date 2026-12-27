# Strategy 28: First 4,000 gold lead

Bet the first team to lead by 4,000 gold, at any minute from 10 to 35.

Sample: 617 maps. Stake: 1 unit flat. ROI = profit / units staked. Markets: `1647` / `1649` / `1651`.

## Algorithm

1. From minute 10 onward, watch Radiant gold advantage.
2. The first time either team leads by at least 4,000 gold, mark that team.
3. Wait 2 more minutes, then take that team's live map-winner price.
4. Keep the bet only if the live price updated at or after the gold minute and is no older than 90 seconds.
5. Bet 1 unit on the gold leader.
6. Hold to the map result.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 617 | 507 | +278.29 | **+45.1%** |
| Before 2026-11-24 | 376 | 307 | +163.66 | +43.5% |
| After 2026-11-24 | 241 | 200 | +114.63 | +47.6% |

- Hit rate: 82.2%
- Average odds: 1.85
- Worst drawdown: 4.04 units
- Profitable tournaments: 9 of 9

## Explanation

Most maps eventually produce a 4,000 gold lead, so this rule fires on 617 of 685 playable maps. The first team to +4,000 won 82.2% at average odds 1.85.

This is the highest-volume high-ROI rule in the new set, and it also has the strongest live-odds lag risk. Average odds of 1.85 after a 4,000 gold lead means the book often had not priced the lead yet. Strategy 29 waits 8 extra minutes. Strategy 36 waits 15 extra minutes and loses money.
