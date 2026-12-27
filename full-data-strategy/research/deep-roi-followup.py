"""Follow-up: kill markets, portfolios, train-only selection, 90s prices, volume grids."""
from __future__ import annotations

import json
import math
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importlib.machinery import SourceFileLoader

mod = SourceFileLoader("deep", os.path.join(os.path.dirname(os.path.abspath(__file__)), "deep-roi-search.py")).load_module()

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
SPLIT = "2026-09"


def show(label, b):
    s = mod.unit_stats(b)
    if not s:
        print(f"{label}: 0 bets")
        return s
    tr, te = b[b.month < SPLIT], b[b.month >= SPLIT]
    late = mod.late_price(b)
    print(
        f"{label}: {s['bets']} bets hit {s['hitRate']}% odds {s['avgOdds']} ROI {s['roi']:+.1f}% "
        f"| train {mod.unit_stats(tr)} | test {mod.unit_stats(te)} | 90s {mod.unit_stats(late)}"
    )
    return s


def bank_line(label, bets, ds, clock, index):
    meta = mod.attach_meta(bets, ds, clock, index)
    b10 = mod.simulate_bank(meta, pct=10)
    b20 = mod.simulate_bank(meta, pct=20)
    test = [x for x in meta if x["month"] >= SPLIT]
    t10 = mod.simulate_bank(test, pct=10) if test else None
    print(
        f"  BANK {label}: 10% {b10['bankRoi']:+.1f}% end ${b10['end']} dd {b10['maxDdPct']}% | "
        f"20% {b20['bankRoi']:+.1f}% | test10 {None if not t10 else t10['bankRoi']}%"
    )
    return meta, b10, b20, t10


def union(frames, key="id"):
    rows = []
    seen = set()
    for df in frames:
        if df is None or df.empty:
            continue
        for r in df.sort_values(["start", "id", "min"]).itertuples():
            if getattr(r, key) in seen:
                continue
            seen.add(getattr(r, key))
            rows.append(r)
    if not rows:
        return pd.DataFrame()
    out = pd.DataFrame(rows)
    return out.sort_values(["start", "id"]).reset_index(drop=True)


