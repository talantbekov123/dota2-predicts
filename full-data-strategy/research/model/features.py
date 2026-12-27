"""Per-minute game state for every OpenDota match, using only events up to that minute."""
import glob, os, sys
from multiprocessing import Pool
import numpy as np, orjson, pandas as pd

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "data")
MAXMIN = 70

def one(f):
    m = orjson.loads(open(f, "rb").read())
    P = m.get("players") or []
    g, x = m.get("radiant_gold_adv") or [], m.get("radiant_xp_adv") or []
    if len(P) != 10 or len(g) < 10 or m.get("radiant_win") is None: return None
    rad = [p for p in P if p["player_slot"] < 128]; dire = [p for p in P if p["player_slot"] >= 128]
    if len(rad) != 5 or len(dire) != 5: return None
    base = dict(id=m["match_id"], start=m["start_time"], dur=m["duration"], win=int(m["radiant_win"]),
        rteam=m.get("radiant_team_id") or m.get("radiant_name") or 0, dteam=m.get("dire_team_id") or m.get("dire_name") or 0,
        rs=m.get("radiant_score"), ds=m.get("dire_score"), patch=m.get("patch"),
        rp=[p.get("account_id") or 0 for p in rad], dp=[p.get("account_id") or 0 for p in dire],
        rh=[p.get("hero_id") or 0 for p in rad], dh=[p.get("hero_id") or 0 for p in dire])
    kt = {s: np.sort([k["time"] for p in t for k in (p.get("kills_log") or [])]) for s, t in (("r", rad), ("d", dire))}
    bb = {s: np.sort([k["time"] for p in t for k in (p.get("buyback_log") or [])]) for s, t in (("r", rad), ("d", dire))}
    tw = {"r": [], "d": []}; rx = {"r": [], "d": []}; t3 = {"r": [], "d": []}; ro = {"r": [], "d": []}
    for o in m.get("objectives") or []:
        if o["type"] == "building_kill":
            s = "r" if "badguys" in o["key"] else "d"   # side that gains
            if "tower" in o["key"]:
                tw[s].append(o["time"])
                if "tower3" in o["key"] or "tower4" in o["key"]: t3[s].append(o["time"])
            elif "rax" in o["key"]: rx[s].append(o["time"])
        elif o["type"] == "CHAT_MESSAGE_ROSHAN_KILL":
            ro["r" if o.get("team") == 2 else "d"].append(o["time"])
    n = min(len(g), MAXMIN + 1)
    G = {s: np.array([[(p.get("gold_t") or [0])[min(k, len(p.get("gold_t") or [0]) - 1)] for k in range(n)] for p in t], float) for s, t in (("r", rad), ("d", dire))}
    rows = []
    for k in range(n):
        if k * 60 >= m["duration"]: break
        T = k * 60
        c = lambda a: int(np.sum(np.asarray(a) <= T))
        rc = lambda a, w: int(np.sum((np.asarray(a) <= T) & (np.asarray(a) > T - w)))
        gr, gd = np.sort(G["r"][:, k])[::-1], np.sort(G["d"][:, k])[::-1]
        rows.append((k, g[k], x[k] if k < len(x) else 0, g[k] - g[max(0, k - 3)], g[k] - g[max(0, k - 8)],
            c(kt["r"]), c(kt["d"]), rc(kt["r"], 300), rc(kt["d"], 300), c(tw["r"]), c(tw["d"]), c(t3["r"]), c(t3["d"]), c(rx["r"]), c(rx["d"]),
            c(ro["r"]), c(ro["d"]), rc(ro["r"], 300), rc(ro["d"], 300), rc(bb["r"], 480), rc(bb["d"], 480),
            gr.sum() + gd.sum(), gr[0] - gd[0], gr[:3].sum() - gd[:3].sum()))
    base["klog"] = len(kt["r"]) + len(kt["d"])
    return base, rows

COLS = "min gold xp dg3 dg8 kr kd kr5 kd5 tr td t3r t3d rxr rxd ror rod aer aed bbr bbd total top1 top3".split()
if __name__ == "__main__":
    files = sorted(glob.glob(os.path.join(ROOT, "matches", "*.json")))
    with Pool(8) as p: out = [o for o in p.imap_unordered(one, files, 32) if o]
    M = pd.DataFrame([o[0] for o in out]).sort_values(["start", "id"]).reset_index(drop=True)
    S = pd.DataFrame([(o[0]["id"], *r) for o in out for r in o[1]], columns=["id"] + COLS)
    os.makedirs(os.path.join(ROOT, "model"), exist_ok=True)
    M.to_pickle(os.path.join(ROOT, "model", "matches.pkl")); S.to_pickle(os.path.join(ROOT, "model", "states.pkl"))
    print(len(files), "files", len(M), "matches", len(S), "states")
    k = M.rs + M.ds; print("kills median", k.median(), "kill log minus score:", (M.klog - k).describe().round(2).to_dict())
    print(M.groupby(pd.to_datetime(M.start, unit="s").dt.strftime("%Y-%m")).agg(n=("id", "size"), kills=("rs", lambda s: (s + M.ds[s.index]).mean()), dur=("dur", "mean"), radwin=("win", "mean"), patch=("patch", "max")).round(2))
