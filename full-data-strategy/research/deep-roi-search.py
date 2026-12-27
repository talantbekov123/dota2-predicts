"""Deep walk-forward ROI search on 2026 Pinnacle map-winner (and kill) markets.

Rules are chosen on earlier months only. Later months are scored as they fell.
One bet per map. Live prices must be no older than 90 seconds. Stake ROI is
profit / units staked. Bank ROI uses $1,000 start and 10% of the current bank.
"""
from __future__ import annotations

import itertools
import json
import math
import os
from collections import defaultdict

import numpy as np
import pandas as pd

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA = os.path.join(ROOT, "data")
MODEL = os.path.join(DATA, "model")
OUT = os.path.join(DATA, "deep-roi-search.json")
SPLIT = "2026-09"
WARMUP = 3  # months of history before walk-forward betting starts
MIN_TRAIN = 25
MIN_TEST = 12


def load():
    L = pd.read_pickle(f"{MODEL}/eval.pkl")
    M = pd.read_pickle(f"{MODEL}/matches.pkl")
    S = pd.read_pickle(f"{MODEL}/states.pkl")
    ds = {r["id"]: r for r in json.load(open(f"{DATA}/strategy-dataset.json"))}
    clock = {c["id"]: c for c in json.load(open(f"{MODEL}/clock.json"))}
    index = {r["match_id"]: r for r in json.load(open(f"{DATA}/matches-index.json"))["matches"]}
    return L, M, S, ds, clock, index


def team_habits(M, S):
    g = S[S["min"].between(10, 35)].groupby("id").gold.agg(["min", "max"])
    MM = M.merge(g.rename(columns={"min": "lo", "max": "hi"}), left_on="id", right_index=True, how="left").sort_values(["start", "id"])
    come, hold, form = (defaultdict(list) for _ in range(3))
    pend, rows = [], []

    def settle(m):
        for t, won, low, high in (
            (m.rteam, m.win, m.lo, m.hi),
            (m.dteam, 1 - m.win, -m.hi, -m.lo),
        ):
            if pd.notna(low) and low < -4000:
                come[t].append(won)
            if pd.notna(high) and high > 4000:
                hold[t].append(won)
            form[t].append(won)

    def rate(d, t, prior, k=6, n=25):
        v = d[t][-n:]
        return (sum(v) + prior * k) / (len(v) + k)

    for m in MM.itertuples():
        while pend and pend[0].start + pend[0].dur + 1800 <= m.start:
            settle(pend.pop(0))
        rows.append(
            (
                m.id,
                rate(come, m.rteam, 0.25),
                rate(come, m.dteam, 0.25),
                rate(hold, m.rteam, 0.75),
                rate(hold, m.dteam, 0.75),
                rate(form, m.rteam, 0.5, 4, 10),
                rate(form, m.dteam, 0.5, 4, 10),
            )
        )
        pend.append(m)
    return pd.DataFrame(rows, columns="id cr cd hr hd fr fd".split()).set_index("id")


def sides_from_win(W, H, ds):
    W = W.join(H, on="id")
    W["p1"] = W.radiantIsP1.astype(bool)
    out = []
    for rad, sg in ((True, 1), (False, -1)):
        d = pd.DataFrame(
            {
                "id": W.id,
                "min": W["min"],
                "month": W.month,
                "start": W.start,
                "tier": W.tier,
                "mapNo": W.mapNo,
                "fitted": W.fitted,
                "radiant": rad,
            }
        )
        a = W.p1 == rad
        d["o"] = np.where(a, W.a, W.b)
        d["o30"] = np.where(a, W.a30, W.b30)
        d["o90"] = np.where(a, W.a90, W.b90)
        d["fp"] = np.where(a, W.fair, 1 - W.fair)
        d["pm"] = np.where(a, W.pm, 1 - W.pm)
        d["won"] = (W.win == 1) == rad
        for c in "gold xp dg3 dg8 top1 top3 telo pelo hero hlate".split():
            d[c] = sg * W[c]
        x, y = ("r", "d") if rad else ("d", "r")
        d["kills"] = W["k" + x] - W["k" + y]
        d["kills5"] = W[f"k{x}5"] - W[f"k{y}5"]
        d["towers"] = W["t" + x] - W["t" + y]
        d["t3"] = W["t3" + x] - W["t3" + y]
        d["rax"] = W["rx" + x] - W["rx" + y]
        d["aegis"] = W["ae" + x]
        d["rosh"] = W["ro" + x] - W["ro" + y]
        d["oppbb"] = W["bb" + y]
        d["ownbb"] = W["bb" + x]
        d["come"] = W["c" + x]
        d["oppHold"] = W["h" + y]
        d["form"] = W["f" + x] - W["f" + y]
        d["dur"] = W.dur
        out.append(d)
    A = pd.concat(out, ignore_index=True)
    A["pl"] = np.where(A.won, A.o - 1, -1.0)
    A["ev"] = A.pm * A.o - 1
    A = A.sort_values(["start", "id", "min", "radiant"]).reset_index(drop=True)
    base = A.set_index(["id", "min"]).fp
    # fp is duplicated per side at a minute if both sides exist; take the side's own fp
    A["preOdds"] = [
        (ds[i]["preR"] if r else ds[i]["preD"]) if i in ds else np.nan for i, r in zip(A.id, A.radiant)
    ]
    opp_odds = [
        (ds[i]["preD"] if r else ds[i]["preR"]) if i in ds else np.nan for i, r in zip(A.id, A.radiant)
    ]
    A["pre"] = np.where(
        (A.preOdds > 1) & (pd.Series(opp_odds) > 1),
        (1 / A.preOdds) / ((1 / A.preOdds) + (1 / pd.Series(opp_odds))),
        A.fp,
    )
    won_before = []
    for i, r in zip(A.id, A.radiant):
        wb = ds[i]["wonBefore"] if i in ds else []
        won_before.append(sum(wb) if r else (len(wb) - sum(wb)))
    A["mapsWon"] = won_before
    A["mapsPlayed"] = [len(ds[i]["wonBefore"]) if i in ds else 0 for i in A.id]
    A["seriesType"] = [ds[i]["seriesType"] if i in ds else None for i in A.id]
    # odds drift vs 3 and 5 minutes earlier, same side
    key = A.set_index(["id", "radiant", "min"]).fp
    for k in (3, 5):
        prev = key.reindex(pd.MultiIndex.from_arrays([A.id, A.radiant, A["min"] - k])).values
        A[f"dp{k}"] = A.fp.values - prev
    return A


