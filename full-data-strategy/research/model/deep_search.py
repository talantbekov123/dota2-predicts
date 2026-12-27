"""High odds, high ROI: 1) all 2- and 3-signal combinations, 2) value model, 3) rollovers of the main rules."""
import os, json, itertools, warnings, time
import numpy as np, pandas as pd
warnings.filterwarnings("ignore")
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "patterns.py")).read().split("G = lambda")[0].replace("A = A[A.o > 2]", "FULL = A.copy(); A = A[A.o > 2]"))
def f(b): return f"{len(b):4d} bets win {b.won.mean():.0%} odds {b.o.mean():.2f} ROI {b.pl.mean():+.1%} ±{1.96*np.sqrt((b.o-1).mean()/len(b)):.1%}" if len(b) > 2 else f"{len(b)} bets"
V = V.sort_values(["start", "id", "min"]).reset_index(drop=True)
C = {"gold>0": V.gold > 0, "gold>1.5k": V.gold > 1500, "gold>3k": V.gold > 3000, "gold>-2k": V.gold > -2000, "gold>-5k": V.gold > -5000, "behind": V.gold < 0, "behind2k": V.gold < -2000,
 "xp>0": V.xp > 0, "xp>2k": V.xp > 2000, "xp>gold": V.xp > V.gold + 1000, "gold>xp": V.gold > V.xp + 1000, "up3m 1k": V.dg3 > 1000, "up3m 2k": V.dg3 > 2000, "down3m": V.dg3 < -1000, "up8m 2k": V.dg8 > 2000, "down8m": V.dg8 < -2000,
 "rated lower": V.pelo < -30, "rated lower60": V.pelo < -60, "rated higher": V.pelo > 30, "rated higher60": V.pelo > 60, "pre underdog": V.pre < .4, "pre big underdog": V.pre < .3, "pre favourite": V.pre > .5, "pre strong fav": V.pre > .62, "pre even": V.pre.between(.42, .58),
 "kills+": V.kills > 2, "kills-": V.kills < -2, "kills5+": V.kills5 >= 2, "kills5-": V.kills5 <= -2, "towers+": V.towers >= 1, "towers-": V.towers <= -1, "towers=": V.towers == 0, "aegis": V.aegis > 0, "rosh+": V.rosh > 0, "rosh-": V.rosh < 0,
 "late heroes": V.hlate > 2, "early heroes": V.hlate < -2, "good draft": V.hero > .08, "bad draft": V.hero < -.08, "rich carry": V.top1 > 800, "poor carry": V.top1 < -800, "top3+": V.top3 > 1000, "form+": V.form > .08, "form-": V.form < -.08,
 "comeback team": V.come > .28, "enemy throws": V.oppHold < .74, "enemy bb": V.oppbb >= 1, "no bb": V.ownbb == 0, "odds falling": V.dp5 > .06, "odds rising": V.dp5 < -.06, "won last": V.lastWon == True, "lost last": V.lastWon == False, "model ev": V.pm * V.o > 1.1, "model ev+": V.pm * V.o > 1.25, "tier1": V.tier == 1}
names = list(C); X = np.array([C[n].fillna(False).to_numpy(bool) for n in names])
ids = V.id.to_numpy(); o = V.o.to_numpy(); won = V.won.to_numpy(); tr = (V.month < SPLIT).to_numpy(); e1 = (V.month < "2026-05").to_numpy()
WIN = {"8-18": (8, 18), "12-25": (12, 25), "18-32": (18, 32), "25-45": (25, 45)}; OB = {"2-3": 3, "2-4.5": 4.5}
ctx = [(a, b, (V["min"].between(*WIN[a]) & (V.o < OB[b])).to_numpy()) for a in WIN for b in OB]
def pick(m):
    i = np.flatnonzero(m)
    return i[np.r_[True, ids[i][1:] != ids[i][:-1]]] if len(i) else i
def run(pl):
    out = []
    for a, b, base in ctx:
        ix = np.flatnonzero(base); XX = X[:, ix]; I = ids[ix]; T = tr[ix]; E1 = e1[ix]; P = pl[ix]; O = o[ix]
        for r in (2, 3):
            for c in itertools.combinations(range(len(names)), r):
                m = XX[c[0]] & XX[c[1]]
                if r == 3: m = m & XX[c[2]]
                j = np.flatnonzero(m)
                if len(j) < 40: continue
                j = j[np.r_[True, I[j][1:] != I[j][:-1]]]; t = T[j]; n = t.sum()
                if n < 40: continue
                k = j[t]; p = P[k]; h = E1[k]; s = p.sum(); 
                q = j[~t]; out.append((a, b, c, n, s / n, s / np.sqrt((O[k] - 1).sum()), p[h].mean() if h.sum() > 9 else -1, p[~h].mean() if (~h).sum() > 9 else -1, len(q), P[q].mean() if len(q) else np.nan, P[q].sum()))
    return pd.DataFrame(out, columns="win band c n roi z r1 r2 nt rt st".split())
