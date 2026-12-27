# Strategy 1: Map 1 loser on map 2

Bet the team that lost map 1, on map 2, at the odds when map 2 starts.

Sample: 285 series that reached map 2, OpenDota results + OddsPapi Pinnacle `pinnacle+30`, 2026-09-19 to 2026-12-25. Stake: 1 unit flat. ROI = profit / units staked.

## Algorithm

1. Wait until map 1 finishes and the winner is known.
2. Identify the map 1 loser.
3. At map 2 start, read that team's odds.
4. Bet 1 unit on the map 1 loser.
5. Hold to the map 2 result.

This rule does not care who the favorite is.

## Two prices exist at map 2 start

| Price used | Market | What the book pays |
|---|---|---|
| Map 2 winner odds | `1649` Second Map Winner | Pays if the team wins map 2 |
| Series winner odds | `161` Winner | Pays if the team wins the series |

The quoted +68% result, 277 bets, 106 wins, average odds 5.55, profit +187, 8 of 9 tournaments, matches this mistake. On the current cache the same wrong settlement is 284 bets, 107 wins, average odds 5.58, ROI +64.7%, and the only losing tournament is DreamLeague Division 2 Series 5. Average odds near 5.55 are series prices. Real map 2 odds for the map 1 loser average 2.64.

The tighter quoted version, map 2 odds 3.00 or higher, 192 bets, ROI +90%, is the same mistake. Series odds of 3.00 or higher, still paid as a map 2 win: 199 bets, ROI +84.9%. Real map 2 odds of 3.00 or higher: 80 bets, ROI −27.6%.

## ROI with the correct map 2 price

Use market `1649`. Average odds for the map 1 loser: **2.64**.

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 285 | 107 | −46.69 | **−16.4%** |
| Before 2026-11-24 | 169 | 64 | −24.50 | −14.5% |
| After 2026-11-24 | 116 | 43 | −22.20 | −19.1% |

Hit rate 37.5%. Worst drawdown 59 units. Profitable in 3 of 9 tournaments.

Tighter map-odds filters also lost:

| Filter | Bets | ROI |
|---|---:|---:|
| Map 2 odds ≥ 2.50 | 135 | −20.3% |
| Map 2 odds ≥ 3.00 | 80 | −27.6% |
| Map 2 odds ≥ 3.50 | 48 | −32.2% |

## ROI if series odds are paid as a map 2 win

This is the quoted backtest. Average series odds: **5.58**. Same 107 map 2 wins.

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 284 | 107 | +183.71 | **+64.7%** |
| Before 2026-11-24 | 168 | 64 | +113.52 | +67.6% |
| After 2026-11-24 | 116 | 43 | +70.19 | +60.5% |

Series odds ≥ 3.00, still paid as a map 2 win: 199 bets, ROI **+84.9%**.

Those profits come from the price, not from extra wins. The map 1 loser won map 2 107 times in both tests. Series odds near 5.58 pay far more than map odds near 2.64.

## ROI if series odds are paid as a series win

Same entry, market `161`, settled on the series: 282 bets, 57 series wins, ROI **−24.2%**.

## Explanation

After a map 1 loss, the series price on that team jumps because they now trail 0-1. The map 2 price stays near a normal map underdog price, about 2.64. Map 2 win rate was 37.5%, which is close to what 2.64 implies. The map market already prices the bounce. The series market prices the harder job of winning the series from 0-1.

Use this file as a check on the map 1 loser idea. On real map 2 odds, the rule lost money.
