// Sends events to AppsFlyer (attribution) and Firebase (product analytics). Nothing leaves the
// device before start() runs, and start() only runs after the consent flow. See EVENTS.md.
import { registerPlugin } from '@capacitor/core';
import { AppsFlyer } from 'appsflyer-capacitor-plugin';
import { createEventEngine } from './events.js';

const Firebase = registerPlugin('FirebaseAnalytics');
const KEY = 'sf_events';

export function createAnalytics({ config, platform, native, log }) {
  const isSet = v => !!v && !/^TODO/.test(v);
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const engine = createEventEngine(load());
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(engine.state)); } catch { /* storage full or blocked */ } };
  save(); // remember the first day even if the player closes at once

  let mode = 'waiting';      // waiting | on | off
  let afReady = false, fbReady = false;
  const queue = [], props = {};
  const swallow = name => e => log('analytics', name, 'failed:', (e && e.message) || e);

  function send(ev) {
    if (ev.ad) {
      if (afReady) AppsFlyer.logAdRevenue({ monetizationNetwork: ev.ad.network, mediationNetwork: ev.ad.mediation, currencyIso4217Code: ev.ad.currency, revenue: ev.ad.value,
        additionalParameters: { ad_type: ev.ad.format, placement: ev.ad.placement } }).catch(swallow('ad revenue'));
      if (fbReady) Firebase.logEvent({ name: 'ad_impression', params: { ad_platform: ev.ad.mediation, ad_source: ev.ad.network, ad_format: ev.ad.format, value: ev.ad.value, currency: ev.ad.currency } }).catch(swallow('ad_impression'));
      return;
    }
    if (ev.af && afReady) AppsFlyer.logEvent({ eventName: ev.af, eventValues: ev.afParams }).catch(swallow(ev.af));
    if (ev.fb && fbReady) Firebase.logEvent({ name: ev.fb, params: ev.params }).catch(swallow(ev.fb));
  }
  function push(ev) {
    log('event', ev.ad ? 'ad_revenue' : ev.af || ev.fb, JSON.stringify(ev.ad || ev.params));
    if (mode === 'on') send(ev); else if (mode === 'waiting' && queue.length < 200) queue.push(ev);
  }

  async function startAppsFlyer() {
    const a = config.attribution;
    if (!native || !isSet(a.appsflyerDevKey)) return;
    await AppsFlyer.enableTCFDataCollection({ shouldCollect: true });
    await AppsFlyer.init({ devKey: a.appsflyerDevKey, appId: isSet(a.appleAppId) ? a.appleAppId : null });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('session not ready in 10 s')), 10000);
      AppsFlyer.registerSessionReadyListener(() => { clearTimeout(timer); resolve(); }).catch(reject);
    });
    await AppsFlyer.start();
    afReady = true;
  }
  async function startFirebase() {
    if (!native || !config.firebaseConfigured[platform]) return;
    await Firebase.setEnabled({ enabled: true });
    fbReady = true;
    for (const [key, value] of Object.entries(props)) Firebase.setUserProperty({ key, value }).catch(swallow('property'));
  }

  return {
    track(type, data) { for (const ev of engine.handle(type, data)) push(ev); save(); },
    adRevenue(ad) { push({ ad }); },
    setUserProperty(key, value) { props[key] = value; if (fbReady) Firebase.setUserProperty({ key, value }).catch(swallow('property')); },
    // allowed = false: the player is in a consent region and said no. Drop everything.
    async start(allowed) {
      if (!allowed) { mode = 'off'; queue.length = 0; log('analytics', 'off: no consent'); return; }
      await Promise.all([startAppsFlyer().catch(swallow('AppsFlyer start')), startFirebase().catch(swallow('Firebase start'))]);
      mode = 'on';
      for (const ev of queue.splice(0)) send(ev);
      log('analytics', `on: appsflyer=${afReady} firebase=${fbReady}`);
    }
  };
}
