"""Rollover: put the full return of a winning bet on the next bet of the same rule. n wins in a row = one high-odds ticket."""
import json, os, itertools, numpy as np
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data"); UI = {s["id"]: s for s in json.load(open(f"{D}/strategy-ui.json"))["strategies"]}
def ladder(bets, legs, offset=0):
    """Bets must start after the previous leg has settled. Returns tickets (won, combined odds of legs, date)."""
    out = []; cur = None; free = ""; skipped = 0
    for b in bets[offset:]:
        if b["betTime"] < free: skipped += 1; continue
        free = b["settleTime"]; cur = cur or dict(odds=1., legs=[], date=b["date"])
        cur["legs"].append(b); cur["odds"] *= b["odds"]
        if not b["won"]: out.append(dict(cur, won=False)); cur = None
        elif len(cur["legs"]) == legs: out.append(dict(cur, won=True)); cur = None
    return out, skipped, cur
def show(t):
    n = len(t); w = [x for x in t if x["won"]]; pl = np.array([x["odds"] - 1 if x["won"] else -1 for x in t]); return f"{n:3d} tickets, {len(w)} won ({len(w)/n:.0%}), winning odds avg {np.mean([x['odds'] for x in w]):.2f} min {min(x['odds'] for x in w):.2f}, ROI {pl.mean():+.0%} ±{1.96*pl.std()/np.sqrt(n):.0%}"
if __name__ == "__main__":
    for s in ("weaker-ahead-risky", "weaker-ahead", "underdog-lead", "stubborn-underdog"):
        b = UI[s]["bets"]
        for legs in (2, 3, 4, 5, 6):
            t, sk, op = ladder(b, legs)
            if len([x for x in t if x["won"]]) < 4: continue
            print(s, "legs", legs, show(t), "| Feb-Aug", show([x for x in t if x["date"] < "2026-09"]).split("ROI")[1], "| Sep-Dec", show([x for x in t if x["date"] >= "2026-09"]).split("ROI")[1], "| other start points", [f"{np.mean([x['odds']-1 if x['won'] else -1 for x in ladder(b, legs, k)[0]]):+.0%}" for k in range(1, legs)], "overlap skipped", sk)
