const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const MATCH_DIR = path.join(DATA, "matches");
const OUT_DIR = path.join(DATA, "oddspapi");
const ALIAS_PATH = path.join(ROOT, "..", "team-aliases.json");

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
const CLOCK_PATH = path.join(DATA, "clock-calibration.json");
const SENSITIVITY_SHIFTS = [8, 10, 12, 14, 15, 16, 17, 18, 20];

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
  ...(fs.existsSync(ALIAS_PATH) ? JSON.parse(fs.readFileSync(ALIAS_PATH, "utf8")) : {}),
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
  return Array.isArray(points) ? points : [];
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

function pauseMinutesBefore(map, minute) {
  let seconds = 0;
  for (const pause of map.pauses) if (pause.time < minute * 60) seconds += pause.duration;
  return seconds / 60;
}

// Wall-clock time at which a game minute is known to the market.
function wallMs(map, minute, shiftMin) {
  return (map.startTime + (minute + pauseMinutesBefore(map, minute) + shiftMin) * 60) * 1000;
}

function loadClock() {
  if (!fs.existsSync(CLOCK_PATH)) {
    throw new Error("data/clock-calibration.json is missing. Run: node calibrate-clock.js");
  }
  const clock = JSON.parse(fs.readFileSync(CLOCK_PATH, "utf8"));
  if (!(clock.defaultShiftMin > 0)) throw new Error("clock-calibration.json has no valid defaultShiftMin");
  return clock;
}

function firstLead(arr) {
  for (let minute = MIN_MINUTE; minute <= MAX_MINUTE; minute += 1) {
    const gold = goldAt(arr, minute);
    if (gold == null) continue;
    if (Math.abs(gold) >= GOLD_LEAD) {
      return { minute, leadRadiant: gold > 0, gold };
    }
  }
  return null;
}

function loadMaps() {
  const coverage = JSON.parse(fs.readFileSync(path.join(OUT_DIR, "coverage.json"), "utf8"));
  const histCache = JSON.parse(fs.readFileSync(path.join(OUT_DIR, "historical-odds-cache.json"), "utf8"));
  const fixtures = JSON.parse(fs.readFileSync(path.join(OUT_DIR, "fixtures.json"), "utf8")).fixtures;
  const fixtureById = Object.fromEntries(fixtures.map((f) => [f.fixtureId, f]));
  const maps = [];

  for (const series of coverage.series) {
    const fixture = series.fixtureId ? fixtureById[series.fixtureId] : null;
    const hist = series.fixtureId ? histCache[series.fixtureId] : null;
    series.matchIds.forEach((matchId, idx) => {
      const file = path.join(MATCH_DIR, `${matchId}.json`);
      if (!fs.existsSync(file)) return;
      const detail = JSON.parse(fs.readFileSync(file, "utf8"));
      maps.push({
        matchId,
        seriesId: series.seriesId,
        tournament: series.tournament,
        liquipediaTier: series.liquipediaTier,
        mapNo: idx + 1,
        startTime: detail.start_time,
        duration: detail.duration,
        radiantWin: Boolean(detail.radiant_win),
        radiant: detail.radiant_name,
        dire: detail.dire_name,
        gold: detail.radiant_gold_adv || [],
        pauses: detail.pauses || [],
        fixtureId: series.fixtureId,
        p1Name: fixture?.participant1Name || null,
        p2Name: fixture?.participant2Name || null,
        hist,
      });
    });
  }

  maps.sort((a, b) => a.startTime - b.startTime || a.matchId - b.matchId);
  return maps;
}

