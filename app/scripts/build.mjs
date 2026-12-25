// Builds www/ (the web part of the app) from src/ and app.config.json.
//   node scripts/build.mjs            release build
//   DEBUG=1 node scripts/build.mjs    console logs on; DEBUG_GEO=eea also forces the EU consent form
import { build, transform } from 'esbuild';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), read = p => readFileSync(join(root, p), 'utf8');
const cfg = JSON.parse(read('app.config.json'));
const debug = process.env.DEBUG === '1';

// A Firebase file counts only when it is a real one from the Firebase console, not our placeholder.
const real = p => existsSync(join(root, p)) && !read(p).includes('PLACEHOLDER');
const runtime = {
  appName: cfg.appName, version: cfg.version, build: cfg.build, urls: cfg.urls, ads: cfg.ads, attribution: cfg.attribution, products: cfg.products,
  firebaseConfigured: { ios: real('ios/App/App/GoogleService-Info.plist'), android: real('android/app/google-services.json'), web: false },
  debug, debugGeography: debug ? process.env.DEBUG_GEO || '' : ''
};
for (const k of Object.keys(runtime.ads)) if (k.startsWith('//')) delete runtime.ads[k];

const platform = await build({ entryPoints: [join(root, 'src/platform/index.js')], bundle: true, write: false, format: 'iife', target: ['safari15', 'chrome100'], minify: !debug });
const levels = [...JSON.parse(read('src/game/levels.json')), ...(existsSync(join(root, 'src/game/levels-remix.json')) ? JSON.parse(read('src/game/levels-remix.json')) : [])];
const game = ['core', 'live', 'game', 'menus'].map(f => read(`src/game/${f}.js`)).join('\n;\n');
const js = [`window.APP_CONFIG=${JSON.stringify(runtime)};`, `window.SF_LEVELS=${JSON.stringify(levels)};`,
  (await transform(`window.GAME=function(){\n${game}\n};`, { minify: !debug, target: ['safari15', 'chrome100'] })).code, platform.outputFiles[0].text].join('\n');

rmSync(join(root, 'www'), { recursive: true, force: true }); mkdirSync(join(root, 'www'));
writeFileSync(join(root, 'www/game.js'), js);
writeFileSync(join(root, 'www/index.html'), read('src/index.html').replaceAll('%APP_NAME%', cfg.appName).replace('%CSS%', () => read('src/game/menus.css')));
console.log(`www/ built: ${cfg.appName} ${cfg.version} (${cfg.build}), ${levels.length} levels, ${Math.round(js.length / 1024)} KB, debug=${debug}`);
