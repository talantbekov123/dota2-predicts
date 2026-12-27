#!/usr/bin/env node
const { loadPicks, formatPicks, STORE_PATH } = require('./store');

const picks = loadPicks();
console.log(STORE_PATH);
console.log(formatPicks(picks));
console.log(JSON.stringify(picks, null, 2));
