import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackup, restore } from '../src/platform/backup.js';
const mem = (o = {}) => { const m = new Map(Object.entries(o)); return { get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };
test('a wiped save comes back; an existing one is left alone', async () => {
  let kept; const prefs = { set: async o => { kept = o.value; }, get: async () => ({ value: kept }) };
  await createBackup(mem({ sf_level: '7', sf_coins: '900', other: 'x' }), prefs).now();
  const empty = mem(); assert.equal(await restore(empty, prefs), true); assert.deepEqual(Object.fromEntries(empty.m), { sf_level: '7', sf_coins: '900' });
  const newer = mem({ sf_level: '9' }); assert.equal(await restore(newer, prefs), false); assert.equal(newer.getItem('sf_coins'), null);
});
