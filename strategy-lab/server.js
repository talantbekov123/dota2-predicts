const fs = require("fs");
const http = require("http");
const path = require("path");
const { URL } = require("url");
const { runComebackScan, loadLastResult } = require("./comeback");

const ROOT = path.join(__dirname, "..");
const PUBLIC_DIR = path.join(__dirname, "public");
const ALGORITHMS_DIR = path.join(ROOT, "algorithms");
const SHORT_PATH = path.join(ROOT, "matches-short.json");
const ODDS_PATH = path.join(ROOT, "odds-cache.json");
const PORT = Number(process.env.PORT || 3010);

let comebackJob = {
  running: false,
  progress: null,
  error: null,
};

function readJson(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath);
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
  };
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  res.writeHead(200, { "content-type": types[ext] || "application/octet-stream" });
  fs.createReadStream(filePath).pipe(res);
}

function listMatchFiles() {
  return fs
    .readdirSync(ROOT)
    .filter((name) => name.endsWith("-matches.txt") || name === "backtest-matches.txt")
    .sort();
}

function loadMatchIds(fileName) {
  const filePath = path.join(ROOT, fileName);
  if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath)) {
    throw new Error(`Match list not found: ${fileName}`);
  }
  return fs
    .readFileSync(filePath, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

function loadAlgorithms() {
  return fs
    .readdirSync(ALGORITHMS_DIR)
    .filter((file) => file.endsWith(".js") && file !== "run.js" && !file.startsWith("_"))
    .sort()
    .map((file) => {
      const mod = require(path.join(ALGORITHMS_DIR, file));
      if (typeof mod.predict !== "function") return null;
      return {
        name: mod.name || path.basename(file, ".js"),
        file,
        predict: mod.predict,
      };
    })
    .filter(Boolean);
}

function historyBefore(sorted, match) {
  const cutoff = match.start_time;
  if (cutoff == null) return [];
  let end = 0;
  while (end < sorted.length && sorted[end].start_time < cutoff) end += 1;
  return sorted.slice(0, end);
}

function matchOdds(oddsCache, matchId) {
  const entry = oddsCache[String(matchId)];
  if (!entry?.odds) return null;
  const radiant = Number(entry.odds.radiant);
  const dire = Number(entry.odds.dire);
  if (!radiant || !dire) return null;
  return {
    radiant,
    dire,
    bookmaker: entry.odds.bookmaker || "book",
  };
}

function teamName(match, side) {
  if (side === "radiant") return match.radiant_name || `team ${match.radiant_team_id}`;
  if (side === "dire") return match.dire_name || `team ${match.dire_team_id}`;
  return "abstain";
}

function runStrategy({ algorithmName, matchFile, bank, stakePct }) {
  const short = readJson(SHORT_PATH, null);
  if (!short) {
    throw new Error("Missing matches-short.json. Run: node build_matches_short.js");
  }
  const oddsCache = readJson(ODDS_PATH, {});
  const algorithms = loadAlgorithms();
  const algorithm = algorithms.find((item) => item.name === algorithmName);
  if (!algorithm) {
    throw new Error(`Unknown algorithm: ${algorithmName}`);
  }

  const sorted = Object.values(short)
    .filter((match) => match.start_time != null)
    .sort((a, b) => a.start_time - b.start_time);
  const ids = loadMatchIds(matchFile);

  let hits = 0;
  let decided = 0;
  let abstain = 0;
  let missing = 0;
  let errors = 0;
  let cash = bank;
  const rows = [];

  for (const id of ids) {
    const match = short[id] || null;
    if (!match) {
      missing += 1;
      rows.push({ id, status: "missing" });
      continue;
    }

    const odds = matchOdds(oddsCache, id);
    let result;
    try {
      result = algorithm.predict({ match, history: historyBefore(sorted, match) }) || {};
    } catch (error) {
      errors += 1;
      rows.push({
        id,
        status: "error",
        radiant: teamName(match, "radiant"),
        dire: teamName(match, "dire"),
        error: error.message,
      });
      continue;
    }

    const pick = result.pick === "radiant" || result.pick === "dire" ? result.pick : null;
    if (!pick) {
      abstain += 1;
      rows.push({
        id,
        status: "abstain",
        radiant: teamName(match, "radiant"),
        dire: teamName(match, "dire"),
        edge: result.edge ?? null,
        odds,
      });
      continue;
    }

    decided += 1;
    const actual = match.radiant_win ? "radiant" : "dire";
    const correct = pick === actual;
    if (correct) hits += 1;

    const price = odds ? Number(odds[pick]) : null;
    const stake = price ? cash * stakePct : 0;
    const profit = price ? (correct ? stake * (price - 1) : -stake) : 0;
    cash += profit;

    rows.push({
      id,
      status: correct ? "win" : "loss",
      radiant: teamName(match, "radiant"),
      dire: teamName(match, "dire"),
      pick,
      pickName: teamName(match, pick),
      actual,
      edge: result.edge ?? null,
      odds,
      price,
      stake: Number(stake.toFixed(2)),
      profit: Number(profit.toFixed(2)),
      bank: Number(cash.toFixed(2)),
    });
  }

  const winRate = decided ? hits / decided : 0;
  return {
    algorithm: algorithm.name,
    matchFile,
    matches: ids.length,
    hits,
    decided,
    abstain,
    missing,
    errors,
    winRate,
    startBank: bank,
    endBank: Number(cash.toFixed(2)),
    profit: Number((cash - bank).toFixed(2)),
    stakePct,
    rows,
  };
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (req.method === "GET" && url.pathname === "/api/meta") {
      const algorithms = loadAlgorithms().map((item) => item.name);
      sendJson(res, 200, {
        algorithms,
        matchFiles: listMatchFiles(),
        defaultAlgorithm: algorithms.includes("draft-signals-third")
          ? "draft-signals-third"
          : algorithms[0],
        defaultMatchFile: listMatchFiles().includes("wallachia-matches.txt")
          ? "wallachia-matches.txt"
          : listMatchFiles()[0],
      });
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/comeback") {
      sendJson(res, 200, {
        job: comebackJob,
        result: loadLastResult(),
      });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/comeback/run") {
      if (comebackJob.running) {
        sendJson(res, 200, { job: comebackJob, result: loadLastResult() });
        return;
      }
      comebackJob = { running: true, progress: { phase: "start", message: "Starting scan" }, error: null };
      runComebackScan({
        limit: 50,
        onProgress(progress) {
          comebackJob.progress = progress;
        },
      })
        .then(() => {
          comebackJob.running = false;
        })
        .catch((error) => {
          comebackJob.running = false;
          comebackJob.error = error.message;
        });
      sendJson(res, 202, { job: comebackJob });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/run") {
      const body = await parseBody(req);
      const algorithmName = String(body.algorithm || "draft-signals-third");
      const matchFile = String(body.matchFile || "wallachia-matches.txt");
      const bank = Number(body.bank) > 0 ? Number(body.bank) : 1000;
      const stakePctRaw = Number(body.stakePct);
      const stakePct =
        Number.isFinite(stakePctRaw) && stakePctRaw > 0 ? Math.min(stakePctRaw, 1) : 0.05;
      const result = runStrategy({ algorithmName, matchFile, bank, stakePct });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      sendFile(res, path.join(PUBLIC_DIR, "index.html"));
      return;
    }

    if (req.method === "GET") {
      sendFile(res, path.join(PUBLIC_DIR, url.pathname.replace(/^\/+/, "")));
      return;
    }

    sendJson(res, 405, { error: "Method not allowed" });
  } catch (error) {
    sendJson(res, 500, { error: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`Strategy lab running at http://localhost:${PORT}`);
});
