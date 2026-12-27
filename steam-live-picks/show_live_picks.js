#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

/**
 * show_live_picks.js — live Dota league hero picks via Steam GetLiveLeagueGames
 *
 * Usage:
 *   node steam-live-picks/show_live_picks.js
 *   node steam-live-picks/show_live_picks.js 9109214662
 *   node steam-live-picks/show_live_picks.js "https://api.steampowered.com/IDOTA2Match_570/GetLiveLeagueGames/v1/?key=..."
 *
 * Needs STEAM_API_KEY in steam-live-picks/.env
 */

const ENV_PATH = path.join(__dirname, '.env');
const OPENDOTA_HEROES = 'https://api.opendota.com/api/heroes';
const STEAM_LIVE =
  'https://api.steampowered.com/IDOTA2Match_570/GetLiveLeagueGames/v1/';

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

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.json();
}

async function loadHeroMap() {
  try {
    const heroes = await fetchJson(OPENDOTA_HEROES);
    return Object.fromEntries(heroes.map((h) => [h.id, h.localized_name]));
  } catch (err) {
    console.warn('Could not load hero names:', err.message);
    return {};
  }
}

function heroName(id, heroMap) {
  if (!id) return '(not picked)';
  return heroMap[id] || `Hero(${id})`;
}

function parseArgs(argv) {
  const raw = argv[0] || '';
  if (!raw) return { matchId: null, url: null };

  if (/^https?:\/\//i.test(raw)) {
    const u = new URL(raw);
    return {
      matchId: u.searchParams.get('match_id'),
      url: raw,
    };
  }

  if (/^\d+$/.test(raw)) return { matchId: raw, url: null };
  return { matchId: null, url: null };
}

function buildLiveUrl(matchId) {
  const key = process.env.STEAM_API_KEY;
  if (!key) {
    throw new Error(
      'No STEAM_API_KEY. Copy steam-live-picks/.env.example → .env and set the key.'
    );
  }
  const u = new URL(STEAM_LIVE);
  u.searchParams.set('key', key);
  if (matchId) u.searchParams.set('match_id', matchId);
  return u.toString();
}

function picksForSide(game, side) {
  // Prefer scoreboard.picks (draft), else scoreboard.players, else top-level players
  const board = game.scoreboard?.[side];
  if (board?.picks?.length) {
    return board.picks.map((p) => p.hero_id).filter(Boolean);
  }
  if (board?.players?.length) {
    return board.players.map((p) => p.hero_id).filter((id) => id > 0);
  }

  const teamCode = side === 'radiant' ? 0 : 1;
  return (game.players || [])
    .filter((p) => p.team === teamCode && p.hero_id > 0)
    .map((p) => p.hero_id);
}

function printGame(game, heroMap) {
  const radiant = game.radiant_team?.team_name || 'Radiant';
  const dire = game.dire_team?.team_name || 'Dire';
  const duration = game.scoreboard?.duration;
  const mins =
    duration != null ? `${Math.floor(duration / 60)}:${String(Math.floor(duration % 60)).padStart(2, '0')}` : '?';

  console.log('='.repeat(60));
  console.log(`match_id: ${game.match_id}`);
  console.log(`league_id: ${game.league_id}`);
  console.log(`series: ${radiant} ${game.radiant_series_wins ?? 0} - ${game.dire_series_wins ?? 0} ${dire}`);
  console.log(`clock: ${mins}  spectators: ${game.spectators ?? 0}  delay: ${game.stream_delay_s ?? '?'}s`);
  console.log('');

  const radiantPicks = picksForSide(game, 'radiant');
  const direPicks = picksForSide(game, 'dire');

  console.log(`Radiant: ${radiant}`);
  if (!radiantPicks.length) console.log('  (no picks yet)');
  else for (const id of radiantPicks) console.log(`  - ${heroName(id, heroMap)}`);

  console.log('');
  console.log(`Dire: ${dire}`);
  if (!direPicks.length) console.log('  (no picks yet)');
  else for (const id of direPicks) console.log(`  - ${heroName(id, heroMap)}`);

  console.log('');
}

async function main() {
  const { matchId, url: argUrl } = parseArgs(process.argv.slice(2));

  let fetchUrl = argUrl;
  if (fetchUrl) {
    // If URL has no key, inject from .env
    const u = new URL(fetchUrl);
    if (!u.searchParams.get('key')) {
      if (!process.env.STEAM_API_KEY) {
        throw new Error('URL has no key and STEAM_API_KEY is missing in .env');
      }
      u.searchParams.set('key', process.env.STEAM_API_KEY);
      fetchUrl = u.toString();
    }
  } else {
    fetchUrl = buildLiveUrl(matchId);
  }

  // Never print the full key
  const safe = fetchUrl.replace(/key=[^&]+/i, 'key=***');
  console.log(`Fetching ${safe}\n`);

  const [payload, heroMap] = await Promise.all([
    fetchJson(fetchUrl),
    loadHeroMap(),
  ]);

  let games = payload?.result?.games || [];
  if (matchId) {
    games = games.filter((g) => String(g.match_id) === String(matchId));
  }

  if (!games.length) {
    console.log('No live league games found (or match_id not live).');
    return;
  }

  // Prefer games that already have picks
  games.sort((a, b) => {
    const ap = picksForSide(a, 'radiant').length + picksForSide(a, 'dire').length;
    const bp = picksForSide(b, 'radiant').length + picksForSide(b, 'dire').length;
    return bp - ap;
  });

  console.log(`Live games: ${games.length}\n`);
  for (const game of games.slice(0, 15)) {
    printGame(game, heroMap);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
