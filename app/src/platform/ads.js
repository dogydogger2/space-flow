// Ads: talks to our small native plugin (plugins/ua-ads), which runs either AppLovin MAX or AdMob alone.
import { registerPlugin } from '@capacitor/core';

const UaAds = registerPlugin('UaAds');

export function createAds({ config, platform, native, log, onRevenue }) {
  const isSet = v => !!v && !/^TODO/.test(v);
  let ready = false, consent = { gdpr: false, allowed: true, att: 'unknown' };

  // Resolves once the consent screens are done. Never rejects: the game must run without ads.
  async function init() {
    if (!native) return consent;
    const a = config.ads, ids = a[platform], max = a.provider === 'max';
    if (max && !isSet(a.maxSdkKey)) { log('ads', 'MAX selected but the SDK key is not set'); return consent; }
    try {
      await UaAds.addListener('adRevenue', r => onRevenue({ network: r.network || 'unknown', mediation: max ? 'applovinMax' : 'googleAdMob', format: r.format, placement: r.placement, value: r.value, currency: r.currency || 'USD' }));
      const res = await UaAds.initialize({
        provider: a.provider, sdkKey: a.maxSdkKey,
        interstitialId: max ? ids.maxInterstitial : ids.admobInterstitial, rewardedId: max ? ids.maxRewarded : ids.admobRewarded,
        privacyUrl: config.urls.privacy, termsUrl: config.urls.terms, debugGeography: config.debug ? config.debugGeography || '' : ''
      });
      ready = true;
      consent = { gdpr: !!res.gdpr, allowed: res.allowed !== false, att: res.att || 'unknown' };
      log('ads', 'ready', JSON.stringify(res));
    } catch (e) { log('ads', 'init failed:', (e && e.message) || e); }
    return consent;
  }
  return {
    init,
    consent: () => consent,
    async interstitial(placement) {
      if (!ready) return { shown: false };
      try { return await UaAds.showInterstitial({ placement }); } catch (e) { log('ads', 'interstitial', e.message); return { shown: false }; }
    },
    async rewarded(placement) {
      if (!ready) return { shown: false, rewarded: false };
      try { return await UaAds.showRewarded({ placement }); } catch (e) { log('ads', 'rewarded', e.message); return { shown: false, rewarded: false }; }
    },
    async privacyOptions() { if (native) await UaAds.showPrivacyOptions(); },
    debugger: () => native && UaAds.showDebugger()
  };
}
