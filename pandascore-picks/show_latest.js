#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

/**
 * show_latest.js — latest PandaScore match for a league/serie
 *
 * IMPORTANT: PandaScore league ids ≠ OpenDota/Steam league ids.
 * OpenDota BLAST league 20208 → PandaScore BLAST Slam league 5319
 * Current BLAST Slam IX series ≈ 11187
 *
 * Usage:
 *   node pandascore-picks/show_latest.js
 *   node pandascore-picks/show_latest.js 5319
 *   node pandascore-picks/show_latest.js --serie 11187
 */

const ENV_PATH = path.join(__dirname, '.env');
const BASE = 'https://api.pandascore.co';
const DEFAULT_LEAGUE_ID = 5319; // BLAST Slam on PandaScore
const OPENDOTA_TO_PANDASCORE = {
  20208: 5319, // BLAST Slam
};

function loadEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const raw of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv(ENV_PATH);

function parseArgs(argv) {
  const serieIdx = argv.indexOf('--serie');
  if (serieIdx >= 0) {
    return { serieId: Number(argv[serieIdx + 1]), leagueId: null };
  }
  const raw = argv.find((a) => !a.startsWith('--'));
  let leagueId = raw != null ? Number(raw) : DEFAULT_LEAGUE_ID;
  if (OPENDOTA_TO_PANDASCORE[leagueId]) {
    console.log(
      `Note: ${leagueId} looks like OpenDota id → using PandaScore league ${OPENDOTA_TO_PANDASCORE[leagueId]}\n`
    );
    leagueId = OPENDOTA_TO_PANDASCORE[leagueId];
  }
  return { leagueId, serieId: null };
}

async function api(pathname, query = {}) {
  const token = process.env.PANDASCORE_TOKEN;
  if (!token) throw new Error('Set PANDASCORE_TOKEN in pandascore-picks/.env');

  const url = new URL(pathname.replace(/^\//, ''), BASE + '/');
  for (const [k, v] of Object.entries(query)) {
    if (v == null || v === '') continue;
    url.searchParams.set(k, String(v));
  }

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    throw new Error(`PandaScore ${res.status}: ${typeof data === 'string' ? data : JSON.stringify(data)}`);
  }
  return data;
}

function printMatch(m) {
  const teams = (m.opponents || []).map((o) => o.opponent?.name || '?');
  console.log('='.repeat(60));
  console.log(`match_id:  ${m.id}`);
  console.log(`name:      ${m.name}`);
  console.log(`status:    ${m.status}`);
  console.log(`begin_at:  ${m.begin_at || '?'}`);
  console.log(`teams:     ${teams.join(' vs ')}`);
  console.log(`serie_id:  ${m.serie_id || m.serie?.id || '?'}`);
  console.log(`league_id: ${m.league_id || m.league?.id || '?'}`);
  console.log('games:');
  for (const g of m.games || []) {
    console.log(
      `  game ${g.position}: id=${g.id} status=${g.status} winner=${g.winner?.id ?? '-'}`
    );
  }
}

async function main() {
  const { leagueId, serieId } = parseArgs(process.argv.slice(2));

  let matches;
  if (serieId) {
    console.log(`Serie ${serieId} — latest matches\n`);
    matches = await api(`/series/${serieId}/matches`, {
      sort: '-begin_at',
      'page[size]': 5,
    });
  } else {
    console.log(`League ${leagueId} — latest matches\n`);
    // Prefer current/recent finished with begin_at
    matches = await api(`/leagues/${leagueId}/matches`, {
      sort: '-begin_at',
      'page[size]': 20,
      'filter[status]': 'finished',
    });
    if (!Array.isArray(matches) || !matches.length) {
      matches = await api(`/leagues/${leagueId}/matches`, {
        sort: '-begin_at',
        'page[size]': 10,
      });
    }
  }

  if (!Array.isArray(matches) || !matches.length) {
    console.log('No matches found.');
    return;
  }

  // Prefer matches that actually started
  const withTime = matches.filter((m) => m.begin_at);
  const list = (withTime.length ? withTime : matches).slice(0, 3);

  console.log(`Showing ${list.length} match(es):\n`);
  for (const m of list) printMatch(m);

  const running = await api('/matches/running', {
    'filter[league_id]': leagueId || undefined,
    'page[size]': 5,
  }).catch(() => []);

  if (Array.isArray(running) && running.length) {
    console.log('\nCurrently running:');
    for (const m of running) printMatch(m);
  } else {
    console.log('\nNo running matches right now.');
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
