const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const MATCH_DIR = path.join(DATA, "matches");
const OUT_DIR = path.join(DATA, "oddspapi");
const ALIAS_PATH = path.join(ROOT, "..", "team-aliases.json");

const ODDSPAPI_KEY = process.env.ODDSPAPI_KEY || "780fe6f7-6591-4bf0-a990-525844200b9e";
const BOOKMAKER = "pinnacle+30";
const SPORT_ID = 16;
const FROM = "2026-01-01T00:00:00.000Z";
const TO = "2026-04-02T00:00:00.000Z";

const TOURNAMENT_IDS = [
  45147, // BLAST Slam
  13713, // DreamLeague
  42329, // DreamLeague ESL
  400185, // DreamLeague
  49099, // DreamLeague Division 2
  42725, // PGL Wallachia
  42787, // Wallachia
  42967, // Fissure Universe
  51214, // ESL Challenger China
  400221, // ESL Challenger China
  46887, // ACL X ESL Challenger
  38029, // European Pro League
  400004, // European Pro League
  50794, // EPL Championship
  45777, // EPL World Series Southeast Asia
  400051, // EPL World Series: Southeast Asia
  43597, // CCT Series
  46919, // Lunar Horse Trophy
];

const aliases = fs.existsSync(ALIAS_PATH) ? JSON.parse(fs.readFileSync(ALIAS_PATH, "utf8")) : {};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function canonical(name) {
  const raw = String(name || "").trim();
  return aliases[raw] || aliases[raw.replace(/^_+/, "")] || raw;
}

