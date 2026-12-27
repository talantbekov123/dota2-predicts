// Which in-game leads win most reliably? Win rates use every map; money uses maps with live prices.
const fs = require("fs");
const path = require("path");
const { simulate } = require("../backtest-gold2500-10pct.js");

const DATA = path.join(__dirname, "..", "data");
const SPLIT = Date.parse("2026-09-01T00:00:00Z") / 1000;
const read = (file) => JSON.parse(fs.readFileSync(path.join(DATA, file), "utf8"));
const priced = new Map(read("strategy-dataset.json").map((r) => [r.id, r]));
const maps = read("matches-index.json").matches.map((row) => {
  const d = read(`matches/${row.match_id}.json`);
  return { id: row.match_id, t: d.start_time, duration: d.duration, won: d.radiant_win, gold: d.radiant_gold_adv || [], xp: d.radiant_xp_adv || [], tier: row.liquipediaTier };
});

function signal(map, rule) {
  for (let m = rule.from; m <= rule.to && m * 60 < map.duration; m += 1) {
    const g = map.gold[m];
    const x = map.xp[m];
    if (g == null || x == null) return null;
    if (Math.abs(g) >= rule.gold && Math.abs(x) >= rule.xp && (rule.xp === 0 || Math.sign(g) === Math.sign(x))) return { minute: m, radiant: g > 0 };
  }
  return null;
}

function wilson(w, n) {
  const z = 1.96;
  const p = w / n;
  const c = p + (z * z) / (2 * n);
  const h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - h) / (1 + (z * z) / n), (c + h) / (1 + (z * z) / n)];
}

function evaluate(rule, keep, minOdds = 1, delayed = false) {
  let n = 0;
  let w = 0;
  const bets = [];
  for (const map of maps) {
    if (!keep(map)) continue;
    const s = signal(map, rule);
    if (!s) continue;
    const won = s.radiant === map.won;
    n += 1;
    if (won) w += 1;
    const snap = priced.get(map.id)?.live.find((x) => x[0] === s.minute);
    const odds = snap && (delayed ? (s.radiant ? snap[5] : snap[6]) : s.radiant ? snap[3] : snap[4]);
    if (odds && odds >= minOdds) {
      const iso = (min) => new Date((map.t + min * 60) * 1000).toISOString();
      bets.push({ won, odds, matchId: map.id, date: iso(0).slice(0, 10), betTime: iso(s.minute + 17), settleTime: iso(map.duration / 60 + 17) });
    }
  }
  bets.sort((a, b) => (a.betTime < b.betTime ? -1 : 1));
  const returns = bets.map((b) => (b.won ? b.odds - 1 : -1));
  const roi = returns.reduce((s, r) => s + r, 0) / (bets.length || 1);
  const sd = Math.sqrt(returns.reduce((s, r) => s + (r - roi) ** 2, 0) / Math.max(1, bets.length - 1));
  return { n, w, bets, roi, margin: (1.96 * sd) / Math.sqrt(bets.length || 1), hit: bets.filter((b) => b.won).length / (bets.length || 1), odds: bets.reduce((s, b) => s + b.odds, 0) / (bets.length || 1) };
}

const early = (m) => m.t < SPLIT;
const late = (m) => m.t >= SPLIT;
const pct = (x) => `${(100 * x).toFixed(1)}%`;
const money = (r) => `${r.bets.length} bets, won ${pct(r.hit)}, odds ${r.odds.toFixed(3)}, ROI ${pct(r.roi)} ±${(100 * r.margin).toFixed(1)}`;

const table = [];
for (const [from, to] of [[10, 15], [15, 20], [15, 25], [20, 30], [25, 35]])
  for (const gold of [3000, 5000, 7000, 9000, 12000, 15000])
    for (const xp of [0, 5000, 10000]) {
      const rule = { from, to, gold, xp };
      const a = evaluate(rule, early);
      const b = evaluate(rule, late);
      if (a.n < 100 || b.n < 50) continue;
      const all = evaluate(rule, () => true);
      const [low] = wilson(all.w, all.n);
      table.push({ rule, a, b, all, low });
    }

const show = ({ rule, a, b, all, low }) => ({
  rule: `min ${rule.from}-${rule.to}, gold ${rule.gold}+, xp ${rule.xp}+`,
  winEarly: `${a.w}/${a.n} ${pct(a.w / a.n)}`,
  winLate: `${b.w}/${b.n} ${pct(b.w / b.n)}`,
  breakEvenOdds: (all.n / all.w).toFixed(3),
  safeMinOdds: (1 / low).toFixed(3),
  moneyEarly: money(a),
  moneyLate: money(b),
  moneyAll: money(all),
});
const out = {
  rulesChecked: table.length,
  profitableBothPeriods: table.filter((r) => r.a.roi > 0 && r.b.roi > 0 && r.a.bets.length >= 30 && r.b.bets.length >= 30).map(show),
  highestWinRate: [...table].sort((x, y) => y.a.w / y.a.n - x.a.w / x.a.n).slice(0, 8).map(show),
};

// Rule chosen on early maps only: best early ROI among rules with 95%+ early win rate and 100+ priced bets.
const eligible = table.filter((r) => r.a.w / r.a.n >= 0.95 && r.a.bets.length >= 100).sort((x, y) => y.a.roi - x.a.roi);
out.eligible = eligible.length;
if (eligible.length) {
  const chosen = eligible[0];
  out.chosen = show(chosen);
  out.chosenDelayed30s = money(evaluate(chosen.rule, () => true, 1, true));
  out.chosenDelayedLate = money(evaluate(chosen.rule, late, 1, true));
  for (const min of [1.03, 1.05, 1.08, 1.1]) out[`chosenOdds>=${min}`] = { early: money(evaluate(chosen.rule, early, min)), late: money(evaluate(chosen.rule, late, min)) };
  const bank = (r, f) => { const s = simulate(r.bets, (b) => b * f); return { end: s.end, maxDrawdownPct: s.maxDdPct, feesPaid: s.fees }; };
  const noFee = (r, f) => +r.bets.reduce((b, x) => b + b * f * (x.won ? x.odds - 1 : -1), 100).toFixed(2);
  out.bank100 = Object.fromEntries([0.1, 0.25].map((f) => [`${f * 100}% stake`, { withFee: bank(chosen.all, f), noFee: noFee(chosen.all, f), noFeeLateOnly: noFee(chosen.b, f) }]));
}
fs.writeFileSync(path.join(DATA, "win-rate-search.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 1));
