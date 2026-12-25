import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/platform/store.js';
const products = { pouch: 'coins_pouch', sack: 'coins_sack', chest: 'coins_chest', starter: 'starter_pack', noads: 'no_ads' };

function setup({ platform = 'android', purchase, unfinished = [], purchases = [], storage } = {}) {
  const mem = storage || new Map(), calls = [], granted = [], events = [];
  const plugin = {
    configure: async () => {}, addListener: async (_, fn) => { plugin.emit = fn; }, restorePurchases: async () => {},
    getProducts: async () => ({ products: Object.values(products).map(identifier => ({ identifier, price: 0.99, priceString: '$0.99', currencyCode: 'USD' })) }),
    getUnfinishedTransactions: async () => ({ transactions: unfinished }), getPurchases: async () => ({ purchases }),
    purchaseProduct: async o => { calls.push(['buy', o]); return purchase(o); },
    consumePurchase: async o => calls.push(['consume', o.purchaseToken]), acknowledgePurchase: async o => calls.push(['ack', o.purchaseToken]), finishTransaction: async o => calls.push(['finish', o.transactionId])
  };
  const store = createStore({ config: { products }, platform, native: true, log() {}, plugin, grant: (id, o) => granted.push([id, o.restored]), track: (t, d) => events.push([t, d]),
    storage: { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) } });
  return { store, plugin, calls, granted, events, mem };
}
const tx = (productIdentifier, id, more = {}) => ({ productIdentifier, transactionId: id, purchaseToken: id, purchaseState: '1', isAcknowledged: false, ...more });

test('a coin pack is granted, tracked and consumed', async () => {
  const s = setup({ purchase: () => tx('coins_pouch', 't1') }); await s.store.init();
  assert.equal(await s.store.buy('pouch'), 'ok');
  assert.deepEqual(s.granted, [['pouch', false]]); assert.deepEqual(s.calls.at(-1), ['consume', 't1']);
  assert.equal(s.events.at(-1)[0], 'purchase');
});
test('the same transaction reported twice is granted once', async () => {
  const s = setup({ purchase: () => tx('coins_pouch', 't1') }); await s.store.init();
  await s.store.buy('pouch'); await s.plugin.emit(tx('coins_pouch', 't1'));
  assert.equal(s.granted.length, 1);
});
test('a purchase left unfinished by a crash is granted on the next start', async () => {
  const s = setup({ unfinished: [tx('coins_chest', 't9')] }); await s.store.init();
  assert.deepEqual(s.granted, [['chest', false]]); assert.deepEqual(s.calls, [['consume', 't9']]);
});
test('restore on a new phone returns ownership without paying coins again', async () => {
  const s = setup({ purchases: [tx('starter_pack', 'old', { isAcknowledged: true })] }); await s.store.init();
  assert.deepEqual(s.granted, [['starter', true]]); assert.equal(s.events.length, 0);
});
test('cancel, pending and refund give nothing', async () => {
  for (const [msg, want] of [['Purchase is cancelled', 'cancelled'], ['Purchase is pending', 'pending'], ['Billing error', 'failed']]) {
    const s = setup({ purchase: () => { throw new Error(msg); } }); await s.store.init();
    assert.equal(await s.store.buy('noads'), want); assert.equal(s.granted.length, 0);
  }
  const s = setup({ purchases: [tx('no_ads', 'r', { revocationDate: '2026-01-01' })] }); await s.store.init(); assert.equal(s.granted.length, 0);
});
test('iOS finishes with the transaction id', async () => {
  const s = setup({ platform: 'ios', purchase: () => ({ productIdentifier: 'no_ads', transactionId: '77' }) }); await s.store.init();
  assert.equal(await s.store.buy('noads'), 'ok'); assert.deepEqual(s.calls.at(-1), ['finish', '77']);
});