function sidePoints(map, radiant) {
  const marketId = MAP_MARKETS[map.mapNo];
  if (!marketId || !map.hist || map.hist.__notFound) return [];
  const teamName = radiant ? map.radiant : map.dire;
  let outcomeId = null;
  if (namesMatch(teamName, map.p1Name)) outcomeId = marketId;
  else if (namesMatch(teamName, map.p2Name)) outcomeId = String(Number(marketId) + 1);
  if (!outcomeId) return [];
  return historyPoints(map.hist, marketId, outcomeId)
    .slice()
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

function evaluateMap(map, shiftMin) {
  const skip = (reason) => ({ bet: null, reason });
  if (map.mapNo > 3) return skip("map_after_3");
  if (!map.fixtureId) return skip("no_fixture");
  const marketId = MAP_MARKETS[map.mapNo];
  const hasMapMarket =
    historyPoints(map.hist, marketId, marketId).length > 0 ||
    historyPoints(map.hist, marketId, String(Number(marketId) + 1)).length > 0;
  if (!hasMapMarket) return skip("no_map_odds");

  const lead = firstLead(map.gold);
  if (!lead) return skip("no_2500_lead");

  const betMinute = lead.minute + WAIT_BET;
  if ((map.duration || 0) <= betMinute * 60) return skip("map_ended_before_bet");

  const later = goldAt(map.gold, lead.minute + WAIT_AHEAD);
  if (later == null) return skip("no_gold_at_check");
  if (lead.leadRadiant ? later <= 0 : later >= 0) return skip("lead_gone_at_t8");

  const checkMs = wallMs(map, lead.minute + WAIT_AHEAD, shiftMin);
  const betMs = wallMs(map, betMinute, shiftMin);
  const quote = liveQuote(sidePoints(map, lead.leadRadiant), betMs, checkMs);
  if (!quote) return skip("no_fresh_price");
  if (quote.price < MIN_ODDS) return skip("odds_below_2");

  const won = lead.leadRadiant ? map.radiantWin : !map.radiantWin;
  return {
    reason: "bet",
    bet: {
      matchId: map.matchId,
      seriesId: map.seriesId,
      tournament: map.tournament,
      liquipediaTier: map.liquipediaTier,
      mapNo: map.mapNo,
      startTime: map.startTime,
      date: new Date(map.startTime * 1000).toISOString().slice(0, 10),
      betTime: new Date(betMs).toISOString(),
      settleTime: new Date(wallMs(map, map.duration / 60, shiftMin)).toISOString(),
      clockShiftMin: shiftMin,
      signalMinute: lead.minute,
      checkMinute: lead.minute + WAIT_AHEAD,
      betMinute,
      team: lead.leadRadiant ? map.radiant : map.dire,
      opponent: lead.leadRadiant ? map.dire : map.radiant,
      goldAtSignal: lead.gold,
      goldAtCheck: later,
      odds: quote.price,
      priceAgeSec: Number(((betMs - quote.t) / 1000).toFixed(1)),
      won,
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
    } else {
      profit -= 1;
    }
  }
  const n = bets.length;
  return {
    bets: n,
    wins,
    losses: n - wins,
    hitRate: n ? wins / n : 0,
    avgOdds: n ? bets.reduce((s, b) => s + b.odds, 0) / n : 0,
    profit,
    roi: n ? profit / n : 0,
  };
}

// Bets settle only when their map ends, so a stake never uses a result that is not known yet.
// A bet with `legs` is a rollover ticket and pays the fee once per leg.
function simulate(bets, stakeFor, feePerBet = FEE, startBank = START_BANK) {
  let bank = startBank;
  let peak = startBank;
  let minBank = startBank;
  let maxDdPct = 0;
  let fees = 0;
  let skippedBank = 0;
  let loseStreak = 0;
  let maxLoseStreak = 0;
  let open = [];
  const path = [];
  const settled = [];

  const settleUntil = (ms) => {
    open.sort((x, y) => x.settleMs - y.settleMs);
    while (open.length && open[0].settleMs <= ms) {
      const { bet, stake, step } = open.shift();
      bank += bet.won ? stake * (bet.odds - 1) : -stake;
      loseStreak = bet.won ? 0 : loseStreak + 1;
      maxLoseStreak = Math.max(maxLoseStreak, loseStreak);
      peak = Math.max(peak, bank);
      minBank = Math.min(minBank, bank);
      maxDdPct = Math.max(maxDdPct, (peak - bank) / peak);
      step.bank = Number(bank.toFixed(2));
      settled.push(step);
    }
  };

  for (const bet of bets) {
    settleUntil(Date.parse(bet.betTime));
    const stake = stakeFor(bank);
    const fee = feePerBet * (bet.legs?.length || 1);
    const available = bank - open.reduce((sum, item) => sum + item.stake, 0);
    if (stake <= 0 || stake + fee > available) {
      skippedBank += 1;
      continue;
    }
    const before = bank;
    bank -= fee;
    fees += fee;
    const step = {
      n: path.length + 1,
      date: bet.date,
      settleTime: bet.settleTime,
      tournament: bet.tournament,
      matchId: bet.matchId,
      mapNo: bet.mapNo,
      team: bet.team,
      opponent: bet.opponent,
      odds: Number(bet.odds.toFixed(3)),
      won: bet.won,
      stake: Number(stake.toFixed(2)),
      fee,
      openBets: open.length,
      bankBefore: Number(before.toFixed(2)),
      bank: null,
    };
    path.push(step);
    open.push({ bet, stake, step, settleMs: Date.parse(bet.settleTime) });
  }
  settleUntil(Infinity);

  return {
    start: startBank,
    end: Number(bank.toFixed(2)),
    profit: Number((bank - startBank).toFixed(2)),
    bets: path.length,
    skippedBank,
    wins: path.filter((p) => p.won).length,
    losses: path.filter((p) => !p.won).length,
    fees: Number(fees.toFixed(2)),
    peak: Number(peak.toFixed(2)),
    minBank: Number(minBank.toFixed(2)),
    maxDdPct: Number((maxDdPct * 100).toFixed(1)),
    maxLoseStreak,
    path,
    settled,
  };
}

function collectBets(maps, shiftFor) {
  const skips = {};
  const bets = [];
  for (const map of maps) {
    const result = evaluateMap(map, shiftFor(map));
    skips[result.reason] = (skips[result.reason] || 0) + 1;
    if (result.bet) bets.push(result.bet);
  }
  bets.sort((a, b) => Date.parse(a.betTime) - Date.parse(b.betTime) || a.matchId - b.matchId);
  return { bets, skips };
}

function roiMargin95(bets) {
  if (bets.length < 2) return null;
  const returns = bets.map((bet) => (bet.won ? bet.odds - 1 : -1));
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (returns.length - 1);
  return Number((196 * Math.sqrt(variance / returns.length)).toFixed(1));
}

function main() {
  const maps = loadMaps();
  const clock = loadClock();
  const { bets, skips } = collectBets(maps, (map) => clock.shiftByMatch[map.matchId] ?? clock.defaultShiftMin);
  const units = unitResult(bets);
  const tenPercent = (bank) => bank * STAKE_FRAC;
  const bank = simulate(bets, tenPercent);
  const flat = simulate(bets, () => 10);
  const capped = simulate(bets, (value) => Math.min(value * STAKE_FRAC, 100));
  const sensitivity = SENSITIVITY_SHIFTS.map((shift) => {
    const run = collectBets(maps, () => shift).bets;
    const unit = unitResult(run);
    return {
      shiftMin: shift,
      bets: unit.bets,
      hitRate: Number((unit.hitRate * 100).toFixed(1)),
      roi: Number((unit.roi * 100).toFixed(1)),
      roiMargin95: roiMargin95(run),
      bank10pctEnd: simulate(run, tenPercent).end,
    };
  });
  const byTournament = {};
  for (const bet of bets) {
    byTournament[bet.tournament] ||= { bets: 0, wins: 0, profit: 0, odds: 0 };
    const row = byTournament[bet.tournament];
    row.bets += 1;
    row.odds += bet.odds;
    if (bet.won) {
      row.wins += 1;
      row.profit += bet.odds - 1;
    } else {
      row.profit -= 1;
    }
  }
  for (const row of Object.values(byTournament)) {
    row.avgOdds = Number((row.odds / row.bets).toFixed(2));
    row.roi = Number((row.profit / row.bets).toFixed(3));
    row.profit = Number(row.profit.toFixed(2));
    delete row.odds;
  }

  const monthly = {};
  for (const step of bank.settled) {
    const month = step.settleTime.slice(0, 7);
    monthly[month] ||= { bets: 0, wins: 0, end: step.bank };
    monthly[month].bets += 1;
    if (step.won) monthly[month].wins += 1;
    monthly[month].end = step.bank;
  }

  const mapsWithMapOdds = maps.filter((map) => {
    const marketId = MAP_MARKETS[map.mapNo];
    if (!marketId || !map.hist) return false;
    return (
      historyPoints(map.hist, marketId, marketId).length > 0 ||
      historyPoints(map.hist, marketId, String(Number(marketId) + 1)).length > 0
    );
  }).length;

  const summary = {
    generatedAt: new Date().toISOString(),
    sample: {
      opendotaMaps: maps.length,
      mapsWithMapWinnerOdds: mapsWithMapOdds,
      mapsWithFixture: maps.filter((m) => m.fixtureId).length,
    },
    clock: {
      defaultShiftMin: clock.defaultShiftMin,
      pooledPeakMin: clock.pooledPeakMin,
      betsWithFittedShift: bets.filter((bet) => clock.shiftByMatch[bet.matchId] != null).length,
      sensitivity,
    },
    skips,
    unit: {
      bets: units.bets,
      wins: units.wins,
      losses: units.losses,
      hitRate: Number((units.hitRate * 100).toFixed(1)),
      avgOdds: Number(units.avgOdds.toFixed(2)),
      profit: Number(units.profit.toFixed(2)),
      roi: Number((units.roi * 100).toFixed(1)),
      roiMargin95: roiMargin95(bets),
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
      flat10: { stake: 10, end: flat.end, minBank: flat.minBank, bets: flat.bets },
      pct10Cap100: { cap: 100, end: capped.end, minBank: capped.minBank, maxDdPct: capped.maxDdPct },
    },
    byTournament,
    monthly,
    first5: bank.path.slice(0, 5),
    last5: bank.path.slice(-5),
  };

  const outPath = path.join(DATA, "gold2500-10pct-backtest.json");
  fs.writeFileSync(outPath, JSON.stringify({ summary, bets, path: bank.path }, null, 2));
  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) main();

module.exports = { namesMatch, loadMaps, sidePoints, pauseMinutesBefore, wallMs, evaluateMap, simulate };
