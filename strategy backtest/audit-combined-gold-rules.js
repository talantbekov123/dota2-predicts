const fs = require("fs");
const path = require("path");

// Reuse the search helpers by requiring the search file would run main.
// Duplicate the needed evaluation by spawning the same functions inline via eval of exported logic.
// Simpler: load maps by re-running the search module pieces.

const ROOT = "/Users/kairattalantbekov/Desktop/dota2-prediction";
const BOOKMAKER = "pinnacle+30";
const MAP_MARKETS = { 1: "1647", 2: "1649", 3: "1651" };
const MAX_PRICE_AGE_SEC = 90;
const EXTRA_ALIASES = {
  "L1GA TEAM": "Huligani", L1GA: "Huligani", "LIGA TEAM": "Huligani", HULIGANI: "Huligani",
  "Team Silk": "Silk", "1w Team": "1WIN TEAM", "1W Team": "1WIN TEAM", "1w": "1WIN TEAM",
  "NPC's IRL": "Npc S Irl", "NPC IRL": "Npc S Irl", _PowerRangers: "Power Rangers", PowerRangers: "Power Rangers",
  "YB.Tearlaments": "Yakult Brothers.Tearlaments", Roar: "Roar Gaming", "paiN Gaming": "Pain Gaming",
  "NAVI Junior": "Navi Junior", "ILBIRS ESPORTS": "Ilbirs eSports", "Ilbirs Esports": "Ilbirs eSports", "Ilbirs esports": "Ilbirs eSports",
};
const aliases = { ...JSON.parse(fs.readFileSync(path.join(ROOT, "team-aliases.json"), "utf8")), ...EXTRA_ALIASES };
function canonical(name) { const raw = String(name || "").trim(); return aliases[raw] || aliases[raw.replace(/^_+/, "")] || raw; }
function normalize(name) {
  return String(canonical(name) || "").toLowerCase().replace(/[^a-z0-9а-яё]+/gi, " ").replace(/\b(team|esports|e sports|gaming|club|dota|dota2)\b/g, " ").replace(/\s+/g, " ").trim();
}
function namesMatch(a, b) {
  const na = normalize(a), nb = normalize(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ca = na.replace(/ /g, ""), cb = nb.replace(/ /g, "");
  if (ca === cb) return true;
  if (ca.includes(cb) || cb.includes(ca)) return true;
  return na.includes(nb) || nb.includes(na);
}
function historyPoints(hist, marketId, outcomeId) {
  const market = hist?.bookmakers?.[BOOKMAKER]?.markets?.[marketId] || hist?.bookmakers?.[BOOKMAKER]?.markets?.[Number(marketId)];
  const players = market?.outcomes?.[outcomeId]?.players || market?.outcomes?.[Number(outcomeId)]?.players;
  const points = players?.["0"] || players?.[0] || [];
  return Array.isArray(points)
    ? points.filter((p) => Number(p.price) > 1).map((p) => ({ t: Date.parse(p.createdAt), price: Number(p.price), active: p.active !== false })).filter((p) => Number.isFinite(p.t)).sort((a, b) => a.t - b.t)
    : [];
}
function lastQuote(points, ts) {
  let last = null;
  for (const p of points) { if (p.t <= ts) last = p; else break; }
  return last;
}
function goldAt(arr, minute) {
  if (!Array.isArray(arr) || arr[minute] == null || !Number.isFinite(Number(arr[minute]))) return null;
  return Number(arr[minute]);
}
function makeMap(raw) {
  const marketId = MAP_MARKETS[raw.mapNo];
  let p1 = [], p2 = [];
  if (marketId && raw.hist && !raw.hist.__notFound) {
    p1 = historyPoints(raw.hist, marketId, marketId);
    p2 = historyPoints(raw.hist, marketId, String(Number(marketId) + 1));
  }
  const radiantIsP1 = namesMatch(raw.radiant, raw.p1Name);
  const radiantIsP2 = namesMatch(raw.radiant, raw.p2Name);
  return { ...raw, hasMapOdds: p1.length > 0 || p2.length > 0, radiantPts: radiantIsP1 ? p1 : radiantIsP2 ? p2 : [], direPts: radiantIsP1 ? p2 : radiantIsP2 ? p1 : [] };
}
function loadMaps() {
  const maps = [];
  const lab = path.join(ROOT, "strategy-lab/data");
  const mapsCache = JSON.parse(fs.readFileSync(path.join(lab, "odds-maps-cache.json"), "utf8"));
  const hist = JSON.parse(fs.readFileSync(path.join(lab, "odds-history-cache.json"), "utf8"));
  const odota = JSON.parse(fs.readFileSync(path.join(lab, "opendota-maps-cache.json"), "utf8"));
  const byFix = {};
  for (const raw of Object.values(mapsCache.maps)) { byFix[raw.fixtureId] ||= []; byFix[raw.fixtureId].push(raw); }
  for (const [fixtureId, arr] of Object.entries(byFix)) {
    arr.sort((a, b) => a.startTime - b.startTime);
    arr.forEach((raw, idx) => {
      const detail = odota[String(raw.matchId)];
      maps.push(makeMap({
        source: "lab", matchId: raw.matchId, mapNo: idx + 1, tournament: raw.tournament, startTime: raw.startTime,
        duration: raw.duration, radiant: raw.radiant, dire: raw.dire, radiantWin: Boolean(raw.radiantWin),
        p1Name: raw.participant1Name, p2Name: raw.participant2Name, hist: hist.fixtures[fixtureId] || null,
        gold: detail?.radiant_gold_adv || [], xp: detail?.radiant_xp_adv || [],
      }));
    });
  }
  const folder = path.join(ROOT, "strategy backtest/data");
  const coverage = JSON.parse(fs.readFileSync(path.join(folder, "oddspapi/coverage.json"), "utf8"));
  const histCache = JSON.parse(fs.readFileSync(path.join(folder, "oddspapi/historical-odds-cache.json"), "utf8"));
  const fixtures = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(folder, "oddspapi/fixtures.json"), "utf8")).fixtures.map((f) => [f.fixtureId, f]));
  for (const series of coverage.series) {
    const fixture = series.fixtureId ? fixtures[series.fixtureId] : null;
    const histF = series.fixtureId ? histCache[series.fixtureId] : null;
    series.matchIds.forEach((matchId, idx) => {
      const detail = JSON.parse(fs.readFileSync(path.join(folder, "matches", `${matchId}.json`), "utf8"));
      maps.push(makeMap({
        source: "folder", matchId, mapNo: idx + 1, tournament: series.tournament, startTime: detail.start_time,
        duration: detail.duration, radiant: detail.radiant_name, dire: detail.dire_name, radiantWin: Boolean(detail.radiant_win),
        p1Name: fixture?.participant1Name || null, p2Name: fixture?.participant2Name || null, hist: histF,
        gold: detail.radiant_gold_adv || [], xp: detail.radiant_xp_adv || [],
      }));
    });
  }
  return maps;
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
  return {
    source: map.source, matchId: map.matchId, tournament: map.tournament, mapNo: map.mapNo,
    date: new Date(map.startTime * 1000).toISOString().slice(0, 10), betMs, odds: quote.price,
    won: lead.leadRadiant ? map.radiantWin : !map.radiantWin, team: lead.leadRadiant ? map.radiant : map.dire,
    signalMinute: lead.minute, goldAtCheck: signedLater,
  };
}
function summarize(bets) {
  let profit = 0, wins = 0;
  for (const bet of bets) { if (bet.won) { wins += 1; profit += bet.odds - 1; } else profit -= 1; }
  const n = bets.length;
  return { bets: n, wins, losses: n - wins, hitRate: n ? +(100 * wins / n).toFixed(1) : 0, avgOdds: n ? +(bets.reduce((s, b) => s + b.odds, 0) / n).toFixed(2) : 0, profit: +profit.toFixed(2), roi: n ? +(100 * profit / n).toFixed(1) : 0 };
}
function bank(bets, mode) {
  let b = 100, peak = 100, minBank = 100, maxDd = 0;
  const path = [];
  for (const bet of bets.slice().sort((a, c) => a.betMs - c.betMs || a.matchId - c.matchId)) {
    const stake = mode === "flat10" ? 10 : mode === "cap100" ? Math.min(b * 0.1, 100) : b * 0.1;
    if (stake + 0.5 > b) break;
    b -= 0.5;
    if (bet.won) b += stake * (bet.odds - 1); else b -= stake;
    peak = Math.max(peak, b); minBank = Math.min(minBank, b); maxDd = Math.max(maxDd, peak ? (peak - b) / peak : 0);
    path.push(+b.toFixed(2));
  }
  return { end: +b.toFixed(2), minBank: +minBank.toFixed(2), maxDdPct: +(100 * maxDd).toFixed(1), path };
}

