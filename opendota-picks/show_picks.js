#!/usr/bin/env node

/**
 * show_picks.js — fetch an OpenDota match URL/id and print each team's hero picks
 *
 * Usage:
 *   node opendota-picks/show_picks.js https://api.opendota.com/api/matches/9109105100
 *   node opendota-picks/show_picks.js 9109105100
 */

const BASE = 'https://api.opendota.com/api';

function parseMatchId(input) {
  if (!input) return null;
  const trimmed = String(input).trim();
  const fromUrl = trimmed.match(/\/matches\/(\d+)/i);
  if (fromUrl) return fromUrl[1];
  if (/^\d+$/.test(trimmed)) return trimmed;
  return null;
}

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`${url} → ${res.status}`);
  }
  return res.json();
}

async function loadHeroMap() {
  try {
    const heroes = await fetchJson(`${BASE}/heroes`);
    return Object.fromEntries(heroes.map((h) => [h.id, h.localized_name]));
  } catch (err) {
    console.warn('Could not load hero names:', err.message);
    return {};
  }
}

function heroName(id, heroMap) {
  return heroMap[id] || `Hero(${id})`;
}

function picksFromDraft(match) {
  const radiant = [];
  const dire = [];
  for (const pb of match.picks_bans || []) {
    if (!pb.is_pick) continue;
    if (pb.team === 0) radiant.push(pb.hero_id);
    else if (pb.team === 1) dire.push(pb.hero_id);
  }
  return { radiant, dire };
}

function picksFromPlayers(match) {
  const radiant = [];
  const dire = [];
  for (const p of match.players || []) {
    if (!p.hero_id) continue;
    const slot = p.player_slot;
    const isRadiant = p.isRadiant != null ? p.isRadiant : slot < 128;
    if (isRadiant) radiant.push({ hero_id: p.hero_id, name: p.name || p.personaname || null });
    else dire.push({ hero_id: p.hero_id, name: p.name || p.personaname || null });
  }
  return { radiant, dire };
}

function printSide(label, teamName, heroIds, heroMap, players) {
  console.log(`${label}: ${teamName || '?'}`);
  if (players?.length) {
    for (const p of players) {
      const who = p.name ? ` (${p.name})` : '';
      console.log(`  - ${heroName(p.hero_id, heroMap)}${who}`);
    }
  } else {
    for (const id of heroIds) {
      console.log(`  - ${heroName(id, heroMap)}`);
    }
  }
  if (!heroIds.length && !players?.length) {
    console.log('  (no picks yet)');
  }
}

async function main() {
  const input = process.argv[2];
  const matchId = parseMatchId(input);
  if (!matchId) {
    console.error('Usage: node opendota-picks/show_picks.js <opendota-match-url-or-id>');
    process.exit(1);
  }

  const url = `${BASE}/matches/${matchId}`;
  console.log(`Fetching ${url}\n`);

  const [match, heroMap] = await Promise.all([fetchJson(url), loadHeroMap()]);

  const radiantName = match.radiant_name || match.radiant_team?.name || 'Radiant';
  const direName = match.dire_name || match.dire_team?.name || 'Dire';

  const draft = picksFromDraft(match);
  const byPlayers = picksFromPlayers(match);

  // Prefer draft order if present; fall back to player heroes
  const usePlayers = draft.radiant.length === 0 && draft.dire.length === 0;

  console.log(`match_id: ${match.match_id}`);
  console.log(`league:   ${match.league?.name || match.leagueid || '?'}`);
  if (match.radiant_win != null) {
    console.log(`winner:   ${match.radiant_win ? radiantName : direName}`);
  }
  console.log('');

  if (usePlayers) {
    printSide(
      'Radiant',
      radiantName,
      byPlayers.radiant.map((p) => p.hero_id),
      heroMap,
      byPlayers.radiant
    );
    console.log('');
    printSide(
      'Dire',
      direName,
      byPlayers.dire.map((p) => p.hero_id),
      heroMap,
      byPlayers.dire
    );
  } else {
    printSide('Radiant', radiantName, draft.radiant, heroMap);
    console.log('');
    printSide('Dire', direName, draft.dire, heroMap);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
