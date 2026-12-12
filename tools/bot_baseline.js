#!/usr/bin/env node
// Bot baseline for every level, read straight from the published build (index.html).
// Usage: node tools/bot_baseline.js [games-per-level]   (default 60)
// Prints each level's random-tapper win rate vs. its target, and the greedy ("sensible player") rate.
// Flags: OFF = random-tapper win rate more than 0.10 from target; UNFAIR = sensible player wins < 85%.
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const start = html.indexOf('window.SF_LEVELS = [');
const end = html.indexOf('})(typeof window !== \'undefined\' ? window : this);', start);
if (start < 0 || end < 0) { console.error('Could not find the rules module in index.html'); process.exit(1); }
const src = html.slice(start, end) + '})(window);';
const window = {};
new Function('window', 'module', src)(window, undefined);
const PF = window.PF;
const n = parseInt(process.argv[2]) || 60;
let off = 0, unfair = 0;
console.log('lvl  name                   target  random  greedy  label      flag');
PF.LEVELS.forEach((lv, i) => {
  const s = PF.simulate(lv, { n, fixedDeal: true });
  const t = PF.normalize(lv).target;
  const flags = [];
  if (t != null && Math.abs(s.random - t) > 0.10) { flags.push('OFF'); off++; }
  if (s.greedy < 0.85) { flags.push('UNFAIR'); unfair++; }
  console.log(String(i + 1).padStart(3), ' ', (lv.name || '').padEnd(22), (t == null ? '-' : t.toFixed(2)).padStart(6),
    s.random.toFixed(2).padStart(7), s.greedy.toFixed(2).padStart(7), ' ', PF.difficultyLabel(s.random, s.greedy).padEnd(10), flags.join(' '));
});
console.log(`\n${PF.LEVELS.length} levels · ${n} games each · ${off} off-target · ${unfair} unfair`);
process.exit(off || unfair ? 2 : 0);
