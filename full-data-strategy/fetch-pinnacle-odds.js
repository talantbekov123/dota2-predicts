const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const MATCH_DIR = path.join(DATA, "matches");
const OUT_DIR = path.join(DATA, "oddspapi");
const ALIAS_PATH = path.join(ROOT, "..", "team-aliases.json");
const SEED_DIR = path.join(ROOT, "..", "strategy backtest", "data", "oddspapi");

const ODDSPAPI_KEY = process.env.ODDSPAPI_KEY;
const BOOKMAKER = "pinnacle+30";
const SPORT_ID = 16;
const FROM = "2026-01-01T00:00:00.000Z";

const EXTRA_ALIASES = {
  "L1GA TEAM": "Huligani",
  L1GA: "Huligani",
  "LIGA TEAM": "Huligani",
  HULIGANI: "Huligani",
  "Team Silk": "Silk",
  "1w Team": "1WIN TEAM",
  "1W Team": "1WIN TEAM",
  "1w": "1WIN TEAM",
  "NPC's IRL": "Npc S Irl",
  "NPC IRL": "Npc S Irl",
  _PowerRangers: "Power Rangers",
  PowerRangers: "Power Rangers",
  "YB.Tearlaments": "Yakult Brothers.Tearlaments",
  Roar: "Roar Gaming",
  "paiN Gaming": "Pain Gaming",
  "NAVI Junior": "Navi Junior",
  "ILBIRS ESPORTS": "Ilbirs eSports",
  "Ilbirs Esports": "Ilbirs eSports",
  "Ilbirs esports": "Ilbirs eSports",
};

if (!ODDSPAPI_KEY) {
  console.error("ODDSPAPI_KEY is required");
  process.exit(1);
}

