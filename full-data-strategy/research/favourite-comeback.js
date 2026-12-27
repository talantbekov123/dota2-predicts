// Strong pre-map favourite falls behind in gold: back the favourite at the live price.
const fs = require("fs");
const path = require("path");
const { simulate } = require("../backtest-gold2500-10pct.js");

const DATA = path.join(__dirname, "..", "data");
const SPLIT = Date.parse("2026-09-01T00:00:00Z") / 1000;
const rows = JSON.parse(fs.readFileSync(path.join(DATA, "strategy-dataset.json"), "utf8")).filter((r) => r.preR);
const index = new Map(JSON.parse(fs.readFileSync(path.join(DATA, "matches-index.json"), "utf8")).matches.map((m) => [m.match_id, m]));
for (const r of rows) {
  r.gold = JSON.parse(fs.readFileSync(path.join(DATA, "matches", `${r.id}.json`), "utf8")).radiant_gold_adv || [];
  r.duration = index.get(r.id).duration;
  r.favRadiant = r.preR < r.preD;
  r.favOdds = Math.min(r.preR, r.preD);
  r.favWon = r.favRadiant === r.radiantWin;
}

function evaluate(rule, keep = () => true, delayed = false) {
  let signals = 0;
  let comebacks = 0;
  const bets = [];
  for (const r of rows) {
    if (!keep(r) || r.favOdds < rule.preLo || r.favOdds >= rule.preHi) continue;
    let minute = null;
    for (let m = rule.from; m <= rule.to && m * 60 < r.duration; m += 1) {
      if (r.gold[m] == null) break;
      const behind = r.favRadiant ? -r.gold[m] : r.gold[m];
      if (behind >= rule.behind && behind < (rule.behindMax || Infinity)) { minute = m; break; }
    }
    if (minute == null) continue;
    signals += 1;
    if (r.favWon) comebacks += 1;
    const x = r.live.find((y) => y[0] === minute);
    const odds = x && (delayed ? (r.favRadiant ? x[5] : x[6]) : r.favRadiant ? x[3] : x[4]);
    if (!odds || odds < (rule.minOdds || 1)) continue;
    const iso = (min) => new Date((r.t + min * 60) * 1000).toISOString();
    bets.push({ won: r.favWon, odds, date: iso(0).slice(0, 10), matchId: r.id, betTime: iso(minute + 17), settleTime: iso(r.duration / 60 + 17) });
  }
  bets.sort((a, b) => (a.betTime < b.betTime ? -1 : 1));
  const n = bets.length;
  const profit = bets.reduce((s, b) => s + (b.won ? b.odds - 1 : -1), 0);
  const variance = bets.reduce((s, b) => s + b.odds - 1, 0);
  return { signals, comebacks, bets, n, wins: bets.filter((b) => b.won).length, odds: n ? bets.reduce((s, b) => s + b.odds, 0) / n : 0, roi: n ? profit / n : 0, margin: n ? (1.96 * Math.sqrt(variance)) / n : 0, z: variance ? profit / Math.sqrt(variance) : 0 };
}
const early = (r) => r.t < SPLIT;
const late = (r) => r.t >= SPLIT;
const show = (e) => `${e.n} bets, won ${((100 * e.wins) / (e.n || 1)).toFixed(1)}%, odds ${e.odds.toFixed(2)}, ROI ${(100 * e.roi).toFixed(1)}% ±${(100 * e.margin).toFixed(1)}`;

const PRE = [[1, 1.25], [1, 1.35], [1, 1.5], [1.25, 1.5], [1.5, 1.8]];
const WINDOWS = [[5, 15], [10, 20], [10, 32], [20, 35]];
const BEHIND = [1000, 2500, 4000, 6000, 9000];
const all = [];
for (const [preLo, preHi] of PRE)
  for (const [from, to] of WINDOWS)
    for (const behind of BEHIND)
      for (const minOdds of [1, 2]) {
        const rule = { preLo, preHi, from, to, behind, minOdds };
        const a = evaluate(rule, early);
        const b = evaluate(rule, late);
        if (a.n < 25 || b.n < 15) continue;
        all.push({ rule, a, b, total: evaluate(rule) });
      }
const name = (r) => `pre-odds ${r.preLo}-${r.preHi}, behind ${r.behind}+, min ${r.from}-${r.to}${r.minOdds > 1 ? `, live odds ${r.minOdds}+` : ""}`;
const full = (x) => ({ rule: name(x.rule), comeback: `${x.total.comebacks}/${x.total.signals} ${((100 * x.total.comebacks) / x.total.signals).toFixed(1)}%`, early: show(x.a), late: show(x.b), total: show(x.total) });

const main = [];
for (const [preLo, preHi] of [[1, 1.35], [1, 1.5]])
  for (const behind of BEHIND) {
    const rule = { preLo, preHi, from: 10, to: 32, behind };
    main.push(full({ rule, a: evaluate(rule, early), b: evaluate(rule, late), total: evaluate(rule) }));
  }
const byEarly = [...all].sort((x, y) => y.a.z - x.a.z);
const bankOf = (rule) => {
  const bets = evaluate(rule).bets;
  return { withFee: simulate(bets, (b) => b * 0.1).end, noFee: +bets.reduce((b, x) => b + b * 0.1 * (x.won ? x.odds - 1 : -1), 100).toFixed(2) };
};
const out = {
  mapsWithPrePrice: rows.length,
  strongFavouriteBaseline: [[1, 1.35], [1, 1.5]].map(([lo, hi]) => { const s = rows.filter((r) => r.favOdds >= lo && r.favOdds < hi); return `pre-odds under ${hi}: ${s.length} maps, favourite won ${((100 * s.filter((r) => r.favWon).length) / s.length).toFixed(1)}%, ROI betting before map ${((100 * s.reduce((x, r) => x + (r.favWon ? r.favOdds - 1 : -1), 0)) / s.length).toFixed(1)}%`; }),
  main,
  rulesTried: all.length,
  profitableEarly: all.filter((x) => x.a.roi > 0).length,
  profitableBoth: all.filter((x) => x.a.roi > 0 && x.b.roi > 0).length,
  averageRoiEarly: +(100 * all.reduce((s, x) => s + x.a.roi, 0) / all.length).toFixed(1),
  averageRoiLate: +(100 * all.reduce((s, x) => s + x.b.roi, 0) / all.length).toFixed(1),
  bestPickedOnEarly: byEarly.slice(0, 6).map((x) => ({ ...full(x), z: +x.a.z.toFixed(2), delayed30s: show(evaluate(x.rule, () => true, true)), bank: bankOf(x.rule) })),
  bothPeriods: all.filter((x) => x.a.roi > 0 && x.b.roi > 0).sort((x, y) => y.total.z - x.total.z).slice(0, 8).map((x) => ({ ...full(x), totalZ: +x.total.z.toFixed(2), bank: bankOf(x.rule) })),
  bankMain: Object.fromEntries([[1, 1.35], [1, 1.5]].map(([preLo, preHi]) => [`under ${preHi}, behind 2500+`, bankOf({ preLo, preHi, from: 10, to: 32, behind: 2500 })])),
};
fs.writeFileSync(path.join(DATA, "favourite-comeback.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 1));
