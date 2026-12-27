// One row per map with only information available at each decision time.
// Pre-map prices are read at start_time (before the draft ends); live prices use the calibrated clock.
const fs = require("fs");
const path = require("path");
const { loadMaps, sidePoints, wallMs } = require("../backtest-gold2500-10pct.js");

const DATA = path.join(__dirname, "..", "data");
const OUT = path.join(DATA, "strategy-dataset.json");
const clock = JSON.parse(fs.readFileSync(path.join(DATA, "clock-calibration.json"), "utf8"));
const index = JSON.parse(fs.readFileSync(path.join(DATA, "matches-index.json"), "utf8")).matches;
const PRE_MAX_AGE_MS = 6 * 3600 * 1000;
const LIVE_MAX_AGE_MS = 90 * 1000;
const FILL_DELAY_MS = 30 * 1000;
const ELO_K = 32;

const clean = (points) =>
  points
    .map((p) => ({ t: Date.parse(p.createdAt), price: Number(p.price), active: p.active !== false, limit: p.limit }))
    .filter((p) => p.price > 1 && Number.isFinite(p.t));

function lastAt(points, ms) {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

function quote(points, ms, maxAge, allowSuspended) {
  let i = lastAt(points, ms);
  if (allowSuspended) while (i >= 0 && !points[i].active) i -= 1;
  const p = points[i];
  return p && p.active && ms - p.t <= maxAge ? p : null;
}

const maps = loadMaps();
const meta = new Map(index.map((r) => [r.match_id, r]));

// Several series ids can share one fixture, so number maps by fixture.
const byFixture = new Map();
for (const map of maps) {
  if (!map.fixtureId) continue;
  if (!byFixture.has(map.fixtureId)) byFixture.set(map.fixtureId, []);
  byFixture.get(map.fixtureId).push(map);
}
let renumbered = 0;
for (const list of byFixture.values()) {
  list.sort((a, b) => a.startTime - b.startTime);
  list.forEach((map, i) => {
    if (map.mapNo !== i + 1) renumbered += 1;
    map.mapNo = i + 1;
    map.previous = list.slice(0, i);
  });
}

const elo = new Map();
const played = new Map();
const rows = [];
const dropped = {};
const drop = (why) => (dropped[why] = (dropped[why] || 0) + 1);

for (const map of maps) {
  const m = meta.get(map.matchId);
  const rId = m.radiant_team_id || map.radiant;
  const dId = m.dire_team_id || map.dire;
  const eR = elo.get(rId) ?? 1500;
  const eD = elo.get(dId) ?? 1500;
  const nR = played.get(rId) || 0;
  const nD = played.get(dId) || 0;
  const expected = 1 / (1 + 10 ** ((eD - eR) / 400));
  const change = ELO_K * ((map.radiantWin ? 1 : 0) - expected);
  elo.set(rId, eR + change);
  elo.set(dId, eD - change);
  played.set(rId, nR + 1);
  played.set(dId, nD + 1);

  if (!map.fixtureId || map.mapNo > 3 || !map.hist || map.hist.__notFound) { drop("no_odds_or_map4+"); continue; }
  const R = clean(sidePoints(map, true));
  const D = clean(sidePoints(map, false));
  if (!R.length || !D.length) { drop("no_map_market"); continue; }
  const startMs = map.startTime * 1000;
  const preR = quote(R, startMs, PRE_MAX_AGE_MS, true);
  const preD = quote(D, startMs, PRE_MAX_AGE_MS, true);

  const shift = clock.shiftByMatch[map.matchId] ?? clock.defaultShiftMin;
  const xp = JSON.parse(fs.readFileSync(path.join(DATA, "matches", `${map.matchId}.json`), "utf8")).radiant_xp_adv || [];
  const live = [];
  for (let minute = 5; minute <= 50 && minute * 60 < map.duration; minute += 1) {
    if (map.gold[minute] == null) break;
    const ms = wallMs(map, minute, shift);
    const r = quote(R, ms, LIVE_MAX_AGE_MS, false);
    const d = quote(D, ms, LIVE_MAX_AGE_MS, false);
    if (!r || !d) continue;
    const margin = 1 / r.price + 1 / d.price;
    if (margin < 1 || margin > 1.2) continue;
    const r2 = quote(R, ms + FILL_DELAY_MS, LIVE_MAX_AGE_MS, false);
    const d2 = quote(D, ms + FILL_DELAY_MS, LIVE_MAX_AGE_MS, false);
    live.push([minute, map.gold[minute], xp[minute] ?? 0, r.price, d.price, r2?.price ?? null, d2?.price ?? null]);
  }

  const wonBefore = map.previous.map((p) => {
    const pm = meta.get(p.matchId);
    const winner = p.radiantWin ? pm.radiant_team_id : pm.dire_team_id;
    return winner === m.radiant_team_id ? 1 : 0;
  });
  const preOk = preR && preD && 1 / preR.price + 1 / preD.price >= 1 && 1 / preR.price + 1 / preD.price < 1.2;
  rows.push({
    id: map.matchId,
    fixtureId: map.fixtureId,
    t: map.startTime,
    tournament: map.tournament,
    tier: map.liquipediaTier,
    mapNo: map.mapNo,
    seriesType: m.series_type,
    radiant: map.radiant,
    dire: map.dire,
    radiantWin: map.radiantWin,
    preR: preOk ? preR.price : null,
    preD: preOk ? preD.price : null,
    preLimit: preOk ? preR.limit : null,
    eloDiff: eR - eD,
    minGames: Math.min(nR, nD),
    wonBefore,
    live,
  });
}
fs.writeFileSync(OUT, JSON.stringify(rows));

const pre = rows.filter((r) => r.preR);
const byMonth = {};
for (const r of rows) {
  const k = new Date(r.t * 1000).toISOString().slice(0, 7);
  byMonth[k] ||= { maps: 0, pre: 0, live: 0 };
  byMonth[k].maps += 1;
  if (r.preR) byMonth[k].pre += 1;
  if (r.live.length >= 5) byMonth[k].live += 1;
}
console.log(JSON.stringify({
  rows: rows.length, renumbered, dropped, withPreMapPrice: pre.length,
  preMarginPct: +(100 * (pre.reduce((s, r) => s + 1 / r.preR + 1 / r.preD, 0) / pre.length - 1)).toFixed(2),
  liveMarginPct: +(100 * (rows.flatMap((r) => r.live).reduce((s, x) => s + 1 / x[3] + 1 / x[4], 0) / rows.flatMap((r) => r.live).length - 1)).toFixed(2),
  liveSnapshots: rows.reduce((s, r) => s + r.live.length, 0), byMonth,
}, null, 1));