const maps = loadMaps();
const rules = {
  baseline: { leadNeed: 2500, minMinute: 10, maxMinute: 32, waitAhead: 8, waitBet: 2, stillAheadGold: 1, minOdds: 2.0, leadGrew: false, xpAgree: false },
  tight220: { leadNeed: 2500, minMinute: 10, maxMinute: 32, waitAhead: 8, waitBet: 2, stillAheadGold: 1, minOdds: 2.2, leadGrew: false, xpAgree: false },
  gold4000_220_grew_wait8: { leadNeed: 4000, minMinute: 12, maxMinute: 32, waitAhead: 8, waitBet: 2, stillAheadGold: 1, minOdds: 2.2, leadGrew: true, xpAgree: false },
  gold4000_220_grew_wait8_from10: { leadNeed: 4000, minMinute: 10, maxMinute: 32, waitAhead: 8, waitBet: 2, stillAheadGold: 1, minOdds: 2.2, leadGrew: true, xpAgree: false },
  gold3500_220_xp_wait8: { leadNeed: 3500, minMinute: 10, maxMinute: 32, waitAhead: 8, waitBet: 2, stillAheadGold: 1, minOdds: 2.2, leadGrew: false, xpAgree: true },
  gold3500_220_xp_ahead2000_wait8: { leadNeed: 3500, minMinute: 10, maxMinute: 32, waitAhead: 8, waitBet: 2, stillAheadGold: 2000, minOdds: 2.2, leadGrew: false, xpAgree: true },
  gold3500_220_xp_wait6: { leadNeed: 3500, minMinute: 12, maxMinute: 32, waitAhead: 6, waitBet: 2, stillAheadGold: 2000, minOdds: 2.2, leadGrew: false, xpAgree: true },
  gold3000_220_wait8: { leadNeed: 3000, minMinute: 10, maxMinute: 32, waitAhead: 8, waitBet: 2, stillAheadGold: 1, minOdds: 2.2, leadGrew: false, xpAgree: false },
  gold2500_220_xp_wait8: { leadNeed: 2500, minMinute: 10, maxMinute: 32, waitAhead: 8, waitBet: 2, stillAheadGold: 1, minOdds: 2.2, leadGrew: false, xpAgree: true },
  gold4000_200_wait8: { leadNeed: 4000, minMinute: 10, maxMinute: 32, waitAhead: 8, waitBet: 2, stillAheadGold: 1, minOdds: 2.0, leadGrew: false, xpAgree: false },
};

