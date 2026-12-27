// Builds data/strategy-ui.json: the paper-test strategies, $100, $1,000 and $10,000 starts, 2-20% stakes, with and without the fee.
// Run after calibrate-clock.js, build-dataset.js model/export_weaker_ahead.py, model/risky_check.py and model/patterns.py.
const fs = require("fs");
const path = require("path");
const { loadMaps, wallMs, simulate } = require("../backtest-gold2500-10pct.js");

const DATA = path.join(__dirname, "..", "data");
const START_BANKS = [100, 1000, 10000];
const STAKE_PCTS = [2, 5, 10, 20];
const FEES = { fee: 0.5, noFee: 0 };

const clock = JSON.parse(fs.readFileSync(path.join(DATA, "clock-calibration.json"), "utf8"));
const priced = new Map(JSON.parse(fs.readFileSync(path.join(DATA, "strategy-dataset.json"), "utf8")).map((r) => [r.id, r]));

const loadPicks = (file) => new Map(JSON.parse(fs.readFileSync(path.join(DATA, "model", file), "utf8")).map((b) => [b.id, b]));

const STRATEGIES = [
  {
    id: "gold-lead",
    tab: "9,000 gold lead",
    title: "Back the team with a 9,000 gold lead",
    rule: "Minutes 15 to 25: the first time a team leads by 9,000 gold, bet on it to win the map at odds of 1.05 or higher.",
    from: 15,
    to: 25,
    minOdds: 1.05,
    pick: (gold) => (Math.abs(gold) >= 9000 ? gold > 0 : null),
  },
  {
    id: "underdog-lead",
    tab: "Underdog leading by 4,000",
    title: "Back the underdog when it leads by 4,000 gold",
    rule: "Pre-map favourite priced under 1.50. Minutes 10 to 32: the first time the underdog leads by 4,000 gold, bet on the underdog to win the map.",
    from: 10,
    to: 32,
    minOdds: 1,
    pick(gold, row) {
      if (!row.preR || Math.min(row.preR, row.preD) >= 1.5) return null;
      const underdogRadiant = row.preR >= row.preD;
      return (underdogRadiant ? gold : -gold) >= 4000 ? underdogRadiant : null;
    },
  },
  {
    id: "weaker-ahead",
    tab: "Weaker team ahead",
    title: "Back the weaker team when it is ahead",
    rule: "The team with players rated at least 60 points lower leads by more than 3,000 gold. Minutes 12 to 22: bet on that team to win the map the first time its odds are between 1.03 and 1.20.",
    minOdds: 1.03,
    picks: loadPicks("weaker-ahead-bets.json"),
  },
  {
    id: "weaker-ahead-risky",
    tab: "Weaker ahead, higher odds",
    title: "Back the weaker team at higher odds",
    rule: "The team with players rated at least 60 points lower leads by more than 4,000 gold. Minutes 12 to 30: bet on that team to win the map the first time its odds are between 1.40 and 3.00.",
    minOdds: 1.4,
    picks: loadPicks("weaker-ahead-risky-bets.json"),
  },
];

