// Lists everything in the build that is still a test or placeholder value. Exit code 1 = not ready to submit.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), at = p => join(root, p), read = p => existsSync(at(p)) ? readFileSync(at(p), 'utf8') : '';
const cfg = JSON.parse(read('app.config.json')), max = cfg.ads.provider === 'max', open = [];
const need = (ok, what) => { if (!ok) open.push(what); };
const set = v => !!v && !/^TODO/.test(v), TEST = 'ca-app-pub-3940256099942544';
need(set(cfg.publisherName), 'publisherName'); need(set(cfg.supportEmail), 'supportEmail');
for (const p of ['ios', 'android']) {
  const a = cfg.ads[p];
  need(!a.admobAppId.startsWith(TEST), `ads.${p}.admobAppId is Google's test id`);
  if (max) { need(set(a.maxInterstitial), `ads.${p}.maxInterstitial`); need(set(a.maxRewarded), `ads.${p}.maxRewarded`); }
  else for (const k of ['admobInterstitial', 'admobRewarded']) need(!a[k].startsWith(TEST), `ads.${p}.${k} is Google's test id`);
}
if (max) need(set(cfg.ads.maxSdkKey), 'ads.maxSdkKey');
need(set(cfg.attribution.appsflyerDevKey), 'attribution.appsflyerDevKey'); need(/^\d+$/.test(cfg.attribution.appleAppId), 'attribution.appleAppId (the number from App Store Connect)');
need(read('ios/App/App/GoogleService-Info.plist') && !read('ios/App/App/GoogleService-Info.plist').includes('PLACEHOLDER'), 'ios/App/App/GoogleService-Info.plist is a placeholder');
need(read('android/app/google-services.json') && !read('android/app/google-services.json').includes('PLACEHOLDER'), 'android/app/google-services.json is a placeholder');
need(existsSync(at('android/keystore.properties')), 'android/keystore.properties (upload key) is missing');
if (/TODO_/.test(read('../legal/privacy.html'))) open.push('legal pages still show placeholders: run `npm run legal` after filling publisherName and supportEmail');
if (/"debug":true/.test(read('www/game.js'))) open.push('www/ is a DEBUG build: run `npm run sync`');
console.log(open.length ? `NOT ready to submit. ${open.length} open:\n- ${open.join('\n- ')}` : 'Ready: no placeholders left.');
process.exit(open.length ? 1 : 0);