def main():
    L, M, S, ds, clock, index = mod.load()
    H = mod.team_habits(M, S)
    A = mod.sides_from_win(L[L.type == "win"].copy(), H, ds)
    print("maps", A.id.nunique(), flush=True)

    print("\n=== KILL MARKETS ===")
    kill_ok = []
    for name, family, bets in mod.kill_rules(L):
        if bets is None or bets.empty or len(bets) < 20:
            continue
        s = show(name, bets)
        tr, te = bets[bets.month < SPLIT], bets[bets.month >= SPLIT]
        if len(tr) >= 15 and len(te) >= 10 and tr.pl.mean() > 0 and te.pl.mean() > 0:
            kill_ok.append((name, bets, s))
    print("kill holdout-ok", len(kill_ok))

    print("\n=== VOLUME GRID around slow-price / weaker ===")
    V = A[A["min"] >= 5]
    grid = []
    for gold in (3500, 4000, 4500, 5000, 5500, 6000, 7000):
        for a, b in ((10, 28), (12, 30), (12, 32), (15, 32), (18, 32), (18, 35), (12, 35)):
            for lo, hi in ((1.30, 99), (1.35, 99), (1.40, 99), (1.40, 2.20), (1.40, 2.60), (1.40, 3.00), (1.50, 3.00)):
                for gap in (None, 30, 60):
                    d = V[V["min"].between(a, b) & (V.gold > gold) & (V.o >= lo) & (V.o < hi)]
                    if gap is not None:
                        d = d[d.pelo < -gap]
                    bets = mod.first(d)
                    if len(bets) < 40:
                        continue
                    tr, te = bets[bets.month < SPLIT], bets[bets.month >= SPLIT]
                    if len(tr) < 25 or len(te) < 12:
                        continue
                    rec = {
                        "name": f"lead gold>{gold} min {a}-{b} odds {lo}-{hi} gap {gap}",
                        "n": len(bets),
                        "roi": round(100 * bets.pl.mean(), 1),
                        "hit": round(100 * bets.won.mean(), 1),
                        "trainRoi": round(100 * tr.pl.mean(), 1),
                        "testRoi": round(100 * te.pl.mean(), 1),
                        "trainN": len(tr),
                        "testN": len(te),
                        "lateRoi": None if bets.o90.isna().all() else round(100 * mod.late_price(bets).pl.mean(), 1),
                    }
                    grid.append((rec, bets))
    # train-only selection: pick best train z among rules with train ROI>8 and hit>68
    ranked = []
    for rec, bets in grid:
        tr = bets[bets.month < SPLIT]
        if rec["trainRoi"] > 8 and rec["hit"] > 68:
            ranked.append((mod.zscore(tr), rec, bets))
    ranked.sort(key=lambda x: -x[0])
    print("train-selected top 12 (test not used to choose):")
    chosen = []
    for z, rec, bets in ranked[:12]:
        print(f"  z {z:.2f} {rec}")
        chosen.append((rec, bets))

    print("\n=== BEST TRAIN RULE THEN TEST ===")
    if ranked:
        rec, bets = ranked[0][1], ranked[0][2]
        show("best train " + rec["name"], bets)
        bank_line("best train", bets, ds, clock, index)

    print("\n=== HIGH-VOLUME CANDIDATES ===")
    volume = []
    for rec, bets in grid:
        if rec["trainRoi"] > 8 and rec["testRoi"] > 5 and rec["lateRoi"] is not None and rec["lateRoi"] > 0:
            volume.append((rec, bets))
    volume.sort(key=lambda x: -x[0]["n"])
    for rec, bets in volume[:15]:
        show(rec["name"], bets)
        bank_line(rec["name"], bets, ds, clock, index)

    print("\n=== PORTFOLIOS ===")
    rules = {}
    rules["slow"] = mod.first(V[V["min"].between(12, 30) & (V.gold > 5000) & (V.o >= 1.40)])
    rules["slow2"] = mod.first(V[V["min"].between(18, 32) & (V.gold > 5000) & (V.o >= 1.40)])
    rules["weaker"] = mod.first(V[V["min"].between(12, 30) & (V.gold > 4000) & (V.pelo < -60) & (V.o >= 1.40) & (V.o < 3)])
    rules["weaker30"] = mod.first(V[V["min"].between(18, 35) & (V.gold > 4000) & (V.pelo < -30) & (V.o >= 1.40) & (V.o < 2.2)])
    rules["rax"] = mod.first(V[V["min"].between(18, 40) & (V.rax >= 2) & (V.o >= 1.20) & (V.o < 1.80)])
    rules["goldprice"] = mod.first(
        V[V["min"].between(12, 28) & (V.o >= 1.05) & (V.o < 1.60) & ((1 / (1 + np.exp(-V.gold / 2500.0))) - V.fp > 0.25)]
    )
    rules["lock"] = mod.first(V[V["min"].between(15, 35) & (V.gold > 8000) & (V.o >= 1.03) & (V.o < 1.25)])
    rules["under"] = mod.first(V[V["min"].between(18, 32) & (V.pre < 0.40) & (V.gold > 0) & (V.o >= 2.00) & (V.o < 4.50)])
    for k, b in rules.items():
        show(k, b)
        print("   ids", set(b.id))

    ports = {
        "slow+rax": union([rules["slow"], rules["rax"]]),
        "slow+goldprice": union([rules["slow"], rules["goldprice"]]),
        "slow+rax+goldprice": union([rules["slow"], rules["rax"], rules["goldprice"]]),
        "weaker+rax": union([rules["weaker"], rules["rax"]]),
        "weaker30+rax+goldprice": union([rules["weaker30"], rules["rax"], rules["goldprice"]]),
        "slow+under": union([rules["slow"], rules["under"]]),
        "all_profit": union([rules["slow"], rules["weaker"], rules["rax"], rules["goldprice"], rules["lock"]]),
    }
    port_out = {}
    for name, bets in ports.items():
        show(name, bets)
        meta, b10, b20, t10 = bank_line(name, bets, ds, clock, index)
        port_out[name] = {
            "unit": mod.unit_stats(bets),
            "train": mod.unit_stats(bets[bets.month < SPLIT]),
            "test": mod.unit_stats(bets[bets.month >= SPLIT]),
            "late90": mod.unit_stats(mod.late_price(bets)),
            "bank10": {k: b10[k] for k in b10 if k != "path"},
            "bank20": {k: b20[k] for k in b20 if k != "path"},
            "testBank10": None if not t10 else {k: t10[k] for k in t10 if k != "path"},
            "n": len(meta),
        }

    print("\n=== HIGH WIN-RATE LOCKS ===")
    for gold, a, b, lo, hi in (
        (7000, 12, 30, 1.03, 1.20),
        (8000, 12, 35, 1.03, 1.25),
        (9000, 15, 35, 1.03, 1.20),
        (10000, 15, 40, 1.02, 1.15),
        (6000, 20, 40, 1.03, 1.18),
        (8000, 18, 40, 1.05, 1.30),
    ):
        bets = mod.first(V[V["min"].between(a, b) & (V.gold > gold) & (V.o >= lo) & (V.o < hi)])
        show(f"lock {gold} {a}-{b} {lo}-{hi}", bets)
        if len(bets) >= 30:
            bank_line(f"lock {gold}", bets, ds, clock, index)

    print("\n=== 90s ON BEST VOLUME RULES ===")
    for rec, bets in volume[:8]:
        late = mod.late_price(bets)
        show("90s " + rec["name"], late)
        if len(late) >= 30:
            # late prices need o already replaced
            bank_line("90s " + rec["name"], late, ds, clock, index)

    # persist follow-up
    out = {
        "killHoldout": [
            {"name": n, "unit": s, "train": mod.unit_stats(b[b.month < SPLIT]), "test": mod.unit_stats(b[b.month >= SPLIT])}
            for n, b, s in kill_ok
        ],
        "trainSelected": [rec for rec, _ in chosen],
        "volume": [rec for rec, _ in volume[:25]],
        "portfolios": port_out,
    }
    json.dump(out, open(os.path.join(DATA, "deep-roi-followup.json"), "w"), indent=2)
    # save bets for UI candidates
    ui_bets = {}
    for rec, bets in ([(ranked[0][1], ranked[0][2])] if ranked else []) + volume[:8]:
        ui_bets[rec["name"]] = mod.attach_meta(bets, ds, clock, index)
    for name, bets in ports.items():
        ui_bets[name] = mod.attach_meta(bets, ds, clock, index)
    for name, bets, _ in kill_ok:
        ui_bets[name] = mod.attach_meta(bets, ds, clock, index)
    json.dump(ui_bets, open(os.path.join(DATA, "deep-roi-followup-bets.json"), "w"))
    print("wrote follow-up", flush=True)


if __name__ == "__main__":
    main()