// Ten patterns at odds above 2. Settings were tuned on Feb-Aug only (model/patterns.py).
const k = (n) => n.toLocaleString("en-US");
const mins = (p) => `Minutes ${p.t[0]} to ${p.t[1]}`;
const odds = (p) => `the first time its odds are between 2.00 and ${p.od.toFixed(2)}`;
const PATTERN_TEXT = {
  "stubborn-underdog": ["Stubborn underdog", "Back the underdog that is ahead late", (p) => `${mins(p)}: the team Pinnacle gave under ${p.f * 100}% before the map is ahead in gold. Bet on it ${odds(p)}.`],
  "draft-edge": ["Better draft", "Back the team with the stronger heroes", (p) => `At the start of the map: the team's five heroes have clearly better recent win rates (combined edge above ${p.h * 100} points). Bet on it if its odds are between 2.00 and ${p.od.toFixed(2)}.`],
  aegis: ["Roshan just taken", "Back the team that just killed Roshan", (p) => `${mins(p)}: the team killed Roshan in the last 5 minutes and is not behind by more than ${k(p.g)} gold. Bet on it ${odds(p)}.`],
  "quiet-farm": ["Fewer kills, more gold", "Back the team that is behind in kills but ahead in gold", (p) => `${mins(p)}: the team has at least ${p.k} fewer kill but leads by more than ${k(p.g)} gold. Bet on it ${odds(p)}.`],
  momentum: ["Momentum swing", "Back the losing team when it starts to come back", (p) => `${mins(p)}: the team is behind in gold but has gained more than ${k(p.m)} gold in the last 3 minutes. Bet on it ${odds(p)}.`],
  "no-buyback": ["Enemy used buyback", "Back the team whose enemy has spent buybacks", (p) => `${mins(p)}: the enemy bought back in the last 8 minutes, this team did not, and it is not behind by more than ${k(p.g)} gold. Bet on it ${odds(p)}.`],
  "odds-crash": ["Odds overreaction", "Back the team whose odds moved too far", (p) => `${mins(p)}: the team's chance in Pinnacle's odds fell by more than ${p.x * 100} points in 3 minutes, but it lost less than ${k(p.m)} gold. Bet on it ${odds(p)}.`],
  "weaker-ahead-2": ["Weaker ahead, odds 2+", "Back the weaker team that is ahead at odds above 2", (p) => `${mins(p)}: the team with players rated at least ${p.e} points lower leads by more than ${k(p.g)} gold. Bet on it ${odds(p)}.`],
  "shaky-leader": ["Shaky leader", "Bet against a leader that often loses its lead", (p) => `${mins(p)}: the leading team has kept fewer than ${Math.round(p.c * 100)}% of its recent big leads, and the other team is behind by 1,500 to ${k(p.g)} gold. Bet on the team that is behind ${odds(p)}.`],
  "hot-team": ["Team in form", "Back the team with better recent results", (p) => `${mins(p)}: the team won clearly more of its last 10 maps than the enemy (${p.f * 100} points or more) and is not behind by more than ${k(p.g)} gold. Bet on it ${odds(p)}.`],
};
for (const pattern of JSON.parse(fs.readFileSync(path.join(DATA, "model", "patterns.json"), "utf8"))) {
  const [tab, title, rule] = PATTERN_TEXT[pattern.name];
  STRATEGIES.push({ id: pattern.name, tab, title, rule: rule(pattern.params), minOdds: 2, tuned: true, picks: new Map(pattern.bets.map((b) => [b.id, b])) });
}

function roiOf(bets) {
  const n = bets.length;
  if (!n) return null;
  const profit = bets.reduce((s, b) => s + (b.won ? b.odds - 1 : -1), 0);
  return { bets: n, roi: +((100 * profit) / n).toFixed(1), margin: +((196 * Math.sqrt(bets.reduce((s, b) => s + b.odds - 1, 0))) / n).toFixed(1) };
}

function findBet(map, row, strategy) {
  const chosen = strategy.picks?.get(map.matchId);
  if (strategy.picks && !chosen) return null;
  const from = chosen ? Math.max(0, chosen.minute) : strategy.from;
  const to = chosen ? from : strategy.to;
  for (let minute = from; minute <= to && minute * 60 < map.duration; minute += 1) {
    const gold = map.gold[minute];
    if (gold == null) return null;
    const radiant = chosen ? chosen.radiant : strategy.pick(gold, row);
    if (radiant == null) continue;
    const quote = row.live.find((x) => x[0] === minute);
    const odds = quote ? (radiant ? quote[3] : quote[4]) : chosen?.o;
    if (chosen && Math.abs(odds - chosen.o) > 1e-6) throw new Error(`odds mismatch on ${map.matchId}`);
    if (!odds || odds < strategy.minOdds) return null;
    const shift = clock.shiftByMatch[map.matchId] ?? clock.defaultShiftMin;
    return {
      matchId: map.matchId,
      tournament: map.tournament,
      liquipediaTier: map.liquipediaTier,
      mapNo: row.mapNo,
      date: new Date(map.startTime * 1000).toISOString().slice(0, 10),
      betTime: new Date(wallMs(map, minute, shift)).toISOString(),
      settleTime: new Date(wallMs(map, map.duration / 60, shift)).toISOString(),
      signalMinute: minute,
      betMinute: minute,
      team: radiant ? map.radiant : map.dire,
      opponent: radiant ? map.dire : map.radiant,
      goldAtSignal: radiant ? gold : -gold,
      ratingGap: chosen?.ratingGap ?? null,
      preOdds: row.preR ? (radiant ? row.preR : row.preD) : null,
      odds,
      won: radiant === map.radiantWin,
    };
  }
  return null;
}

