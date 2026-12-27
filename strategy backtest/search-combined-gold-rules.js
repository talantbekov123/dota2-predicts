const fs = require("fs");
const path = require("path");

const ROOT = "/Users/kairattalantbekov/Desktop/dota2-prediction";
const BOOKMAKER = "pinnacle+30";
const MAP_MARKETS = { 1: "1647", 2: "1649", 3: "1651" };
const MAX_PRICE_AGE_SEC = 90;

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

const aliases = {
  ...JSON.parse(fs.readFileSync(path.join(ROOT, "team-aliases.json"), "utf8")),
  ...EXTRA_ALIASES,
};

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

function historyPoints(hist, marketId, outcomeId) {
  const market =
    hist?.bookmakers?.[BOOKMAKER]?.markets?.[marketId] ||
    hist?.bookmakers?.[BOOKMAKER]?.markets?.[Number(marketId)];
  const players =
    market?.outcomes?.[outcomeId]?.players ||
    market?.outcomes?.[Number(outcomeId)]?.players;
  const points = players?.["0"] || players?.[0] || [];
  return Array.isArray(points)
    ? points
        .filter((p) => Number(p.price) > 1)
        .map((p) => ({ t: Date.parse(p.createdAt), price: Number(p.price), active: p.active !== false }))
        .filter((p) => Number.isFinite(p.t))
        .sort((a, b) => a.t - b.t)
    : [];
}

function lastQuote(points, ts) {
  let last = null;
  for (const p of points) {
    if (p.t <= ts) last = p;
    else break;
  }
  return last;
}

function goldAt(arr, minute) {
  if (!Array.isArray(arr) || arr[minute] == null || !Number.isFinite(Number(arr[minute]))) return null;
  return Number(arr[minute]);
}

function loadLabMaps() {
  const data = path.join(ROOT, "strategy-lab/data");
  const mapsCache = JSON.parse(fs.readFileSync(path.join(data, "odds-maps-cache.json"), "utf8"));
  const hist = JSON.parse(fs.readFileSync(path.join(data, "odds-history-cache.json"), "utf8"));
  const odota = JSON.parse(fs.readFileSync(path.join(data, "opendota-maps-cache.json"), "utf8"));
  const byFix = {};
  for (const raw of Object.values(mapsCache.maps)) {
    byFix[raw.fixtureId] ||= [];
    byFix[raw.fixtureId].push(raw);
  }
  const maps = [];
  for (const [fixtureId, arr] of Object.entries(byFix)) {
    arr.sort((a, b) => a.startTime - b.startTime);
    arr.forEach((raw, idx) => {
      const detail = odota[String(raw.matchId)];
      maps.push(
        makeMap({
          source: "lab",
          matchId: raw.matchId,
          mapNo: idx + 1,
          tournament: raw.tournament,
          startTime: raw.startTime,
          duration: raw.duration,
          radiant: raw.radiant,
          dire: raw.dire,
          radiantWin: Boolean(raw.radiantWin),
          p1Name: raw.participant1Name,
          p2Name: raw.participant2Name,
          hist: hist.fixtures[fixtureId] || null,
          gold: detail?.radiant_gold_adv || [],
          xp: detail?.radiant_xp_adv || [],
        })
      );
    });
  }
  return maps;
}

function loadFolderMaps() {
  const data = path.join(ROOT, "strategy backtest/data");
  const coverage = JSON.parse(fs.readFileSync(path.join(data, "oddspapi/coverage.json"), "utf8"));
  const histCache = JSON.parse(fs.readFileSync(path.join(data, "oddspapi/historical-odds-cache.json"), "utf8"));
  const fixtures = Object.fromEntries(
    JSON.parse(fs.readFileSync(path.join(data, "oddspapi/fixtures.json"), "utf8")).fixtures.map((f) => [f.fixtureId, f])
  );
  const maps = [];
  for (const series of coverage.series) {
    const fixture = series.fixtureId ? fixtures[series.fixtureId] : null;
    const hist = series.fixtureId ? histCache[series.fixtureId] : null;
    series.matchIds.forEach((matchId, idx) => {
      const detail = JSON.parse(fs.readFileSync(path.join(data, "matches", `${matchId}.json`), "utf8"));
      maps.push(
        makeMap({
          source: "folder",
          matchId,
          mapNo: idx + 1,
          tournament: series.tournament,
          startTime: detail.start_time,
          duration: detail.duration,
          radiant: detail.radiant_name,
          dire: detail.dire_name,
          radiantWin: Boolean(detail.radiant_win),
          p1Name: fixture?.participant1Name || null,
          p2Name: fixture?.participant2Name || null,
          hist,
          gold: detail.radiant_gold_adv || [],
          xp: detail.radiant_xp_adv || [],
        })
      );
    });
  }
  return maps;
}

