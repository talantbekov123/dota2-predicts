const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "data");
const BOOKMAKER = "pinnacle+30";
const MAP_MARKETS = { 1: "1647", 2: "1649", 3: "1651" };
const GOLD_LEAD = 2500;
const MIN_MINUTE = 10;
const MAX_MINUTE = 32;
const WAIT_AHEAD = 8;
const WAIT_BET = 10;
const MIN_ODDS = 2.0;
const MAX_PRICE_AGE_SEC = 90;
const START_BANK = 100;
const STAKE_FRAC = 0.1;
const FEE = 0.5;

function namesMatch(a, b) {
  const norm = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "");
  const x = norm(a);
  const y = norm(b);
  return Boolean(x && y && (x === y || x.includes(y) || y.includes(x)));
}

function historyPoints(hist, marketId, outcomeId) {
  const points =
    hist?.bookmakers?.[BOOKMAKER]?.markets?.[marketId]?.outcomes?.[outcomeId]?.players?.["0"] || [];
  return Array.isArray(points)
    ? points.slice().sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
    : [];
}

function liveQuote(points, betMs, minUpdateMs) {
  let last = null;
  for (const point of points) {
    const t = Date.parse(point.createdAt);
    if (!Number.isFinite(t) || !(Number(point.price) > 1)) continue;
    if (t <= betMs) last = { t, price: Number(point.price), active: point.active !== false };
    else break;
  }
  if (!last || !last.active) return null;
  if (last.t < minUpdateMs) return null;
  if ((betMs - last.t) / 1000 > MAX_PRICE_AGE_SEC) return null;
  return last;
}

function goldAt(arr, minute) {
  if (!Array.isArray(arr) || arr[minute] == null || !Number.isFinite(Number(arr[minute]))) return null;
  return Number(arr[minute]);
}

function firstLead(arr) {
  for (let minute = MIN_MINUTE; minute <= MAX_MINUTE; minute += 1) {
    const gold = goldAt(arr, minute);
    if (gold == null) continue;
    if (Math.abs(gold) >= GOLD_LEAD) return { minute, leadRadiant: gold > 0, gold };
  }
  return null;
}

function loadMaps() {
  const mapsCache = JSON.parse(fs.readFileSync(path.join(DATA, "odds-maps-cache.json"), "utf8"));
  const hist = JSON.parse(fs.readFileSync(path.join(DATA, "odds-history-cache.json"), "utf8"));
  const odota = JSON.parse(fs.readFileSync(path.join(DATA, "opendota-maps-cache.json"), "utf8"));
  const byFix = {};
  for (const raw of Object.values(mapsCache.maps)) {
    byFix[raw.fixtureId] ||= [];
    byFix[raw.fixtureId].push(raw);
  }
  const maps = [];
  for (const [fixtureId, arr] of Object.entries(byFix)) {
    arr.sort((a, b) => a.startTime - b.startTime);
    arr.forEach((raw, idx) => {
      maps.push({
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
        detail: odota[String(raw.matchId)] || null,
      });
    });
  }
  maps.sort((a, b) => a.startTime - b.startTime || a.matchId - b.matchId);
  return maps;
}

function sidePoints(map, radiant) {
  const marketId = MAP_MARKETS[map.mapNo];
  if (!marketId || !map.hist) return [];
  const teamName = radiant ? map.radiant : map.dire;
  let outcomeId = null;
  if (namesMatch(teamName, map.p1Name)) outcomeId = marketId;
  else if (namesMatch(teamName, map.p2Name)) outcomeId = String(Number(marketId) + 1);
  if (!outcomeId) return [];
  return historyPoints(map.hist, marketId, outcomeId);
}

function evaluateMap(map) {
  const skip = (reason) => ({ bet: null, reason });
  if (!map.detail) return skip("no_opendota");
  if (map.mapNo > 3) return skip("map_after_3");
  const marketId = MAP_MARKETS[map.mapNo];
  const hasMapMarket =
    historyPoints(map.hist, marketId, marketId).length > 0 ||
    historyPoints(map.hist, marketId, String(Number(marketId) + 1)).length > 0;
  if (!hasMapMarket) return skip("no_map_odds");

  const gold = map.detail.radiant_gold_adv || [];
  const lead = firstLead(gold);
  if (!lead) return skip("no_2500_lead");

  const betMinute = lead.minute + WAIT_BET;
  if ((map.duration || 0) <= betMinute * 60) return skip("map_ended_before_bet");

  const later = goldAt(gold, lead.minute + WAIT_AHEAD);
  if (later == null) return skip("no_gold_at_check");
  if (lead.leadRadiant ? later <= 0 : later >= 0) return skip("lead_gone_at_t8");

  const startMs = map.startTime * 1000;
  const checkMs = startMs + (lead.minute + WAIT_AHEAD) * 60 * 1000;
  const betMs = startMs + betMinute * 60 * 1000;
  const quote = liveQuote(sidePoints(map, lead.leadRadiant), betMs, checkMs);
  if (!quote) return skip("no_fresh_price");
  if (quote.price < MIN_ODDS) return skip("odds_below_2");

  return {
    reason: "bet",
    bet: {
      matchId: map.matchId,
      tournament: map.tournament,
      mapNo: map.mapNo,
      startTime: map.startTime,
      date: new Date(map.startTime * 1000).toISOString().slice(0, 10),
      betTime: new Date(betMs).toISOString(),
      signalMinute: lead.minute,
      team: lead.leadRadiant ? map.radiant : map.dire,
      odds: quote.price,
      won: lead.leadRadiant ? map.radiantWin : !map.radiantWin,
    },
  };
}

