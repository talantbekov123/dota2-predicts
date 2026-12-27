"""Ten patterns at odds above 2. Settings and the choice of ten use Feb-Aug only; Sep-Dec is then reported as it fell."""
import os, json, itertools, collections, warnings
import numpy as np, pandas as pd
warnings.filterwarnings("ignore")
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data", "model")
SPLIT = "2026-09"; MIN_TRAIN = 25
L = pd.read_pickle(f"{R}/eval.pkl"); M = pd.read_pickle(f"{R}/matches.pkl"); S = pd.read_pickle(f"{R}/states.pkl")
DS = {r["id"]: r for r in json.load(open(f"{R}/../strategy-dataset.json"))}

# rolling team habits, from finished matches only
g = S[S["min"].between(10, 35)].groupby("id").gold.agg(["min", "max"])
M = M.merge(g, left_on="id", right_index=True, how="left")
come, hold, form = (collections.defaultdict(list) for _ in range(3)); pend = []; H = []
def settle(m):
    for t, won, low, high in ((m.rteam, m.win, m._min, m._max), (m.dteam, 1 - m.win, -m._max, -m._min)):
        if low < -4000: come[t].append(won)
        if high > 4000: hold[t].append(won)
        form[t].append(won)
def rate(d, t, prior, k=6, n=25): v = d[t][-n:]; return (sum(v) + prior * k) / (len(v) + k)
MM = M.rename(columns={"min": "_min", "max": "_max"})
MM = MM.rename(columns={"_min": "lo_", "_max": "hi_"})
class Row: pass
for m in MM.itertuples():
    while pend and pend[0].start + pend[0].dur + 1800 <= m.start:
        settle(pend.pop(0))
    q = Row(); q.__dict__.update(id=m.id, start=m.start, dur=m.dur, win=m.win, rteam=m.rteam, dteam=m.dteam, _min=m.lo_, _max=m.hi_)
    H.append((m.id, rate(come, m.rteam, .25), rate(come, m.dteam, .25), rate(hold, m.rteam, .75), rate(hold, m.dteam, .75), rate(form, m.rteam, .5, 4, 10), rate(form, m.dteam, .5, 4, 10)))
    pend.append(q); pend.sort(key=lambda z: z.start + z.dur)
H = pd.DataFrame(H, columns="id cr cd hr hd fr fd".split()).set_index("id")

W = L[L.type == "win"].copy(); W = W.join(H, on="id"); W["p1"] = W.radiantIsP1.astype(bool)
sides = []
for rad, sg in ((True, 1), (False, -1)):
    d = pd.DataFrame({"id": W.id, "min": W["min"], "month": W.month, "start": W.start, "tier": W.tier, "mapNo": W.mapNo, "radiant": rad})
    a = W.p1 == rad
    d["o"] = np.where(a, W.a, W.b); d["o90"] = np.where(a, W.a90, W.b90); d["fp"] = np.where(a, W.fair, 1 - W.fair); d["pm"] = np.where(a, W.pm, 1 - W.pm)
    d["won"] = (W.win == 1) == rad
    for c in "gold xp dg3 dg8 top1 top3 telo pelo hero hlate".split(): d[c] = sg * W[c]
    x, y = ("r", "d") if rad else ("d", "r")
    d["kills"] = W["k" + x] - W["k" + y]; d["kills5"] = W[f"k{x}5"] - W[f"k{y}5"]; d["towers"] = W["t" + x] - W["t" + y]; d["rax"] = W["rx" + x] - W["rx" + y]
    d["aegis"] = W["ae" + x]; d["rosh"] = W["ro" + x] - W["ro" + y]; d["oppbb"] = W["bb" + y]; d["ownbb"] = W["bb" + x]
    d["come"] = W["c" + x]; d["oppHold"] = W["h" + y]; d["form"] = W["f" + x] - W["f" + y]
    d["lastWon"] = [(lambda w: None if not w else (w[-1] == 1) == rad)(DS[i]["wonBefore"]) if i in DS else None for i in W.id]
    d = d.sort_values(["id", "min"]); base = d.set_index(["id", "min"]).fp
    for k in (3, 5): d[f"dp{k}"] = d.fp.values - base.reindex(pd.MultiIndex.from_arrays([d.id, d["min"] - k])).values
    d["pre"] = base.reindex(pd.MultiIndex.from_arrays([d.id, np.full(len(d), -1)])).values
    sides.append(d)
