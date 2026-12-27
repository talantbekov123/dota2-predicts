// Search rules on older maps only, then test the chosen ones once on newer maps.
// A luck benchmark redraws results from the market's own last price and repeats the whole search.
const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "..", "data");
const SPLIT = Date.parse("2026-09-01T00:00:00Z") / 1000;
const MIN_BETS = 50;
const LUCK_RUNS = 300;
const TOP = 15;
const rows = JSON.parse(fs.readFileSync(path.join(DATA, "strategy-dataset.json"), "utf8"));
rows.forEach((r, i) => (r.i = i));
const search = rows.filter((r) => r.t < SPLIT);
const test = rows.filter((r) => r.t >= SPLIT);

let seed = 12345;
function rand() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const logit = (p) => Math.log(p / (1 - p));
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const fair = (r, d) => 1 / r / (1 / r + 1 / d);

// A bet is [row, backsRadiant, odds, delayedOdds]
function score(bets, won) {
  const n = bets.length;
  if (!n) return { n: 0 };
  let sum = 0;
  let sq = 0;
  let wins = 0;
  let odds = 0;
  for (const [row, radiant, price] of bets) {
    const w = won[row.i] === radiant;
    const r = w ? price - 1 : -1;
    sum += r;
    sq += r * r;
    odds += price;
    if (w) wins += 1;
  }
  const mean = sum / n;
  const se = Math.sqrt(Math.max(1e-9, sq / n - mean * mean) / n);
  // z uses the variance of a break-even bet (odds - 1), so an unbeaten short-odds run is not over-rated.
  return { n, hit: wins / n, odds: odds / n, roi: mean, se, z: sum / Math.sqrt(odds - n) };
}
const actual = rows.map((r) => r.radiantWin);

// ---------- simple rules ----------
const BANDS = [[1.01, 99], [1.2, 1.6], [1.6, 2.0], [2.0, 2.6], [2.6, 5], [2.0, 99]];
const rules = [];

const preSides = {
  favourite: (r) => r.preR < r.preD,
  underdog: (r) => r.preR > r.preD,
  radiant: () => true,
  dire: () => false,
  "higher Elo": (r) => (r.minGames >= 10 && r.eloDiff !== 0 ? r.eloDiff > 0 : null),
  "last map winner": (r) => (r.wonBefore.length ? r.wonBefore.at(-1) === 1 : null),
  "last map loser": (r) => (r.wonBefore.length ? r.wonBefore.at(-1) === 0 : null),
};
for (const [side, pick] of Object.entries(preSides))
  for (const mapNo of [0, 1, 2, 3])
    for (const tier of ["all", "T1", "T2-3"])
      for (const [lo, hi] of BANDS)
        rules.push({
          name: `pre-map: ${side}, map ${mapNo || "any"}, tier ${tier}, odds ${lo}-${hi}`,
          bet(r) {
            if (!r.preR || (mapNo && r.mapNo !== mapNo)) return null;
            if (tier !== "all" && (tier === "T1") !== (r.tier === 1)) return null;
            const s = pick(r);
            if (s == null) return null;
            const price = s ? r.preR : r.preD;
            return price >= lo && price < hi ? [r, s, price, price] : null;
          },
        });

for (const metric of ["gold", "xp"])
  for (const lead of [1500, 2500, 4000, 6000, 9000])
    for (const [from, to] of [[5, 12], [10, 20], [15, 25], [20, 32], [30, 45]])
      for (const wait of [0, 5])
        for (const side of ["leader", "trailer"])
          for (const [lo, hi] of BANDS)
            rules.push({
              name: `live: ${side} after ${metric} lead ${lead}, min ${from}-${to}, wait ${wait}, odds ${lo}-${hi}`,
              bet(r) {
                const k = metric === "gold" ? 1 : 2;
                const first = r.live.find((x) => x[0] >= from && x[0] <= to && Math.abs(x[k]) >= lead);
                if (!first) return null;
                const x = wait ? r.live.find((y) => y[0] === first[0] + wait) : first;
                if (!x || Math.sign(x[k]) !== Math.sign(first[k])) return null;
                const s = side === "leader" ? x[k] > 0 : x[k] < 0;
                const price = s ? x[3] : x[4];
                return price >= lo && price < hi ? [r, s, price, s ? x[5] : x[6]] : null;
              },
            });

