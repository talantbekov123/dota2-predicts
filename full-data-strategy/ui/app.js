const YEAR_START = Date.parse("2026-01-01T00:00:00.000Z");
const YEAR_END = Date.parse("2026-12-31T23:59:59.000Z");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const state = {
  strategies: [],
  strategyId: null,
  bank: 1000,
  stake: 10,
  fee: "fee",
  bets: [],
  scale: "linear",
  filter: "all",
  month: "year",
  hover: null,
  pinned: null,
  layout: null,
};

const canvas = document.getElementById("yearChart");
const tooltip = document.getElementById("tooltip");
const detail = document.getElementById("detail");
const tape = document.getElementById("tape");
const stats = document.getElementById("stats");
const tapeCount = document.getElementById("tapeCount");
const months = document.getElementById("months");
const tabs = document.getElementById("tabs");

function money(value) {
  const n = Number(value);
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e12) return `${sign}$${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e5) return `${sign}$${(abs / 1e3).toFixed(1)}k`;
  if (abs >= 1e3) return `${sign}$${Math.round(abs).toLocaleString("en-US")}`;
  return `${sign}$${abs.toFixed(2)}`;
}

function moneyExact(value) {
  return `${value < 0 ? "-" : ""}$${Math.abs(Number(value)).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function goldText(value) {
  const gold = Number(value);
  if (!gold) return "gold even";
  return `${gold > 0 ? "led" : "trailed"} by ${Math.abs(gold).toLocaleString("en-US")} gold`;
}

function roiText(part) {
  return part ? `${part.roi > 0 ? "+" : ""}${part.roi}% (${part.bets} bets)` : "—";
}

function visibleBets() {
  if (state.filter === "win") return state.bets.filter((bet) => bet.won);
  if (state.filter === "loss") return state.bets.filter((bet) => !bet.won);
  return state.bets;
}

function selectedBet() {
  return state.hover || state.pinned;
}

function pnl(bet) {
  return bet.won ? bet.stake * (bet.odds - 1) - bet.fee : -(bet.stake + bet.fee);
}

// Maps can overlap, so another bet may settle between this bet's start and its result.
function overlapNote(bet) {
  const others = bet.bank - bet.bankBefore - pnl(bet);
  return Math.abs(others) < 0.02 ? "" : `Includes ${others > 0 ? "+" : ""}${moneyExact(others)} from other bets or fees while this map was running`;
}

function legsHtml(bet) {
  return bet.legs.map((leg, i) => `Leg ${i + 1}: ${leg.team} vs ${leg.opponent} · ${leg.odds.toFixed(2)} · ${leg.won ? "won" : "lost"}`).join("<br>");
}

function viewRange() {
  if (state.month === "year") return { start: YEAR_START, end: YEAR_END };
  const month = Number(state.month);
  const start = Date.parse(`2026-${String(month).padStart(2, "0")}-01T00:00:00.000Z`);
  const endMonth = month === 12 ? 12 : month + 1;
  const end =
    month === 12
      ? YEAR_END
      : Date.parse(`2026-${String(endMonth).padStart(2, "0")}-01T00:00:00.000Z`) - 1;
  return { start, end };
}

function mergeBets(payload) {
  const byKey = new Map();
  for (const bet of payload.bets) {
    byKey.set(`${bet.matchId}:${bet.mapNo}`, bet);
  }
  return payload.path.map((step, index) => {
    const extra = byKey.get(`${step.matchId}:${step.mapNo}`) || {};
    return {
      ...extra,
      ...step,
      betTime: extra.betTime || `${step.date}T00:00:00.000Z`,
      t: Date.parse(extra.betTime || `${step.date}T12:00:00.000Z`),
      nextStake: payload.path[index + 1] ? payload.path[index + 1].stake : null,
    };
  });
}

function renderStats(strategy) {
  const { unit } = strategy;
  const runs = strategy.runs[state.bank][state.stake];
  const bank = runs[state.fee].bank;
  const rows = [
    ["End bank, $0.50 fee", moneyExact(runs.fee.bank.end)],
    ["End bank, no fee", moneyExact(runs.noFee.bank.end)],
    [strategy.rollover ? "Tickets" : "Bets", `${bank.bets} · ${bank.wins}W ${bank.losses}L`],
    [strategy.rollover ? "Tickets won" : "Bets won", `${unit.hitRate}%`],
    [strategy.rollover ? "ROI per ticket" : "ROI per bet", `${unit.roi > 0 ? "+" : ""}${unit.roi}% ±${unit.roiMargin95}`],
    [strategy.tuned ? "ROI Feb–Aug (tuned on)" : "ROI Feb–Aug", roiText(unit.early)],
    [strategy.tuned ? "ROI Sep–Dec (real test)" : "ROI Sep–Dec", roiText(unit.late)],
    [strategy.rollover ? "Avg winning odds" : "Avg odds", unit.avgOdds.toFixed(2)],
    ["Longest losing run", `${bank.maxLoseStreak}`],
    ["Max drawdown", `${bank.maxDdPct}%`],
  ];
  stats.innerHTML = rows
    .map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`)
    .join("");
}

function renderMonths() {
  const used = new Set(state.bets.map((bet) => Number(bet.date.slice(5, 7))));
  const buttons = [`<button type="button" class="month-btn${state.month === "year" ? " active" : ""}" data-month="year">Full year</button>`];
  for (let month = 1; month <= 12; month += 1) {
    if (!used.has(month)) continue;
    buttons.push(
      `<button type="button" class="month-btn${String(state.month) === String(month) ? " active" : ""}" data-month="${month}">${MONTHS[month - 1]}</button>`
    );
  }
  months.innerHTML = buttons.join("");
}

function renderDetail(bet) {
  if (!bet) {
    detail.innerHTML = `
      <h2>Bet details</h2>
      <p class="hint">Hover a marker on the year chart, or pick a row in the bet tape.</p>
    `;
    return;
  }
  const resultClass = bet.won ? "result-win" : "result-loss";
  const resultText = bet.won ? "Win" : "Loss";
  detail.innerHTML = `
    <h2>Bet ${bet.n} · ${resultText}</h2>
    <p class="hint">${bet.tournament} · Map ${bet.mapNo} · Tier ${bet.liquipediaTier || "—"}</p>
    <dl class="detail-grid">
      <dt>When</dt><dd>${new Date(bet.t).toUTCString()}</dd>
      <dt>Match</dt><dd>${bet.team} vs ${bet.opponent}</dd>
      <dt>Pick</dt><dd>${bet.team}</dd>
      <dt>Signal</dt><dd>${state.strategies.find((s) => s.id === state.strategyId)?.draft ? "Minute 1, after the draft" : `Minute ${bet.signalMinute}, ${bet.team} ${goldText(bet.goldAtSignal)}`}</dd>
      ${bet.ratingGap ? `<dt>Player rating</dt><dd>${bet.team} rated ${bet.ratingGap} points lower</dd>` : ""}
      <dt>Odds before map</dt><dd>${bet.preOdds ? Number(bet.preOdds).toFixed(2) : "Not available"}</dd>
      ${bet.legs ? `<dt>Legs</dt><dd>${legsHtml(bet)}</dd>` : ""}
      <dt>${bet.legs ? "Combined odds" : state.strategies.find((s) => s.id === state.strategyId)?.draft ? "Odds after the draft" : "Live odds"}</dt><dd>${Number(bet.odds).toFixed(3)}</dd>
      <dt>Bank before</dt><dd>${moneyExact(bet.bankBefore)}</dd>
      <dt>Stake</dt><dd>${moneyExact(bet.stake)} · ${state.stake}% of bank</dd>
      <dt>Fee</dt><dd>${moneyExact(bet.fee)}</dd>
      <dt>Bank after</dt><dd>${moneyExact(bet.bank)}${overlapNote(bet) ? `<br><span class="hint">${overlapNote(bet)}</span>` : ""}</dd>
      <dt>P/L</dt><dd class="${resultClass}">${moneyExact(pnl(bet))}</dd>
      <dt>Next stake</dt><dd>${bet.nextStake != null ? `${moneyExact(bet.nextStake)}` : "Last bet of the year"}</dd>
      <dt>Match id</dt><dd>${bet.matchId}</dd>
    </dl>
  `;
}

function renderTape() {
  const rows = visibleBets();
  tapeCount.textContent = `${rows.length} shown`;
  tape.innerHTML = rows
    .map((bet) => {
      const active = selectedBet() && selectedBet().n === bet.n ? " active" : "";
      const resultClass = bet.won ? "result-win" : "result-loss";
      return `
        <button type="button" class="tape-row${active}" data-n="${bet.n}">
          <span class="n">#${bet.n}</span>
          <span class="date">${bet.date.slice(5)}</span>
          <span class="pick">${bet.team} · ${bet.odds.toFixed(state.strategies.find((s) => s.id === state.strategyId)?.odds16 ? 3 : 2)}</span>
          <span class="money ${resultClass}">${money(bet.bank)}</span>
        </button>
      `;
    })
    .join("");
}

function yValue(value, plot) {
  const v = Math.max(value, plot.minY);
  if (state.scale === "log") {
    const minL = Math.log10(plot.minY);
    const maxL = Math.log10(plot.maxY);
    return plot.bottom - ((Math.log10(v) - minL) / (maxL - minL)) * plot.height;
  }
  return plot.bottom - ((v - plot.minY) / (plot.maxY - plot.minY)) * plot.height;
}

function xValue(t, layout) {
  return layout.plotLeft + ((t - layout.start) / (layout.end - layout.start)) * layout.plotWidth;
}

function niceTicks(min, max, log) {
  if (log && max / min >= 10) {
    const ticks = [];
    const start = Math.floor(Math.log10(min));
    const end = Math.ceil(Math.log10(max));
    const decades = end - start;
    const mantissas = decades > 4 ? [1] : [1, 2, 5];
    for (let p = start; p <= end; p += 1) {
      for (const m of mantissas) ticks.push(m * 10 ** p);
    }
    return ticks.filter((tick) => tick >= min * 0.98 && tick <= max * 1.02);
  }
  const span = max - min || 1;
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((n) => n * mag).find((n) => n >= raw) || mag * 10;
  const ticks = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) ticks.push(v);
  return ticks;
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width: rect.width, height: rect.height };
}

function plotBounds(values) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  if (state.scale === "log") {
    const minY = Math.max(0.01, lo / 10 ** 0.12);
    const maxY = Math.max(hi * 10 ** 0.12, minY * 1.25);
    return { minY, maxY };
  }
  const pad = Math.max((hi - lo) * 0.12, hi * 0.05, 1);
  return { minY: Math.max(0, lo - pad), maxY: hi + pad };
}

function drawPlot(ctx, layout, plot, series, color, label) {
  ctx.strokeStyle = "#2a343d";
  ctx.fillStyle = "#8d9aa6";
  ctx.font = "11px IBM Plex Sans, Segoe UI, sans-serif";
  ctx.lineWidth = 1;

  for (const tick of niceTicks(plot.minY, plot.maxY, state.scale === "log")) {
    const y = yValue(tick, plot);
    ctx.beginPath();
    ctx.moveTo(layout.plotLeft, y);
    ctx.lineTo(layout.plotRight, y);
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(money(tick), layout.plotLeft - 8, y + 3);
  }

  ctx.save();
  ctx.translate(16, (plot.top + plot.bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = "center";
  ctx.fillStyle = color;
  ctx.fillText(label, 0, 0);
  ctx.restore();

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  series.forEach((point, index) => {
    const x = xValue(point.t, layout);
    const y = yValue(point.v, plot);
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function drawMarkers(ctx, plot, key) {
  const shown = new Set(visibleBets().map((bet) => bet.n));
  for (const bet of state.bets) {
    if (bet.t < state.layout.start || bet.t > state.layout.end) continue;
    const x = xValue(bet.t, state.layout);
    const y = yValue(bet[key], plot);
    const active = selectedBet() && selectedBet().n === bet.n;
    const dim = !shown.has(bet.n);
    ctx.beginPath();
    ctx.fillStyle = dim ? "#3a4650" : bet.won ? "#3dbe7a" : "#e05a4f";
    ctx.arc(x, y, active ? 6 : 3.8, 0, Math.PI * 2);
    ctx.fill();
    if (active) {
      ctx.strokeStyle = "#e7edf2";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    bet[`_${key}X`] = x;
    bet[`_${key}Y`] = y;
  }
}

function draw() {
  const { ctx, width, height } = resizeCanvas();
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#171d23";
  ctx.fillRect(0, 0, width, height);

  const range = viewRange();
  const layout = {
    plotLeft: 78,
    plotRight: width - 18,
    start: range.start,
    end: range.end,
  };
  layout.plotWidth = layout.plotRight - layout.plotLeft;

  const bankPlot = { top: 16, bottom: height - 42 };
  bankPlot.height = bankPlot.bottom - bankPlot.top;

  const inView = state.bets.filter((bet) => bet.t >= range.start && bet.t <= range.end);
  const bankValues =
    state.month === "year"
      ? [state.bank, ...state.bets.map((bet) => bet.bank)]
      : inView.flatMap((bet) => [bet.bankBefore, bet.bank]);
  Object.assign(bankPlot, plotBounds(bankValues));
  state.layout = { ...layout, bankPlot };
  for (const bet of state.bets) {
    bet._bankX = null;
    bet._bankY = null;
  }

  const bankSeries = [{ t: Math.max(range.start, YEAR_START), v: inView[0] ? inView[0].bankBefore : state.bank }];
  for (const bet of inView) bankSeries.push({ t: bet.t, v: bet.bank });

  drawPlot(ctx, layout, bankPlot, bankSeries, "#d4a017", "Bank ($)");
  drawMarkers(ctx, bankPlot, "bank");

  ctx.strokeStyle = "#2a343d";
  ctx.fillStyle = "#8d9aa6";
  ctx.font = "11px IBM Plex Sans, Segoe UI, sans-serif";
  if (state.month === "year") {
    for (let month = 0; month < 12; month += 1) {
      const t = Date.parse(`2026-${String(month + 1).padStart(2, "0")}-01T00:00:00.000Z`);
      const x = xValue(t, layout);
      ctx.beginPath();
      ctx.moveTo(x, bankPlot.top);
      ctx.lineTo(x, bankPlot.bottom);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillText(MONTHS[month], x + layout.plotWidth / 24, height - 16);
    }
  } else {
    const days = new Date(range.end).getUTCDate();
    for (let day = 1; day <= days; day += Math.max(1, Math.round(days / 8))) {
      const t = Date.parse(`2026-${String(state.month).padStart(2, "0")}-${String(day).padStart(2, "0")}T00:00:00.000Z`);
      const x = xValue(t, layout);
      ctx.beginPath();
      ctx.moveTo(x, bankPlot.top);
      ctx.lineTo(x, bankPlot.bottom);
      ctx.stroke();
      ctx.textAlign = "center";
      ctx.fillText(String(day), x, height - 16);
    }
  }

  ctx.fillStyle = "#8d9aa6";
  ctx.textAlign = "center";
  ctx.fillText(state.month === "year" ? "Date in 2026" : `${MONTHS[Number(state.month) - 1]} 2026`, (layout.plotLeft + layout.plotRight) / 2, height - 4);

  if (selectedBet() && selectedBet().t >= range.start && selectedBet().t <= range.end) {
    const x = xValue(selectedBet().t, layout);
    ctx.strokeStyle = "#8d9aa6";
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x, bankPlot.top);
    ctx.lineTo(x, bankPlot.bottom);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function nearestBet(mx, my) {
  let best = null;
  let bestDist = 16;
  for (const bet of visibleBets()) {
    if (bet._bankX == null) continue;
    const dist = Math.hypot(bet._bankX - mx, bet._bankY - my);
    if (dist < bestDist) {
      best = bet;
      bestDist = dist;
    }
  }
  if (best) return best;

  const layout = state.layout;
  if (!layout) return null;
  let nearestX = null;
  let nearestDx = 18;
  for (const bet of visibleBets()) {
    if (bet._bankX == null) continue;
    const dx = Math.abs(bet._bankX - mx);
    const inBand = my >= layout.bankPlot.top && my <= layout.bankPlot.bottom;
    if (inBand && dx < nearestDx) {
      nearestX = bet;
      nearestDx = dx;
    }
  }
  return nearestX;
}

function showTooltip(bet, mx, my) {
  if (!bet) {
    tooltip.hidden = true;
    return;
  }
  tooltip.hidden = false;
  tooltip.innerHTML = `
    <strong>#${bet.n} · ${bet.won ? "Win" : "Loss"} · ${bet.team}</strong>
    <div class="muted">${bet.date} · ${bet.tournament} · Map ${bet.mapNo}</div>
    <div>${bet.team} vs ${bet.opponent}</div>
    ${bet.legs ? `<div>${legsHtml(bet)}</div><div>Combined odds ${Number(bet.odds).toFixed(3)}</div>` : `<div>Odds ${Number(bet.odds).toFixed(3)} · ${state.strategies.find((s) => s.id === state.strategyId)?.draft ? "after the draft" : `minute ${bet.betMinute} · ${goldText(bet.goldAtSignal)}`}</div>`}
    ${bet.ratingGap ? `<div>Rated ${bet.ratingGap} points lower than ${bet.opponent}</div>` : ""}
    <div>Stake ${moneyExact(bet.stake)}</div>
    <div>Bank ${moneyExact(bet.bankBefore)} → ${moneyExact(bet.bank)}</div>
    ${overlapNote(bet) ? `<div class="muted">${overlapNote(bet)}</div>` : ""}
    <div>Next stake ${bet.nextStake != null ? moneyExact(bet.nextStake) : "—"}</div>
  `;
  const wrap = canvas.parentElement.getBoundingClientRect();
  const left = Math.min(Math.max(8, mx + 16), wrap.width - 330);
  const top = Math.max(8, my - 20);
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function setHover(bet) {
  state.hover = bet;
  renderDetail(selectedBet());
  renderTape();
  draw();
}

canvas.addEventListener("mousemove", (event) => {
  const rect = canvas.getBoundingClientRect();
  const mx = event.clientX - rect.left;
  const my = event.clientY - rect.top;
  const bet = nearestBet(mx, my);
  showTooltip(bet, mx, my);
  if ((bet && bet.n) !== (state.hover && state.hover.n)) setHover(bet);
});

canvas.addEventListener("mouseleave", () => {
  tooltip.hidden = true;
  setHover(null);
});

canvas.addEventListener("click", (event) => {
  const rect = canvas.getBoundingClientRect();
  const bet = nearestBet(event.clientX - rect.left, event.clientY - rect.top);
  state.pinned = bet;
  renderDetail(selectedBet());
  renderTape();
  draw();
});

tape.addEventListener("click", (event) => {
  const row = event.target.closest("[data-n]");
  if (!row) return;
  const bet = state.bets.find((item) => item.n === Number(row.dataset.n));
  state.pinned = bet;
  if (state.month !== "year") {
    state.month = String(Number(bet.date.slice(5, 7)));
    renderMonths();
  }
  renderDetail(bet);
  renderTape();
  draw();
  row.scrollIntoView({ block: "nearest" });
});

months.addEventListener("click", (event) => {
  const button = event.target.closest("[data-month]");
  if (!button) return;
  state.month = button.dataset.month;
  renderMonths();
  draw();
});

document.querySelectorAll("[data-scale]").forEach((button) => {
  button.addEventListener("click", () => {
    state.scale = button.dataset.scale;
    document.querySelectorAll("[data-scale]").forEach((el) => el.classList.toggle("active", el === button));
    draw();
  });
});

document.querySelectorAll("[data-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    state.filter = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((el) => el.classList.toggle("active", el === button));
    renderTape();
    draw();
  });
});

window.addEventListener("resize", draw);

function renderTabs() {
  const row = (label, list) => `<div class="tab-row"><span class="tab-label">${label}</span>${list
    .map((s) => `<button type="button" class="tab" role="tab" aria-selected="${s.id === state.strategyId}" data-strategy="${s.id}">${s.tab}</button>`)
    .join("")}</div>`;
  tabs.innerHTML = row("Main", state.strategies.filter((s) => !s.tuned && !s.rollover && !s.draft && !s.deep)) + row("Deep search, bank over 500%", state.strategies.filter((s) => s.deep)) + row("High odds from rolling winnings", state.strategies.filter((s) => s.rollover)) + row("After the draft", state.strategies.filter((s) => s.draft && !s.odds16)) + row("Odds above 1.60", state.strategies.filter((s) => s.odds16)) + row("Odds above 2", state.strategies.filter((s) => s.tuned && !s.draft));
}

function renderStrategy() {
  const strategy = state.strategies.find((s) => s.id === state.strategyId);
  state.bets = mergeBets({ bets: strategy.bets, path: strategy.runs[state.bank][state.stake][state.fee].path });
  state.hover = null;
  state.pinned = null;
  tooltip.hidden = true;
  document.getElementById("title").textContent = strategy.title;
  document.getElementById("rule").textContent = strategy.rule;
  document.querySelectorAll(".stakePct").forEach((el) => (el.textContent = `${state.stake}%`));
  document.getElementById("startBank").textContent = `$${state.bank.toLocaleString("en-US")}`;
  renderTabs();
  renderStats(strategy);
  renderMonths();
  renderTape();
  renderDetail(null);
  draw();
}

tabs.addEventListener("click", (event) => {
  const button = event.target.closest("[data-strategy]");
  if (!button) return;
  state.strategyId = button.dataset.strategy;
  state.month = "year";
  renderStrategy();
});

document.querySelectorAll("[data-fee]").forEach((button) => {
  button.addEventListener("click", () => {
    state.fee = button.dataset.fee;
    document.querySelectorAll("[data-fee]").forEach((el) => el.classList.toggle("active", el === button));
    renderStrategy();
  });
});

document.querySelectorAll("[data-stake]").forEach((button) => {
  button.addEventListener("click", () => {
    state.stake = Number(button.dataset.stake);
    document.querySelectorAll("[data-stake]").forEach((el) => el.classList.toggle("active", el === button));
    renderStrategy();
  });
});

document.querySelectorAll("[data-bank]").forEach((button) => {
  button.addEventListener("click", () => {
    state.bank = Number(button.dataset.bank);
    document.querySelectorAll("[data-bank]").forEach((el) => el.classList.toggle("active", el === button));
    renderStrategy();
  });
});

async function boot() {
  const response = await fetch("/api/strategies");
  if (!response.ok) {
    document.getElementById("title").textContent = "No strategy data. Run: node research/build-strategy-ui.js";
    return;
  }
  const payload = await response.json();
  state.strategies = payload.strategies;
  state.strategyId = state.strategies[0].id;
  renderStrategy();
}

boot();
