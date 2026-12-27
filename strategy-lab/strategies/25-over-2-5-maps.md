# Strategy 25: Close series, over 2.5 maps

If the series prices are close, bet over 2.5 maps.

Sample: 77 series. Stake: 1 unit flat. ROI = profit / units staked.

Series market: `161`. Totals market: `163` Over. Prices taken 30 minutes before map 1.

## Algorithm

1. 30 minutes before map 1, read series winner odds.
2. Keep the series only if the favorite is 1.55 or longer and the underdog is 2.50 or shorter.
3. Bet 1 unit on Over 2.5 maps.
4. Win if the series reaches map 3.

## ROI

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 77 | 33 | −13.96 | **−18.1%** |
| Before 2026-11-24 | 43 | 16 | −12.53 | −29.1% |
| After 2026-11-24 | 34 | 17 | −1.44 | −4.2% |

- Hit rate: 42.9%
- Average odds: 1.91
- Worst drawdown: 20.97 units
- Profitable tournaments: 3 of 9

## Explanation

Close series reached map 3 only 42.9% of the time. Over odds averaged 1.91, which need about 52%. Close prematch prices did not mean a long series.
