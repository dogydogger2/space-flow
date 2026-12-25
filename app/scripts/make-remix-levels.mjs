// CR-09: levels 31 and up. Takes the 30 original pictures and makes new puzzles from them (mirrored, recolored,
// two-tone), then lets the bots tune each one to a target win rate. Output: src/game/levels-remix.json.
//   node scripts/make-remix-levels.mjs            all of them, on every CPU core (about 15 minutes); a level that misses its target by more than 12 points is dropped
import { readFileSync, writeFileSync } from 'node:fs';
import { fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import vm from 'node:vm';

const dir = new URL('../src/game/', import.meta.url);
const base = JSON.parse(readFileSync(new URL('levels.json', dir), 'utf8'));
const mod = { exports: {} };
vm.runInNewContext(readFileSync(new URL('core.js', dir), 'utf8'), { module: mod, require: () => base, Buffer, structuredClone });
const PF = mod.exports;

// Target share of random-tapper wins: rises and falls so a hard level is followed by a breather.
const CURVE = [0.8, 0.7, 0.6, 0.75, 0.5, 0.8, 0.65, 0.55, 0.7, 0.45];
const SWAPS = [ // color permutations; dark (k) and white (w) stay, so eyes and windows still read
  { r: 'b', b: 'p', y: 'c', g: 'o', p: 'g', o: 'm', n: 'b', c: 'y', m: 'r' },
  { r: 'o', b: 'g', y: 'm', g: 'p', p: 'r', o: 'c', n: 'p', c: 'b', m: 'y' },
  { r: 'g', b: 'm', y: 'o', g: 'c', p: 'y', o: 'b', n: 'r', c: 'p', m: 'b' }
];
const SUFFIX = ['Nova', 'Eclipse', 'Aurora'];
const recolor = (art, map) => art.map(row => [...row].map(ch => map[ch] || ch).join(''));
const mirror = art => art.map(row => [...row].reverse().join(''));
function twoTone(art) { // lower half of the main color becomes a new color
  const n = {}; for (const ch of art.join('')) if (ch !== '.' && ch !== 'k' && ch !== 'w') n[ch] = (n[ch] || 0) + 1;
  const main = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  const fresh = ['c', 'm', 'g', 'y', 'b', 'p', 'o', 'r'].find(c => !n[c]);
  if (!main || !fresh) return art;
  const cut = Math.ceil(art.length / 2);
  return art.map((row, i) => i < cut ? row : row.replaceAll(main, fresh));
}
const jobs = [];
for (let v = 0; v < 3; v++) {
  const order = base.map((_, i) => i), rng = PF.mulberry32(500 + v);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (const i of order) {
    let art = recolor(base[i].art, SWAPS[v]);
    if (v !== 1) art = mirror(art);
    if (v >= 1) art = twoTone(art);
    jobs.push({ name: `${base[i].name} ${SUFFIX[v]}`, art });
  }
}
// Pictures with few colors can't be made hard, so a miss gets another color band and a second try.
function make(k) {
  const target = CURVE[k % CURVE.length], rng = PF.mulberry32(9000 + k);
  let best = null, art0 = jobs[k].art;
  for (let bands = 0; bands < 4 && !(best && best.off <= 0.08); bands++, art0 = twoTone(art0)) {
    if (bands && new Set(art0.join('')).size === 1 + 11) break;
    const it = PF.tune({ name: jobs[k].name, art: art0, seed: 1 + k, minChunk: 2, maxChunk: 6, cap: 4, slots: 4, lanes: 3, hardness: 0.5 }, target, {}, { n: 24, maxEvals: 45, rng });
    let r; while (!(r = it.next()).done);
    const L = r.value.level, d = PF.simulate(L, { n: 100, fixedDeal: true, seedBase: 77 });
    const off = Math.abs(d.random - target) + (d.greedy < 0.9 ? 1 : 0);
    if (!best || off < best.off) best = { off, L, d };
  }
  const { name, art, seed, minChunk, maxChunk, cap, slots, lanes, hardness } = best.L;
  return { ok: best.off <= 0.12, level: { name, seed, minChunk, maxChunk, cap, slots, lanes, hardness, target, art }, random: best.d.random, greedy: best.d.greedy };
}

if (process.send) process.on('message', k => process.send({ k, ...make(k) }));
else {
  const out = []; let next = 0, left = jobs.length;
  for (let w = 0; w < Math.min(availableParallelism(), 8); w++) {
    const p = fork(new URL(import.meta.url));
    const give = () => next < jobs.length ? p.send(next++) : p.kill();
    p.on('message', m => { if (m.ok) out[m.k] = m.level; console.log(`${m.ok ? 'keep' : 'DROP'} ${m.k + 31} ${m.level.name}: target ${m.level.target}, random ${m.random.toFixed(2)}, sensible ${m.greedy.toFixed(2)}`);
      give(); if (!--left) writeFileSync(new URL('levels-remix.json', dir), '[\n' + out.filter(Boolean).map(l => ' ' + JSON.stringify(l)).join(',\n') + '\n]\n'); });
    give();
  }
}
