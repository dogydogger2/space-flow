// Copies names, ids and version from app.config.json into the places Xcode and Capacitor read them.
// Android reads app.config.json directly in android/app/build.gradle.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(readFileSync(join(root, 'app.config.json'), 'utf8'));
const edit = (p, fn) => { const f = join(root, p), a = readFileSync(f, 'utf8'), b = fn(a); if (a !== b) { writeFileSync(f, b); console.log('updated', p); } };
const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const plist = (s, key, value) => {
  const re = new RegExp(`(<key>${key}</key>\\s*<string>)[^<]*(</string>)`);
  if (!re.test(s)) throw new Error(`${key} not found in Info.plist`);
  return s.replace(re, (_, a, b) => a + xml(value) + b);
};
if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*)+$/i.test(cfg.bundleId)) throw new Error('bundleId must look like com.company.game');
if (!/^\d+\.\d+\.\d+$/.test(cfg.version) || !Number.isInteger(cfg.build) || cfg.build < 1) throw new Error('version must be 1.2.3 and build a whole number');

edit('ios/App/App.xcodeproj/project.pbxproj', s => s
  .replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${cfg.bundleId};`)
  .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${cfg.version};`)
  .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${cfg.build};`));
edit('ios/App/App/Info.plist', s => plist(plist(s, 'CFBundleDisplayName', cfg.appName), 'GADApplicationIdentifier', cfg.ads.ios.admobAppId));
edit('capacitor.config.json', s => JSON.stringify(Object.assign(JSON.parse(s), { appId: cfg.bundleId, appName: cfg.appName }), null, 2) + '\n');
