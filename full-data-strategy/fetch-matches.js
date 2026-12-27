const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const MATCH_DIR = path.join(DATA, "matches");
const START = Date.parse("2026-01-01T00:00:00Z") / 1000;
const END = Date.parse("2027-01-01T00:00:00Z") / 1000;
const BACKTEST_MATCHES = path.join(ROOT, "..", "strategy backtest", "data", "matches");
const ROOT_CACHE = path.join(ROOT, "..", "matches-cache.json");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getJson(url) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const res = await fetch(url, { headers: { "User-Agent": "dota2-prediction-full-data-strategy" } });
    if (res.status === 429) {
      const body = await res.text();
      if (body.includes("daily api limit exceeded")) {
        const err = new Error("daily api limit exceeded");
        err.code = "DAILY_LIMIT";
        throw err;
      }
      await sleep(2000 + attempt * 1500);
      continue;
    }
    if (!res.ok) throw new Error(`${url} failed ${res.status}`);
    return res.json();
  }
  throw new Error(`${url} rate limited`);
}

function iso(ts) {
  return ts ? new Date(ts * 1000).toISOString() : null;
}

function inWindow(ts, from, to) {
  if (ts == null || ts < START || ts >= END) return false;
  if (from && ts < Date.parse(from) / 1000) return false;
  if (to && ts >= Date.parse(to) / 1000) return false;
  return true;
}