const aliases = {
  ...(fs.existsSync(ALIAS_PATH) ? JSON.parse(fs.readFileSync(ALIAS_PATH, "utf8")) : {}),
  ...EXTRA_ALIASES,
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function writeJson(file, value, pretty = false) {
  fs.writeFileSync(file, pretty ? JSON.stringify(value, null, 2) : JSON.stringify(value));
}

function writeProgress(patch) {
  const file = path.join(OUT_DIR, "fetch-progress.json");
  const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  writeJson(file, { ...prev, ...patch, updatedAt: new Date().toISOString() }, true);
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
  for (let attempt = 0; attempt < 10; attempt += 1) {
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

function inWindow(ts, fromMs, toMs) {
  return ts && ts >= fromMs && ts < toMs;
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

function seedFile(name) {
  const dest = path.join(OUT_DIR, name);
  const src = path.join(SEED_DIR, name);
  if (!fs.existsSync(dest) && fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    console.log(`seeded ${name} from strategy backtest cache`);
  }
}

function loadDownloadedSeries() {
  const index = JSON.parse(fs.readFileSync(path.join(DATA, "matches-index.json"), "utf8"));
  const bySeries = new Map();
  let downloadedMaps = 0;
  for (const row of index.matches) {
    const file = path.join(MATCH_DIR, `${row.match_id}.json`);
    if (!fs.existsSync(file)) continue;
    downloadedMaps += 1;
    const detail = JSON.parse(fs.readFileSync(file, "utf8"));
    const rawSeriesId = detail.series_id || row.series_id;
    const seriesId = rawSeriesId ? rawSeriesId : `match-${row.match_id}`;
    if (!bySeries.has(seriesId)) {
      bySeries.set(seriesId, {
        seriesId,
        tournament: row.tournament,
        leagueid: row.leagueid,
        liquipediaTier: row.liquipediaTier,
        maps: [],
      });
    }
    bySeries.get(seriesId).maps.push({
      match_id: row.match_id,
      start_time: row.start_time,
      start_iso: row.start_iso,
      radiant_name: detail.radiant_name || row.radiant_name,
      dire_name: detail.dire_name || row.dire_name,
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
  return { downloadedMaps, series };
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

async function loadAllFixtures(toIso) {
  const cachePath = path.join(OUT_DIR, "fixtures.json");
  const scanPath = path.join(OUT_DIR, "fixture-scan.json");
  const fromMs = Date.parse(FROM);
  const toMs = Date.parse(toIso);
  const seen = new Set();
  const fixtures = [];

  const add = (rows, source) => {
    if (!Array.isArray(rows)) return 0;
    let n = 0;
    for (const fixture of rows) {
      if (!fixture?.fixtureId || seen.has(fixture.fixtureId)) continue;
      if (!inWindow(fixtureStartMs(fixture), fromMs, toMs)) continue;
      seen.add(fixture.fixtureId);
      fixtures.push({ ...fixture, _source: source });
      n += 1;
    }
    return n;
  };

  if (fs.existsSync(cachePath)) {
    const cached = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    add(cached.fixtures || [], "cache");
    console.log(`seeded ${fixtures.length} cached fixtures`);
  }

  const cachedScan = fs.existsSync(scanPath) ? JSON.parse(fs.readFileSync(scanPath, "utf8")) : null;
  const scan =
    cachedScan && cachedScan.to === toIso
      ? cachedScan
      : { tournamentsDone: [], daysDone: [], to: toIso };
  if (cachedScan && cachedScan.to !== toIso) {
    console.log(`fixture window expanded ${cachedScan.to} -> ${toIso}, rescanning`);
  }

  let tournaments = [];
  const tournamentsPath = path.join(OUT_DIR, "tournaments.json");
  if (fs.existsSync(tournamentsPath)) {
    tournaments = JSON.parse(fs.readFileSync(tournamentsPath, "utf8"));
  }
  if (!Array.isArray(tournaments) || !tournaments.length) {
    tournaments = await oddspapi("/tournaments", { sportId: SPORT_ID });
    tournaments = Array.isArray(tournaments) ? tournaments : [];
    writeJson(tournamentsPath, tournaments, true);
  }
  console.log(`dota tournaments ${tournaments.length}`);

  const doneTournaments = new Set(scan.tournamentsDone || []);
  let i = 0;
  for (const tournament of tournaments) {
    i += 1;
    if (doneTournaments.has(tournament.tournamentId)) continue;
    const rows = await oddspapi("/fixtures", { tournamentId: tournament.tournamentId });
    const added = add(rows?.__notFound ? [] : rows, `tournament:${tournament.tournamentId}`);
    if (added) {
      console.log(`tournament ${tournament.tournamentId} ${tournament.tournamentName}: kept ${added}`);
    }
    doneTournaments.add(tournament.tournamentId);
    if (i % 25 === 0 || added) {
      fixtures.sort((a, b) => fixtureStartMs(a) - fixtureStartMs(b));
      writeJson(cachePath, {
        generatedAt: new Date().toISOString(),
        from: FROM,
        to: toIso,
        count: fixtures.length,
        fixtures,
      }, true);
      writeJson(scanPath, { tournamentsDone: [...doneTournaments], daysDone: scan.daysDone || [], to: toIso }, true);
      writeProgress({ stage: "fixtures", fixtures: fixtures.length, tournamentsDone: doneTournaments.size });
      console.log(`tournament scan ${i}/${tournaments.length}, fixtures ${fixtures.length}`);
    }
    await sleep(550);
  }

  const doneDays = new Set(scan.daysDone || []);
  let cursor = fromMs;
  while (cursor < toMs) {
    const next = Math.min(cursor + 7 * 24 * 3600 * 1000, toMs);
    const from = new Date(cursor).toISOString();
    const to = new Date(next).toISOString();
    const dayKey = from.slice(0, 10);
    if (!doneDays.has(dayKey)) {
      const rows = await oddspapi("/fixtures", { sportId: SPORT_ID, from, to });
      const added = add(rows?.__notFound ? [] : rows, `sport:${dayKey}`);
      if (added) console.log(`sport ${dayKey}: kept extra ${added}`);
      doneDays.add(dayKey);
      writeJson(scanPath, { tournamentsDone: [...doneTournaments], daysDone: [...doneDays], to: toIso }, true);
      await sleep(550);
    }
    cursor = next;
  }

  fixtures.sort((a, b) => fixtureStartMs(a) - fixtureStartMs(b));
  writeJson(
    cachePath,
    { generatedAt: new Date().toISOString(), from: FROM, to: toIso, count: fixtures.length, fixtures },
    true
  );
  writeProgress({ stage: "fixtures-done", fixtures: fixtures.length });
  return fixtures;
}

function mapMarketPoints(summary, mapNumber) {
  if (mapNumber === 1) return summary.map1Points;
  if (mapNumber === 2) return summary.map2Points;
  if (mapNumber === 3) return summary.map3Points;
  return 0;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  seedFile("fixtures.json");
  seedFile("historical-odds-cache.json");
  seedFile("tournaments.json");

  const { downloadedMaps, series } = loadDownloadedSeries();
  if (!series.length) throw new Error("no downloaded maps found");
  const lastStart = series[series.length - 1].start_time;
  const toIso = new Date((lastStart + 2 * 24 * 3600) * 1000).toISOString();
  console.log(
    `downloaded maps ${downloadedMaps}, series ${series.length}, window ${series[0].start_iso} .. ${series[series.length - 1].start_iso}`
  );
  writeProgress({
    stage: "start",
    downloadedMaps,
    downloadedSeries: series.length,
    window: { from: FROM, to: toIso },
  });

  const fixtures = await loadAllFixtures(toIso);
  console.log(`oddspapi fixtures in window ${fixtures.length}`);

  const seriesRows = [];
  let matched = 0;
  for (const item of series) {
    const hit = matchSeriesToFixture(item, fixtures);
    seriesRows.push({
      seriesId: item.seriesId,
      tournament: item.tournament,
      liquipediaTier: item.liquipediaTier,
      start_iso: item.start_iso,
      teamA: item.teamA,
      teamB: item.teamB,
      mapCount: item.mapCount,
      matchIds: item.maps.map((m) => m.match_id),
      maps: item.maps,
      fixtureId: hit?.fixture.fixtureId || null,
      fixtureTournament: hit?.fixture.tournamentName || null,
      fixtureStart: hit ? hit.fixture.trueStartTime || hit.fixture.startTime : null,
      fixtureTeams: hit ? `${hit.fixture.participant1Name} vs ${hit.fixture.participant2Name}` : null,
      deltaMin: hit ? Number(hit.deltaMin.toFixed(1)) : null,
      hasOddsFlag: hit ? Boolean(hit.fixture.hasOdds) : false,
    });
    if (hit) matched += 1;
  }
  console.log(`matched series ${matched}/${series.length}`);
  writeProgress({ stage: "matched", matchedSeries: matched, downloadedSeries: series.length });

  const histCachePath = path.join(OUT_DIR, "historical-odds-cache.json");
  const histCache = fs.existsSync(histCachePath) ? JSON.parse(fs.readFileSync(histCachePath, "utf8")) : {};
  const fixtureIds = [...new Set(seriesRows.filter((r) => r.fixtureId).map((r) => r.fixtureId))];
  const toFetch = fixtureIds.filter((id) => !(id in histCache));
  console.log(`historical odds cached ${fixtureIds.length - toFetch.length}/${fixtureIds.length}, to fetch ${toFetch.length}`);

  let checked = 0;
  for (const fixtureId of toFetch) {
    const hist = await oddspapi("/historical-odds", { fixtureId, bookmakers: BOOKMAKER });
    histCache[fixtureId] = hist?.__notFound ? { __notFound: true } : hist;
    checked += 1;
    if (checked % 10 === 0 || checked === toFetch.length) {
      writeJson(histCachePath, histCache);
      writeProgress({
        stage: "historical-odds",
        fetched: checked,
        toFetch: toFetch.length,
        cached: fixtureIds.length - toFetch.length,
      });
      console.log(`historical odds ${checked}/${toFetch.length}`);
    }
    await sleep(3100);
  }
  writeJson(histCachePath, histCache);

  const coverage = seriesRows.map((row) => {
    const hist = row.fixtureId ? summarizeHistory(histCache[row.fixtureId]) : summarizeHistory(null);
    const maps = row.maps.map((map, idx) => {
      const mapNumber = idx + 1;
      const points = mapMarketPoints(hist, mapNumber);
      return {
        match_id: map.match_id,
        mapNumber,
        start_iso: map.start_iso,
        radiant_name: map.radiant_name,
        dire_name: map.dire_name,
        mapWinnerPoints: points,
        hasMapWinnerOdds: points > 0,
      };
    });
    const { maps: _maps, ...rest } = row;
    return { ...rest, ...hist, maps };
  });

  const mapRows = [];
  for (const row of coverage) {
    for (const map of row.maps) {
      mapRows.push({
        match_id: map.match_id,
        seriesId: row.seriesId,
        tournament: row.tournament,
        liquipediaTier: row.liquipediaTier,
        start_iso: map.start_iso,
        mapNumber: map.mapNumber,
        radiant_name: map.radiant_name,
        dire_name: map.dire_name,
        fixtureId: row.fixtureId,
        hasHistoricalOdds: row.hasHistoricalOdds,
        hasMapWinnerOdds: map.hasMapWinnerOdds,
        mapWinnerPoints: map.mapWinnerPoints,
        seriesWinnerPoints: row.seriesWinnerPoints,
      });
    }
  }

  const byTournament = {};
  for (const row of coverage) {
    byTournament[row.tournament] ||= {
      series: 0,
      maps: 0,
      matchedSeries: 0,
      seriesWithHistoricalOdds: 0,
      seriesWithMapOdds: 0,
      mapsWithMapWinnerOdds: 0,
    };
    const t = byTournament[row.tournament];
    t.series += 1;
    t.maps += row.mapCount;
    if (row.fixtureId) t.matchedSeries += 1;
    if (row.hasHistoricalOdds) t.seriesWithHistoricalOdds += 1;
    if (row.map1Points > 0 || row.map2Points > 0 || row.map3Points > 0) t.seriesWithMapOdds += 1;
    t.mapsWithMapWinnerOdds += row.maps.filter((m) => m.hasMapWinnerOdds).length;
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    source: "oddspapi",
    bookmaker: BOOKMAKER,
    window: { from: FROM, to: toIso },
    downloadedMaps,
    downloadedSeries: coverage.length,
    oddspapiFixturesInWindow: fixtures.length,
    matchedSeries: coverage.filter((r) => r.fixtureId).length,
    seriesWithHistoricalOdds: coverage.filter((r) => r.hasHistoricalOdds).length,
    seriesWithMapOdds: coverage.filter((r) => r.map1Points > 0 || r.map2Points > 0 || r.map3Points > 0).length,
    mapsWithMapWinnerOdds: mapRows.filter((m) => m.hasMapWinnerOdds).length,
    mapsWithSeriesOddsOnly: mapRows.filter((m) => m.hasHistoricalOdds && !m.hasMapWinnerOdds).length,
    mapsWithNoFixture: mapRows.filter((m) => !m.fixtureId).length,
    mapsWithFixtureNoHistory: mapRows.filter((m) => m.fixtureId && !m.hasHistoricalOdds).length,
    byTournament,
  };

  writeJson(path.join(OUT_DIR, "coverage.json"), { summary, series: coverage, maps: mapRows }, true);
  writeJson(path.join(OUT_DIR, "coverage-summary.json"), summary, true);
  writeProgress({ stage: "done", summary });
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