def first(d):
    if d.empty:
        return d
    return d.sort_values(["start", "id", "min"]).groupby("id", as_index=False).head(1)


def unit_stats(b):
    n = int(len(b))
    if n == 0:
        return None
    wins = int(b.won.sum())
    profit = float(b.pl.sum())
    odds = float(b.o.mean())
    return {
        "bets": n,
        "wins": wins,
        "hitRate": round(100 * wins / n, 1),
        "avgOdds": round(odds, 3),
        "roi": round(100 * profit / n, 1),
        "profit": round(profit, 2),
        "margin95": round(196 * math.sqrt(max(odds - 1, 0) / n), 1) if n else None,
    }


def zscore(b):
    if len(b) < 3:
        return -9.0
    den = math.sqrt(float((b.o - 1).sum()))
    return float(b.pl.sum() / den) if den else -9.0


def wall_ms(clock, match_id, minute):
    c = clock[match_id]
    pause = c["pause"][minute] if 0 <= minute < len(c["pause"]) else (c["pause"][-1] if c["pause"] else 0)
    return int((c["start"] + (minute + pause + c["shift"]) * 60) * 1000)


def attach_meta(b, ds, clock, index):
    rows = []
    for r in b.itertuples():
        mid = int(r.id)
        info = index.get(mid, {})
        row = ds.get(mid, {})
        minute = int(r.min)
        if mid not in clock:
            continue
        c = clock[mid]
        bet_ms = wall_ms(clock, mid, max(minute, 0))
        settle_ms = int((c["start"] + (c["duration"] / 60 + (c["pause"][-1] if c["pause"] else 0) + c["shift"]) * 60) * 1000)
        radiant = bool(r.radiant)
        gold = float(r.gold) if pd.notna(r.gold) else 0.0
        rows.append(
            {
                "matchId": mid,
                "tournament": c.get("tournament") or info.get("tournament") or row.get("tournament"),
                "liquipediaTier": int(c.get("tier") or info.get("liquipediaTier") or row.get("tier") or 0),
                "mapNo": int(c.get("mapNo") or row.get("mapNo") or 0),
                "date": pd.to_datetime(c["start"], unit="s", utc=True).strftime("%Y-%m-%d"),
                "betTime": pd.to_datetime(bet_ms, unit="ms", utc=True).isoformat().replace("+00:00", "Z"),
                "settleTime": pd.to_datetime(settle_ms, unit="ms", utc=True).isoformat().replace("+00:00", "Z"),
                "signalMinute": minute,
                "betMinute": minute,
                "team": (row.get("radiant") if radiant else row.get("dire")) or ("Radiant" if radiant else "Dire"),
                "opponent": (row.get("dire") if radiant else row.get("radiant")) or ("Dire" if radiant else "Radiant"),
                "goldAtSignal": gold if radiant else gold,
                "ratingGap": None if pd.isna(r.pelo) else round(float(-r.pelo), 1),
                "preOdds": None if pd.isna(getattr(r, "preOdds", np.nan)) else float(r.preOdds),
                "odds": float(r.o),
                "won": bool(r.won),
                "month": r.month,
            }
        )
    rows.sort(key=lambda x: (x["betTime"], x["matchId"]))
    return rows