function writeJson(file, value) {
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

async function main() {
  fs.mkdirSync(MATCH_DIR, { recursive: true });
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "tournaments.json"), "utf8"));
  const leagueCache = {};
  const index = [];
  const tournamentRows = [];

  for (const tournament of catalog.tournaments) {
    const rows = [];
    for (const leagueId of tournament.leagueIds) {
      if (!leagueCache[leagueId]) {
        leagueCache[leagueId] = await getJson(`https://api.opendota.com/api/leagues/${leagueId}/matches`);
        await sleep(1100);
      }
      for (const match of leagueCache[leagueId]) {
        if (!inWindow(match.start_time, tournament.from, tournament.to)) continue;
        rows.push(match);
      }
    }
    rows.sort((a, b) => a.start_time - b.start_time || a.match_id - b.match_id);
    const seen = new Set();
    const unique = [];
    for (const match of rows) {
      if (seen.has(match.match_id)) continue;
      seen.add(match.match_id);
      unique.push(match);
      index.push({
        match_id: match.match_id,
        start_time: match.start_time,
        start_iso: iso(match.start_time),
        duration: match.duration,
        radiant_win: match.radiant_win,
        leagueid: match.leagueid,
        tournament: tournament.name,
        liquipediaTier: tournament.tier,
        radiant_team_id: match.radiant_team_id,
        dire_team_id: match.dire_team_id,
        radiant_name: match.radiant_name || null,
        dire_name: match.dire_name || null,
        series_id: match.series_id,
        series_type: match.series_type,
      });
    }
    tournamentRows.push({
      name: tournament.name,
      tier: tournament.tier,
      leagueIds: tournament.leagueIds,
      matchesIn2026: unique.length,
      firstMatch: unique[0] ? iso(unique[0].start_time) : null,
      lastMatch: unique.length ? iso(unique[unique.length - 1].start_time) : null,
    });
    console.log(`T${tournament.tier} ${tournament.name}: ${unique.length} matches`);
  }

  const deduped = [];
  const seenIds = new Set();
  for (const row of index.sort((a, b) => a.start_time - b.start_time || a.match_id - b.match_id)) {
    if (seenIds.has(row.match_id)) continue;
    seenIds.add(row.match_id);
    deduped.push(row);
  }

  writeJson(path.join(DATA, "tournaments.json"), {
    source: "opendota",
    year: 2026,
    start: "2026-01-01T00:00:00Z",
    endExclusive: "2027-01-01T00:00:00Z",
    tournaments: tournamentRows,
  });
  writeJson(path.join(DATA, "matches-index.json"), {
    source: "opendota",
    year: 2026,
    matchCount: deduped.length,
    matches: deduped,
  });

  let rootCache = {};
  if (fs.existsSync(ROOT_CACHE)) {
    console.log("loading root matches-cache.json");
    rootCache = JSON.parse(fs.readFileSync(ROOT_CACHE, "utf8"));
  }

  let saved = 0;
  let copiedBacktest = 0;
  let copiedRootCache = 0;
  let fetched = 0;
  let failed = 0;
  const failures = [];

  for (const row of deduped) {
    const out = path.join(MATCH_DIR, `${row.match_id}.json`);
    if (fs.existsSync(out)) {
      try {
        const existing = JSON.parse(fs.readFileSync(out, "utf8"));
        if (existing && existing.match_id === row.match_id) {
          saved += 1;
          continue;
        }
      } catch {
        // refetch broken files
      }
    }

    const backtestFile = path.join(BACKTEST_MATCHES, `${row.match_id}.json`);
    if (fs.existsSync(backtestFile)) {
      fs.copyFileSync(backtestFile, out);
      copiedBacktest += 1;
      saved += 1;
      continue;
    }

    const cached = rootCache[String(row.match_id)];
    if (cached && cached.match_id === row.match_id) {
      fs.writeFileSync(out, JSON.stringify(cached));
      copiedRootCache += 1;
      saved += 1;
      continue;
    }

    let usedApi = false;
    try {
      const detail = await getJson(`https://api.opendota.com/api/matches/${row.match_id}`);
      fs.writeFileSync(out, JSON.stringify(detail));
      fetched += 1;
      saved += 1;
      usedApi = true;
    } catch (err) {
      if (err && err.code === "DAILY_LIMIT") {
        writeJson(path.join(DATA, "fetch-progress.json"), {
          total: deduped.length,
          saved,
          copiedBacktest,
          copiedRootCache,
          fetchedThisRun: fetched,
          failedThisRun: failed,
          lastMatchId: row.match_id,
          failures,
          stoppedReason: "daily api limit exceeded",
          updatedAt: new Date().toISOString(),
          done: false,
        });
        console.error(`stopped: daily api limit exceeded after saving ${saved}/${deduped.length}`);
        process.exit(2);
      }
      failed += 1;
      failures.push({ match_id: row.match_id, error: String(err.message || err) });
      usedApi = true;
    }

    if ((saved + failed) % 25 === 0 || saved + failed === deduped.length) {
      writeJson(path.join(DATA, "fetch-progress.json"), {
        total: deduped.length,
        saved,
        copiedBacktest,
        copiedRootCache,
        fetchedThisRun: fetched,
        failedThisRun: failed,
        lastMatchId: row.match_id,
        failures,
        updatedAt: new Date().toISOString(),
      });
      console.log(`saved ${saved}/${deduped.length} copiedBacktest=${copiedBacktest} copiedRoot=${copiedRootCache} fetched=${fetched} failed=${failed}`);
    }
    if (usedApi) await sleep(1100);
  }

  const byTier = { 1: 0, 2: 0, 3: 0 };
  for (const row of deduped) byTier[row.liquipediaTier] += 1;
  const progress = {
    total: deduped.length,
    saved,
    copiedBacktest,
    copiedRootCache,
    fetchedThisRun: fetched,
    failedThisRun: failed,
    byTier,
    lastMatchId: deduped.length ? deduped[deduped.length - 1].match_id : null,
    failures,
    updatedAt: new Date().toISOString(),
    done: failed === 0 && saved === deduped.length,
  };
  writeJson(path.join(DATA, "fetch-progress.json"), progress);
  writeJson(path.join(DATA, "summary.json"), {
    year: 2026,
    matchCount: deduped.length,
    saved,
    byTier,
    tournaments: tournamentRows.length,
    tournamentsWithMatches: tournamentRows.filter((t) => t.matchesIn2026 > 0).length,
    copiedBacktest,
    copiedRootCache,
    fetchedThisRun: fetched,
    failedThisRun: failed,
    updatedAt: new Date().toISOString(),
  });
  console.log(`done saved=${saved}/${deduped.length} fetched=${fetched} failed=${failed} tiers=${JSON.stringify(byTier)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
