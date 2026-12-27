# Strategy backtests

Stake is 1 unit flat. ROI = profit / units staked. Holdout split is 2026-11-24.

Map bets use map-winner markets `1647` / `1649` / `1651`. Series bets use `161`. Totals use market `163` (Over `163`, Under `164`).

Live gold and first-blood rules use OpenDota timestamps and Pinnacle `pinnacle+30` prices. A live bet is kept only if the price updated after the signal and is no older than 90 seconds. Draft rules use map-start odds, after the draft is known.

Live map odds in this cache often trail the gold lead. Gold rules that bet 2 to 5 minutes after the signal show the highest ROI. Rules that wait 8 extra minutes keep more conservative prices. Waiting 15 extra minutes removes the gold edge.

| File | Strategy | Bets | ROI |
|---|---|---:|---:|
| [01-map1-loser-map2.md](01-map1-loser-map2.md) | Map 1 loser on map 2, map odds | 285 | −16.4% |
| [02-upset-continuation.md](02-upset-continuation.md) | Map 1 winner still map 2 underdog | 92 | +16.9% |
| [03-long-map1-momentum.md](03-long-map1-momentum.md) | Map 1 lasted 40+ min, ride winner | 149 | +9.5% |
| [04-favorite-live-comeback.md](04-favorite-live-comeback.md) | Favorite ≤ 1.65, live odds to 6.00 | 35 | +62.1% |
| [05-series-underdog-map2.md](05-series-underdog-map2.md) | Series underdog won map 1, bet map 2 | 99 | +9.9% |
| [06-gold10-leader.md](06-gold10-leader.md) | 1,500 gold lead at min 10, bet +2 min | 230 | **+31.5%** |
| [07-gold15-leader.md](07-gold15-leader.md) | 3,000 gold lead at min 15, bet +3 min | 237 | **+31.5%** |
| [08-gold20-leader.md](08-gold20-leader.md) | 4,000 gold lead at min 20, bet +5 min | 237 | **+31.4%** |
| [09-series-map-disagree.md](09-series-map-disagree.md) | Map and series favorites disagree | 90 | **+17.8%** |
| [10-draft-fade-favorite.md](10-draft-fade-favorite.md) | Draft score fades the favorite | 73 | +16.6% |
| [11-first-blood-live.md](11-first-blood-live.md) | Bet first blood team live | 146 | +0.1% |
| [12-kill-stomp-ride.md](12-kill-stomp-ride.md) | Map 1 kill lead ≥ 9, ride map 2 | 226 | +5.4% |
| [13-map2-radiant.md](13-map2-radiant.md) | Always Radiant on map 2 | 285 | +2.8% |
| [14-draft-comfort.md](14-draft-comfort.md) | Walk-forward draft comfort | 369 | +2.6% |
| [15-under-2-5-maps.md](15-under-2-5-maps.md) | Series favorite ≤ 1.35, under 2.5 | 125 | +0.2% |
| [16-always-radiant.md](16-always-radiant.md) | Always Radiant | 688 | 0.0% |
| [17-head-to-head.md](17-head-to-head.md) | Better earlier head-to-head | 266 | −0.5% |
| [18-draft-agrees-favorite.md](18-draft-agrees-favorite.md) | Draft agrees with favorite | 296 | −0.9% |
| [19-live-dog-cross.md](19-live-dog-cross.md) | Underdog live odds fall below 1.90 | 400 | −2.2% |
| [20-map3-favorite.md](20-map3-favorite.md) | Map 3 favorite | 112 | −2.7% |
| [21-favorite-bounce-map2.md](21-favorite-bounce-map2.md) | Map 1 favorite lost, bet map 2 | 96 | −6.5% |
| [22-series-underdog.md](22-series-underdog.md) | Prematch series underdog | 276 | −8.7% |
| [23-always-dire.md](23-always-dire.md) | Always Dire | 684 | −12.6% |
| [24-team-last10-form.md](24-team-last10-form.md) | Better last-10 form | 480 | −13.4% |
| [25-over-2-5-maps.md](25-over-2-5-maps.md) | Close series, over 2.5 maps | 77 | −18.1% |
| [26-gold12-2000.md](26-gold12-2000.md) | 2,000 gold lead at min 12, bet +2 min | 260 | **+36.2%** |
| [27-gold18-3500.md](27-gold18-3500.md) | 3,500 gold lead at min 18, bet +3 min | 263 | **+32.7%** |
| [28-first-4000-gold.md](28-first-4000-gold.md) | First 4,000 gold lead, bet +2 min | 617 | **+45.1%** |
| [29-first-4000-gold-lag8.md](29-first-4000-gold-lag8.md) | First 4,000 gold lead, wait 8 extra min | 519 | **+28.7%** |
| [30-first-3000-gold-lag8.md](30-first-3000-gold-lag8.md) | First 3,000 gold lead, wait 8 extra min | 591 | +24.0% |
| [31-first-2000-gold-lag8.md](31-first-2000-gold-lag8.md) | First 2,000 gold lead, wait 8 extra min | 634 | +22.5% |
| [32-gold10-lag8.md](32-gold10-lag8.md) | 1,500 gold at min 10, wait 8 extra min | 262 | +20.6% |
| [33-gold12-lag8.md](33-gold12-lag8.md) | 2,000 gold at min 12, wait 8 extra min | 245 | +20.4% |
| [34-gold12-book-favorite.md](34-gold12-book-favorite.md) | Min 12 gold lead, book already agrees | 173 | **+29.5%** |
| [35-comeback-160-250.md](35-comeback-160-250.md) | Favorite ≤ 1.60, live odds to 2.50 | 121 | +11.1% |
| [36-first-4000-gold-lag15.md](36-first-4000-gold-lag15.md) | First 4,000 gold lead, wait 15 extra min | 324 | −6.5% |
| [37-xp-stomp-map2.md](37-xp-stomp-map2.md) | Map 1 XP lead ≥ 12,000, ride map 2 | 251 | +3.3% |
| [38-m1-winner-map2-odds-180.md](38-m1-winner-map2-odds-180.md) | Map 1 winner, map 2 odds ≥ 1.80 | 103 | **+15.2%** |
| [39-m1-45min-ride.md](39-m1-45min-ride.md) | Map 1 lasted 45+ min, ride winner | 100 | +13.1% |
| [40-gold2500-odds-200.md](40-gold2500-odds-200.md) | 2,500 gold lead, still 2.00 or longer | 124 | **+76.6%** |

Files 26 to 37 are the volume and ROI search. Strategy 28 has the most bets and the highest ROI if the live price is taken 2 minutes after the first 4,000 gold lead. Strategy 29 is the conservative high-volume version. Strategy 40 is the higher-ROI gold rule: bet only if the gold leader is still 2.00 or longer after the wait.