def simulate_bank(bets, start=1000.0, pct=10.0, fee=0.5):
    bank = start
    peak = start
    min_bank = start
    max_dd = 0.0
    skipped = 0
    open_bets = []
    path = []

    def settle_until(ms):
        nonlocal bank, peak, min_bank, max_dd
        open_bets.sort(key=lambda x: x["settle"])
        while open_bets and open_bets[0]["settle"] <= ms:
            item = open_bets.pop(0)
            bank += item["stake"] * (item["odds"] - 1) if item["won"] else -item["stake"]
            peak = max(peak, bank)
            min_bank = min(min_bank, bank)
            max_dd = max(max_dd, (peak - bank) / peak if peak else 0)
            item["step"]["bank"] = round(bank, 2)

    for bet in bets:
        bet_ms = int(pd.Timestamp(bet["betTime"]).timestamp() * 1000)
        settle_ms = int(pd.Timestamp(bet["settleTime"]).timestamp() * 1000)
        settle_until(bet_ms)
        stake = bank * pct / 100
        available = bank - sum(x["stake"] for x in open_bets)
        if stake <= 0 or stake + fee > available:
            skipped += 1
            continue
        before = bank
        bank -= fee
        step = {
            "n": len(path) + 1,
            "matchId": bet["matchId"],
            "mapNo": bet["mapNo"],
            "stake": round(stake, 2),
            "fee": fee,
            "bankBefore": round(before, 2),
            "bank": None,
        }
        path.append(step)
        open_bets.append({"settle": settle_ms, "stake": stake, "odds": bet["odds"], "won": bet["won"], "step": step})
    settle_until(10**18)
    return {
        "start": start,
        "end": round(bank, 2),
        "bankRoi": round(100 * (bank / start - 1), 1),
        "bets": len(path),
        "skipped": skipped,
        "maxDdPct": round(100 * max_dd, 1),
        "minBank": round(min_bank, 2),
        "path": path,
    }


def late_price(b, col="o90"):
    if col not in b.columns:
        return b.iloc[0:0].copy()
    x = b[b[col].notna()].copy()
    x["o"] = x[col]
    x["pl"] = np.where(x.won, x.o - 1, -1.0)
    return x


RULES = []


def add_rule(name, family, fn):
    RULES.append((name, family, fn))