function makeMap(raw) {
  const marketId = MAP_MARKETS[raw.mapNo];
  let p1 = [];
  let p2 = [];
  if (marketId && raw.hist && !raw.hist.__notFound) {
    p1 = historyPoints(raw.hist, marketId, marketId);
    p2 = historyPoints(raw.hist, marketId, String(Number(marketId) + 1));
  }
  const radiantIsP1 = namesMatch(raw.radiant, raw.p1Name);
  const radiantIsP2 = namesMatch(raw.radiant, raw.p2Name);
  return {
    ...raw,
    hasMapOdds: p1.length > 0 || p2.length > 0,
    radiantPts: radiantIsP1 ? p1 : radiantIsP2 ? p2 : [],
    direPts: radiantIsP1 ? p2 : radiantIsP2 ? p1 : [],
  };
}

function firstLead(gold, minMinute, maxMinute, leadNeed) {
  for (let minute = minMinute; minute <= maxMinute; minute += 1) {
    const value = goldAt(gold, minute);
    if (value == null) continue;
    if (Math.abs(value) >= leadNeed) return { minute, leadRadiant: value > 0, gold: value };
  }
  return null;
}

function evaluate(map, rule) {
  if (!map.hasMapOdds || map.mapNo > 3) return null;
  if (rule.mapNo && map.mapNo !== rule.mapNo) return null;
  if (rule.skipMap1 && map.mapNo === 1) return null;
  const lead = firstLead(map.gold, rule.minMinute, rule.maxMinute, rule.leadNeed);
  if (!lead) return null;
  const betMinute = lead.minute + rule.waitAhead + rule.waitBet;
  if ((map.duration || 0) <= betMinute * 60) return null;
  const later = goldAt(map.gold, lead.minute + rule.waitAhead);
  if (later == null) return null;
  const signedLater = lead.leadRadiant ? later : -later;
  if (signedLater < rule.stillAheadGold) return null;
  if (rule.leadGrew && signedLater < Math.abs(lead.gold)) return null;
  if (rule.xpAgree) {
    const xp = goldAt(map.xp, lead.minute + rule.waitAhead);
    if (xp == null) return null;
    if (lead.leadRadiant ? xp <= 0 : xp >= 0) return null;
  }

  const startMs = map.startTime * 1000;
  const checkMs = startMs + (lead.minute + rule.waitAhead) * 60 * 1000;
  const betMs = startMs + betMinute * 60 * 1000;
  const pts = lead.leadRadiant ? map.radiantPts : map.direPts;
  const quote = lastQuote(pts, betMs);
  if (!quote || !quote.active) return null;
  if (quote.t < checkMs) return null;
  if ((betMs - quote.t) / 1000 > MAX_PRICE_AGE_SEC) return null;
  if (quote.price < rule.minOdds) return null;
  if (rule.maxOdds && quote.price > rule.maxOdds) return null;

  if (rule.notShortened) {
    const startQuote = lastQuote(pts, startMs + 60 * 1000);
    if (!startQuote || quote.price + 1e-9 < startQuote.price) return null;
  }

  return {
    source: map.source,
    matchId: map.matchId,
    tournament: map.tournament,
    mapNo: map.mapNo,
    startTime: map.startTime,
    betMs,
    odds: quote.price,
    won: lead.leadRadiant ? map.radiantWin : !map.radiantWin,
    signalMinute: lead.minute,
  };
}

function summarize(bets) {
  let profit = 0;
  let wins = 0;
  for (const bet of bets) {
    if (bet.won) {
      wins += 1;
      profit += bet.odds - 1;
    } else profit -= 1;
  }
  const n = bets.length;
  return {
    bets: n,
    wins,
    losses: n - wins,
    hitRate: n ? Number(((wins / n) * 100).toFixed(1)) : 0,
    avgOdds: n ? Number((bets.reduce((s, b) => s + b.odds, 0) / n).toFixed(2)) : 0,
    profit: Number(profit.toFixed(2)),
    roi: n ? Number(((profit / n) * 100).toFixed(1)) : 0,
  };
}

