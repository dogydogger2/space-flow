// Remote config + A/B tests (CR-06, CR-07; store version CR-08).
// Reads one JSON file from config.urls.remoteConfig at start. The file is untrusted: every value is
// range-checked, anything odd falls back to the default, and the last good copy is kept for offline play.
{
  const PF = window.PF, P = window.PLATFORM;
  const store = { get(k, d) { try { const v = localStorage.getItem('sf_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
                  set(k, v) { try { localStorage.setItem('sf_' + k, JSON.stringify(v)); } catch (e) {} } };
  const DEFAULTS = { revive1: PF.REVIVE.prices[0], revive2: PF.REVIVE.prices[1], adRevive: PF.REVIVE.adForFirst,
    boosterSlot: PF.BOOSTERS.slot.price, boosterSort: PF.BOOSTERS.sort.price, boosterUnpark: PF.BOOSTERS.unpark.price,
    coinBase: PF.ECON.coinBase, coinStep: PF.ECON.coinStep, adCap: PF.ADS.dailyCap,
    interFrom: PF.ADS.interstitial.fromLevel, interEvery: PF.ADS.interstitial.everyWins };
  // interFrom 999 = no ads between levels. Money prices are not here: the stores own them.
  const LIMITS = { revive1: [0, 5000], revive2: [0, 5000], boosterSlot: [0, 2000], boosterSort: [0, 2000], boosterUnpark: [0, 2000],
    coinBase: [0, 1000], coinStep: [0, 500], adCap: [0, 50], interFrom: [1, 999], interEvery: [1, 20] };
  const num = (v, [lo, hi], d) => { const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
  function sanitize(raw) {
    const c = Object.assign({}, DEFAULTS), r = raw && typeof raw === 'object' ? raw : {};
    for (const k in LIMITS) if (k in r) c[k] = num(r[k], LIMITS[k], c[k]);
    if ('adRevive' in r) c.adRevive = r.adRevive === true;
    return c;
  }
  function apply(c) {
    PF.REVIVE.prices[0] = c.revive1; PF.REVIVE.prices[1] = c.revive2; PF.REVIVE.adForFirst = c.adRevive;
    PF.BOOSTERS.slot.price = c.boosterSlot; PF.BOOSTERS.sort.price = c.boosterSort; PF.BOOSTERS.unpark.price = c.boosterUnpark;
    PF.ECON.coinBase = c.coinBase; PF.ECON.coinStep = c.coinStep; PF.ADS.dailyCap = c.adCap;
    PF.ADS.interstitial.fromLevel = c.interFrom; PF.ADS.interstitial.everyWins = c.interEvery;
  }
  // One experiment at a time: { id, param, a, b, split, active }. Stable group from player id + experiment id (FNV-1a).
  function sanitizeExp(e) {
    if (!e || typeof e !== 'object' || e.active !== true || !/^[A-Za-z0-9_]{1,20}$/.test(e.id || '') || !Object.hasOwn(LIMITS, e.param)) return null;
    const a = num(e.a, LIMITS[e.param], NaN), b = num(e.b, LIMITS[e.param], NaN);
    return Number.isFinite(a) && Number.isFinite(b) ? { id: e.id, param: e.param, a, b, split: num(e.split, [1, 99], 50) } : null;
  }
  function bucket(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0) % 100; }
  let pid = store.get('pid', null);
  if (!pid) { pid = 'p-' + Math.random().toString(36).slice(2, 12); store.set('pid', pid); }

  let variant = null;
  function applyAll(raw) {
    const c = sanitize(raw), e = sanitizeExp(raw && raw.experiment); variant = null;
    if (e) { variant = bucket(pid + ':' + e.id) < e.split ? 'B' : 'A'; c[e.param] = variant === 'A' ? e.a : e.b; P.setUserProperty('ab_' + e.id, variant); }
    apply(c);
  }
  async function refresh() {
    const url = P.config.urls.remoteConfig; if (!url) return;
    try {
      const r = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(8000) });
      if (!r.ok) return;
      const raw = await r.json(); applyAll(raw); store.set('liveConfig', raw);
    } catch (e) { /* offline or bad file: keep the cached or default settings */ }
  }
  applyAll(store.get('liveConfig', null));
  refresh();
  window.LIVE = { sanitize, sanitizeExp, bucket, refresh, group: () => variant };
}