// strategy-dataset.json stops at map 3; picks on maps 4 and 5 bring their own odds.
const rowFor = (map) => priced.get(map.matchId) || { mapNo: map.mapNo, live: [], preR: null, preD: null };
// Rollover: the full return of a winning bet goes on the next bet of the same rule that starts after it settles.
function rollover(bets, legCount) {
  const tickets = [];
  let legs = [];
  let freeAt = "";
  for (const bet of bets) {
    if (bet.betTime < freeAt) continue;
    freeAt = bet.settleTime;
    legs.push(bet);
    if (bet.won && legs.length < legCount) continue;
    tickets.push({
      ...legs[0],
      settleTime: bet.settleTime,
      odds: legs.reduce((p, leg) => p * leg.odds, 1),
      won: bet.won,
      legs: legs.map(({ date, team, opponent, betMinute, odds: price, won, matchId }) => ({ date, team, opponent, betMinute, odds: price, won, matchId })),
    });
    legs = [];
  }
  return tickets;
}

const ROLLOVERS = [
  { id: "double-up", legs: 2, tab: "Double-up", title: "Double-up: win two in a row" },
  { id: "triple-up", legs: 3, tab: "Triple-up", title: "Triple-up: win three in a row" },
];

// Deep search. Rules were scored on Feb–Aug, then checked on Sep–Dec past maps only.
const DEEP = [
  {
    id: "slow-lead",
    tab: "5,000 gold, odds 1.40+",
    title: "Back a 5,000 gold leader while the price is still 1.40 or higher",
    rule: "Minutes 12 to 30: the first time a team leads by more than 5,000 gold and its live map-winner odds are still 1.40 or higher, bet on that team. Feb–Aug ROI +14.3%. Sep–Dec ROI +16.7%. Flat ROI is about +15%. The 500%+ figure is the 2026 bank after compounding a 10% stake, not the ROI per bet.",
    picks: loadPicks("slow-lead-bets.json"),
  },
  {
    id: "slow-rax",
    tab: "5,000 gold or two barracks",
    title: "Back a 5,000 gold leader, or a team two barracks ahead",
    rule: "First choice, minutes 12 to 30: a team leads by more than 5,000 gold and its odds are still 1.40 or higher. If that never happens, minutes 18 to 40: a team is two or more barracks ahead and its odds are between 1.20 and 1.80. One bet per map. Feb–Aug ROI +12.8%. Sep–Dec ROI +15.5%. Flat ROI is about +14%. At a 10% stake the 2026 bank rose more than 1,000%.",
    picks: loadPicks("slow-rax-bets.json"),
  },
  {
    id: "weaker-rax",
    tab: "Weaker lead or two barracks",
    title: "Back the weaker team ahead, or a team two barracks ahead",
    rule: "First choice, minutes 12 to 30: the team rated at least 60 points lower leads by more than 4,000 gold, odds 1.40 to 3.00. If that never happens, minutes 18 to 40: a team is two or more barracks ahead, odds 1.20 to 1.80. Feb–Aug ROI +14.4%. Sep–Dec ROI +18.8%.",
    picks: loadPicks("weaker-rax-bets.json"),
  },
  {
    id: "weaker30-rax-gold",
    tab: "Weaker lead, barracks, gold gap",
    title: "Three live spots: weaker lead, two barracks, or gold ahead of the price",
    rule: "Try in order, one bet per map. Minutes 18 to 35: the team rated at least 30 points lower leads by more than 4,000 gold, odds 1.40 to 2.20. Minutes 18 to 40: two or more barracks ahead, odds 1.20 to 1.80. Minutes 12 to 28: gold implies a win chance at least 25 points above Pinnacle, odds 1.05 to 1.60. Feb–Aug ROI +12.5%. Sep–Dec ROI +15.7%.",
    picks: loadPicks("weaker30-rax-gold-bets.json"),
  },
  {
    id: "vol-gap30",
    tab: "Weaker 3,500 gold lead",
    title: "Back the slightly weaker team when it leads by 3,500 gold",
    rule: "Minutes 12 to 35: the team rated at least 30 points lower leads by more than 3,500 gold and its odds are 1.40 or higher. Feb–Aug ROI +9.2%. Sep–Dec ROI +19.5%. A 90-second later price cuts this to about +5.7%.",
    picks: loadPicks("vol-gap30-bets.json"),
  },
  {
    id: "train-picked",
    tab: "6,000 gold, then barracks",
    title: "Rules picked on Feb–Aug only: 6,000 gold, then two barracks",
    rule: "Chosen from Feb–Aug only, then scored on Sep–Dec. First, minutes 18 to 32: the team rated at least 30 points lower leads by more than 6,000 gold, odds 1.40 or higher. Next, minutes 12 to 30: any team leads by more than 6,000 gold, odds 1.40 or higher. Last, minutes 18 to 40: two or more barracks ahead, odds 1.20 to 1.80. Feb–Aug ROI +17.6%. Sep–Dec ROI +18.3%. Hit rate about 79%.",
    picks: loadPicks("train-picked-bets.json"),
  },
  {
    id: "slow-rax-gold",
    tab: "Gold lead, barracks, gold gap",
    title: "5,000 gold lead, then barracks, then gold ahead of the price",
    rule: "Try in order, one bet per map. Minutes 12 to 30: 5,000 gold lead and odds still 1.40 or higher. Minutes 18 to 40: two or more barracks ahead, odds 1.20 to 1.80. Minutes 12 to 28: gold implies a win chance at least 25 points above Pinnacle, odds 1.05 to 1.60. Feb–Aug ROI +11.0%. Sep–Dec ROI +12.8%.",
    picks: loadPicks("slow-rax-gold-bets.json"),
  },
];
for (const strategy of DEEP) STRATEGIES.push({ ...strategy, minOdds: 1.03, deep: true });