for (const drift of [0.1, 0.2, 0.3])
  for (const [from, to] of [[5, 15], [10, 25], [20, 40]])
    for (const side of ["with", "against"])
      for (const [lo, hi] of BANDS)
        rules.push({
          name: `live: bet ${side} a ${drift * 100}pt market move, min ${from}-${to}, odds ${lo}-${hi}`,
          bet(r) {
            if (!r.preR) return null;
            const p0 = fair(r.preR, r.preD);
            const x = r.live.find((y) => y[0] >= from && y[0] <= to && Math.abs(fair(y[3], y[4]) - p0) >= drift);
            if (!x) return null;
            const up = fair(x[3], x[4]) > p0;
            const s = side === "with" ? up : !up;
            const price = s ? x[3] : x[4];
            return price >= lo && price < hi ? [r, s, price, s ? x[5] : x[6]] : null;
          },
        });

// ---------- models: does our data add anything to the market price? ----------
function fitLogistic(X, y, l2 = 1) {
  const k = X[0].length;
  let w = new Array(k).fill(0);
  for (let it = 0; it < 30; it += 1) {
    const g = new Array(k).fill(0);
    const H = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => (a === b ? l2 : 0)));
    for (let i = 0; i < X.length; i += 1) {
      const p = sigmoid(X[i].reduce((s, v, j) => s + v * w[j], 0));
      for (let a = 0; a < k; a += 1) {
        g[a] += (y[i] - p) * X[i][a];
        for (let b = 0; b < k; b += 1) H[a][b] += p * (1 - p) * X[i][a] * X[i][b];
      }
    }
    for (let a = 0; a < k; a += 1) g[a] -= l2 * w[a];
    const M = H.map((row, a) => [...row, g[a]]);
    for (let a = 0; a < k; a += 1) {
      for (let b = a + 1; b < k; b += 1) {
        const f = M[b][a] / M[a][a];
        for (let c = a; c <= k; c += 1) M[b][c] -= f * M[a][c];
      }
    }
    const step = new Array(k).fill(0);
    for (let a = k - 1; a >= 0; a -= 1) step[a] = (M[a][k] - M[a].slice(a + 1, k).reduce((s, v, j) => s + v * step[a + 1 + j], 0)) / M[a][a];
    w = w.map((v, j) => v + step[j]);
    if (Math.max(...step.map(Math.abs)) < 1e-7) break;
  }
  return w;
}
const preX = (r) => [1, logit(fair(r.preR, r.preD)), r.eloDiff / 100, r.wonBefore.length ? r.wonBefore.at(-1) * 2 - 1 : 0];
const liveX = (r, x) => [1, logit(fair(x[3], x[4])), x[1] / 5000, x[2] / 5000, (x[1] / 5000) * (x[0] / 30), r.eloDiff / 100];
const logLoss = (ps, ys) => -ps.reduce((s, p, i) => s + Math.log(ys[i] ? p : 1 - p), 0) / ps.length;

