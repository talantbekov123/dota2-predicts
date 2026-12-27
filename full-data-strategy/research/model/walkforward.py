"""Walk-forward models: every month is predicted by models trained only on matches that finished in earlier months."""
import os, collections
import numpy as np, pandas as pd, orjson
from scipy.stats import nbinom
from sklearn.ensemble import HistGradientBoostingClassifier as GBC, HistGradientBoostingRegressor as GBR
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data", "model")
M = pd.read_pickle(f"{ROOT}/matches.pkl"); S = pd.read_pickle(f"{ROOT}/states.pkl")
M["month"] = pd.to_datetime(M.start, unit="s").dt.strftime("%Y-%m")

# ---- ratings known before each match ----
te, pe = collections.defaultdict(lambda: 1500.), collections.defaultdict(lambda: 1500.)
tn = collections.Counter(); hw = collections.defaultdict(lambda: [0., 0.]); hk = collections.defaultdict(lambda: [0., 0.])
tk = collections.defaultdict(lambda: None); hd = collections.defaultdict(lambda: [0., 0.]); gk = 51.; gd = 2300.
R = []; pend = []
def shr(d, h, prior, k=30): return (d[h][0] + prior * k) / (d[h][1] + k)
def settle(m):
    global gk, gd
    w = m.win; e = 1 / (1 + 10 ** ((te[m.dteam] - te[m.rteam]) / 400)); te[m.rteam] += 32 * (w - e); te[m.dteam] -= 32 * (w - e)
    a, b = np.mean([pe[p] for p in m.rp]), np.mean([pe[p] for p in m.dp]); e = 1 / (1 + 10 ** ((b - a) / 400))
    for p in m.rp: pe[p] += 28 * (w - e)
    for p in m.dp: pe[p] -= 28 * (w - e)
    kills = m.rs + m.ds; exc = kills - gk
    for t, f, ag in ((m.rteam, m.rs, m.ds), (m.dteam, m.ds, m.rs)):
        o = tk[t] or [0., 0., 0.]; n = min(tn[t], 15) + 4; tk[t] = [o[0] + (exc - o[0]) / n, o[1] + (f - gk / 2 - o[1]) / n, o[2] + (ag - gk / 2 - o[2]) / n]; tn[t] += 1
    for hs, won in ((m.rh, w), (m.dh, 1 - w)):
        for h in hs:
            hw[h][0] += won; hw[h][1] += 1; hk[h][0] += exc; hk[h][1] += 1; hd[h][0] += (m.dur - gd) / 60; hd[h][1] += 1
    gk += (kills - gk) / 150; gd += (m.dur - gd) / 150
for m in M.itertuples():
    while pend and pend[0].start + pend[0].dur + 1800 <= m.start: settle(pend.pop(0))
    z = [0., 0., 0.]; a, b = tk[m.rteam] or z, tk[m.dteam] or z
    R.append((te[m.rteam] - te[m.dteam], np.mean([pe[p] for p in m.rp]) - np.mean([pe[p] for p in m.dp]), min(tn[m.rteam], tn[m.dteam]),
        sum(shr(hw, h, .5) for h in m.rh) - sum(shr(hw, h, .5) for h in m.dh), a[0] + b[0], a[1] - b[1] , a[1] + b[2], b[1] + a[2],
        sum(shr(hk, h, 0.) for h in m.rh + m.dh), sum(shr(hd, h, 0.) for h in m.rh) - sum(shr(hd, h, 0.) for h in m.dh), sum(shr(hd, h, 0.) for h in m.rh + m.dh), gk, gd))
    pend.append(m); pend.sort(key=lambda q: q.start + q.dur)
RC = "telo pelo ngames hero tkill tkdiff rexp dexp hkill hlate hlen gk gd".split()
M[RC] = R
D = S.merge(M[["id", "start", "month", "win", "rs", "ds", "dur"] + RC], on="id")
D["abspelo"] = D.pelo.abs(); D["absgold"] = D.gold.abs()

WIN = "min gold xp dg3 dg8 kr kd kr5 kd5 tr td t3r t3d rxr rxd ror rod aer aed bbr bbd total top1 top3 telo pelo ngames hero hlate hlen".split()
def mirror(d):
    e = d.copy()
    for c in "gold xp dg3 dg8 top1 top3 telo pelo hero hlate".split(): e[c] = -d[c]
    for a, b in (("kr","kd"),("kr5","kd5"),("tr","td"),("t3r","t3d"),("rxr","rxd"),("ror","rod"),("aer","aed"),("bbr","bbd")): e[a], e[b] = d[b], d[a]
    e["win"] = 1 - d.win; return e
KIL = "min absgold gold kr kd kr5 kd5 tr td rxr rxd total abspelo pelo tkill tkdiff rexp dexp hkill hlen gk gd".split()
def nb_over(mu, line, disp):   # P(remaining > line)
    r = mu / np.maximum(disp - 1, .05); return 1 - nbinom.cdf(np.floor(line), r, r / (r + mu))

out = []
months = sorted(M.month.unique())
for mo in months[1:]:
    t0 = pd.Timestamp(mo + "-01").timestamp()
    tr = D[(D.start + D.dur < t0) & (D["min"] % 2 == 0)]; te_ = D[D.month == mo].copy()
    X = pd.concat([tr, mirror(tr)]); w = 1 / X.groupby("id")["min"].transform("size")
    kw = dict(learning_rate=.05, max_iter=250, max_leaf_nodes=12, min_samples_leaf=400, l2_regularization=20, max_features=.5, random_state=1)
    c = GBC(**kw).fit(X[WIN], X.win, sample_weight=w / w.mean())
    te_["pw"] = (c.predict_proba(te_[WIN])[:, 1] + 1 - c.predict_proba(mirror(te_)[WIN])[:, 1]) / 2
    tk_ = D[(D.start + D.dur < t0) & (D["min"] <= 20)]
    for nm, tgt in (("kt", lambda d: d.rs + d.ds - d.kr - d.kd), ("kr_", lambda d: d.rs - d.kr), ("kd_", lambda d: d.ds - d.kd)):
        g = GBR(loss="poisson", learning_rate=.04, max_iter=150, max_leaf_nodes=8, min_samples_leaf=600, l2_regularization=20, max_features=.5, random_state=1)
        y = tgt(tk_).clip(lower=0); g.fit(tk_[KIL], y); te_["mu_" + nm] = g.predict(te_[KIL]); mu = g.predict(tk_[KIL]); te_["disp_" + nm] = float(np.mean((y - mu) ** 2 / mu))
    out.append(te_); print(mo, "train maps", tr.id.nunique(), "test maps", te_.id.nunique(), flush=True)
P = pd.concat(out); P.to_pickle(f"{ROOT}/pred.pkl")
ll = lambda p, y: float(-np.mean(np.log(np.where(y == 1, p, 1 - p))))
for k in (0, 10, 20, 30): q = P[P["min"] == k]; print("min", k, "win logloss", round(ll(q.pw, q.win), 4), "acc", round(((q.pw > .5) == (q.win == 1)).mean(), 3), "kills MAE", round((q.rs + q.ds - q.kr - q.kd - q.mu_kt).abs().mean(), 2))
