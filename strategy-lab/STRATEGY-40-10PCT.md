# Strategy 40 playbook: 10% of bank

Bet the first team to lead by 2,500 gold, but only if that team is still ahead 8 minutes later and the live map-winner price is still 2.00 or higher. Stake 10% of the current bank.

This is a live map bet. It is not a series bet.

## Markets

Use Pinnacle map-winner odds only.

| Map | Market |
|---|---|
| Map 1 | `1647` First Map Winner |
| Map 2 | `1649` Second Map Winner |
| Map 3 | `1651` Third Map Winner |

Do not use series Winner market `161`. A map win and a series win are different bets.

Bookmaker feed used in the backtest: `pinnacle+30`.

## Bank

1. Start with a bank. The example backtest started at **$100**.
2. Before each qualifying bet, stake **10% of the current bank**.
3. Pay a **$0.50 fee** on every bet.
4. After the map settles, update the bank, then use the new bank for the next 10% stake.

Formulas:

- Stake = `0.10 × current bank`
- If the bet wins: `new bank = old bank − 0.50 + stake × (odds − 1)`
- If the bet loses: `new bank = old bank − 0.50 − stake`

Skip the bet if the bank cannot cover stake + $0.50.

Example from a $100 bank:

| Step | Bank before | Stake | Odds | Result | Bank after |
|---|---:|---:|---:|---|---:|
| Bet 1 | $100.00 | $10.00 | 3.32 | Win | $122.70 |
| Bet 2 | $122.70 | $12.27 | 2.85 | Loss | $109.93 |
| Bet 3 | $109.93 | $10.99 | 2.65 | Loss | $98.44 |
| Bet 4 | $98.44 | $9.84 | 2.43 | Win | $112.01 |

## When to watch

1. Wait until **game minute 10**. Ignore gold before minute 10.
2. From minute 10 through minute 32, watch the gold lead.
3. Radiant gold advantage `+2500` or more means Radiant leads by 2,500.
4. Radiant gold advantage `−2500` or less means Dire leads by 2,500.

## Signal

Mark the **first** minute, from 10 to 32, where one team leads by at least **2,500 gold**.

Call that minute `T`. Call that team the gold leader.

Do not switch to the other team later on the same map. One map can produce at most one bet.

## Wait

After minute `T`:

1. Wait **8 extra minutes**. Check gold again at minute `T+8`.
2. Then wait **2 more minutes**.
3. The bet time is minute **`T+10`**.

Example: first 2,500 lead at minute 15. Check that the same team is still ahead at minute 23. Place the bet at minute 25, if the price filter passes.

Median first signal in the backtest: minute 15. The usual bet is around minute 25.

## Still-ahead check

At minute `T+8`, the original gold leader must still be ahead.

- If Radiant was the leader, Radiant gold advantage must still be greater than 0.
- If Dire was the leader, Radiant gold advantage must still be less than 0.

If the lead is gone, or the other team is now ahead, skip the map.

## Price check

At minute `T+10`, read the live map-winner price of the original gold leader.

Keep the bet only if all of these are true:

1. The map is still live.
2. The price updated after the delayed gold check.
3. The price is no older than 90 seconds.
4. The gold leader's live odds are **2.00 or higher**.

If the live price is 1.99 or shorter, skip the map. The backtest edge is in the maps where the book still offers 2.00+.

## Place the bet

If every check passed:

1. Stake 10% of the current bank.
2. Bet that stake on the original gold leader, on the current map-winner market.
3. Pay the $0.50 fee.
4. Hold to the map result. Do not cash out. Do not switch to the series market.

Win: the gold leader wins that map.  
Loss: the gold leader loses that map.

## Skip the map if

- No team leads by 2,500 gold between minute 10 and minute 32.
- The map ends before minute `T+10`.
- The original leader is no longer ahead at minute `T+8`.
- There is no fresh live map-winner price.
- The live price is below 2.00.
- The bank cannot cover 10% stake plus the $0.50 fee.

## One map, one decision

```
minute 10
  watch gold
first time |gold lead| >= 2500 at minute T
  mark that team
minute T+8
  same team still ahead? if no, stop
minute T+10
  live map odds of that team >= 2.00? if no, stop
  stake 10% of bank
  hold to map result
  update bank
```

## Backtest sample

OpenDota maps matched to Pinnacle `pinnacle+30` map-winner odds, 2026-09-19 to 2026-12-25.

Flat 1-unit result, before bank compounding:

| Split | Bets | Wins | Profit | ROI |
|---|---:|---:|---:|---:|
| All | 124 | 84 | +94.95 | **+76.6%** |
| Before 2026-11-24 | 75 | 48 | +53.98 | +72.0% |
| After 2026-11-24 | 49 | 36 | +40.97 | +83.6% |

- Hit rate: 67.7%
- Average odds: 2.69
- Profitable tournaments: 9 of 9

## $100 bank, 10% stake, $0.50 fee

On the same 124 historical bets, with no stake cap, the paper path ends at **$314,877.99**. That number assumes every late 10% stake fills at the cached price. Late stakes on that path are more than $20,000. This sample does not show that those sizes were available.

More usable readings of the same bets, start $100, fee $0.50:

| Rule | Ending bank |
|---|---:|
| Flat $10 | $987.47 |
| 2% of bank | $439.72 |
| 10% of bank, stake cap $100 | $7,691.07 |
| 10% of bank, no cap | $314,877.99 paper only |

The 10% rule is aggressive. A loss costs 10% of the bank plus $0.50. Three losses in a row happened in this sample.

## Live checklist

1. Confirm the map number and the map-winner market.
2. Confirm game minute is 10 or later.
3. Confirm this is the first 2,500 gold lead on this map.
4. Wait until `T+8` and confirm the same team still leads.
5. Wait until `T+10`.
6. Confirm the live map price is fresh and **2.00 or higher**.
7. Stake 10% of the current bank.
8. Record bank, stake, odds, fee, and map result.
9. Update the bank before the next bet.