function modelReport() {
  const out = {};
  const usablePre = (r) => r.preR && r.minGames >= 10;
  const tr = search.filter(usablePre);
  const te = test.filter(usablePre);
  const wPre = fitLogistic(tr.map(preX), tr.map((r) => +r.radiantWin));
  const pred = (w, x) => sigmoid(x.reduce((s, v, j) => s + v * w[j], 0));
  const teP = te.map((r) => pred(wPre, preX(r)));
  out.preMap = {
    weights: { bias: wPre[0], market: wPre[1], eloPer100: wPre[2], lastMap: wPre[3] },
    testLogLoss: { market: logLoss(te.map((r) => fair(r.preR, r.preD)), te.map((r) => r.radiantWin)), model: logLoss(teP, te.map((r) => r.radiantWin)) },
    bets: {},
  };
  const minutes = (r) => r.live.filter((x) => x[0] % 5 === 0);
  const flat = (set) => set.flatMap((r) => minutes(r).map((x) => [r, x]));
  const trL = flat(search);
  const teL = flat(test);
  const wLive = fitLogistic(trL.map(([r, x]) => liveX(r, x)), trL.map(([r]) => +r.radiantWin));
  out.live = {
    weights: { bias: wLive[0], market: wLive[1], goldPer5k: wLive[2], xpPer5k: wLive[3], goldXminute: wLive[4], eloPer100: wLive[5] },
    testLogLoss: {
      market: logLoss(teL.map(([, x]) => fair(x[3], x[4])), teL.map(([r]) => r.radiantWin)),
      model: logLoss(teL.map(([r, x]) => pred(wLive, liveX(r, x))), teL.map(([r]) => r.radiantWin)),
    },
    bets: {},
  };
  for (const edge of [0, 0.03, 0.06, 0.1]) {
    const pickPre = (r) => {
      const p = pred(wPre, preX(r));
      if (p * r.preR - 1 > edge) return [r, true, r.preR, r.preR];
      if ((1 - p) * r.preD - 1 > edge) return [r, false, r.preD, r.preD];
      return null;
    };
    const pickLive = (r) => {
      for (const x of minutes(r)) {
        const p = pred(wLive, liveX(r, x));
        if (p * x[3] - 1 > edge) return [r, true, x[3], x[5]];
        if ((1 - p) * x[4] - 1 > edge) return [r, false, x[4], x[6]];
      }
      return null;
    };
    out.preMap.bets[`edge>${edge * 100}%`] = { search: fmt(score(tr.map(pickPre).filter(Boolean), actual)), test: fmt(score(te.map(pickPre).filter(Boolean), actual)) };
    out.live.bets[`edge>${edge * 100}%`] = { search: fmt(score(search.map(pickLive).filter(Boolean), actual)), test: fmt(score(test.map(pickLive).filter(Boolean), actual)) };
  }
  return out;
}

function fmt(s) {
  if (!s.n) return "0 bets";
  return `${s.n} bets, hit ${(100 * s.hit).toFixed(1)}%, odds ${s.odds.toFixed(2)}, ROI ${(100 * s.roi).toFixed(1)}% ±${(196 * s.se).toFixed(1)}`;
}

// ---------- run ----------
const prepared = rules.map((rule) => ({
  name: rule.name,
  s: search.map((r) => rule.bet(r)).filter(Boolean),
  t: test.map((r) => rule.bet(r)).filter(Boolean),
})).filter((r) => r.s.length >= MIN_BETS);
for (const r of prepared) {
  r.search = score(r.s, actual);
  r.test = score(r.t, actual);
}
prepared.sort((a, b) => b.search.z - a.search.z);

const lastFair = rows.map((r) => {
  const x = r.live.at(-1);
  return x ? fair(x[3], x[4]) : r.preR ? fair(r.preR, r.preD) : 0.5;
});
const luckBest = [];
const luckProfitable = [];
for (let run = 0; run < LUCK_RUNS; run += 1) {
  const won = lastFair.map((p) => rand() < p);
  const zs = prepared.map((r) => score(r.s, won));
  luckBest.push(Math.max(...zs.map((s) => s.z)));
  luckProfitable.push(zs.filter((s) => s.roi > 0).length);
}
luckBest.sort((a, b) => a - b);
luckProfitable.sort((a, b) => a - b);
const best = prepared[0];
const positive = prepared.filter((r) => r.search.roi > 0);
const enough = prepared.filter((r) => r.test.n >= 20);