def build_rules():
    RULES.clear()
    windows = [(5, 15), (8, 18), (10, 22), (12, 25), (12, 30), (15, 28), (18, 32), (20, 35), (25, 45), (30, 55), (8, 40)]
    bands = [(1.03, 1.15), (1.05, 1.25), (1.10, 1.40), (1.20, 1.60), (1.40, 2.00), (1.50, 2.20), (1.80, 3.00), (2.00, 3.50), (2.00, 4.50), (2.50, 6.00), (1.03, 99), (1.40, 3.00)]

    def live(d):
        return d["min"] >= 5

    # High win-rate locks
    for gold, (a, b), (lo, hi) in itertools.product((4000, 6000, 8000, 10000, 12000), windows, ((1.03, 1.20), (1.03, 1.35), (1.05, 1.50), (1.03, 99))):
        add_rule(
            f"lock gold>{gold} min {a}-{b} odds {lo}-{hi}",
            "lock",
            lambda d, gold=gold, a=a, b=b, lo=lo, hi=hi: first(d[live(d) & d["min"].between(a, b) & (d.gold > gold) & (d.o >= lo) & (d.o < hi)]),
        )

    # Leader with leftover odds: market slow to shorten
    for gold, (a, b), lo in itertools.product((2000, 3000, 4000, 5000, 7000), windows, (1.40, 1.60, 1.80, 2.00, 2.20)):
        add_rule(
            f"slow-price lead gold>{gold} min {a}-{b} odds>={lo}",
            "slow-price",
            lambda d, gold=gold, a=a, b=b, lo=lo: first(d[live(d) & d["min"].between(a, b) & (d.gold > gold) & (d.o >= lo) & (d.o < 8)]),
        )

    # Weaker / underdog ahead
    for gap, gold, (a, b), (lo, hi) in itertools.product((30, 60, 100), (1500, 3000, 4000, 6000), ((10, 22), (12, 25), (12, 30), (18, 35)), ((1.03, 1.25), (1.20, 1.80), (1.40, 2.20), (1.40, 3.00), (2.00, 4.50))):
        add_rule(
            f"weaker{gap} ahead gold>{gold} min {a}-{b} odds {lo}-{hi}",
            "weaker",
            lambda d, gap=gap, gold=gold, a=a, b=b, lo=lo, hi=hi: first(
                d[live(d) & d["min"].between(a, b) & (d.pelo < -gap) & (d.gold > gold) & (d.o >= lo) & (d.o < hi)]
            ),
        )

    # Pre-map underdog now leading
    for pre, gold, (a, b), (lo, hi) in itertools.product((0.45, 0.40, 0.35, 0.30), (0, 1500, 3000), ((12, 25), (18, 32), (25, 45)), ((1.50, 2.50), (2.00, 3.50), (2.00, 4.50), (1.40, 3.00))):
        add_rule(
            f"pre-underdog {pre} leading gold>{gold} min {a}-{b} odds {lo}-{hi}",
            "underdog-lead",
            lambda d, pre=pre, gold=gold, a=a, b=b, lo=lo, hi=hi: first(
                d[live(d) & d["min"].between(a, b) & (d.pre < pre) & (d.gold > gold) & (d.o >= lo) & (d.o < hi)]
            ),
        )

    # Comeback: behind but recovering
    for behind, mom, (a, b), (lo, hi) in itertools.product((1500, 2500, 4000), (1500, 2500, 3500), ((12, 25), (18, 32), (25, 45)), ((1.80, 3.50), (2.00, 4.50), (2.50, 6.00))):
        add_rule(
            f"comeback behind {behind}+ mom {mom} min {a}-{b} odds {lo}-{hi}",
            "comeback",
            lambda d, behind=behind, mom=mom, a=a, b=b, lo=lo, hi=hi: first(
                d[live(d) & d["min"].between(a, b) & (d.gold < -behind) & (d.dg3 > mom) & (d.o >= lo) & (d.o < hi)]
            ),
        )

    # Barracks / late objectives
    for (a, b), (lo, hi), rax, t3 in itertools.product(((18, 40), (22, 50), (25, 55)), ((1.03, 1.30), (1.10, 1.50), (1.20, 1.80), (1.40, 2.20)), (1, 2), (0, 1)):
        add_rule(
            f"rax>={rax} t3>={t3} min {a}-{b} odds {lo}-{hi}",
            "objectives",
            lambda d, a=a, b=b, lo=lo, hi=hi, rax=rax, t3=t3: first(
                d[live(d) & d["min"].between(a, b) & (d.rax >= rax) & (d.t3 >= t3) & (d.o >= lo) & (d.o < hi)]
            ),
        )

    # Model expected value
    for edge, (a, b), (lo, hi) in itertools.product((0.05, 0.10, 0.15, 0.25), ((5, 20), (10, 30), (15, 40), (8, 45)), ((1.20, 2.00), (1.50, 2.50), (1.80, 3.50), (2.00, 4.50), (1.05, 1.50))):
        add_rule(
            f"model EV>{edge:.0%} min {a}-{b} odds {lo}-{hi}",
            "model",
            lambda d, edge=edge, a=a, b=b, lo=lo, hi=hi: first(
                d[live(d) & d["min"].between(a, b) & (d.ev > edge) & (d.o >= lo) & (d.o < hi)]
            ),
        )

    # Gold ahead of the live price: gold win chance vs implied
    for gap, (a, b), (lo, hi) in itertools.product((0.08, 0.12, 0.18, 0.25), ((8, 20), (12, 28), (18, 35), (10, 40)), ((1.30, 2.20), (1.50, 3.00), (1.80, 4.00), (1.05, 1.60))):
        add_rule(
            f"gold-vs-price gap>{gap} min {a}-{b} odds {lo}-{hi}",
            "gold-price",
            lambda d, gap=gap, a=a, b=b, lo=lo, hi=hi: first(
                d[
                    live(d)
                    & d["min"].between(a, b)
                    & (d.o >= lo)
                    & (d.o < hi)
                    & ((1 / (1 + np.exp(-d.gold / 2500.0))) - d.fp > gap)
                ]
            ),
        )

    # Map 2: last map winner / loser
    for who, (lo, hi) in itertools.product(("winner", "loser"), ((1.20, 1.60), (1.40, 2.00), (1.80, 2.80), (2.00, 3.50), (1.05, 99))):
        add_rule(
            f"map2 last-map {who} odds {lo}-{hi}",
            "series",
            lambda d, who=who, lo=lo, hi=hi: first(
                d[(d["min"] <= 1) & (d.mapNo == 2) & ((d.mapsWon == 1) if who == "winner" else (d.mapsWon == 0)) & (d.mapsPlayed == 1) & (d.o >= lo) & (d.o < hi)]
            ),
        )

    # Odds crash: price fell a lot without gold collapse
    for drop, (a, b), (lo, hi) in itertools.product((0.08, 0.12, 0.18), ((10, 25), (15, 32), (18, 40)), ((1.80, 3.50), (2.00, 4.50), (2.50, 6.00))):
        add_rule(
            f"odds-crash drop>{drop} min {a}-{b} odds {lo}-{hi}",
            "crash",
            lambda d, drop=drop, a=a, b=b, lo=lo, hi=hi: first(
                d[live(d) & d["min"].between(a, b) & (d.dp3 < -drop) & (d.dg3 > -1500) & (d.o >= lo) & (d.o < hi)]
            ),
        )

    # Quiet farm / XP vs gold
    for gold, (a, b), (lo, hi) in itertools.product((1000, 2000, 3000), ((12, 25), (18, 32), (15, 35)), ((1.50, 2.50), (2.00, 3.50), (1.20, 2.00))):
        add_rule(
            f"quiet-farm gold>{gold} min {a}-{b} odds {lo}-{hi}",
            "farm",
            lambda d, gold=gold, a=a, b=b, lo=lo, hi=hi: first(
                d[live(d) & d["min"].between(a, b) & (d.kills < 0) & (d.gold > gold) & (d.o >= lo) & (d.o < hi)]
            ),
        )
        add_rule(
            f"xp-ahead gold-flat xp>{gold} min {a}-{b} odds {lo}-{hi}",
            "farm",
            lambda d, gold=gold, a=a, b=b, lo=lo, hi=hi: first(
                d[live(d) & d["min"].between(a, b) & (d.xp > gold) & (d.gold < 800) & (d.o >= lo) & (d.o < hi)]
            ),
        )

    # Roshan / buyback / towers
    for (a, b), (lo, hi) in itertools.product(windows, ((1.40, 2.50), (2.00, 3.50), (1.10, 1.80), (1.03, 99))):
        add_rule(
            f"aegis not-behind min {a}-{b} odds {lo}-{hi}",
            "objectives",
            lambda d, a=a, b=b, lo=lo, hi=hi: first(d[live(d) & d["min"].between(a, b) & (d.aegis > 0) & (d.gold > -2000) & (d.o >= lo) & (d.o < hi)]),
        )
        add_rule(
            f"towers+2 gold>0 min {a}-{b} odds {lo}-{hi}",
            "objectives",
            lambda d, a=a, b=b, lo=lo, hi=hi: first(d[live(d) & d["min"].between(a, b) & (d.towers >= 2) & (d.gold > 0) & (d.o >= lo) & (d.o < hi)]),
        )
        add_rule(
            f"enemy buyback min {a}-{b} odds {lo}-{hi}",
            "objectives",
            lambda d, a=a, b=b, lo=lo, hi=hi: first(d[live(d) & d["min"].between(a, b) & (d.oppbb >= 1) & (d.ownbb == 0) & (d.gold > -2000) & (d.o >= lo) & (d.o < hi)]),
        )

    # Stronger team still cheap
    for gap, (lo, hi) in itertools.product((40, 80, 120), ((1.60, 2.20), (1.80, 2.60), (2.00, 3.20))):
        add_rule(
            f"pre stronger{gap} cheap odds {lo}-{hi}",
            "pre",
            lambda d, gap=gap, lo=lo, hi=hi: first(d[(d["min"] <= 0) & (d.pelo > gap) & (d.o >= lo) & (d.o < hi)]),
        )

    # Late even-gold favourite still expensive? skip. Favourite leading late lock already covered.

    # Map 3 decider: better rating
    add_rule(
        "map3 stronger rating odds 1.4-2.4",
        "series",
        lambda d: first(d[(d["min"] <= 1) & (d.mapNo == 3) & (d.pelo > 40) & (d.o >= 1.4) & (d.o < 2.4)]),
    )

    # High win rate + leftover price: leading and model agrees
    for gold, (a, b) in itertools.product((3000, 5000, 7000), ((12, 28), (18, 35), (20, 45))):
        add_rule(
            f"lead+model gold>{gold} min {a}-{b} odds 1.15-1.70",
            "lock",
            lambda d, gold=gold, a=a, b=b: first(
                d[live(d) & d["min"].between(a, b) & (d.gold > gold) & (d.pm > d.fp + 0.03) & (d.o >= 1.15) & (d.o < 1.70)]
            ),
        )

    return RULES


