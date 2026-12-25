// In-app purchases: StoreKit 2 on iOS, Play Billing on Android, through @capgo/native-purchases.
// Order matters: grant first, remember the transaction, then finish it with the store. If the app dies
// in between, recover() finds the unfinished purchase on the next start and grants it exactly once.
const KEY = 'sf_tx';
const CONSUMABLE = { pouch: true, sack: true, chest: true, starter: false, noads: false };

export function createStore({ config, platform, native, log, grant, track, plugin, storage }) {
  const products = {};       // our id -> { priceString, price, currency }
  const byStoreId = Object.fromEntries(Object.entries(config.products).map(([id, sid]) => [sid, id]));
  let state = 'loading', busy = false;
  const seen = () => { try { return JSON.parse(storage.getItem(KEY)) || []; } catch { return []; } };
  const remember = id => storage.setItem(KEY, JSON.stringify([...seen(), id].slice(-300)));

  // One delivery for one transaction, however many times the store reports it.
  function deliver(tx, { fresh }) {
    const id = byStoreId[tx.productIdentifier];
    if (!id) return false;
    if (tx.revocationDate) return false;                                   // refunded
    if (tx.purchaseState && !['1', 'PURCHASED'].includes(String(tx.purchaseState))) return false; // pending
    const key = String(tx.transactionId || tx.orderId || tx.purchaseToken);
    if (seen().includes(key)) return true;                                 // already granted; still safe to finish
    // An old one-time purchase on a new phone: restore ownership, but not its coins a second time.
    const isNew = fresh || CONSUMABLE[id] || tx.needsFinish === true || tx.isAcknowledged === false;
    grant(id, { restored: !isNew });
    remember(key);
    if (isNew) {
      const p = products[id] || {};
      if (p.price > 0) track('purchase', { productId: tx.productIdentifier, price: p.price, currency: p.currency, orderId: key });
    }
    return true;
  }
  async function finish(tx) {
    const id = byStoreId[tx.productIdentifier];
    if (platform === 'ios') return plugin.finishTransaction({ transactionId: String(tx.transactionId) });
    if (CONSUMABLE[id]) return plugin.consumePurchase({ purchaseToken: tx.purchaseToken });
    if (tx.isAcknowledged !== true) return plugin.acknowledgePurchase({ purchaseToken: tx.purchaseToken });
  }
  async function settle(tx, opts) {
    if (!deliver(tx, opts)) return false;
    try { await finish(tx); } catch (e) { log('store', 'finish failed, will retry next start:', e.message); }
    return true;
  }
  async function recover() {
    const open = await plugin.getUnfinishedTransactions();
    for (const tx of open.transactions || []) await settle(tx, { fresh: true });
    const { purchases } = await plugin.getPurchases(platform === 'ios' ? { onlyCurrentEntitlements: true } : { productType: 'inapp' });
    let n = 0;
    for (const tx of purchases || []) if (await settle(tx, { fresh: false })) n++;
    return n;
  }

  return {
    state: () => state,
    product: id => products[id] || null,
    async init() {
      if (!native) { state = 'unavailable'; return; }
      try {
        await plugin.configure({ autoFinishTransactions: false });
        await plugin.addListener('transactionUpdated', tx => settle(tx, { fresh: true }));
        const res = await plugin.getProducts({ productIdentifiers: Object.values(config.products), productType: 'inapp' });
        for (const p of res.products || []) {
          const id = byStoreId[p.identifier];
          if (id) products[id] = { priceString: p.priceString, price: Number(p.price), currency: p.currencyCode };
        }
        state = Object.keys(products).length ? 'ready' : 'unavailable';
        await recover();
      } catch (e) { state = 'unavailable'; log('store', 'init failed:', e.message); }
    },
    // -> 'ok' | 'cancelled' | 'pending' | 'failed' | 'unavailable'
    async buy(id) {
      if (busy) return 'failed';
      if (!products[id]) return 'unavailable';
      busy = true;
      const productId = config.products[id];
      track('purchaseStart', { productId });
      try {
        const tx = await plugin.purchaseProduct({ productIdentifier: productId, productType: 'inapp', quantity: 1, isConsumable: CONSUMABLE[id], autoAcknowledgePurchases: false });
        return await settle(tx, { fresh: true }) ? 'ok' : 'pending';
      } catch (e) {
        const msg = `${e.code || ''} ${e.message || e}`;
        const result = /cancel/i.test(msg) ? 'cancelled' : /pending/i.test(msg) ? 'pending' : 'failed';
        track('purchaseFailed', { productId, reason: result === 'failed' ? msg.trim() : result });
        return result;
      } finally { busy = false; }
    },
    async restore() {
      if (!native) return 'unavailable';
      try { await plugin.restorePurchases(); return (await recover()) > 0 ? 'ok' : 'none'; }
      catch (e) { log('store', 'restore failed:', e.message); return 'failed'; }
    }
  };
}