def report(D, lab):
    G = D[(D.r1 > 0) & (D.r2 > 0)].sort_values("z", ascending=False); r = []
    for k in (1, 10, 50, 200, 1000): x = G.head(k); r.append(f"top{k}: tune {x.roi.mean():+.0%} test {x.st.sum()/max(1,x.nt.sum()):+.1%} ({(x.rt>0).mean():.0%} profitable)")
    print(lab, len(D), "combos |", " | ".join(r)); return G
t0 = time.time(); pl = np.where(won, o - 1, -1.); D = run(pl); print("seconds", round(time.time() - t0)); G = report(D, "REAL")
print("all combos: tune ROI", f"{D.roi.mean():+.1%}", "test ROI", f"{D.st.sum()/D.nt.sum():+.1%}", "corr tune/test", round(D[D.nt >= 15][["z", "rt"]].corr().iloc[0, 1], 3))
for r in G.head(12).itertuples(): print("  ", " + ".join(names[i] for i in r.c), "| min", r.win, "odds", r.band, f"| tune {r.n} bets {r.roi:+.0%} | TEST {r.nt} bets {r.rt:+.0%}")
# rules good in BOTH periods, compared with how many luck gives
fp = L[L.type == "win"].sort_values("min").groupby("id").tail(1).set_index("id"); pr = np.where(fp.radiantIsP1.astype(bool), fp.fair, 1 - fp.fair); pr = pd.Series(pr, index=fp.index)
rad = V.radiant.to_numpy(bool); rng = np.random.default_rng(3); both = lambda D: ((D.r1 > .1) & (D.r2 > .1) & (D.nt >= 25) & (D.rt > .1)).sum(); print("combos +10% in all three periods: real", both(D))
sim = []
for s in range(12):
    y = pd.Series(rng.random(len(pr)) < pr.values, index=pr.index); w = y.reindex(ids).to_numpy() == rad; d = run(np.where(w, o - 1, -1.)); g = d[(d.r1 > 0) & (d.r2 > 0)].sort_values("z", ascending=False).head(50); sim.append((both(d), d.z.max(), g.roi.mean()))
print("luck runs: count", [int(x[0]) for x in sim], "best z real", round(D.z.max(), 2), "luck", [round(float(x[1]), 2) for x in sim])
G[(G.r1 > .1) & (G.r2 > .1) & (G.nt >= 25) & (G.rt > .1)].assign(txt=lambda d: [" + ".join(names[i] for i in c) for c in d.c]).to_pickle("/tmp/both.pkl")
from collections import Counter
B = pd.read_pickle("/tmp/both.pkl"); print("signals most common in rules good everywhere:", Counter(names[i] for c in B.c for i in c).most_common(12)); print(B.sort_values("z", ascending=False)[["txt", "win", "band", "n", "roi", "nt", "rt"]].head(15).to_string())
# value model on odds>2 only, monthly walk-forward
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
F = "gold xp dg3 dg8 top1 top3 pelo telo hero hlate kills kills5 towers rosh aegis oppbb ownbb come oppHold form".split()
Z = V[V["min"].between(10, 45) & (V.o < 5)].copy(); lg = np.log(Z.fp / (1 - Z.fp)); Q = np.c_[Z[F].fillna(0), lg, (Z.pre.fillna(Z.fp)), np.log(Z.pm.clip(.01, .99) / (1 - Z.pm.clip(.01, .99)))]; Z["p"] = np.nan
for mo in sorted(Z.month.unique())[3:]:
    a, b = (Z.month < mo).to_numpy(), (Z.month == mo).to_numpy(); sc = StandardScaler().fit(Q[a]); wt = 1 / Z[a].groupby("id")["min"].transform("size"); m = LogisticRegression(C=.02, max_iter=2000).fit(sc.transform(Q[a]), Z.won[a], sample_weight=wt * 5); Z.loc[b, "p"] = m.predict_proba(sc.transform(Q[b]))[:, 1]
for e in (0, .1, .2, .3): b = Z[Z.p * Z.o > 1 + e].groupby("id").head(1); print(f"value model edge>{e:.0%}", f(b), "| Sep-Dec", f(b[b.month >= SPLIT]))
