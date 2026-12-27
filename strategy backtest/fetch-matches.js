const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname);
const DATA = path.join(ROOT, "data");
const MATCH_DIR = path.join(DATA, "matches");
const START = Date.parse("2026-01-01T00:00:00Z") / 1000;
const END = Date.parse("2026-04-02T00:00:00Z") / 1000; // through 2026-04-01 inclusive

const TOURNAMENTS = [
  { name: "BLAST SLAM VI", liquipedia: "https://liquipedia.net/dota2/BLAST/SLAM/6", leagueIds: [19099] },
  { name: "DreamLeague Season 28", liquipedia: "https://liquipedia.net/dota2/DreamLeague/28", leagueIds: [19269] },
  { name: "PGL Wallachia Season 7", liquipedia: "https://liquipedia.net/dota2/PGL/Wallachia/7", leagueIds: [19435] },
  { name: "FISSURE Universe: Episode 8", liquipedia: "https://liquipedia.net/dota2/FISSURE/Universe/8", leagueIds: [19239] },
  { name: "ESL Challenger China Season 2", liquipedia: "https://liquipedia.net/dota2/ESL/Challenger_China/2", leagueIds: [19130] },
  { name: "DreamLeague Division 2 Season 3", liquipedia: "https://liquipedia.net/dota2/DreamLeague/Division_2/3", leagueIds: [19290] },
  { name: "Asia Pacific Predator League 2026", liquipedia: "https://liquipedia.net/dota2/Predator_League/2026/Asia_Pacific", leagueIds: [18999] },
  {
    name: "EPL Championship Season 1",
    liquipedia: "https://liquipedia.net/dota2/EPL/Championship/1",
    leagueIds: [18941],
    from: "2026-01-09T00:00:00Z",
    to: "2026-01-29T00:00:00Z",
  },
  { name: "CCT Season 2: South America Series 2", liquipedia: "https://liquipedia.net/dota2/CCT/Season_2/South_America/2", leagueIds: [19147] },
  {
    name: "European Pro League Season 34",
    liquipedia: "https://liquipedia.net/dota2/European_Pro_League/34",
    leagueIds: [18866],
    from: "2026-01-31T00:00:00Z",
    to: "2026-02-18T00:00:00Z",
  },
  { name: "CCT Season 2 Series 7", liquipedia: "https://liquipedia.net/dota2/CCT/Season_2/Europe/7", leagueIds: [19322] },
  {
    name: "EPL World Series: Southeast Asia Season 12",
    liquipedia: "https://liquipedia.net/dota2/EPL/World_Series/Southeast_Asia/12",
    leagueIds: [18865],
    from: "2026-02-02T00:00:00Z",
    to: "2026-02-22T00:00:00Z",
  },
  {
    name: "EPL Championship Season 2",
    liquipedia: "https://liquipedia.net/dota2/EPL/Championship/2",
    leagueIds: [18941],
    from: "2026-02-19T00:00:00Z",
    to: "2026-03-01T00:00:00Z",
  },
  {
    name: "Lunar Snake Trophy 6",
    liquipedia: "https://liquipedia.net/dota2/Cringe_Station/Lunar_Snake_Trophy/6",
    leagueIds: [19054, 19273],
    from: "2026-02-07T00:00:00Z",
    to: "2026-03-06T00:00:00Z",
  },
  { name: "CCT Season 2: South America Series 3", liquipedia: "https://liquipedia.net/dota2/CCT/Season_2/South_America/3", leagueIds: [19361] },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getJson(url) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const res = await fetch(url, { headers: { "User-Agent": "dota2-prediction-strategy-backtest" } });
    if (res.status === 429) {
      await sleep(2000 + attempt * 1500);
      continue;
    }
    if (!res.ok) throw new Error(`${url} failed ${res.status}`);
    return res.json();
  }
  throw new Error(`${url} rate limited`);
}

function inRange(ts, from, to) {
  if (ts == null) return false;
  if (ts < START || ts >= END) return false;
  if (from && ts < Date.parse(from) / 1000) return false;
  if (to && ts >= Date.parse(to) / 1000) return false;
  return true;
}

function iso(ts) {
  return ts ? new Date(ts * 1000).toISOString() : null;
}

async function main() {
  fs.mkdirSync(MATCH_DIR, { recursive: true });
  const leagueCache = {};
  const index = [];
  const tournamentRows = [];

  for (const tournament of TOURNAMENTS) {
    const rows = [];
    for (const leagueId of tournament.leagueIds) {
      if (!leagueCache[leagueId]) {
        leagueCache[leagueId] = await getJson(`https://api.opendota.com/api/leagues/${leagueId}/matches`);
        await sleep(1100);
      }
      for (const match of leagueCache[leagueId]) {
        if (!inRange(match.start_time, tournament.from, tournament.to)) continue;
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
      liquipedia: tournament.liquipedia,
      leagueIds: tournament.leagueIds,
      matchesInWindow: unique.length,
      firstMatch: unique[0] ? iso(unique[0].start_time) : null,
      lastMatch: unique.length ? iso(unique[unique.length - 1].start_time) : null,
    });
    console.log(`${tournament.name}: ${unique.length} matches`);
  }

  index.sort((a, b) => a.start_time - b.start_time || a.match_id - b.match_id);
  fs.writeFileSync(
    path.join(DATA, "tournaments.json"),
    JSON.stringify(
      {
        source: "opendota",
        start: "2026-01-01T00:00:00Z",
        endInclusive: "2026-04-01T23:59:59Z",
        tournaments: tournamentRows,
      },
      null,
      2
    )
  );
  fs.writeFileSync(
    path.join(DATA, "matches-index.json"),
    JSON.stringify(
      {
        source: "opendota",
        start: "2026-01-01T00:00:00Z",
        endInclusive: "2026-04-01T23:59:59Z",
        matchCount: index.length,
        matches: index,
      },
      null,
      2
    )
  );

  let saved = 0;
  let fetched = 0;
  let failed = 0;
  const failures = [];
  for (const row of index) {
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
    try {
      const detail = await getJson(`https://api.opendota.com/api/matches/${row.match_id}`);
      fs.writeFileSync(out, JSON.stringify(detail));
      fetched += 1;
      saved += 1;
    } catch (err) {
      failed += 1;
      failures.push({ match_id: row.match_id, error: String(err.message || err) });
    }
    if ((saved + failed) % 25 === 0 || saved + failed === index.length) {
      const progress = {
        total: index.length,
        saved,
        fetchedThisRun: fetched,
        failedThisRun: failed,
        lastMatchId: row.match_id,
        failures,
        updatedAt: new Date().toISOString(),
      };
      fs.writeFileSync(path.join(DATA, "fetch-progress.json"), JSON.stringify(progress, null, 2));
      console.log(`saved ${saved}/${index.length} fetched=${fetched} failed=${failed}`);
    }
    await sleep(1100);
  }

  const progress = {
    total: index.length,
    saved,
    fetchedThisRun: fetched,
    failedThisRun: failed,
    lastMatchId: index.length ? index[index.length - 1].match_id : null,
    failures,
    updatedAt: new Date().toISOString(),
    done: failed === 0 && saved === index.length,
  };
  fs.writeFileSync(path.join(DATA, "fetch-progress.json"), JSON.stringify(progress, null, 2));
  console.log(`done saved=${saved}/${index.length} fetched=${fetched} failed=${failed}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
