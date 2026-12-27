const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "data");
const RESULT_PATH = path.join(DATA_DIR, "comeback-favorites50.json");
const CACHE_PATH = path.join(DATA_DIR, "comeback-cache.json");

const ODDSPAPI_BASE = "https://api.oddspapi.io/v4";
const ODDSPAPI_KEY =
  process.env.ODDSPAPI_KEY || "780fe6f7-6591-4bf0-a990-525844200b9e";
const BOOKMAKER = "pinnacle+30";
const SPORT_ID = 16;
const MARKET_ID = "161";
const OUTCOME_P1 = "161";
const OUTCOME_P2 = "162";
const FAVORITE_MAX = 1.35;
const DRIFT_MIN = 2;
const FAVORITE_LIMIT = 50;
const MAX_FIXTURES_SCAN = 2500;
const HIST_GAP_MS = 3100;
const SCORE_GAP_MS = 550;
const FIXTURE_GAP_MS = 400;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, payload) {
  ensureDataDir();
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startOf(fixture) {
  return fixture.trueStartTime || fixture.startTime || null;
}

async function oddspapiGet(pathname, params = {}) {
  const url = new URL(`${ODDSPAPI_BASE}${pathname}`);
  url.searchParams.set("apiKey", ODDSPAPI_KEY);
  for (const [key, value] of Object.entries(params)) {
    if (value != null) url.searchParams.set(key, String(value));
  }

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await fetch(url, { headers: { accept: "application/json" } });
    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (response.status === 429) {
      const wait = Number(body?.error?.retryMs) || 3200;
      await sleep(wait + 250);
      continue;
    }
    if (!response.ok) {
      const err = new Error(body?.error?.message || `OddsPapi ${pathname} failed (${response.status})`);
      err.status = response.status;
      err.body = body;
      throw err;
    }
    return body;
  }
  throw new Error(`OddsPapi ${pathname} rate limited`);
}

function seriesFromHistory(hist, outcomeId) {
  const market =
    hist?.bookmakers?.[BOOKMAKER]?.markets?.[MARKET_ID] ||
    hist?.bookmakers?.[BOOKMAKER]?.markets?.[Number(MARKET_ID)];
  const players = market?.outcomes?.[outcomeId]?.players || market?.outcomes?.[Number(outcomeId)]?.players;
  const series = players?.["0"] || players?.[0] || [];
  return Array.isArray(series)
    ? series
        .map((point) => ({
          at: point.createdAt,
          ts: Date.parse(point.createdAt),
          price: Number(point.price),
          active: point.active !== false,
        }))
        .filter((point) => Number.isFinite(point.ts) && point.price > 1)
        .sort((a, b) => a.ts - b.ts)
    : [];
}

function lastBefore(series, startTs) {
  let chosen = null;
  for (const point of series) {
    if (point.ts < startTs) chosen = point;
    else break;
  }
  return chosen;
}

function livePoints(series, startTs) {
  return series.filter((point) => point.ts >= startTs);
}

function winnerFromScores(scores) {
  const result = scores?.scores?.periods?.result || scores?.scores?.result || null;
  if (!result) return null;
  const p1 = Number(result.participant1Score);
  const p2 = Number(result.participant2Score);
  if (!Number.isFinite(p1) || !Number.isFinite(p2) || p1 === p2) return null;
  return p1 > p2 ? "p1" : "p2";
}

