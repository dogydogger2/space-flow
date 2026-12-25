import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventEngine } from '../src/platform/events.js';
const names = evs => evs.map(e => e.af || e.fb);

test('first win of level 1 sends the tutorial event once', () => {
  const e = createEventEngine();
  assert.deepEqual(names(e.handle('win', { lvl: 1 })), ['level_end', 'af_tutorial_completion']);
  assert.deepEqual(names(e.handle('win', { lvl: 1 })), ['level_end']);
});
test('level milestones fire once, and survive a restart through saved state', () => {
  const a = createEventEngine();
  assert.ok(names(a.handle('win', { lvl: 10 })).includes('level_10_complete'));
  const b = createEventEngine(JSON.parse(JSON.stringify(a.state)));
  assert.ok(!names(b.handle('win', { lvl: 10 })).includes('level_10_complete'));
  assert.ok(!names(b.handle('win', { lvl: 11 })).some(n => /complete/.test(n)));
});
test('purchase carries revenue; first_purchase carries none', () => {
  const e = createEventEngine(), buy = { productId: 'coins_sack', price: 2.99, currency: 'USD', orderId: 'A1' };
  const [p, first] = e.handle('purchase', buy);
  assert.deepEqual(p.afParams, { af_revenue: 2.99, af_currency: 'USD', af_content_id: 'coins_sack', af_order_id: 'A1', af_quantity: 1 });
  assert.equal(first.af, 'first_purchase'); assert.equal(first.afParams.af_revenue, undefined);
  assert.deepEqual(names(e.handle('purchase', buy)), ['af_purchase']);
});
test('ad milestones at 5 and 20', () => {
  const e = createEventEngine(), seen = [];
  for (let i = 0; i < 25; i++) seen.push(...names(e.handle('ad', { kind: i % 2 ? 'rewarded' : 'interstitial', placement: 'revive' })).filter(n => n.startsWith('ads_')));
  assert.deepEqual(seen, ['ads_watched_5', 'ads_watched_20']);
});
test('retention events use calendar days', () => {
  let t = new Date(2026, 0, 1, 23, 50); const e = createEventEngine({}, () => t);
  assert.deepEqual(e.handle('open'), []);
  t = new Date(2026, 0, 2, 0, 10); assert.deepEqual(names(e.handle('open')), ['retained_d1']); assert.deepEqual(e.handle('open'), []);
  t = new Date(2026, 0, 3); assert.deepEqual(e.handle('open'), []);
  t = new Date(2026, 0, 8, 9); assert.deepEqual(names(e.handle('open')), ['retained_d7']);
});
