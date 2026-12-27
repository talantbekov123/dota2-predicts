const form = document.getElementById("controls");
const algorithmEl = document.getElementById("algorithm");
const matchFileEl = document.getElementById("matchFile");
const statusEl = document.getElementById("status");
const summaryEl = document.getElementById("summary");
const rowsEl = document.getElementById("rows");

function money(value) {
  return `$${Number(value).toFixed(2)}`;
}

function fillSelect(select, values, selected) {
  select.innerHTML = values.map((value) => `<option value="${value}">${value}</option>`).join("");
  if (selected) select.value = selected;
}

async function loadMeta() {
  const response = await fetch("/api/meta");
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Failed to load meta");
  fillSelect(algorithmEl, payload.algorithms, payload.defaultAlgorithm);
  fillSelect(matchFileEl, payload.matchFiles, payload.defaultMatchFile);
}

function renderSummary(payload) {
  summaryEl.innerHTML = `
    <article class="card"><span>Win rate</span><strong>${(payload.winRate * 100).toFixed(1)}%</strong></article>
    <article class="card"><span>Bets</span><strong>${payload.hits}/${payload.decided}</strong></article>
    <article class="card"><span>Abstain</span><strong>${payload.abstain}</strong></article>
    <article class="card"><span>Profit</span><strong class="${payload.profit >= 0 ? "win" : "loss"}">${money(payload.profit)}</strong></article>
    <article class="card"><span>Bank</span><strong>${money(payload.startBank)} → ${money(payload.endBank)}</strong></article>
  `;
}

function renderRows(payload) {
  rowsEl.innerHTML = payload.rows
    .map((row) => {
      if (row.status === "missing") {
        return `<tr><td>${row.id}</td><td colspan="6" class="muted">missing</td></tr>`;
      }
      const odds = row.odds ? `${row.odds.radiant} / ${row.odds.dire}` : "n/a";
      const resultClass = row.status === "win" ? "win" : row.status === "loss" ? "loss" : "muted";
      return `<tr>
        <td>${row.id}</td>
        <td>${row.radiant || ""} vs ${row.dire || ""}</td>
        <td>${row.pickName || "abstain"}</td>
        <td>${odds}</td>
        <td class="${resultClass}">${row.status}</td>
        <td class="${resultClass}">${row.profit != null ? money(row.profit) : "—"}</td>
        <td>${row.bank != null ? money(row.bank) : "—"}</td>
      </tr>`;
    })
    .join("");
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  statusEl.textContent = "Running strategy...";
  try {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        algorithm: algorithmEl.value,
        matchFile: matchFileEl.value,
        bank: Number(document.getElementById("bank").value) || 1000,
        stakePct: (Number(document.getElementById("stakePct").value) || 5) / 100,
      }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Run failed");
    renderSummary(payload);
    renderRows(payload);
    statusEl.textContent = `${payload.algorithm} on ${payload.matchFile}: ${payload.hits}/${payload.decided}`;
  } catch (error) {
    statusEl.textContent = `Error: ${error.message}`;
  }
});

loadMeta().catch((error) => {
  statusEl.textContent = `Error: ${error.message}`;
});

const comebackStatusEl = document.getElementById("comebackStatus");
const comebackSummaryEl = document.getElementById("comebackSummary");
const comebackMatchesEl = document.getElementById("comebackMatches");
const matchCountEl = document.getElementById("matchCount");
const matchFiltersEl = document.getElementById("matchFilters");
const runComebackBtn = document.getElementById("runComeback");
let latestComeback = null;
let matchFilter = "all";
let funnelChart;
let rateChart;
let comebackPoll;

function pct(value) {
  return value == null ? "n/a" : `${(value * 100).toFixed(1)}%`;
}

function oddsText(value) {
  return value == null ? "n/a" : Number(value).toFixed(3);
}

function matchPassesFilter(row) {
  if (matchFilter === "pinnacle") return Boolean(row.hasHistory);
  if (matchFilter === "favorite") return Boolean(row.favorite);
  if (matchFilter === "drift") return Boolean(row.drifted);
  return true;
}

function matchBadges(row) {
  const badges = [];
  if (!row.hasHistory) badges.push('<span class="badge">no Pinnacle line</span>');
  if (row.favorite) badges.push('<span class="badge">fav ≤ 1.35</span>');
  if (row.drifted) badges.push('<span class="badge">drifted to 2+</span>');
  if (row.favoriteWon === true) badges.push('<span class="badge win">favorite won</span>');
  if (row.favoriteWon === false) badges.push('<span class="badge loss">favorite lost</span>');
  if (row.winnerName) badges.push(`<span class="badge">winner ${row.winnerName}</span>`);
  return badges.join("");
}