async function loadLastFinishedFixtures(limit, onProgress) {
  const fixtures = [];
  const seen = new Set();
  const now = Date.now();
  for (let window = 0; window < 42 && fixtures.length < limit; window += 1) {
    const to = new Date(now - window * 9 * 24 * 3600 * 1000);
    const from = new Date(to.getTime() - 9 * 24 * 3600 * 1000);
    onProgress?.({
      phase: "fixtures",
      message: `Loading fixtures ${from.toISOString().slice(0, 10)} → ${to.toISOString().slice(0, 10)}`,
    });
    let batch = [];
    try {
      batch = await oddspapiGet("/fixtures", {
        sportId: SPORT_ID,
        from: from.toISOString(),
        to: to.toISOString(),
      });
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    if (Array.isArray(batch)) {
      for (const fixture of batch) {
        const id = fixture.fixtureId;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        if (fixture.statusId === 2 || fixture.statusName === "Finished") {
          fixtures.push(fixture);
        }
      }
    }
    await sleep(FIXTURE_GAP_MS);
  }

  fixtures.sort((a, b) => Date.parse(startOf(b) || 0) - Date.parse(startOf(a) || 0));
  return fixtures.slice(0, limit);
}

function analyzeMatch(fixture, hist, scores) {
  const startIso = startOf(fixture);
  const startTs = Date.parse(startIso || 0);
  const p1 = seriesFromHistory(hist, OUTCOME_P1);
  const p2 = seriesFromHistory(hist, OUTCOME_P2);
  const close1 = lastBefore(p1, startTs) || p1[0] || null;
  const close2 = lastBefore(p2, startTs) || p2[0] || null;
  const winner = winnerFromScores(scores);
  const live1 = livePoints(p1, startTs);
  const live2 = livePoints(p2, startTs);

  const row = {
    fixtureId: fixture.fixtureId,
    start: startIso,
    team1: fixture.participant1Name,
    team2: fixture.participant2Name,
    tournament: fixture.tournamentName || "",
    close1: close1?.price ?? null,
    close2: close2?.price ?? null,
    liveMax1: live1.length ? Math.max(...live1.map((point) => point.price)) : null,
    liveMax2: live2.length ? Math.max(...live2.map((point) => point.price)) : null,
    livePoints: Math.max(live1.length, live2.length),
    winner,
    winnerName:
      winner === "p1" ? fixture.participant1Name : winner === "p2" ? fixture.participant2Name : null,
    favorite: null,
    favoriteName: null,
    favoriteClose: null,
    favoriteLiveMax: null,
    favoriteWon: null,
    drifted: false,
    hasHistory: Boolean(p1.length && p2.length),
    hasLive: live1.length > 0 || live2.length > 0,
  };

  if (row.close1 != null && row.close2 != null) {
    if (row.close1 <= FAVORITE_MAX && row.close1 <= row.close2) {
      row.favorite = "p1";
      row.favoriteName = fixture.participant1Name;
      row.favoriteClose = row.close1;
      row.favoriteLiveMax = row.liveMax1;
    } else if (row.close2 <= FAVORITE_MAX && row.close2 < row.close1) {
      row.favorite = "p2";
      row.favoriteName = fixture.participant2Name;
      row.favoriteClose = row.close2;
      row.favoriteLiveMax = row.liveMax2;
    }
  }

  if (row.favorite) {
    row.favoriteWon = winner ? winner === row.favorite : null;
    row.drifted = row.favoriteLiveMax != null && row.favoriteLiveMax >= DRIFT_MIN;
  }

  return row;
}

function summarize(rows, scanned) {
  const withHistory = rows.filter((row) => row.hasHistory);
  const favorites = rows.filter((row) => row.favorite);
  const favoritesWithLive = favorites.filter((row) => row.hasLive);
  const drifted = favorites.filter((row) => row.drifted);
  const favoriteWins = favorites.filter((row) => row.favoriteWon === true);
  const favoriteLosses = favorites.filter((row) => row.favoriteWon === false);
  const driftWins = drifted.filter((row) => row.favoriteWon === true);
  const driftLosses = drifted.filter((row) => row.favoriteWon === false);

  const pct = (num, den) => (den ? num / den : null);

  return {
    bookmaker: BOOKMAKER,
    favoriteMax: FAVORITE_MAX,
    driftMin: DRIFT_MIN,
    scanned,
    analyzed: rows.length,
    withHistory: withHistory.length,
    withLive: rows.filter((row) => row.hasLive).length,
    favorites135: favorites.length,
    favoritesWithLive: favoritesWithLive.length,
    favoriteWins: favoriteWins.length,
    favoriteLosses: favoriteLosses.length,
    favoriteWinRate: pct(favoriteWins.length, favoriteWins.length + favoriteLosses.length),
    driftedTo2: drifted.length,
    earlyTroubleRate: pct(drifted.length, favoritesWithLive.length),
    driftWins: driftWins.length,
    driftLosses: driftLosses.length,
    comebackWinRate: pct(driftWins.length, driftWins.length + driftLosses.length),
  };
}

function isValidFavorite(row) {
  return Boolean(row.favorite && row.hasHistory && row.hasLive);
}

async function runComebackScan(options = {}) {
  const limit = Number(options.limit) || FAVORITE_LIMIT;
  const onProgress = options.onProgress || (() => {});
  const cache = readJson(CACHE_PATH, { hist: {}, scores: {} });

  const fixtures = await loadLastFinishedFixtures(MAX_FIXTURES_SCAN, onProgress);
  const rows = [];
  let scanned = 0;

  for (let i = 0; i < fixtures.length && rows.length < limit; i += 1) {
    const fixture = fixtures[i];
    scanned += 1;
    onProgress({
      phase: "odds",
      current: rows.length,
      total: limit,
      message: `favorites ${rows.length}/${limit} · checked ${scanned} · ${fixture.participant1Name} vs ${fixture.participant2Name}`,
    });

    let hist = cache.hist[fixture.fixtureId];
    const histCached = Boolean(hist);
    if (!hist) {
      try {
        hist = await oddspapiGet("/historical-odds", {
          fixtureId: fixture.fixtureId,
          bookmakers: BOOKMAKER,
        });
        cache.hist[fixture.fixtureId] = hist;
      } catch (error) {
        hist = { error: error.message, status: error.status };
        if (error.status === 404) cache.hist[fixture.fixtureId] = hist;
      }
      await sleep(HIST_GAP_MS);
    }

    if (hist?.error) {
      if (scanned % 25 === 0) writeJson(CACHE_PATH, cache);
      continue;
    }

    const preview = analyzeMatch(fixture, hist, null);
    if (!isValidFavorite(preview)) {
      if (!histCached) writeJson(CACHE_PATH, cache);
      continue;
    }

    let scores = cache.scores[fixture.fixtureId];
    if (!scores || scores.error) {
      try {
        scores = await oddspapiGet("/scores", { fixtureId: fixture.fixtureId });
        cache.scores[fixture.fixtureId] = scores;
      } catch (error) {
        scores = { error: error.message };
      }
      await sleep(SCORE_GAP_MS);
    }

    const row = analyzeMatch(fixture, hist, scores?.error ? null : scores);
    if (!isValidFavorite(row) || row.favoriteWon == null) continue;
    rows.push(row);
    writeJson(CACHE_PATH, cache);
  }

  writeJson(CACHE_PATH, cache);
  const result = {
    generatedAt: new Date().toISOString(),
    summary: summarize(rows, scanned),
    rows,
  };
  writeJson(RESULT_PATH, result);
  onProgress({
    phase: "done",
    message: `Scan complete: ${rows.length}/${limit} favorites`,
    current: rows.length,
    total: limit,
  });
  return result;
}

function loadLastResult() {
  return readJson(RESULT_PATH, null);
}

module.exports = {
  RESULT_PATH,
  runComebackScan,
  loadLastResult,
  FAVORITE_MAX,
  DRIFT_MIN,
};