def kill_rules(L):
    K = L[L.type == "kills"].copy()
    if K.empty:
        return []
    # one main line per map-minute already in eval.pkl
    K["over"] = K.y == 1
    # remaining expected vs line already in pm
    out = []
    specs = []
    for edge, minute, side in itertools.product((0.05, 0.10, 0.15, 0.20), ((0, 8), (8, 16), (12, 22), (0, 20)), ("over", "under")):
        specs.append((f"kills {side} EV>{edge:.0%} min {minute[0]}-{minute[1]}", edge, minute, side))
    for name, edge, (a, b), side in specs:
        d = K[K["min"].between(a, b)].copy()
        if side == "over":
            d = d[d.pm * d.a - 1 > edge]
            d["o"] = d.a
            d["o90"] = d.a90
            d["won"] = d.over
            d["radiant"] = True
        else:
            d = d[(1 - d.pm) * d.b - 1 > edge]
            d["o"] = d.b
            d["o90"] = d.b90
            d["won"] = ~d.over
            d["radiant"] = False
        d["pl"] = np.where(d.won, d.o - 1, -1.0)
        d["gold"] = d.gold
        d["pelo"] = 0
        d["preOdds"] = np.nan
        bets = first(d)
        out.append((name, "kills", bets))
    # pace: if current kill rate projects well over the line
    for minute, buf in itertools.product((8, 12, 16, 20), (4, 8, 12)):
        d = K[K["min"] == minute].copy()
        played = d.kr + d.kd
        # remaining minutes crude: duration unknown live; use 38 min typical
        proj = played + (played / np.maximum(d["min"], 1)) * np.maximum(38 - d["min"], 0)
        over = d[proj > d.line + buf].copy()
        over["o"] = over.a
        over["o90"] = over.a90
        over["won"] = over.over
        over["radiant"] = True
        over["pl"] = np.where(over.won, over.o - 1, -1.0)
        over["pelo"] = 0
        over["preOdds"] = np.nan
        out.append((f"kills pace over min {minute} buffer {buf}", "kills", first(over)))
        under = d[proj < d.line - buf].copy()
        under["o"] = under.b
        under["o90"] = under.b90
        under["won"] = ~under.over
        under["radiant"] = False
        under["pl"] = np.where(under.won, under.o - 1, -1.0)
        under["pelo"] = 0
        under["preOdds"] = np.nan
        out.append((f"kills pace under min {minute} buffer {buf}", "kills", first(under)))
    return out


