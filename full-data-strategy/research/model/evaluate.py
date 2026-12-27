"""Compare models with Pinnacle, blend them using past months only, and score the bets that follow."""
import os, sys, warnings, numpy as np, pandas as pd, orjson
from scipy.stats import nbinom
from sklearn.linear_model import LogisticRegression
warnings.filterwarnings("ignore")
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data", "model")
Q = pd.read_pickle(f"{ROOT}/quotes.pkl"); P = pd.read_pickle(f"{ROOT}/pred.pkl")
C = pd.DataFrame(orjson.loads(open(f"{ROOT}/clock.json", "rb").read()))[["id", "fixtureId", "mapNo", "radiantIsP1", "fitted", "tier"]]
Q["k"] = Q["min"].clip(lower=0)
D = Q.merge(P.rename(columns={"min": "k"}), on=["id", "k"]).merge(C, on="id")
lg = lambda p: np.log(np.clip(p, 1e-4, 1 - 1e-4) / (1 - np.clip(p, 1e-4, 1 - 1e-4)))
D["fair"] = (1 / D.a) / (1 / D.a + 1 / D.b)
def over(mu, disp, need):
    r = mu / np.maximum(disp - 1, .05); return 1 - nbinom.cdf(np.floor(need), r, r / (r + mu))
w = D.type == "win"; D.loc[w, "pm"] = np.where(D[w].radiantIsP1, D[w].pw, 1 - D[w].pw); D.loc[w, "y"] = np.where(D[w].radiantIsP1, D[w].win, 1 - D[w].win)
s = D.type == "kills"; q = D[s]; D.loc[s, "pm"] = over(q.mu_kt, q.disp_kt, q.line - q.kr - q.kd); D.loc[s, "y"] = (q.rs + q.ds > q.line).astype(float)
for t, first in (("kt1", True), ("kt2", False)):
    s = D.type == t; q = D[s]; rad = q.radiantIsP1 == first
    D.loc[s, "pm"] = np.where(rad, over(q.mu_kr_, q.disp_kr_, q.line - q.kr), over(q.mu_kd_, q.disp_kd_, q.line - q.kd)); D.loc[s, "y"] = (np.where(rad, q.rs, q.ds) > q.line).astype(float)
s = D.type == "khcp"; q = D[s]; sg = np.where(q.radiantIsP1, 1, -1); mean = sg * ((q.kr + q.mu_kr_) - (q.kd + q.mu_kd_)); sd = np.sqrt(q.mu_kr_ * q.disp_kr_ + q.mu_kd_ * q.disp_kd_) * 1.15
from scipy.stats import norm
D.loc[s, "pm"] = norm.cdf((mean + q.line) / sd); D.loc[s, "y"] = (sg * (q.rs - q.ds) + q.line > 0).astype(float)
D = D[D.pm.notna()]; D["pm"] = D.pm.clip(.01, .99)
ll = lambda p, y: float(-np.mean(np.log(np.where(y == 1, p, 1 - p))))
D["seg"] = D.type + np.where(D["min"] < 0, "_pre", np.where(D["min"] == 0, "_draft", "_live"))
# main line only for kill markets: the most balanced line on offer
D["bal"] = (D.fair - .5).abs(); L = D.sort_values("bal").groupby(["id", "min", "type"]).head(1).sort_values(["start", "id", "min"])
L.to_pickle(f"{ROOT}/eval.pkl")
def bets(d, pc, edge, a="a", b="b"):
    d = d.copy(); d["ea"] = d[pc] * d.a - 1; d["eb"] = (1 - d[pc]) * d.b - 1
    d = d[(d[["ea", "eb"]].max(axis=1) > edge)].sort_values(["start", "id", "min"]).groupby("id").head(1)
    s = d.ea > d.eb; o = np.where(s, d[a], d[b]); won = np.where(s, d.y == 1, d.y == 0)
    d["odds"] = o; d["won"] = won; d["pl"] = np.where(won, o - 1, -1.); d["side"] = np.where(s, "a", "b"); return d[d.odds.notna()]
def f(d):
    n = len(d)
    if n < 5: return f"{n} bets"
    return f"{n:4d} bets win {d.won.mean():.0%} odds {d.odds.mean():.2f} ROI {d.pl.mean():+.1%} ±{1.96*np.sqrt((d.odds-1).mean()/n):.1%}"
if __name__ == "__main__":
    for seg, d in L.groupby("seg"):
        d = d.copy(); d["month"] = d.month; ms = sorted(d.month.unique()); d["bl"] = np.nan; co = None
        for mo in ms:
            tr = d[d.month < mo]
            if tr.id.nunique() < 120: continue
            X = lambda z: np.c_[lg(z.fair), lg(z.pm) - lg(z.fair)]
            wt = 1 / tr.groupby("id")["min"].transform("size"); m = LogisticRegression(C=1).fit(X(tr), tr.y, sample_weight=wt)
            d.loc[d.month == mo, "bl"] = m.predict_proba(X(d[d.month == mo]))[:, 1]; co = m.coef_[0].round(2)
        e = d[d.bl.notna()]
        print(f"\n== {seg}: {d.id.nunique()} maps {ms[0]}..{ms[-1]}; blended {e.id.nunique()} maps, last weights market/model {co}")
        if not len(e): 
            print("  raw logloss market", round(ll(d.fair, d.y), 4), "model", round(ll(d.pm, d.y), 4), "actual", round(d.y.mean(), 3), "market says", round(d.fair.mean(), 3)); continue
        print("  logloss market", round(ll(e.fair, e.y), 4), "model", round(ll(e.pm, e.y), 4), "blend", round(ll(e.bl, e.y), 4), "| y", round(e.y.mean(), 3), "market", round(e.fair.mean(), 3), "model", round(e.pm.mean(), 3))
        for ed in (0, .03, .06, .1): print(f"  blend edge>{ed:.0%}: {f(bets(e,'bl',ed))}  | 30s later {f(bets(e,'bl',ed,'a30','b30'))}")
        for ed in (.1, .2): print(f"  raw model edge>{ed:.0%}: {f(bets(d,'pm',ed))}")