function normalize(name) {
  return String(canonical(name) || "")
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .replace(/\b(team|esports|e sports|gaming|club|dota|dota2)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function namesMatch(a, b) {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ca = na.replace(/ /g, "");
  const cb = nb.replace(/ /g, "");
  if (ca === cb) return true;
  if (ca.includes(cb) || cb.includes(ca)) return true;
  return na.includes(nb) || nb.includes(na);
}

async function oddspapi(pathname, params = {}) {
  const url = new URL(`https://api.oddspapi.io/v4${pathname}`);
  url.searchParams.set("apiKey", ODDSPAPI_KEY);
  for (const [key, value] of Object.entries(params)) {
    if (value != null) url.searchParams.set(key, String(value));
  }
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const res = await fetch(url, { headers: { accept: "application/json" } });
    const text = await res.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (res.status === 429) {
      await sleep((Number(body?.error?.retryMs) || 3200) + 250);
      continue;
    }
    if (res.status === 404) return { __notFound: true, body };
    if (!res.ok) {
      const err = new Error(body?.error?.message || `OddsPapi ${pathname} failed ${res.status}`);
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return body;
  }
  throw new Error(`OddsPapi ${pathname} rate limited`);
}

function fixtureStartMs(fixture) {
  return Date.parse(fixture.trueStartTime || fixture.startTime || 0);
}

function marketPoints(hist, marketId, outcomeId) {
  const market =
    hist?.bookmakers?.[BOOKMAKER]?.markets?.[marketId] ||
    hist?.bookmakers?.[BOOKMAKER]?.markets?.[Number(marketId)];
  const players =
    market?.outcomes?.[outcomeId]?.players ||
    market?.outcomes?.[Number(outcomeId)]?.players;
  const points = players?.["0"] || players?.[0] || [];
  return Array.isArray(points) ? points.filter((p) => Number(p.price) > 1) : [];
}

function summarizeHistory(hist) {
  if (!hist || hist.__notFound) {
    return {
      hasHistoricalOdds: false,
      bookmakers: [],
      markets: [],
      seriesWinnerPoints: 0,
      map1Points: 0,
      map2Points: 0,
      map3Points: 0,
    };
  }
  const bookmakers = Object.keys(hist.bookmakers || {});
  const markets = Object.keys(hist.bookmakers?.[BOOKMAKER]?.markets || {});
  const seriesWinnerPoints =
    marketPoints(hist, "161", "161").length + marketPoints(hist, "161", "162").length;
  const map1Points =
    marketPoints(hist, "1647", "1647").length + marketPoints(hist, "1647", "1648").length;
  const map2Points =
    marketPoints(hist, "1649", "1649").length + marketPoints(hist, "1649", "1650").length;
  const map3Points =
    marketPoints(hist, "1651", "1651").length + marketPoints(hist, "1651", "1652").length;
  return {
    hasHistoricalOdds: seriesWinnerPoints > 0 || map1Points > 0 || map2Points > 0 || markets.length > 0,
    bookmakers,
    markets,
    seriesWinnerPoints,
    map1Points,
    map2Points,
    map3Points,
  };
}

function loadSeries() {
  const index = JSON.parse(fs.readFileSync(path.join(DATA, "matches-index.json"), "utf8"));
  const bySeries = new Map();
  for (const row of index.matches) {
    const detail = JSON.parse(fs.readFileSync(path.join(MATCH_DIR, `${row.match_id}.json`), "utf8"));
    const seriesId = detail.series_id || row.series_id || `match-${row.match_id}`;
    if (!bySeries.has(seriesId)) {
      bySeries.set(seriesId, {
        seriesId,
        tournament: row.tournament,
        leagueid: row.leagueid,
        maps: [],
      });
    }
    bySeries.get(seriesId).maps.push({
      match_id: row.match_id,
      start_time: row.start_time,
      start_iso: row.start_iso,
      radiant_name: detail.radiant_name || row.radiant_name,
      dire_name: detail.dire_name || row.dire_name,
      radiant_team_id: detail.radiant_team_id,
      dire_team_id: detail.dire_team_id,
    });
  }
  const series = [];
  for (const item of bySeries.values()) {
    item.maps.sort((a, b) => a.start_time - b.start_time);
    const first = item.maps[0];
    item.start_time = first.start_time;
    item.start_iso = first.start_iso;
    item.teamA = first.radiant_name;
    item.teamB = first.dire_name;
    item.mapCount = item.maps.length;
    series.push(item);
  }
  series.sort((a, b) => a.start_time - b.start_time);
  return { index, series };
}

function matchSeriesToFixture(series, fixtures) {
  const startMs = series.start_time * 1000;
  let best = null;
  for (const fixture of fixtures) {
    const teamsOk =
      (namesMatch(series.teamA, fixture.participant1Name) && namesMatch(series.teamB, fixture.participant2Name)) ||
      (namesMatch(series.teamA, fixture.participant2Name) && namesMatch(series.teamB, fixture.participant1Name));
    if (!teamsOk) continue;
    const deltaMin = Math.abs(fixtureStartMs(fixture) - startMs) / 60000;
    if (deltaMin > 12 * 60) continue;
    if (!best || deltaMin < best.deltaMin) best = { fixture, deltaMin };
  }
  return best;
}

async function loadAllFixtures() {
  const cachePath = path.join(OUT_DIR, "fixtures.json");
  if (fs.existsSync(cachePath)) {
    const cached = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    if (cached.fixtures?.length) {
      console.log(`reused ${cached.fixtures.length} cached fixtures`);
      return cached.fixtures;
    }
  }

  const seen = new Set();
  const fixtures = [];
  const add = (rows, source) => {
    if (!Array.isArray(rows)) return 0;
    let n = 0;
    for (const fixture of rows) {
      if (!fixture?.fixtureId || seen.has(fixture.fixtureId)) continue;
      const ts = fixtureStartMs(fixture);
      if (!ts || ts < Date.parse(FROM) || ts >= Date.parse(TO)) continue;
      seen.add(fixture.fixtureId);
      fixtures.push({ ...fixture, _source: source });
      n += 1;
    }
    return n;
  };

  let cursor = Date.parse(FROM);
  const end = Date.parse(TO);
  while (cursor < end) {
    const next = Math.min(cursor + 9 * 24 * 3600 * 1000, end);
    const from = new Date(cursor).toISOString();
    const to = new Date(next).toISOString();
    const rows = await oddspapi("/fixtures", { sportId: SPORT_ID, from, to });
    const added = add(rows, `sport:${from.slice(0, 10)}`);
    console.log(`sport fixtures ${from.slice(0, 10)} -> ${to.slice(0, 10)}: ${Array.isArray(rows) ? rows.length : 0}, kept ${added}`);
    cursor = next;
    await sleep(500);
  }

  for (const tournamentId of TOURNAMENT_IDS) {
    const rows = await oddspapi("/fixtures", { tournamentId });
    const added = add(rows, `tournament:${tournamentId}`);
    console.log(`tournament ${tournamentId}: ${Array.isArray(rows) ? rows.length : 0}, kept ${added}`);
    await sleep(500);
  }

  fixtures.sort((a, b) => fixtureStartMs(a) - fixtureStartMs(b));
  fs.writeFileSync(
    cachePath,
    JSON.stringify({ generatedAt: new Date().toISOString(), from: FROM, to: TO, count: fixtures.length, fixtures }, null, 2)
  );
  return fixtures;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const { series } = loadSeries();
  console.log(`opendota series ${series.length}`);
  const fixtures = await loadAllFixtures();
  console.log(`oddspapi fixtures in window ${fixtures.length}`);

  const histCachePath = path.join(OUT_DIR, "historical-odds-cache.json");
  const histCache = fs.existsSync(histCachePath) ? JSON.parse(fs.readFileSync(histCachePath, "utf8")) : {};

  const seriesRows = [];
  let matched = 0;
  for (const item of series) {
    const hit = matchSeriesToFixture(item, fixtures);
    seriesRows.push({
      seriesId: item.seriesId,
      tournament: item.tournament,
      start_iso: item.start_iso,
      teamA: item.teamA,
      teamB: item.teamB,
      mapCount: item.mapCount,
      matchIds: item.maps.map((m) => m.match_id),
      fixtureId: hit?.fixture.fixtureId || null,
      fixtureTournament: hit?.fixture.tournamentName || null,
      fixtureStart: hit ? hit.fixture.trueStartTime || hit.fixture.startTime : null,
      deltaMin: hit ? Number(hit.deltaMin.toFixed(1)) : null,
      hasOddsFlag: hit ? Boolean(hit.fixture.hasOdds) : false,
    });
    if (hit) matched += 1;
  }
  console.log(`matched series ${matched}/${series.length}`);

  const fixtureIds = [...new Set(seriesRows.filter((r) => r.fixtureId).map((r) => r.fixtureId))];
  let checked = 0;
  for (const fixtureId of fixtureIds) {
    if (!histCache[fixtureId]) {
      const hist = await oddspapi("/historical-odds", { fixtureId, bookmakers: BOOKMAKER });
      histCache[fixtureId] = hist?.__notFound ? { __notFound: true } : hist;
      await sleep(3100);
    }
    checked += 1;
    if (checked % 10 === 0 || checked === fixtureIds.length) {
      fs.writeFileSync(histCachePath, JSON.stringify(histCache));
      console.log(`historical odds ${checked}/${fixtureIds.length}`);
    }
  }
  fs.writeFileSync(histCachePath, JSON.stringify(histCache));

  const coverage = seriesRows.map((row) => {
    const hist = row.fixtureId ? summarizeHistory(histCache[row.fixtureId]) : summarizeHistory(null);
    return { ...row, ...hist };
  });

  const byTournament = {};
  for (const row of coverage) {
    byTournament[row.tournament] ||= {
      series: 0,
      maps: 0,
      matchedSeries: 0,
      seriesWithHistoricalOdds: 0,
      seriesWithMapOdds: 0,
      mapsInSeriesWithOdds: 0,
    };
    const t = byTournament[row.tournament];
    t.series += 1;
    t.maps += row.mapCount;
    if (row.fixtureId) t.matchedSeries += 1;
    if (row.hasHistoricalOdds) {
      t.seriesWithHistoricalOdds += 1;
      t.mapsInSeriesWithOdds += row.mapCount;
    }
    if (row.map1Points > 0 || row.map2Points > 0 || row.map3Points > 0) t.seriesWithMapOdds += 1;
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    source: "oddspapi",
    bookmaker: BOOKMAKER,
    window: { from: FROM, to: TO },
    opendotaMaps: coverage.reduce((s, r) => s + r.mapCount, 0),
    opendotaSeries: coverage.length,
    oddspapiFixturesInWindow: fixtures.length,
    matchedSeries: coverage.filter((r) => r.fixtureId).length,
    seriesWithHistoricalOdds: coverage.filter((r) => r.hasHistoricalOdds).length,
    seriesWithMapOdds: coverage.filter((r) => r.map1Points > 0 || r.map2Points > 0 || r.map3Points > 0).length,
    mapsInSeriesWithOdds: coverage.filter((r) => r.hasHistoricalOdds).reduce((s, r) => s + r.mapCount, 0),
    byTournament,
  };

  fs.writeFileSync(path.join(OUT_DIR, "coverage.json"), JSON.stringify({ summary, series: coverage }, null, 2));
  fs.writeFileSync(path.join(OUT_DIR, "coverage-summary.json"), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
