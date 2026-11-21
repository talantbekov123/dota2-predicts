const fs = require('fs');
const path = require('path');

/**
 * bo3_kills_report.js — суммарные киллы (обе команды) по каждой карте,
 * сгруппированные по Bo3-сериям, для выбранных турниров.
 *
 * Берёт матчи из matches-cache.json (должны быть уже затянуты через
 * meta.js / fetch_last_n_matches.js — нужны radiant_score/dire_score).
 *
 * Usage:
 *   node bo3_kills_report.js
 */

const MATCH_CACHE_PATH = path.join(__dirname, 'matches-cache.json');

// Турниры, по которым строим отчёт
const LEAGUE_IDS = {
  19099: 'BLAST SLAM VI',
  19435: 'PGL Wallachia Season 7',
  19543: 'PGL Wallachia Season 8',
  19656: '1win Essence I',
};

const BO3_SERIES_TYPE = 1; // OpenDota: 0 = без серии (Bo1), 1 = Bo3, 2 = Bo5

function loadMatchCache() {
  if (!fs.existsSync(MATCH_CACHE_PATH)) {
    throw new Error(`Кэш не найден: ${MATCH_CACHE_PATH}. Сначала запусти meta.js`);
  }
  return JSON.parse(fs.readFileSync(MATCH_CACHE_PATH, 'utf8'));
}

function teamName(match, side) {
  return match[`${side}_name`] || match[`${side}_team`]?.name || '?';
}

function totalKills(match) {
  const r = Number(match.radiant_score) || 0;
  const d = Number(match.dire_score) || 0;
  return r + d;
}

function main() {
  const cache = loadMatchCache();
  const wantLeagues = new Set(Object.keys(LEAGUE_IDS).map(Number));

  // Только Bo3-серии нужных турниров
  const matches = Object.values(cache).filter(
    (m) => m && wantLeagues.has(m.leagueid) && m.series_type === BO3_SERIES_TYPE
  );

  // Группируем карты по series_id
  const bySeries = new Map();
  for (const m of matches) {
    const sid = m.series_id;
    if (!bySeries.has(sid)) bySeries.set(sid, []);
    bySeries.get(sid).push(m);
  }

  // Сортируем карты внутри серии по времени старта (game 1, game 2, game 3)
  for (const games of bySeries.values()) {
    games.sort((a, b) => a.start_time - b.start_time);
  }

  // Серии сортируем по турниру, затем по дате первой карты
  const series = [...bySeries.entries()].sort((a, b) => {
    const g1 = a[1][0];
    const g2 = b[1][0];
    if (g1.leagueid !== g2.leagueid) return g1.leagueid - g2.leagueid;
    return g1.start_time - g2.start_time;
  });

  let currentLeague = null;
  let totalSeries = 0;
  let totalGames = 0;

  // Чётность total kills game 1 / game 2 внутри серии
  let game1EvenCount = 0;
  let game1EvenGame2OddCount = 0;
  let game1EvenGame2EvenCount = 0;
  let game1OddCount = 0;

  for (const [seriesId, games] of series) {
    const leagueid = games[0].leagueid;
    if (leagueid !== currentLeague) {
      currentLeague = leagueid;
      console.log(`\n########## ${LEAGUE_IDS[leagueid]} (leagueid ${leagueid}) ##########`);
    }

    const g0 = games[0];
    const teamA = teamName(g0, 'radiant');
    const teamB = teamName(g0, 'dire');
    const dateStr = new Date(g0.start_time * 1000).toISOString().slice(0, 10);

    console.log(
      `\n--- Bo3: ${teamA} vs ${teamB}  (series_id ${seriesId}, ${dateStr}, карт: ${games.length}) ---`
    );

    games.forEach((m, i) => {
      const r = teamName(m, 'radiant');
      const d = teamName(m, 'dire');
      const rs = Number(m.radiant_score) || 0;
      const ds = Number(m.dire_score) || 0;
      const total = rs + ds;
      const parity = total % 2 === 0 ? 'even' : 'odd';
      console.log(
        `  Game ${i + 1}  match_id=${m.match_id}  ${r} ${rs} - ${ds} ${d}  →  total kills: ${total} (${parity})`
      );
    });

    console.log('----------------------------------------');

    // Чётность: game 1 всегда есть; game 2 есть у любой нормальной Bo3-серии
    // (кроме редких технических случаев с одной картой — пропускаем их здесь)
    const game1Total = totalKills(games[0]);
    const game1Even = game1Total % 2 === 0;
    if (game1Even) game1EvenCount += 1;
    else game1OddCount += 1;

    if (games.length >= 2) {
      const game2Total = totalKills(games[1]);
      const game2Even = game2Total % 2 === 0;
      if (game1Even && !game2Even) game1EvenGame2OddCount += 1;
      if (game1Even && game2Even) game1EvenGame2EvenCount += 1;
    }

    totalSeries += 1;
    totalGames += games.length;
  }

  console.log(`\nГотово: серий (Bo3) = ${totalSeries}, карт всего = ${totalGames}`);
  console.log('\n========== Чётность total kills (game 1 / game 2) ==========');
  console.log(`Game 1 — чётный тотал:            ${game1EvenCount} из ${totalSeries}`);
  console.log(`Game 1 — нечётный тотал:          ${game1OddCount} из ${totalSeries}`);
  console.log(
    `Game 1 чётный И Game 2 нечётный:  ${game1EvenGame2OddCount} из ${totalSeries}`
  );
  console.log(
    `Game 1 чётный И Game 2 чётный:    ${game1EvenGame2EvenCount} из ${totalSeries}`
  );
}

main();
