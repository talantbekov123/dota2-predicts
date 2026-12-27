"""Every two-way Pinnacle quote at each game minute, plus the price 30s and 90s later."""
import os, bisect, collections
from datetime import datetime
import orjson, numpy as np, pandas as pd
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data")
MAXAGE = 90
TYPES = {"moneyline": "win", "totals-kills": "kills", "spreads-kills": "khcp", "drawnobet-kills": "kdnb",
         "teamtotals-kills-team1": "kt1", "teamtotals-kills-team2": "kt2"}

def ts(s): return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
def series(ov):
    p = ov["players"].get("0") or []
    a = sorted((ts(q["createdAt"]), q["price"] or 0, q["active"] is not False, q.get("limit") or 0) for q in p)
    return [q[0] for q in a], a
def at(s, t, age):
    i = bisect.bisect_right(s[0], t) - 1
    if i < 0: return None
    q = s[1][i]
    return q if q[2] and q[1] > 1 and t - q[0] <= age else None

if __name__ == "__main__":
    clock = orjson.loads(open(f"{ROOT}/model/clock.json", "rb").read())
    mk = {m["marketId"]: m for m in orjson.loads(open(f"{ROOT}/oddspapi/markets.json", "rb").read())}
    h = orjson.loads(open(f"{ROOT}/oddspapi/historical-odds-cache.json", "rb").read())
    out = []
    for c in clock:
        x = h[c["fixtureId"]]["bookmakers"]["pinnacle+30"]["markets"]
        for mid, mv in x.items():
            d = mk[int(mid)]
            if d["marketType"] not in TYPES or d["period"] != f"p{c['mapNo']}": continue
            o = [mv["outcomes"].get(str(q["outcomeId"])) for q in d["outcomes"]]
            if None in o: continue
            A, B = series(o[0]), series(o[1])
            if not A[0] or not B[0]: continue
            lo, hi = A[0][0], A[0][-1] + MAXAGE
            for k in range(-1, len(c["pause"])):
                if k >= 0 and k * 60 >= c["duration"]: break
                t = c["start"] if k < 0 else c["start"] + (k + c["pause"][k] + c["shift"]) * 60
                age = 6 * 3600 if k <= 0 else MAXAGE
                if t < lo or (k > 0 and t > hi): continue
                a, b = at(A, t, age), at(B, t, age)
                if not a or not b: continue
                v = 1 / a[1] + 1 / b[1]
                if v < 1 or v > 1.2: continue
                r = [c["id"], k, TYPES[d["marketType"]], d["handicap"], a[1], b[1], a[3], b[3]]
                for dl in (30, 90):
                    p, q = at(A, t + dl, age), at(B, t + dl, age)
                    r += [p[1] if p else np.nan, q[1] if q else np.nan]
                out.append(r)
    Q = pd.DataFrame(out, columns="id min type line a b la lb a30 b30 a90 b90".split())
    Q.to_pickle(f"{ROOT}/model/quotes.pkl")
    Q["v"] = 1 / Q.a + 1 / Q.b
    print(Q.groupby("type").agg(rows=("id", "size"), maps=("id", "nunique"), margin=("v", "mean"), limit=("la", "median"), sus30=("a30", lambda s: s.isna().mean())).round(3))
    live = Q[Q["min"] > 0]; print("live", live.groupby("type").agg(rows=("id", "size"), maps=("id", "nunique"), margin=("v", "mean"), limit=("la", "median")).round(3))
