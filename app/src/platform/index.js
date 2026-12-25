// The bridge between the game and the phone. The game only ever talks to window.PLATFORM.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { SplashScreen } from '@capacitor/splash-screen';
import { createAds } from './ads.js';
import { createAnalytics } from './analytics.js';
import { createBackup, restore } from './backup.js';
import { createStore } from './store.js';

const config = window.APP_CONFIG;
const platform = Capacitor.getPlatform(), native = Capacitor.isNativePlatform();
const log = (...a) => { if (config.debug) console.log('[platform]', ...a); };

// First bring back a lost save, then build the bridge, then run the game (window.GAME, see scripts/build.mjs).
async function boot() {
  const timeout = new Promise(r => setTimeout(r, 1500, false));
  if (native && await Promise.race([restore(localStorage).catch(() => false), timeout])) log('backup', 'save restored');
  createBridge();
  window.GAME();
}

function createBridge() {
  const backup = createBackup(localStorage);
  const analytics = createAnalytics({ config, platform, native, log });
  const ads = createAds({ config, platform, native, log, onRevenue: r => analytics.adRevenue(r) });
  const store = createStore({ config, platform, native, log, plugin: registerPlugin('NativePurchases'), storage: localStorage,
    grant: (id, o) => { window.SF.grant(id, o); if (native) backup.now(); }, track: (t, d) => analytics.track(t, d) });

  window.PLATFORM = {
    native, platform, config,
    track: (t, d) => analytics.track(t, d),
    setUserProperty: (k, v) => analytics.setUserProperty(k, v),
    ads, store,
    saved: () => native && backup.soon(),
    openUrl: url => (native ? Browser.open({ url }).catch(() => {}) : window.open(url, '_blank', 'noopener')),
    haptic(kind) {
      if (!native) { try { navigator.vibrate && navigator.vibrate(kind === 'light' ? 8 : 30); } catch { /* not supported */ } return; }
      const p = kind === 'success' ? Haptics.notification({ type: NotificationType.Success })
        : kind === 'error' ? Haptics.notification({ type: NotificationType.Error })
        : Haptics.impact({ style: kind === 'light' ? ImpactStyle.Light : ImpactStyle.Medium });
      p.catch(() => {});
    },
    // Called by the game once the first screen is drawn.
    async start() {
      SplashScreen.hide().catch(() => {});
      analytics.track('open');
      if (native) {
        App.addListener('backButton', () => window.MENU.back() || App.minimizeApp());
        App.addListener('appStateChange', ({ isActive }) => { window.SF.active(isActive); if (isActive) analytics.track('open'); else backup.now(); });
      }
      store.init().then(() => window.MENU.storeChanged());
      const consent = await ads.init();
      await analytics.start(consent.allowed);
    }
  };
}
boot();