function split(bets) {
  return {
    all: summarize(bets),
    folder: summarize(bets.filter((b) => b.source === "folder")),
    lab: summarize(bets.filter((b) => b.source === "lab")),
  };
}

function bankroll(bets) {
  let bank = 100;
  for (const bet of bets.slice().sort((a, b) => a.betMs - b.betMs || a.matchId - b.matchId)) {
    const stake = bank * 0.1;
    if (stake + 0.5 > bank) break;
    bank -= 0.5;
    if (bet.won) bank += stake * (bet.odds - 1);
    else bank -= stake;
  }
  return Number(bank.toFixed(2));
}

function ruleKey(rule) {
  return JSON.stringify(rule);
}

function main() {
  console.log("loading maps...");
  const maps = [...loadFolderMaps(), ...loadLabMaps()];
  console.log(
    "maps",
    maps.length,
    "folder",
    maps.filter((m) => m.source === "folder").length,
    "lab",
    maps.filter((m) => m.source === "lab").length,
    "with map odds",
    maps.filter((m) => m.hasMapOdds).length
  );

  const baseline = {
    leadNeed: 2500,
    minMinute: 10,
    maxMinute: 32,
    waitAhead: 8,
    waitBet: 2,
    stillAheadGold: 1,
    minOdds: 2.0,
    maxOdds: null,
    mapNo: null,
    skipMap1: false,
    leadGrew: false,
    xpAgree: false,
    notShortened: false,
  };

  const rules = [baseline];
  for (const leadNeed of [2000, 2500, 3000, 3500, 4000, 5000]) {
    for (const minMinute of [10, 12]) {
      for (const maxMinute of [28, 32]) {
        for (const waitAhead of [6, 8, 10]) {
          for (const stillAheadGold of [1, 1000, 2000, 2500]) {
            for (const minOdds of [1.8, 2.0, 2.2, 2.4, 2.6]) {
              for (const maxOdds of [null, 3.5, 4.5]) {
                for (const mapFilter of ["all", "map1", "map2", "map3", "skipMap1"]) {
                  for (const leadGrew of [false, true]) {
                    for (const xpAgree of [false, true]) {
                      for (const notShortened of [false, true]) {
                        rules.push({
                          leadNeed,
                          minMinute,
                          maxMinute,
                          waitAhead,
                          waitBet: 2,
                          stillAheadGold,
                          minOdds,
                          maxOdds,
                          mapNo: mapFilter === "map1" ? 1 : mapFilter === "map2" ? 2 : mapFilter === "map3" ? 3 : null,
                          skipMap1: mapFilter === "skipMap1",
                          leadGrew,
                          xpAgree,
                          notShortened,
                        });
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  const seen = new Set();
  const results = [];
  let i = 0;
  for (const rule of rules) {
    const key = ruleKey(rule);
    if (seen.has(key)) continue;
    seen.add(key);
    i += 1;
    const bets = [];
    for (const map of maps) {
      const bet = evaluate(map, rule);
      if (bet) bets.push(bet);
    }
    const stats = split(bets);
    results.push({ rule, ...stats, bank: bankroll(bets) });
    if (i % 2000 === 0) console.log("evaluated", i);
  }

  const base = results[0];
  const honest = results.filter(
    (r) =>
      r.all.bets >= 40 &&
      r.folder.bets >= 8 &&
      r.lab.bets >= 20 &&
      r.folder.roi > 0 &&
      r.lab.roi > 0 &&
      r.all.roi > base.all.roi
  );
  honest.sort((a, b) => b.all.roi - a.all.roi || b.all.bets - a.all.bets);

  const highVolume = results
    .filter(
      (r) =>
        r.all.bets >= 80 &&
        r.folder.bets >= 10 &&
        r.lab.bets >= 40 &&
        r.folder.roi > 0 &&
        r.lab.roi > 0
    )
    .sort((a, b) => b.all.roi - a.all.roi || b.all.bets - a.all.bets);

  const out = {
    generatedAt: new Date().toISOString(),
    maps: maps.length,
    mapsWithOdds: maps.filter((m) => m.hasMapOdds).length,
    evaluated: results.length,
    baseline: base,
    bestHonest: honest.slice(0, 15),
    bestHighVolume: highVolume.slice(0, 10),
  };
  fs.writeFileSync(path.join(ROOT, "strategy backtest/data/combined-gold-search.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify({ baseline: base, bestHonest: honest.slice(0, 8), bestHighVolume: highVolume.slice(0, 5) }, null, 2));
}

main();
