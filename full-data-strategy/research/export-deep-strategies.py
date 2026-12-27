"""Export deep-search strategies whose 2026 paper bank rose more than 500% at a 10% stake."""
from __future__ import annotations

import json
import os
from importlib.machinery import SourceFileLoader

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
mod = SourceFileLoader("deep", os.path.join(HERE, "deep-roi-search.py")).load_module()
OUT = os.path.join(HERE, "..", "data", "model")


def dump(name, bets):
    rows = [
        dict(
            id=int(r.id),
            minute=int(r.min),
            radiant=bool(r.radiant),
            o=float(r.o),
            ratingGap=None if pd.isna(r.pelo) else round(float(-r.pelo)),
            won=bool(r.won),
        )
        for r in bets.itertuples()
    ]
    path = os.path.join(OUT, f"{name}-bets.json")
    json.dump(rows, open(path, "w"))
    print(name, len(rows), "bets", sum(x["won"] for x in rows), "won")
    return rows


def union(frames):
    seen, rows = set(), []
    for df in frames:
        for r in df.sort_values(["start", "id", "min"]).itertuples():
            if r.id in seen:
                continue
            seen.add(r.id)
            rows.append(r)
    return pd.DataFrame(rows).sort_values(["start", "id"]).reset_index(drop=True)


def main():
    L, M, S, ds, clock, index = mod.load()
    H = mod.team_habits(M, S)
    A = mod.sides_from_win(L[L.type == "win"].copy(), H, ds)
    V = A[A["min"] >= 5]
    slow = mod.first(V[V["min"].between(12, 30) & (V.gold > 5000) & (V.o >= 1.40)])
    rax = mod.first(V[V["min"].between(18, 40) & (V.rax >= 2) & (V.o >= 1.20) & (V.o < 1.80)])
    gold = mod.first(V[V["min"].between(12, 28) & (V.o >= 1.05) & (V.o < 1.60) & ((1 / (1 + np.exp(-V.gold / 2500.0))) - V.fp > 0.25)])
    weaker = mod.first(V[V["min"].between(12, 30) & (V.gold > 4000) & (V.pelo < -60) & (V.o >= 1.40) & (V.o < 3)])
    weaker30 = mod.first(V[V["min"].between(18, 35) & (V.gold > 4000) & (V.pelo < -30) & (V.o >= 1.40) & (V.o < 2.20)])
    vol = mod.first(V[V["min"].between(12, 35) & (V.gold > 3500) & (V.pelo < -30) & (V.o >= 1.40)])
    g6000_late = mod.first(V[V["min"].between(18, 32) & (V.gold > 6000) & (V.pelo < -30) & (V.o >= 1.40)])
    g6000 = mod.first(V[V["min"].between(12, 30) & (V.gold > 6000) & (V.o >= 1.40)])

    strategies = {
        "slow-lead": slow,
        "slow-rax": union([slow, rax]),
        "weaker-rax": union([weaker, rax]),
        "weaker30-rax-gold": union([weaker30, rax, gold]),
        "vol-gap30": vol,
        "train-picked": union([g6000_late, g6000, rax]),
        "slow-rax-gold": union([slow, rax, gold]),
    }
    summary = {}
    for name, bets in strategies.items():
        dump(name, bets)
        meta = mod.attach_meta(bets, ds, clock, index)
        late = mod.late_price(bets)
        summary[name] = {
            "unit": mod.unit_stats(bets),
            "train": mod.unit_stats(bets[bets.month < "2026-09"]),
            "test": mod.unit_stats(bets[bets.month >= "2026-09"]),
            "late90": mod.unit_stats(late),
            "bank10": {k: v for k, v in mod.simulate_bank(meta, pct=10).items() if k != "path"},
            "bank20": {k: v for k, v in mod.simulate_bank(meta, pct=20).items() if k != "path"},
        }
        print(name, summary[name]["unit"], "bank10", summary[name]["bank10"]["bankRoi"], "test", summary[name]["test"])
    json.dump(summary, open(os.path.join(HERE, "..", "data", "deep-strategies-summary.json"), "w"), indent=2)


if __name__ == "__main__":
    main()