// Draft rules. The model for each month uses only earlier matches. Prices are Pinnacle, 1 minute after the horn.
STRATEGIES.push(
  {
    id: "draft-model-edge",
    tab: "Draft edge, short odds",
    title: "Bet the draft when the model beats a short price",
    rule: "One minute after the horn, after the draft: a model using hero win rate, pick rate, player results on that hero, hero pairs, counters, bans and player ratings. Bet only if that chance is at least 3 points above Pinnacle's chance, and the odds are from 1.01 to 1.50. The rule was chosen on Feb–Aug. Sep–Dec lost 8.8%.",
    minOdds: 1.01,
    tuned: true,
    draft: true,
    picks: loadPicks("draft-edge-bets.json"),
  },
  {
    id: "draft-confidence",
    tab: "Draft confidence 55%",
    title: "Bet the draft when confidence is at least 55%",
    rule: "One minute after the horn, after the draft: the same model. Bet on a side when its chance is at least 55% and its odds are 1.50 or higher. Feb–Aug lost 3.1%. Sep–Dec lost 5.5%.",
    minOdds: 1.5,
    tuned: true,
    draft: true,
    picks: loadPicks("draft-confidence-bets.json"),
  },
);

// Odds above 1.60 first. Confidence is scored only after that price check. Each cutoff was chosen on Feb–Aug.
const ODDS16 = [
  ["all", "All signals", "hero win rate, pick rate, player results on that hero, hero pairs, counters, bans and player ratings", "55%"],
  ["picks", "Picks, no rating", "hero win rate, pick rate, player results on that hero, hero pairs, counters and bans", "58%"],
  ["heroes", "Hero rates", "hero win rate and pick rate", "55%"],
  ["players", "Player on hero", "each player's past results on the hero they picked", "58%"],
  ["synergy", "Hero synergy", "how often those hero pairs have won together", "55%"],
  ["counters", "Hero counters", "how often each picked hero has beaten the enemy heroes", "55%"],
  ["bans", "Bans", "the past win rate of the heroes each side banned", "52%"],
  ["rating", "Player rating", "the rating gap between the two teams", "52%"],
];
for (const [name, tab, signal, cutoff] of ODDS16) {
  STRATEGIES.push({
    id: `odds16-${name}`,
    tab,
    title: `Odds above 1.60, then ${tab.toLowerCase()} confidence`,
    rule: `One minute after the horn. Compare a side only when its Pinnacle odds are greater than 1.60. Then score confidence from ${signal}, using only earlier matches. Bet that side when confidence is at least ${cutoff}. If both sides qualify, take the higher confidence. The cutoff was chosen on Feb–Aug.`,
    minOdds: 1.6,
    tuned: true,
    draft: true,
    odds16: true,
    picks: loadPicks(`odds16-${name}-bets.json`),
  });
}

