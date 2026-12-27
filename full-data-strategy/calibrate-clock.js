// OpenDota start_time is not the 0:00 horn, and odds react to the game with a further delay.
// This measures, per map, how many minutes after start_time + game minute the odds react to
// gold swings. The backtest uses that shift so it never pairs a gold lead with an older price.
const fs = require("fs");
const path = require("path");
const { loadMaps, sidePoints, pauseMinutesBefore } = require("./backtest-gold2500-10pct.js");

const OUT = path.join(__dirname, "data", "clock-calibration.json");
const STEP = 0.5;
const MIN_LAG = -10;
const MAX_LAG = 30;
const MIN_CORR = 0.6;
const MIN_SAMPLES = 12;
const MAX_FROM_PEAK = 4;
const MAX_PRICE_GAP_MS = 180000;
const GOLD_CLIP = 6000;

function quantile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
}

function logOddsAt(points, ms) {
  let lo = 0;
  let hi = points.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= ms) lo = mid + 1;
    else hi = mid;
  }
  const point = points[lo - 1];
  if (!point || ms - point.t > MAX_PRICE_GAP_MS) return null;
  const p = Math.min(0.995, 1 / point.price);
  return Math.log(p / (1 - p));
}

const lags = [];
for (let lag = MIN_LAG; lag <= MAX_LAG; lag += STEP) lags.push(lag);
const pooled = new Map(lags.map((lag) => [lag, { xy: 0, xx: 0, yy: 0 }]));
const perMap = [];

for (const map of loadMaps()) {
  const points = sidePoints(map, true)
    .map((p) => ({ t: Date.parse(p.createdAt), price: Number(p.price) }))
    .filter((p) => p.price > 1);
  if (points.length < 40 || map.gold.length < 15) continue;
  const startMs = map.startTime * 1000;
  const fits = [];
  for (const lag of lags) {
    let xy = 0;
    let xx = 0;
    let yy = 0;
    let n = 0;
    for (let minute = 3; minute < map.gold.length - 1; minute += 1) {
      const wall = minute + pauseMinutesBefore(map, minute) + lag;
      const before = logOddsAt(points, startMs + (wall - 1) * 60000);
      const after = logOddsAt(points, startMs + (wall + 1) * 60000);
      if (before == null || after == null) continue;
      const dx = after - before;
      const dy = Math.max(-GOLD_CLIP, Math.min(GOLD_CLIP, map.gold[minute + 1] - map.gold[minute - 1]));
      xy += dx * dy;
      xx += dx * dx;
      yy += dy * dy;
      n += 1;
    }
    const pool = pooled.get(lag);
    pool.xy += xy;
    pool.xx += xx;
    pool.yy += yy;
    if (n >= MIN_SAMPLES && xx > 0 && yy > 0) fits.push({ lag, corr: xy / Math.sqrt(xx * yy) });
  }
  perMap.push({ matchId: map.matchId, fits });
}

const curve = lags.map((lag) => {
  const { xy, xx, yy } = pooled.get(lag);
  return { lag, corr: xx && yy ? Number((xy / Math.sqrt(xx * yy)).toFixed(3)) : 0 };
});
const peak = curve.reduce((a, b) => (b.corr > a.corr ? b : a));

const shiftByMatch = {};
for (const { matchId, fits } of perMap) {
  if (!fits.length) continue;
  const best = fits.reduce((a, b) => (b.corr > a.corr ? b : a));
  if (best.corr >= MIN_CORR && Math.abs(best.lag - peak.lag) <= MAX_FROM_PEAK) shiftByMatch[matchId] = best.lag;
}
const accepted = Object.values(shiftByMatch);

const result = {
  generatedAt: new Date().toISOString(),
  pooledPeakMin: peak.lag,
  // Maps without a clear fit use the 75th percentile: betting late is safe, betting early leaks.
  defaultShiftMin: quantile(accepted, 0.75),
  mapsTested: perMap.length,
  mapsFitted: accepted.length,
  fittedQuantiles: Object.fromEntries([0.05, 0.25, 0.5, 0.75, 0.95].map((p) => [`p${p * 100}`, quantile(accepted, p)])),
  curve,
  shiftByMatch,
};
fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
const { shiftByMatch: _s, curve: _c, ...printed } = result;
console.log(JSON.stringify(printed, null, 2));