A = pd.concat(sides); A["pl"] = np.where(A.won, A.o - 1, -1.); A = A.sort_values(["start", "id", "min"]); A = A[A.o > 2]
V = A[A["min"] >= 5]
G = lambda **k: [dict(zip(k, v)) for v in itertools.product(*k.values())]
OD = [3, 4.5]; LATE = [(12, 25), (18, 32), (25, 45)]
w = lambda d, p: d["min"].between(*p["t"]) & (d.o < p["od"])
P = {
 "weaker-ahead-2": (V, lambda d, p: w(d, p) & (d.pelo < -p["e"]) & (d.gold > p["g"]), G(t=LATE + [(12, 30)], od=OD, e=[30, 60], g=[1500, 3000])),
 "late-heroes": (V, lambda d, p: w(d, p) & (d.hlate > p["h"]) & d.gold.between(-p["g"], 0), G(t=LATE, od=OD, h=[2, 4, 6], g=[3000, 6000])),
 "comeback-team": (V, lambda d, p: w(d, p) & (d.come > p["c"]) & d.gold.between(-p["g"], -1500), G(t=LATE, od=OD, c=[.3, .36], g=[4000, 8000])),
 "shaky-leader": (V, lambda d, p: w(d, p) & (d.oppHold < p["c"]) & d.gold.between(-p["g"], -1500), G(t=LATE, od=OD, c=[.68, .74], g=[4000, 8000])),
 "aegis": (V, lambda d, p: w(d, p) & (d.aegis > 0) & (d.gold > -p["g"]), G(t=LATE, od=OD, g=[0, 3000, 8000])),
 "rich-carry": (V, lambda d, p: w(d, p) & (d.top1 > p["r"]) & d.gold.between(-p["g"], 0), G(t=LATE, od=OD, r=[500, 1500, 2500], g=[4000, 8000])),
 "quiet-farm": (V, lambda d, p: w(d, p) & (d.kills <= -p["k"]) & (d.gold > p["g"]), G(t=LATE, od=OD, k=[1, 4], g=[0, 1000, 2000])),
 "momentum": (V, lambda d, p: w(d, p) & (d.dg3 > p["m"]) & (d.gold < 0), G(t=LATE, od=OD, m=[1500, 2500, 3500])),
 "odds-crash": (V, lambda d, p: w(d, p) & (d.dp3 < -p["x"]) & (d.dg3 > -p["m"]), G(t=LATE, od=OD, x=[.08, .12, .18], m=[1500, 3000])),
 "fallen-favourite": (V, lambda d, p: w(d, p) & (d.pre > p["f"]) & (d.gold > -p["g"]), G(t=LATE, od=OD, f=[.55, .62, .7], g=[2000, 4000, 7000])),
 "rating-gap": (A[A["min"] == -1], lambda d, p: (d.o < p["od"]) & (d.pelo > p["e"]), G(od=OD, e=[0, 30, 60])),
 "bounce-back": (A[A["min"] == -1], lambda d, p: (d.o < p["od"]) & (d.lastWon == False) & (d.pelo > p["e"]), G(od=OD, e=[-60, -20, 20])),
 "tower-lead": (V, lambda d, p: w(d, p) & (d.towers >= p["n"]) & (d.gold < p["g"]), G(t=LATE, od=OD, n=[1, 2], g=[500, 3000])),
 "draft-edge": (A[A["min"] == 0], lambda d, p: (d.o < p["od"]) & (d.hero > p["h"]), G(od=OD, h=[.1, .2, .3])),
 "no-buyback": (V, lambda d, p: w(d, p) & (d.oppbb >= p["n"]) & (d.ownbb == 0) & (d.gold > -p["g"]), G(t=[(18, 32), (25, 45)], od=OD, n=[1, 2], g=[2000, 6000])),
 "xp-ahead": (V, lambda d, p: w(d, p) & (d.xp > p["x"]) & (d.gold < 500), G(t=LATE, od=OD, x=[500, 1500, 2500])),
 "stubborn-underdog": (V, lambda d, p: w(d, p) & (d.pre < p["f"]) & (d.gold > p["g"]), G(t=LATE, od=OD, f=[.4, .33], g=[0, 1000])),
 "hot-team": (V, lambda d, p: w(d, p) & (d.form > p["f"]) & (d.gold > -p["g"]), G(t=LATE, od=OD, f=[.15, .25], g=[1500, 4000])),
}
def first(d): return d.groupby("id").head(1)
def z(b): return b.pl.sum() / np.sqrt((b.o - 1).sum()) if len(b) else -9
def f(b): return f"{len(b):4d} bets win {b.won.mean():.0%} odds {b.o.mean():.2f} ROI {b.pl.mean():+.1%} ±{1.96 * np.sqrt((b.o - 1).mean() / len(b)):.1%}" if len(b) > 2 else f"{len(b)} bets"
if __name__ == "__main__":
    res = []; tried = 0
    for name, (src, fn, grid) in P.items():
        best = None
        for p in grid:
            b = first(src[fn(src, p)]); tr = b[b.month < SPLIT]; tried += 1
            if len(tr) >= MIN_TRAIN and (best is None or z(tr) > best[0]): best = (z(tr), p, b)
        if best: res.append((name, *best))
    res.sort(key=lambda r: -r[1]); print("settings tried", tried); allb = []
    for i, (name, zz, p, b) in enumerate(res):
        tr, te = b[b.month < SPLIT], b[b.month >= SPLIT]; l = b[b.o90.notna()].copy(); l["o"] = l.o90; l["pl"] = np.where(l.won, l.o - 1, -1.)
        print(f"{i+1:2} {name:18} {p}\n     tune {f(tr)} | TEST {f(te)}\n     all {f(b)} | 90s late {f(l)}")
    top = res[:10]; T = pd.concat([b[b.month >= SPLIT] for _, _, _, b in top]); print("top 10 test pooled", f(T)); T = pd.concat([b[b.month >= SPLIT] for _, _, _, b in res[10:]]); print("others test pooled", f(T))
    base = first(V[V["min"].between(12, 45) & (V.o < 4.5)]); print("baseline any odds 2-4.5", f(base))
    json.dump([dict(name=n, params=p, bets=[dict(id=int(r.id), minute=int(r.m), radiant=bool(r.radiant), o=float(r.o), won=bool(r.won)) for r in b.rename(columns={"min": "m"}).itertuples()]) for n, _, p, b in top], open(f"{R}/patterns.json", "w"))
