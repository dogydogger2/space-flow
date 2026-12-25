// Event names. EVENTS.md is the human copy; campaigns optimize on these, so never rename one.
export const MILESTONE_LEVELS = [5, 10, 20, 30];
export const RETENTION_DAYS = [1, 3, 7];
export const AD_MILESTONES = [5, 20];

// Pure state machine: takes what happened in the game, returns the events to send.
// `state` is a plain object the caller stores on the device; it makes the "once" events fire once.
export function createEventEngine(state = {}, now = () => new Date()) {
  const s = Object.assign({ firstDay: dayNumber(now()), once: {}, ads: 0, attempts: {} }, state);
  const out = [];
  const both = (af, fb, params = {}, afParams = {}) => out.push({ af, fb, params, afParams });
  const product = (fb, params) => out.push({ af: null, fb, params, afParams: {} });
  const once = (key, fn) => { if (!s.once[key]) { s.once[key] = true; fn(); } };

  const handlers = {
    open() {
      const d = dayNumber(now()) - s.firstDay;
      if (RETENTION_DAYS.includes(d)) once('ret' + d, () => both(`retained_d${d}`, `retained_d${d}`));
    },
    start({ lvl }) {
      s.attempts[lvl] = (s.attempts[lvl] || 0) + 1;
      product('level_start', { level: lvl, attempt: s.attempts[lvl] });
    },
    win({ lvl, secs, revives }) {
      product('level_end', { level: lvl, success: 1, seconds: secs || 0, revives: revives || 0 });
      if (lvl === 1) once('tutorial', () => both('af_tutorial_completion', 'tutorial_complete', {}, { af_success: true }));
      if (MILESTONE_LEVELS.includes(lvl)) once('level' + lvl, () => both(`level_${lvl}_complete`, `level_${lvl}_complete`, { level: lvl }, { af_level: lvl }));
    },
    lose({ lvl, revives }) { product('level_end', { level: lvl, success: 0, seconds: 0, revives: revives || 0 }); },
    offer({ lvl }) { product('revive_offer', { level: lvl }); },
    revive({ lvl, via }) { product('revive_used', { level: lvl, via }); },
    booster({ lvl, k, via }) { product('booster_used', { level: lvl, booster: k, via }); },
    shop({ source }) { product('shop_open', { source: source || 'menu' }); },
    purchaseStart({ productId }) { product('purchase_start', { product_id: productId }); },
    purchaseFailed({ productId, reason }) { product('purchase_failed', { product_id: productId, reason: String(reason || 'unknown').slice(0, 90) }); },
    purchase({ productId, price, currency, orderId }) {
      both('af_purchase', 'purchase',
        { value: price, currency, transaction_id: orderId, items: [{ item_id: productId, quantity: 1, price }] },
        { af_revenue: price, af_currency: currency, af_content_id: productId, af_order_id: orderId, af_quantity: 1 });
      once('firstPurchase', () => both('first_purchase', 'first_purchase', { product_id: productId }, { af_content_id: productId }));
    },
    ad({ kind, placement }) {
      product(kind === 'rewarded' ? 'rewarded_complete' : 'interstitial_shown', { placement });
      s.ads++;
      for (const n of AD_MILESTONES) if (s.ads >= n) once('ads' + n, () => both(`ads_watched_${n}`, `ads_watched_${n}`));
    }
  };
  return {
    state: s,
    handle(type, data = {}) { out.length = 0; if (handlers[type]) handlers[type](data); return out.slice(); }
  };
}

// Local calendar day, so "day 1" means the next day for the player.
function dayNumber(d) { return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); }
