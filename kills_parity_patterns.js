const fs = require('fs');
const path = require('path');

/**
 * kills_parity_patterns.js — ищем, есть ли реальная закономерность в том,
 * чётный или нечётный получается суммарный килл-счёт карты (radiant_score
 * + dire_score), и насколько она сильнее честной монетки (50/50).
 *
 * Проверяем по очереди:
 *   1. Базовая частота чёт/нечет по всем матчам в кэше.
 *   2. По продолжительности карты (duration) — короткие/средние/длинные.
 *   3. По разрыву в киллах (blowout vs close game).
 *   4. По коэффициентам букмекера (odds-cache.json) — явный фаворит vs
 *      равная игра.
 *   5. Автокорреляция чётности между играми ОДНОЙ серии (game N → game N+1).
 *
 * Для каждого разреза считаем z-score отклонения от 50% (или от базовой
 * частоты), чтобы отличить реальный сдвиг от шума на малой выборке.
 *
 * Usage:
 *   node kills_parity_patterns.js
 */

const MATCH_CACHE_PATH = path.join(__dirname, 'matches-cache.json');
const ODDS_CACHE_PATH = path.join(__dirname, 'odds-cache.json');

function loadJson(p, fallback) {
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function totalKills(m) {
  return (Number(m.radiant_score) || 0) + (Number(m.dire_score) || 0);
}

function isEven(n) {
  return n % 2 === 0;
}

/** z-критерий для доли p1 (n1 наблюдений) против базовой доли p0 */
function zAgainst(p0, p1, n1) {
  if (n1 === 0) return 0;
  const se = Math.sqrt((p0 * (1 - p0)) / n1);
  return se === 0 ? 0 : (p1 - p0) / se;
}

function pct(n, d) {
  return d === 0 ? 'n/a' : `${((n / d) * 100).toFixed(1)}%`;
}

function reportBucket(label, evenCount, total, baseRate) {
  const rate = total ? evenCount / total : 0;
  const z = zAgainst(baseRate, rate, total);
  const flag = Math.abs(z) >= 1.96 ? '  <-- |z|>=1.96 (p<0.05)' : '';
  console.log(
    `  ${label.padEnd(28)} n=${String(total).padEnd(5)} even=${pct(evenCount, total).padEnd(7)} z=${z.toFixed(2)}${flag}`
  );
}

function main() {
  const cache = loadJson(MATCH_CACHE_PATH, {});
  const oddsCache = loadJson(ODDS_CACHE_PATH, {});

  const matches = Object.values(cache).filter(
    (m) => m && m.radiant_score != null && m.dire_score != null && m.duration
  );

  // ---------- 1. Базовая частота ----------
  const totalN = matches.length;
  const evenN = matches.filter((m) => isEven(totalKills(m))).length;
  const baseRate = evenN / totalN;
  console.log('========== 1. Базовая частота (все карты) ==========');
  console.log(`n=${totalN}  even=${pct(evenN, totalN)}  odd=${pct(totalN - evenN, totalN)}`);
  console.log(
    `z против честных 50/50: ${zAgainst(0.5, baseRate, totalN).toFixed(2)} ${
      Math.abs(zAgainst(0.5, baseRate, totalN)) >= 1.96 ? '(значимо!)' : '(в пределах шума)'
    }`
  );

  // ---------- 2. По продолжительности карты ----------
  console.log('\n========== 2. По длительности карты ==========');
  const durations = matches.map((m) => m.duration).sort((a, b) => a - b);
  const q1 = durations[Math.floor(durations.length / 3)];
  const q2 = durations[Math.floor((durations.length * 2) / 3)];
  const short = matches.filter((m) => m.duration <= q1);
  const mid = matches.filter((m) => m.duration > q1 && m.duration <= q2);
  const long = matches.filter((m) => m.duration > q2);
  for (const [label, arr] of [
    [`короткие (<=${Math.round(q1 / 60)}мин)`, short],
    [`средние (${Math.round(q1 / 60)}-${Math.round(q2 / 60)}мин)`, mid],
    [`длинные (>${Math.round(q2 / 60)}мин)`, long],
  ]) {
    const ev = arr.filter((m) => isEven(totalKills(m))).length;
    reportBucket(label, ev, arr.length, baseRate);
  }

  // ---------- 3. Разгром vs равная игра ----------
  console.log('\n========== 3. Разрыв в киллах (blowout vs close) ==========');
  const margin = (m) => Math.abs((Number(m.radiant_score) || 0) - (Number(m.dire_score) || 0));
  const close = matches.filter((m) => margin(m) <= 5);
  const mild = matches.filter((m) => margin(m) > 5 && margin(m) <= 15);
  const blowout = matches.filter((m) => margin(m) > 15);
  for (const [label, arr] of [
    ['близкая (margin<=5)', close],
    ['средняя (5<margin<=15)', mild],
    ['разгром (margin>15)', blowout],
  ]) {
    const ev = arr.filter((m) => isEven(totalKills(m))).length;
    reportBucket(label, ev, arr.length, baseRate);
  }

  // ---------- 4. По коэффициентам букмекера ----------
  console.log('\n========== 4. По коэффициентам (где есть odds) ==========');
  const withOdds = matches
    .map((m) => {
      const o = oddsCache[String(m.match_id)];
      if (!o || !o.odds) return null;
      const favProb = Math.max(o.odds.impliedProb.radiant, o.odds.impliedProb.dire);
      return { m, favProb };
    })
    .filter(Boolean);
  console.log(`(матчей с коэффициентами: ${withOdds.length})`);
  const oddsBaseEven = withOdds.filter((x) => isEven(totalKills(x.m))).length;
  const oddsBaseRate = withOdds.length ? oddsBaseEven / withOdds.length : baseRate;
  const evenFav = withOdds.filter((x) => x.favProb <= 0.6);
  const midFav = withOdds.filter((x) => x.favProb > 0.6 && x.favProb <= 0.75);
  const heavyFav = withOdds.filter((x) => x.favProb > 0.75);
  for (const [label, arr] of [
    ['равная игра (фаворит<=60%)', evenFav],
    ['умеренный фаворит (60-75%)', midFav],
    ['явный фаворит (>75%)', heavyFav],
  ]) {
    const ev = arr.filter((x) => isEven(totalKills(x.m))).length;
    reportBucket(label, ev, arr.length, oddsBaseRate);
  }

  // ---------- 5. Автокорреляция чётности внутри серии ----------
  console.log('\n========== 5. Чётность game N -> game N+1 в одной серии ==========');
  const bySeries = new Map();
  for (const m of matches) {
    if (!m.series_id || !m.series_type) continue; // только реальные Bo3/Bo5
    if (!bySeries.has(m.series_id)) bySeries.set(m.series_id, []);
    bySeries.get(m.series_id).push(m);
  }
  let pairs = 0;
  let sameParity = 0;
  for (const games of bySeries.values()) {
    games.sort((a, b) => a.start_time - b.start_time);
    for (let i = 0; i < games.length - 1; i++) {
      pairs += 1;
      const p1 = isEven(totalKills(games[i]));
      const p2 = isEven(totalKills(games[i + 1]));
      if (p1 === p2) sameParity += 1;
    }
  }
  console.log(`пар (game_i, game_i+1) внутри серий: ${pairs}`);
  console.log(
    `совпадает чётность у соседних карт: ${pct(sameParity, pairs)} (случайно должно быть ~50%)`
  );
  console.log(`z против 50%: ${zAgainst(0.5, sameParity / pairs, pairs).toFixed(2)}`);

  console.log('\n========== Вывод ==========');
  console.log(
    'Любая строка с |z| >= 1.96 — потенциально значимое отклонение (p<0.05).\n' +
      'Если таких строк нет — устойчивой закономерности для чёт/нечет в этих\n' +
      'данных не нашлось, и предсказывать лучше 50/50 нечем.'
  );
}

main();