const out = {};
for (const [name, rule] of Object.entries(rules)) {
  const bets = maps.map((m) => evaluate(m, rule)).filter(Boolean);
  const byT = {};
  for (const bet of bets) {
    byT[bet.tournament] ||= [];
    byT[bet.tournament].push(bet);
  }
  const tournaments = Object.fromEntries(Object.entries(byT).map(([k, v]) => [k, summarize(v)]));
  out[name] = {
    rule,
    all: summarize(bets),
    folder: summarize(bets.filter((b) => b.source === "folder")),
    lab: summarize(bets.filter((b) => b.source === "lab")),
    tournaments,
    profitableTournaments: Object.values(tournaments).filter((t) => t.profit > 0).length + "/" + Object.keys(tournaments).length,
    flat10: bank(bets, "flat10"),
    cap100: bank(bets, "cap100"),
    uncapped: bank(bets, "uncapped"),
    bets: bets.map((b) => ({ source: b.source, date: b.date, tournament: b.tournament, mapNo: b.mapNo, team: b.team, odds: b.odds, won: b.won, T: b.signalMinute })),
  };
}
fs.writeFileSync(path.join(ROOT, "strategy backtest/data/combined-gold-audit.json"), JSON.stringify(out, null, 2));
for (const [name, row] of Object.entries(out)) {
  console.log(name, JSON.stringify({ all: row.all, folder: row.folder, lab: row.lab, profitableTournaments: row.profitableTournaments, flat10: row.flat10.end, cap100: row.cap100.end, uncapped: row.uncapped.end }));
}