const baseline = (side) => {
  const pick = (r) => (r.preR ? [r, side(r), side(r) ? r.preR : r.preD] : null);
  return { search: fmt(score(search.map(pick).filter(Boolean), actual)), test: fmt(score(test.map(pick).filter(Boolean), actual)) };
};

// Closer look at short-priced favourites and leaders. Chosen after seeing results: a lead, not proof.
const CANDIDATES = [
  "pre-map: favourite, map any, tier all, odds 1.2-1.6",
  "pre-map: favourite, map any, tier T2-3, odds 1.2-1.6",
  "pre-map: favourite, map 1, tier all, odds 1.2-1.6",
  "live: leader after xp lead 6000, min 15-25, wait 0, odds 1.2-1.6",
  "live: leader after gold lead 4000, min 20-32, wait 0, odds 1.2-1.6",
];
const candidates = CANDIDATES.map((name) => {
  const r = prepared.find((x) => x.name === name);
  const all = [...r.s, ...r.t];
  const total = score(all, actual);
  const months = {};
  for (const bet of all) {
    const key = new Date(bet[0].t * 1000).toISOString().slice(0, 7);
    (months[key] ||= []).push(bet);
  }
  const byMonth = Object.fromEntries(Object.entries(months).map(([k, v]) => [k, `${v.length}: ${(100 * score(v, actual).roi).toFixed(1)}%`]));
  const delayed = all.filter((b) => b[3]).map(([row, s, , price]) => [row, s, price]);
  return {
    rule: name,
    search: fmt(r.search),
    test: fmt(r.test),
    total: fmt(total),
    totalWith30sDelay: fmt(score(delayed, actual)),
    roiAfterFeeAt10Dollars: `${(100 * (total.roi - 0.05)).toFixed(1)}%`,
    betsNeededToProve: total.roi > 0 ? Math.ceil((1.96 * total.se * Math.sqrt(total.n) / total.roi) ** 2) : null,
    byMonth,
  };
});

const result = {
  generatedAt: new Date().toISOString(),
  split: { searchMaps: search.length, testMaps: test.length, splitDate: "2026-09-01" },
  baselines: { allFavourites: baseline((r) => r.preR < r.preD), allUnderdogs: baseline((r) => r.preR >= r.preD) },
  rulesTried: rules.length,
  rulesWithEnoughBets: prepared.length,
  profitableInSearch: positive.length,
  ofThoseProfitableInTest: positive.filter((r) => r.test.n && r.test.roi > 0).length,
  luck: {
    bestZActual: +best.search.z.toFixed(2),
    bestZFromLuckMedian: +luckBest[LUCK_RUNS >> 1].toFixed(2),
    bestZFromLuck95: +luckBest[Math.floor(LUCK_RUNS * 0.95)].toFixed(2),
    chanceLuckBeatsBest: luckBest.filter((z) => z >= best.search.z).length / LUCK_RUNS,
    profitableRulesFromLuckMedian: luckProfitable[LUCK_RUNS >> 1],
  },
  top: prepared.slice(0, TOP).map((r) => {
    const delayed = r.t.filter((b) => b[3]).map(([row, s, , p]) => [row, s, p]);
    return { rule: r.name, search: fmt(r.search), test: fmt(r.test), testWith30sDelay: fmt(score(delayed, actual)) };
  }),
  strongestInTestAmongSearchProfitable: positive.filter((r) => r.test.n >= 20).sort((a, b) => b.test.z - a.test.z).slice(0, 8).map((r) => ({ rule: r.name, search: fmt(r.search), test: fmt(r.test) })),
  averageTestRoiAllRules: +(100 * enough.reduce((s, r) => s + r.test.roi, 0) / enough.length).toFixed(1),
  candidates,
  models: modelReport(),
};
fs.writeFileSync(path.join(DATA, "strategy-search.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 1));
