"""Writes data/model/weaker-ahead-bets.json: the lower-rated team leads by 3,000+ gold, minutes 12-22, odds 1.03-1.20.

Run after features.py, export-clock.js, quotes.py, walkforward.py and evaluate.py.
"""
import json, os
import numpy as np, pandas as pd
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data", "model")
RATING_GAP, GOLD, FROM, TO, MIN_ODDS, MAX_ODDS = 60, 3000, 12, 22, 1.03, 1.2
L = pd.read_pickle(f"{R}/eval.pkl")
W = L[(L.type == "win") & L["min"].between(FROM, TO)].copy()
p1 = W.radiantIsP1.astype(bool)
sides = []
for radiant, sign in ((True, 1), (False, -1)):
    odds = np.where(p1 == radiant, W.a, W.b)
    keep = (sign * W.gold > GOLD) & (sign * W.pelo < -RATING_GAP) & (odds >= MIN_ODDS) & (odds < MAX_ODDS)
    sides.append(pd.DataFrame({"id": W.id, "start": W.start, "minute": W["min"], "radiant": radiant, "o": odds,
                               "ratingGap": -sign * W.pelo, "won": (W.win == 1) == radiant})[keep])
B = pd.concat(sides).sort_values(["start", "id", "minute"]).groupby("id").head(1)
rows = [dict(id=int(r.id), minute=int(r.minute), radiant=bool(r.radiant), o=float(r.o), ratingGap=round(float(r.ratingGap)), won=bool(r.won)) for r in B.itertuples()]
json.dump(rows, open(f"{R}/weaker-ahead-bets.json", "w"))
print(len(rows), "bets", sum(r["won"] for r in rows), "won")