function renderMatchCards(result) {
  const rows = (result.rows || []).filter(matchPassesFilter);
  matchCountEl.textContent = `${rows.length} match(es) shown · ${(result.rows || []).length} used in this scan`;
  comebackMatchesEl.innerHTML = rows.length
    ? rows
        .map((row) => {
          const cardClass = row.drifted ? "drift" : row.favorite ? "favorite" : "";
          const start = row.start ? new Date(row.start).toLocaleString() : "n/a";
          return `<article class="match-card ${cardClass}" data-id="${row.fixtureId}">
            <div class="match-top">
              <div>
                <div class="match-title">${row.team1} vs ${row.team2}</div>
                <div class="match-meta">${row.tournament || "Dota 2"} · ${start}</div>
              </div>
              <div class="badges">${matchBadges(row)}</div>
            </div>
            <div class="odds-row">
              <div class="odds-box"><span>${row.team1} close</span><strong>${oddsText(row.close1)}</strong></div>
              <div class="odds-box"><span>${row.team2} close</span><strong>${oddsText(row.close2)}</strong></div>
              <div class="odds-box"><span>${row.team1} live max</span><strong>${oddsText(row.liveMax1)}</strong></div>
              <div class="odds-box"><span>${row.team2} live max</span><strong>${oddsText(row.liveMax2)}</strong></div>
            </div>
            <div class="match-detail">
              Fixture ${row.fixtureId}<br />
              Favorite: ${row.favoriteName || "none"} · close ${oddsText(row.favoriteClose)} · live max ${oddsText(row.favoriteLiveMax)}<br />
              Live points: ${row.livePoints || 0} · Winner: ${row.winnerName || "n/a"}
            </div>
          </article>`;
        })
        .join("")
    : `<p class="hint">No matches in this filter.</p>`;
}

function renderComeback(result) {
  if (!result?.summary) return;
  latestComeback = result;
  const s = result.summary;
  comebackSummaryEl.innerHTML = `
    <article class="card"><span>Favorites analyzed</span><strong>${s.favorites135}</strong></article>
    <article class="card"><span>Fixtures checked</span><strong>${s.scanned}</strong></article>
    <article class="card"><span>Favorite win rate</span><strong>${pct(s.favoriteWinRate)}</strong></article>
    <article class="card"><span>Drifted to 2+</span><strong>${s.driftedTo2}</strong></article>
    <article class="card"><span>Won after drift</span><strong>${s.driftWins}/${s.driftWins + s.driftLosses} · ${pct(s.comebackWinRate)}</strong></article>
  `;

  renderMatchCards(result);

  if (funnelChart) funnelChart.destroy();
  if (rateChart) rateChart.destroy();
  funnelChart = new Chart(document.getElementById("funnelChart"), {
    type: "bar",
    data: {
      labels: ["Favorites", "Drifted to 2+", "Fav won after drift"],
      datasets: [{
        label: "Matches",
        data: [s.favorites135, s.driftedTo2, s.driftWins],
        backgroundColor: ["#64748b", "#38bdf8", "#fbbf24", "#fb7185", "#4ade80"],
      }],
    },
    options: {
      plugins: { legend: { display: false }, title: { display: true, text: "Comeback funnel", color: "#e8edf5" } },
      scales: {
        x: { ticks: { color: "#c5d0e0" } },
        y: { ticks: { color: "#c5d0e0" }, beginAtZero: true },
      },
    },
  });
  rateChart = new Chart(document.getElementById("rateChart"), {
    type: "bar",
    data: {
      labels: ["Favorite win rate", "Early trouble (drift to 2+)", "Comeback win rate"],
      datasets: [{
        label: "Rate",
        data: [
          (s.favoriteWinRate || 0) * 100,
          (s.earlyTroubleRate || 0) * 100,
          (s.comebackWinRate || 0) * 100,
        ],
        backgroundColor: ["#38bdf8", "#fb7185", "#4ade80"],
      }],
    },
    options: {
      plugins: { legend: { display: false }, title: { display: true, text: "Rates %", color: "#e8edf5" } },
      scales: {
        x: { ticks: { color: "#c5d0e0" } },
        y: { ticks: { color: "#c5d0e0" }, beginAtZero: true, max: 100 },
      },
    },
  });
}

async function refreshComeback() {
  const response = await fetch("/api/comeback");
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Failed to load comeback scan");
  if (payload.job?.error) {
    comebackStatusEl.textContent = `Error: ${payload.job.error}`;
  } else if (payload.job?.running) {
    const p = payload.job.progress || {};
    comebackStatusEl.textContent = p.message || "Scanning Pinnacle history...";
  } else if (payload.result) {
    const s = payload.result.summary;
    comebackStatusEl.textContent = `Last scan ${payload.result.generatedAt}: ${s.driftWins}/${s.driftedTo2} favorites won after drifting to 2+`;
    renderComeback(payload.result);
  }
  return payload;
}

runComebackBtn.addEventListener("click", async () => {
  comebackStatusEl.textContent = "Scanning until 50 valid 1.35 favorites...";
  try {
    const response = await fetch("/api/comeback/run", { method: "POST" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Scan failed to start");
    if (comebackPoll) clearInterval(comebackPoll);
    comebackPoll = setInterval(async () => {
      const latest = await refreshComeback();
      if (!latest.job?.running) {
        clearInterval(comebackPoll);
        comebackPoll = null;
      }
    }, 1500);
  } catch (error) {
    comebackStatusEl.textContent = `Error: ${error.message}`;
  }
});

matchFiltersEl.addEventListener("click", (event) => {
  const button = event.target.closest(".filter");
  if (!button) return;
  matchFilter = button.dataset.filter;
  matchFiltersEl.querySelectorAll(".filter").forEach((item) => {
    item.classList.toggle("active", item === button);
  });
  if (latestComeback) renderMatchCards(latestComeback);
});

comebackMatchesEl.addEventListener("click", (event) => {
  const card = event.target.closest(".match-card");
  if (card) card.classList.toggle("open");
});

refreshComeback().catch((error) => {
  comebackStatusEl.textContent = `Error: ${error.message}`;
});