const maps = loadMaps().filter((map) => priced.has(map.matchId) || STRATEGIES.some((s) => s.picks?.has(map.matchId)));
const built = new Map();
for (const r of ROLLOVERS) {
  STRATEGIES.push({
    ...r,
    rollover: r.legs,
    rule: `Uses the bets from "Weaker ahead, higher odds". Bet the stake on the first one. Each time it wins, put the full return on the next bet, until ${r.legs} have won in a row. One loss ends the ticket and loses the original stake.`,
  });
}
const strategies = STRATEGIES.map((strategy) => {
  const bets = strategy.rollover ? rollover(built.get("weaker-ahead-risky"), strategy.rollover) : maps.map((map) => findBet(map, rowFor(map), strategy)).filter(Boolean);
  bets.sort((a, b) => Date.parse(a.betTime) - Date.parse(b.betTime) || a.matchId - b.matchId);
  if (strategy.picks && bets.length !== strategy.picks.size) throw new Error(`${strategy.id}: ${bets.length} of ${strategy.picks.size} bets built`);
  const n = bets.length;
  const wins = bets.filter((b) => b.won).length;
  const oddsSum = bets.reduce((s, b) => s + b.odds, 0);
  const profit = bets.reduce((s, b) => s + (b.won ? b.odds - 1 : -1), 0);
  built.set(strategy.id, bets);
  const winners = bets.filter((b) => b.won);
  const mean = profit / n;
  const sd = Math.sqrt(bets.reduce((s, b) => s + ((b.won ? b.odds - 1 : -1) - mean) ** 2, 0) / n);
  const runs = {};
  for (const startBank of START_BANKS) {
    runs[startBank] = {};
    for (const pct of STAKE_PCTS) {
      runs[startBank][pct] = {};
      for (const [key, fee] of Object.entries(FEES)) {
        const { path: steps, settled: _settled, ...bank } = simulate(bets, (value) => (value * pct) / 100, fee, startBank);
        // Match details stay in `bets`; each path only stores what changes with bank, stake and fee.
        runs[startBank][pct][key] = { bank, path: steps.map(({ n, matchId, mapNo, stake, fee: paid, bankBefore, bank: after }) => ({ n, matchId, mapNo, stake, fee: paid, bankBefore, bank: after })) };
      }
    }
  }
  return {
    id: strategy.id,
    tab: strategy.tab,
    title: strategy.title,
    rule: strategy.rule,
    tuned: Boolean(strategy.tuned),
    draft: Boolean(strategy.draft),
    odds16: Boolean(strategy.odds16),
    deep: Boolean(strategy.deep),
    rollover: strategy.rollover || null,
    unit: {
      early: roiOf(bets.filter((b) => b.date < "2026-09-01")),
      late: roiOf(bets.filter((b) => b.date >= "2026-09-01")),
      bets: n,
      wins,
      hitRate: +((100 * wins) / n).toFixed(1),
      avgOdds: +(strategy.rollover ? winners.reduce((s, b) => s + b.odds, 0) / winners.length : oddsSum / n).toFixed(3),
      roi: +((100 * profit) / n).toFixed(1),
      roiMargin95: +(strategy.rollover ? (196 * sd) / Math.sqrt(n) : (196 * Math.sqrt(oddsSum - n)) / n).toFixed(1),
    },
    bets,
    runs,
  };
});

fs.writeFileSync(path.join(DATA, "strategy-ui.json"), JSON.stringify({ generatedAt: new Date().toISOString(), startBanks: START_BANKS, stakePcts: STAKE_PCTS, strategies }));
for (const s of strategies) console.log(s.id, JSON.stringify(s.unit), ...STAKE_PCTS.map((p) => `$1000 at ${p}%: ${s.runs[1000][p].fee.bank.end} (drop ${s.runs[1000][p].fee.bank.maxDdPct}%, skipped ${s.runs[1000][p].fee.bank.skippedBank})`));
