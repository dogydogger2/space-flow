// Bots play every shipped level with the exact deal players get.
//   node tests/levels-check.mjs [games per level, default 60]
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
const dir = new URL('../src/game/', import.meta.url), json = f => existsSync(new URL(f, dir)) ? JSON.parse(readFileSync(new URL(f, dir), 'utf8')) : [];
const orig = json('levels.json'), all = [...orig, ...json('levels-remix.json')], mod = { exports: {} };
vm.runInNewContext(readFileSync(new URL('core.js', dir), 'utf8'), { module: mod, require: () => all, Buffer });
const PF = mod.exports, n = +process.argv[2] || 60; let bad = 0;
all.forEach((L, i) => {
  const r = PF.simulate(L, { n, fixedDeal: true }), off = Math.abs(r.random - L.target), fail = off > 0.2 || r.greedy < 0.85;
  if (fail) { bad++; console.log(`level ${i + 1} ${L.name}: target ${L.target}, random ${r.random.toFixed(2)}, sensible ${r.greedy.toFixed(2)}`); }
});
console.log(`${all.length} levels, ${n} games each: ${bad} outside the target band (20 points) or unfair`);
process.exit(bad ? 1 : 0);
