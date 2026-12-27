const fs = require('fs');
const path = require('path');

const STORE_PATH = path.join(__dirname, 'picks.json');

function emptyPicks() {
  return {
    radiant: [],
    dire: [],
    matchNote: null,
    updatedAt: null,
    updatedBy: null,
  };
}

function loadPicks() {
  try {
    if (!fs.existsSync(STORE_PATH)) return emptyPicks();
    return { ...emptyPicks(), ...JSON.parse(fs.readFileSync(STORE_PATH, 'utf8')) };
  } catch {
    return emptyPicks();
  }
}

function savePicks(data) {
  const next = {
    ...emptyPicks(),
    ...data,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(STORE_PATH, JSON.stringify(next, null, 2), 'utf8');
  return next;
}

function formatPicks(p) {
  const r = p.radiant?.length ? p.radiant.join(', ') : '(empty)';
  const d = p.dire?.length ? p.dire.join(', ') : '(empty)';
  const note = p.matchNote ? `\nmatch: ${p.matchNote}` : '';
  const when = p.updatedAt ? `\nupdated: ${p.updatedAt}` : '';
  return `Radiant: ${r}\nDire: ${d}${note}${when}`;
}

module.exports = { STORE_PATH, loadPicks, savePicks, formatPicks, emptyPicks };
