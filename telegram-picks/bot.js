#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { loadPicks, savePicks, formatPicks, emptyPicks } = require('./store');

/**
 * Telegram bot — set Radiant/Dire hero picks from chat
 *
 * Usage:
 *   cd telegram-picks && node bot.js
 *
 * In Telegram:
 *   /picks
 *   /radiant Brewmaster, Grimstroke, Tiny, AA, Clinkz
 *   /dire Slark, WD, DK, Beastmaster, Weaver
 *   /set
 *   Radiant: Brewmaster, Grimstroke, Tiny, Ancient Apparition, Clinkz
 *   Dire: Slark, Witch Doctor, Dragon Knight, Beastmaster, Weaver
 *   /note 1win vs PARIVISION game 2
 *   /clear
 *   /chatid
 */

const ENV_PATH = path.join(__dirname, '.env');
const API = 'https://api.telegram.org';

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

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const ALLOWED_CHAT = process.env.TELEGRAM_CHAT_ID
  ? String(process.env.TELEGRAM_CHAT_ID)
  : null;

if (!TOKEN) {
  console.error('Set TELEGRAM_BOT_TOKEN in telegram-picks/.env');
  process.exit(1);
}

function splitHeroes(text) {
  return String(text || '')
    .split(/[,;\n|/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseSetBlock(text) {
  const radiant = [];
  const dire = [];
  let mode = null;
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const rad = line.match(/^radiant\s*[:\-]\s*(.*)$/i);
    const dir = line.match(/^dire\s*[:\-]\s*(.*)$/i);
    if (rad) {
      mode = 'radiant';
      radiant.push(...splitHeroes(rad[1]));
      continue;
    }
    if (dir) {
      mode = 'dire';
      dire.push(...splitHeroes(dir[1]));
      continue;
    }
    if (mode === 'radiant') radiant.push(...splitHeroes(line));
    else if (mode === 'dire') dire.push(...splitHeroes(line));
  }
  return { radiant, dire };
}

async function tg(method, body) {
  const res = await fetch(`${API}/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.ok) {
    throw new Error(`${method}: ${data.description || JSON.stringify(data)}`);
  }
  return data.result;
}

async function reply(chatId, text) {
  return tg('sendMessage', {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  });
}

function allowed(chatId) {
  if (!ALLOWED_CHAT) return true;
  return String(chatId) === ALLOWED_CHAT;
}

const HELP = `Dota picks bot

Commands:
/picks — show saved picks
/radiant H1, H2, H3, H4, H5
/dire H1, H2, H3, H4, H5
/set — then send:
  Radiant: a, b, c, d, e
  Dire: f, g, h, i, j
/note <text> — optional match label
/clear — wipe picks
/chatid — show this chat id
/help

Other scripts can read: telegram-picks/picks.json
`;

const pendingSet = new Set(); // chat ids waiting for /set block

async function handleMessage(msg) {
  const chatId = msg.chat?.id;
  const text = (msg.text || '').trim();
  if (!chatId || !text) return;

  if (!allowed(chatId)) {
    await reply(chatId, 'This chat is not allowed. Set TELEGRAM_CHAT_ID in .env');
    return;
  }

  const from = msg.from?.username || msg.from?.first_name || String(msg.from?.id || '');

  // Multi-line follow-up after /set
  if (pendingSet.has(chatId) && !text.startsWith('/')) {
    pendingSet.delete(chatId);
    const parsed = parseSetBlock(text);
    if (!parsed.radiant.length && !parsed.dire.length) {
      await reply(chatId, 'Could not parse. Example:\nRadiant: A, B, C, D, E\nDire: F, G, H, I, J');
      return;
    }
    const cur = loadPicks();
    const next = savePicks({
      ...cur,
      radiant: parsed.radiant.length ? parsed.radiant : cur.radiant,
      dire: parsed.dire.length ? parsed.dire : cur.dire,
      updatedBy: from,
    });
    await reply(chatId, `Saved.\n\n${formatPicks(next)}`);
    return;
  }

  if (text === '/start' || text === '/help') {
    await reply(chatId, HELP);
    return;
  }

  if (text === '/chatid') {
    await reply(chatId, `chat id: ${chatId}`);
    return;
  }

  if (text === '/picks' || text === '/show') {
    await reply(chatId, formatPicks(loadPicks()));
    return;
  }

  if (text === '/clear') {
    const next = savePicks({ ...emptyPicks(), updatedBy: from });
    await reply(chatId, `Cleared.\n\n${formatPicks(next)}`);
    return;
  }

  if (text === '/set') {
    pendingSet.add(chatId);
    await reply(
      chatId,
      'Send picks now, e.g.\nRadiant: Brewmaster, Grimstroke, Tiny, AA, Clinkz\nDire: Slark, WD, DK, Beast, Weaver'
    );
    return;
  }

  const note = text.match(/^\/note(?:@\w+)?\s+(.+)$/is);
  if (note) {
    const next = savePicks({ ...loadPicks(), matchNote: note[1].trim(), updatedBy: from });
    await reply(chatId, `Note saved.\n\n${formatPicks(next)}`);
    return;
  }

  const radiant = text.match(/^\/radiant(?:@\w+)?\s+(.+)$/is);
  if (radiant) {
    const heroes = splitHeroes(radiant[1]);
    const next = savePicks({ ...loadPicks(), radiant: heroes, updatedBy: from });
    await reply(chatId, `Radiant updated (${heroes.length}).\n\n${formatPicks(next)}`);
    return;
  }

  const dire = text.match(/^\/dire(?:@\w+)?\s+(.+)$/is);
  if (dire) {
    const heroes = splitHeroes(dire[1]);
    const next = savePicks({ ...loadPicks(), dire: heroes, updatedBy: from });
    await reply(chatId, `Dire updated (${heroes.length}).\n\n${formatPicks(next)}`);
    return;
  }

  // Free-form block without /set
  if (/radiant\s*[:\-]/i.test(text) && /dire\s*[:\-]/i.test(text)) {
    const parsed = parseSetBlock(text);
    const next = savePicks({
      ...loadPicks(),
      radiant: parsed.radiant,
      dire: parsed.dire,
      updatedBy: from,
    });
    await reply(chatId, `Saved.\n\n${formatPicks(next)}`);
  }
}

async function loop() {
  console.log('Telegram picks bot running…');
  console.log('Send /start to the bot in Telegram.');
  if (ALLOWED_CHAT) console.log('Allowed chat:', ALLOWED_CHAT);
  else console.log('Accepting any chat (set TELEGRAM_CHAT_ID to lock).');

  let offset = 0;
  for (;;) {
    try {
      const updates = await tg('getUpdates', {
        offset,
        timeout: 30,
        allowed_updates: ['message'],
      });
      for (const u of updates) {
        offset = u.update_id + 1;
        if (u.message) {
          await handleMessage(u.message).catch((err) => {
            console.error('handleMessage', err.message || err);
          });
        }
      }
    } catch (err) {
      console.error('poll error', err.message || err);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

loop().catch((err) => {
  console.error(err);
  process.exit(1);
});