def score_rule(name, family, bets):
    if bets is None or bets.empty:
        return None
    train = bets[bets.month < SPLIT]
    test = bets[bets.month >= SPLIT]
    late = late_price(bets)
    rec = {
        "name": name,
        "family": family,
        "all": unit_stats(bets),
        "train": unit_stats(train),
        "test": unit_stats(test),
        "late90": unit_stats(late),
        "zTrain": round(zscore(train), 2),
        "zAll": round(zscore(bets), 2),
    }
    return rec, bets


def monthly_walkforward(rule_bets, months):
    """Each month after warmup, pick the best train z-score rule and bet only that month."""
    picked = []
    log = []
    names = list(rule_bets)
    for i, mo in enumerate(months):
        if i < WARMUP:
            continue
        best = None
        for name in names:
            b = rule_bets[name]
            tr = b[b.month < mo]
            if len(tr) < 40:
                continue
            z = zscore(tr)
            if best is None or z > best[0]:
                best = (z, name, tr)
        if not best:
            continue
        month_bets = rule_bets[best[1]]
        month_bets = month_bets[month_bets.month == mo]
        picked.append(month_bets)
        log.append(
            {
                "month": mo,
                "rule": best[1],
                "trainZ": round(best[0], 2),
                "train": unit_stats(best[2]),
                "next": unit_stats(month_bets),
            }
        )
    bets = pd.concat(picked) if picked else pd.DataFrame()
    return bets, log


def portfolio_walkforward(rule_bets, months, top=3):
    picked = []
    used_ids_by_month = {}
    log = []
    names = list(rule_bets)
    for i, mo in enumerate(months):
        if i < WARMUP:
            continue
        ranked = []
        for name in names:
            tr = rule_bets[name][rule_bets[name].month < mo]
            if len(tr) < 40:
                continue
            ranked.append((zscore(tr), name))
        ranked.sort(reverse=True)
        chosen = [n for _, n in ranked[:top]]
        month_rows = []
        seen = set()
        for name in chosen:
            mb = rule_bets[name]
            mb = mb[mb.month == mo]
            for r in mb.itertuples():
                if r.id in seen:
                    continue
                seen.add(r.id)
                month_rows.append(r)
        if month_rows:
            picked.append(pd.DataFrame(month_rows))
        log.append({"month": mo, "rules": chosen, "bets": len(month_rows)})
        used_ids_by_month[mo] = chosen
    bets = pd.concat(picked) if picked else pd.DataFrame()
    return bets, log


def combo_search(A):
    """Two-signal live rules at several odds bands. Tune Feb-Aug, report Sep-Dec."""
    V = A[A["min"] >= 5].sort_values(["start", "id", "min"]).reset_index(drop=True)
    conds = {
        "gold>2k": V.gold > 2000,
        "gold>4k": V.gold > 4000,
        "gold>7k": V.gold > 7000,
        "behind": V.gold < -2000,
        "xp>2k": V.xp > 2000,
        "mom+": V.dg3 > 2000,
        "mom-": V.dg3 < -2000,
        "weaker": V.pelo < -60,
        "stronger": V.pelo > 60,
        "underdog": V.pre < 0.42,
        "favourite": V.pre > 0.58,
        "kills+": V.kills > 3,
        "kills-": V.kills < -3,
        "towers+": V.towers >= 2,
        "rax+": V.rax >= 1,
        "aegis": V.aegis > 0,
        "model+": V.ev > 0.1,
        "form+": V.form > 0.1,
        "late": V.hlate > 2,
        "crash": V.dp3 < -0.1,
    }
    names = list(conds)
    X = np.vstack([conds[n].fillna(False).to_numpy(bool) for n in names])
    ids = V.id.to_numpy()
    months = V.month.to_numpy()
    odds = V.o.to_numpy()
    won = V.won.to_numpy()
    pl = np.where(won, odds - 1, -1.0)
    windows = {"10-25": (10, 25), "15-32": (15, 32), "20-40": (20, 40), "8-45": (8, 45)}
    bands = {"1.05-1.40": (1.05, 1.40), "1.40-2.00": (1.40, 2.00), "2.00-3.50": (2.00, 3.50), "1.20-2.20": (1.20, 2.20)}
    mins = V["min"].to_numpy()
    results = []
    for wname, (a, b) in windows.items():
        wmask = (mins >= a) & (mins <= b)
        for bname, (lo, hi) in bands.items():
            base = wmask & (odds >= lo) & (odds < hi)
            ix = np.flatnonzero(base)
            if len(ix) < 80:
                continue
            XX = X[:, ix]
            I = ids[ix]
            Mth = months[ix]
            P = pl[ix]
            O = odds[ix]
            W = won[ix]
            for c in itertools.combinations(range(len(names)), 2):
                m = XX[c[0]] & XX[c[1]]
                j = np.flatnonzero(m)
                if len(j) < 40:
                    continue
                keep = np.r_[True, I[j][1:] != I[j][:-1]]
                j = j[keep]
                tr = Mth[j] < SPLIT
                if tr.sum() < MIN_TRAIN:
                    continue
                te = ~tr
                rec = {
                    "name": f"{names[c[0]]} + {names[c[1]]} | {wname} | odds {bname}",
                    "family": "combo",
                    "train": {
                        "bets": int(tr.sum()),
                        "wins": int(W[j][tr].sum()),
                        "hitRate": round(100 * float(W[j][tr].mean()), 1),
                        "avgOdds": round(float(O[j][tr].mean()), 3),
                        "roi": round(100 * float(P[j][tr].mean()), 1),
                    },
                    "test": None
                    if te.sum() == 0
                    else {
                        "bets": int(te.sum()),
                        "wins": int(W[j][te].sum()),
                        "hitRate": round(100 * float(W[j][te].mean()), 1),
                        "avgOdds": round(float(O[j][te].mean()), 3),
                        "roi": round(100 * float(P[j][te].mean()), 1),
                    },
                    "zTrain": round(float(P[j][tr].sum() / math.sqrt(max((O[j][tr] - 1).sum(), 1e-9))), 2),
                    "idx": None,
                }
                results.append((rec, V.iloc[ix[j]]))
    results.sort(key=lambda x: -x[0]["zTrain"])
    return results


