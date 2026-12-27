// Exports per-map wall-clock times and team sides so the Python models use the same clock and name matching.
const fs = require("fs");
const path = require("path");
const { loadMaps, pauseMinutesBefore } = require("../../backtest-gold2500-10pct.js");
const { namesMatch } = require("../../backtest-gold2500-10pct.js");

const DATA = path.join(__dirname, "..", "..", "data");
const OUT = path.join(DATA, "model");
fs.mkdirSync(OUT, { recursive: true });
const clock = JSON.parse(fs.readFileSync(path.join(DATA, "clock-calibration.json"), "utf8"));
const maps = loadMaps();
const byFixture = new Map();
for (const map of maps) {
  if (!map.fixtureId) continue;
  if (!byFixture.has(map.fixtureId)) byFixture.set(map.fixtureId, []);
  byFixture.get(map.fixtureId).push(map);
}
for (const list of byFixture.values()) list.sort((a, b) => a.startTime - b.startTime).forEach((map, i) => (map.mapNo = i + 1));

const rows = maps.filter((m) => m.fixtureId && m.hist && !m.hist.__notFound).map((m) => {
  const rP1 = namesMatch(m.radiant, m.p1Name);
  const rP2 = namesMatch(m.radiant, m.p2Name);
  const dP1 = namesMatch(m.dire, m.p1Name);
  const dP2 = namesMatch(m.dire, m.p2Name);
  const radiantIsP1 = rP1 && !rP2 && !dP1 ? true : rP2 && !rP1 && !dP2 ? false : rP1 && dP2 ? true : rP2 && dP1 ? false : null;
  const fitted = clock.shiftByMatch[m.matchId];
  return {
    id: m.matchId, fixtureId: m.fixtureId, mapNo: m.mapNo, start: m.startTime, duration: m.duration, radiantIsP1,
    shift: fitted ?? clock.defaultShiftMin, fitted: fitted != null, tier: m.liquipediaTier, tournament: m.tournament,
    pause: Array.from({ length: Math.ceil(m.duration / 60) + 1 }, (_, k) => +pauseMinutesBefore(m, k).toFixed(3)),
  };
});
fs.writeFileSync(path.join(OUT, "clock.json"), JSON.stringify(rows));
console.log({ maps: rows.length, sideUnknown: rows.filter((r) => r.radiantIsP1 == null).length, fitted: rows.filter((r) => r.fitted).length });