function unitResult(bets) {
  let profit = 0;
  let wins = 0;
  for (const bet of bets) {
    if (bet.won) {
      wins += 1;
      profit += bet.odds - 1;
    } else profit -= 1;
  }
  return {
    bets: bets.length,
    wins,
    losses: bets.length - wins,
    hitRate: bets.length ? wins / bets.length : 0,
    avgOdds: bets.length ? bets.reduce((s, b) => s + b.odds, 0) / bets.length : 0,
    profit,
    roi: bets.length ? profit / bets.length : 0,
  };
}

function simulateBank(bets) {
  let bank = START_BANK;
  let peak = START_BANK;
  let minBank = START_BANK;
  let maxDdPct = 0;
  let fees = 0;
  let skippedBank = 0;
  let loseStreak = 0;
  let maxLoseStreak = 0;
  const pathRows = [];

  for (const bet of bets) {
    const stake = bank * STAKE_FRAC;
    if (stake <= 0 || stake + FEE > bank) {
      skippedBank += 1;
      continue;
    }
    const before = bank;
    bank -= FEE;
    fees += FEE;
    if (bet.won) {
      bank += stake * (bet.odds - 1);
      loseStreak = 0;
    } else {
      bank -= stake;
      loseStreak += 1;
      maxLoseStreak = Math.max(maxLoseStreak, loseStreak);
    }
    peak = Math.max(peak, bank);
    minBank = Math.min(minBank, bank);
    maxDdPct = Math.max(maxDdPct, peak ? (peak - bank) / peak : 0);
    pathRows.push({
      n: pathRows.length + 1,
      date: bet.date,
      tournament: bet.tournament,
      matchId: bet.matchId,
      mapNo: bet.mapNo,
      team: bet.team,
      odds: Number(bet.odds.toFixed(3)),
      won: bet.won,
      stake: Number(stake.toFixed(2)),
      bankBefore: Number(before.toFixed(2)),
      bank: Number(bank.toFixed(2)),
    });
  }

  return {
    start: START_BANK,
    end: Number(bank.toFixed(2)),
    profit: Number((bank - START_BANK).toFixed(2)),
    bets: pathRows.length,
    skippedBank,
    wins: pathRows.filter((p) => p.won).length,
    losses: pathRows.filter((p) => !p.won).length,
    fees: Number(fees.toFixed(2)),
    peak: Number(peak.toFixed(2)),
    minBank: Number(minBank.toFixed(2)),
    maxDdPct: Number((maxDdPct * 100).toFixed(1)),
    maxLoseStreak,
    path: pathRows,
  };
}

function simulateFlat(bets, stake) {
  let bank = START_BANK;
  for (const bet of bets) {
    if (stake + FEE > bank) break;
    bank -= FEE;
    if (bet.won) bank += stake * (bet.odds - 1);
    else bank -= stake;
  }
  return { stake, end: Number(bank.toFixed(2)) };
}

function simulateCapped(bets, cap) {
  let bank = START_BANK;
  for (const bet of bets) {
    const stake = Math.min(bank * STAKE_FRAC, cap);
    if (stake + FEE > bank) break;
    bank -= FEE;
    if (bet.won) bank += stake * (bet.odds - 1);
    else bank -= stake;
  }
  return { cap, end: Number(bank.toFixed(2)) };
}

function main() {
  const maps = loadMaps();
  const skips = {};
  const bets = [];
  for (const map of maps) {
    const result = evaluateMap(map);
    skips[result.reason] = (skips[result.reason] || 0) + 1;
    if (result.bet) bets.push(result.bet);
  }
  bets.sort((a, b) => Date.parse(a.betTime) - Date.parse(b.betTime) || a.matchId - b.matchId);

  const units = unitResult(bets);
  const bank = simulateBank(bets);
  const byTournament = {};
  for (const bet of bets) {
    byTournament[bet.tournament] ||= { bets: 0, wins: 0, profit: 0, odds: 0 };
    const row = byTournament[bet.tournament];
    row.bets += 1;
    row.odds += bet.odds;
    if (bet.won) {
      row.wins += 1;
      row.profit += bet.odds - 1;
    } else row.profit -= 1;
  }
  for (const row of Object.values(byTournament)) {
    row.avgOdds = Number((row.odds / row.bets).toFixed(2));
    row.roi = Number(((row.profit / row.bets) * 100).toFixed(1));
    row.profit = Number(row.profit.toFixed(2));
    delete row.odds;
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    sampleMaps: maps.length,
    skips,
    unit: {
      bets: units.bets,
      wins: units.wins,
      losses: units.losses,
      hitRate: Number((units.hitRate * 100).toFixed(1)),
      avgOdds: Number(units.avgOdds.toFixed(2)),
      profit: Number(units.profit.toFixed(2)),
      roi: Number((units.roi * 100).toFixed(1)),
    },
    bank10pct: {
      start: bank.start,
      end: bank.end,
      profit: bank.profit,
      bets: bank.bets,
      wins: bank.wins,
      losses: bank.losses,
      fees: bank.fees,
      peak: bank.peak,
      minBank: bank.minBank,
      maxDdPct: bank.maxDdPct,
      maxLoseStreak: bank.maxLoseStreak,
      skippedBank: bank.skippedBank,
    },
    otherBanks: {
      flat10: simulateFlat(bets, 10),
      pct10Cap100: simulateCapped(bets, 100),
    },
    byTournament,
    first5: bank.path.slice(0, 5),
    last5: bank.path.slice(-5),
    bankPath: [START_BANK, ...bank.path.map((p) => p.bank)],
  };

  fs.writeFileSync(
    path.join(DATA, "gold2500-10pct-backtest.json"),
    JSON.stringify({ summary, bets, path: bank.path }, null, 2)
  );
  console.log(JSON.stringify(summary, null, 2));
}

main();