def main():
    print("loading", flush=True)
    L, M, S, ds, clock, index = load()
    H = team_habits(M, S)
    W = L[L.type == "win"].copy()
    A = sides_from_win(W, H, ds)
    print("sides", len(A), "maps", A.id.nunique(), "months", sorted(A.month.unique()), flush=True)

    # market baseline: always favourite live minute 10
    fav = first(A[(A["min"] == 10) & (A.o < A.groupby(["id", "min"]).o.transform("min") + 1e-9)])
    print("baseline min10 favourite", unit_stats(first(A[(A["min"] == 10) & (A.fp >= 0.5)])), flush=True)

    build_rules()
    print("named rules", len(RULES), flush=True)
    scored = []
    rule_bets = {}
    for i, (name, family, fn) in enumerate(RULES):
        bets = fn(A)
        rec = score_rule(name, family, bets)
        if rec:
            scored.append(rec[0])
            rule_bets[name] = rec[1]
        if (i + 1) % 200 == 0:
            print("  scored", i + 1, flush=True)

    print("kill search", flush=True)
    for name, family, bets in kill_rules(L):
        rec = score_rule(name, family, bets)
        if rec:
            scored.append(rec[0])
            rule_bets[name] = rec[1]

    print("combo search", flush=True)
    combos = combo_search(A)
    print("combos kept", len(combos), flush=True)

    months = sorted(A.month.unique())
    print("walk-forward named rules", flush=True)
    wf_bets, wf_log = monthly_walkforward(rule_bets, months)
    port_bets, port_log = portfolio_walkforward(rule_bets, months, top=3)

    # Filter: enough bets, train profitable, then look at test
    usable = [r for r in scored if r["all"] and r["all"]["bets"] >= 30 and r["train"] and r["train"]["bets"] >= MIN_TRAIN]
    usable.sort(key=lambda r: (-(r["test"]["roi"] if r["test"] else -999), -(r["all"]["roi"])))

    holdout_ok = [
        r
        for r in usable
        if r["train"]["roi"] > 0
        and r["test"]
        and r["test"]["bets"] >= MIN_TEST
        and r["test"]["roi"] > 0
        and (r["late90"] is None or r["late90"]["roi"] > -5)
    ]
    holdout_ok.sort(key=lambda r: (-(r["all"]["hitRate"] >= 70), -r["all"]["roi"], -r["all"]["hitRate"]))

    high_wr = [r for r in holdout_ok if r["all"]["hitRate"] >= 70]
    high_roi = [r for r in holdout_ok if r["all"]["roi"] >= 15]

    print("\n=== HOLDOUT-OK (train+ and test+) ===", len(holdout_ok))
    for r in holdout_ok[:25]:
        print(
            f"{r['all']['roi']:+6.1f}% hit {r['all']['hitRate']:5.1f}% n={r['all']['bets']:4d} "
            f"train {r['train']['roi']:+6.1f}%/{r['train']['bets']} test {r['test']['roi']:+6.1f}%/{r['test']['bets']} "
            f"90s {None if not r['late90'] else r['late90']['roi']} | {r['name']}"
        )

    print("\n=== TOP COMBO BY TRAIN Z, with test ===")
    shown = 0
    combo_holdout = []
    for rec, bets in combos[:80]:
        te = rec["test"]
        print(
            f"train {rec['train']['roi']:+6.1f}%/{rec['train']['bets']} test "
            f"{None if not te else te['roi']}%/{None if not te else te['bets']} | {rec['name']}"
        )
        if rec["train"]["roi"] > 5 and te and te["bets"] >= MIN_TEST and te["roi"] > 0:
            combo_holdout.append((rec, bets))
        shown += 1
        if shown >= 20:
            break
    print("combo holdout ok in top80", len(combo_holdout))

    print("\n=== WALK-FORWARD top1 ===", unit_stats(wf_bets) if len(wf_bets) else None)
    for row in wf_log:
        print(" ", row["month"], row["rule"], "train", row["train"], "next", row["next"])
    print("=== WALK-FORWARD portfolio3 ===", unit_stats(port_bets) if len(port_bets) else None)

    # Bank ROI for holdout-ok rules using ALL past games (UI year view) AND test-only
    candidates = []
    for r in holdout_ok[:40]:
        bets = attach_meta(rule_bets[r["name"]], ds, clock, index)
        bank10 = simulate_bank(bets, pct=10)
        bank20 = simulate_bank(bets, pct=20)
        test_bets = [b for b in bets if b["month"] >= SPLIT]
        train_bets = [b for b in bets if b["month"] < SPLIT]
        rec = {
            **r,
            "bank10": {k: bank10[k] for k in bank10 if k != "path"},
            "bank20": {k: bank20[k] for k in bank20 if k != "path"},
            "testBank10": {k: v for k, v in simulate_bank(test_bets, pct=10).items() if k != "path"} if test_bets else None,
            "trainBank10": {k: v for k, v in simulate_bank(train_bets, pct=10).items() if k != "path"} if train_bets else None,
        }
        candidates.append(rec)
        print(
            f"BANK {r['name'][:70]:70} 10% {bank10['bankRoi']:+8.1f}% 20% {bank20['bankRoi']:+8.1f}% "
            f"test10 {None if not rec['testBank10'] else rec['testBank10']['bankRoi']}"
        )

    # Also bank-score walk-forward paths
    wf_meta = attach_meta(wf_bets, ds, clock, index) if len(wf_bets) else []
    port_meta = attach_meta(port_bets, ds, clock, index) if len(port_bets) else []
    wf_bank = simulate_bank(wf_meta, pct=10) if wf_meta else None
    port_bank = simulate_bank(port_meta, pct=10) if port_meta else None
    print("WF bank10", None if not wf_bank else {k: wf_bank[k] for k in wf_bank if k != "path"})
    print("PORT bank10", None if not port_bank else {k: port_bank[k] for k in port_bank if k != "path"})

    # Extreme in-sample ROI hunt: tiny samples can print huge unit ROI; record them separately, never as proven
    tiny = [r for r in scored if r["all"] and 8 <= r["all"]["bets"] < 30]
    tiny.sort(key=lambda r: -r["all"]["roi"])
    print("\n=== TINY SAMPLE TOP ROI (not proven) ===")
    for r in tiny[:10]:
        print(r["all"], r["train"], r["test"], r["name"])

    payload = {
        "generatedAt": pd.Timestamp.utcnow().isoformat(),
        "sample": {
            "mapsWithPrices": int(A.id.nunique()),
            "months": months,
            "split": SPLIT,
            "note": "Train = months before 2026-09. Test = Sep-Dec. Walk-forward bets a month only after earlier months selected the rule.",
        },
        "namedRules": len(RULES),
        "scored": len(scored),
        "holdoutOk": holdout_ok[:40],
        "highWinRate": high_wr[:20],
        "highRoi": high_roi[:20],
        "candidates": candidates,
        "walkForward": {"bets": unit_stats(wf_bets) if len(wf_bets) else None, "log": wf_log, "bank10": None if not wf_bank else {k: wf_bank[k] for k in wf_bank if k != "path"}},
        "portfolio": {"bets": unit_stats(port_bets) if len(port_bets) else None, "log": port_log, "bank10": None if not port_bank else {k: port_bank[k] for k in port_bank if k != "path"}},
        "tinySample": tiny[:15],
        "comboTop": [c[0] for c in combos[:30]],
        "comboHoldout": [c[0] for c in combo_holdout[:20]],
    }
    json.dump(payload, open(OUT, "w"), indent=2)
    # dump bets for later UI export
    dump_dir = os.path.join(DATA, "model")
    keep_names = [r["name"] for r in holdout_ok[:40]]
    bets_out = {}
    for name in keep_names:
        bets_out[name] = attach_meta(rule_bets[name], ds, clock, index)
    if wf_meta:
        bets_out["__walkforward__"] = wf_meta
    if port_meta:
        bets_out["__portfolio__"] = port_meta
    json.dump(bets_out, open(os.path.join(DATA, "deep-roi-bets.json"), "w"))
    print("wrote", OUT, flush=True)


if __name__ == "__main__":
    main()
