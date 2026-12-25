// Plays the built www/ in a real browser with a pretend store and ad network. Needs Chrome: CHROME=/path node tests/e2e.mjs
// Build first with DEBUG=1 (the test reads the event log). Screenshots go to smoke/.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium } from 'playwright-core';
const dir = new URL('../www/', import.meta.url), shots = new URL('../smoke/', import.meta.url).pathname; mkdirSync(shots, { recursive: true });
const srv = createServer((q, r) => { const f = q.url === '/' ? 'index.html' : q.url.slice(1); try { const b = readFileSync(new URL(f, dir)); r.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(b); } catch { r.writeHead(404).end(); } }).listen(0);
const url = `http://localhost:${srv.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const events = [], errors = [];
async function open(size, save) {
  const page = await browser.newPage({ viewport: size, hasTouch: true });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { const t = m.text(); if (t.includes('[platform] event')) events.push(t.replace('[platform] event ', '')); });
  await page.route('**/live-config.json', r => r.fulfill({ json: { revive1: 150, interFrom: 8, coinStep: 'x', boosterSort: 99999, experiment: { id: 't1', param: 'revive2', a: 300, b: 300, split: 50, active: true } } }));
  if (save) await page.addInitScript(s => { for (const [k, v] of Object.entries(s)) localStorage.setItem('sf_' + k, JSON.stringify(v)); }, save);
  await page.goto(url); await page.waitForFunction(() => window.MENU);
  await page.evaluate(() => { // pretend ad network and store
    window.adLog = [];
    PLATFORM.ads.interstitial = async p => { adLog.push('inter:' + p); return { shown: true }; };
    PLATFORM.ads.rewarded = async p => { adLog.push('reward:' + p); return { shown: true, rewarded: window.adResult !== false }; };
    PLATFORM.store.state = () => 'ready'; PLATFORM.store.product = () => ({ priceString: '₪3.90', price: 3.9, currency: 'ILS' });
    PLATFORM.store.buy = async id => { SF.grant(id); return 'ok'; };
  });
  return page;
}
// The good bot finishes the level at high speed; the normal game loop then shows the result.
const win = p => p.evaluate(() => { let n = 0; while (game.status === 'playing' && n++ < 40000) { if (PF.canLaunch(game)) PF.bots.greedy(game); PF.step(game, 0.05); } return game.status; });
const lose = p => p.evaluate(() => { let n = 0; while (game.status === 'playing' && n++ < 40000) { for (let i = 0; i < game.lanes.length; i++) { const s = game.lanes[i][0]; if (s && !PF.exposedColors(game).has(s.color) && PF.canLaunch(game)) PF.launchFromLane(game, i); } if (PF.canLaunch(game)) for (let i = 0; i < game.lanes.length; i++) PF.launchFromLane(game, i, false); PF.step(game, 0.05); } return game.status; });
const tap = async (p, x, y) => { const v = p.viewportSize(), s = Math.min(v.width / 400, v.height / 820); await p.mouse.click((x + (v.width / s - 400) / 2) * s, (y + (v.height / s - 820) / 2) * s); };
const level = p => p.evaluate(() => SF.state().levelIndex + 1);

// 1. New player: straight into level 1, wins, doubles the coins with an ad, lands on level 2
let p = await open({ width: 393, height: 852 });
assert.equal(await p.evaluate(() => document.getElementById('mn').hidden), true);
assert.equal(await win(p), 'won'); await p.waitForTimeout(2200); await p.screenshot({ path: shots + 'web-win.png' });
await tap(p, 270, 545); await p.waitForTimeout(1300);
assert.equal(await level(p), 2); assert.equal((await p.evaluate(() => SF.econ())).coins, 40);
assert.ok(events.some(e => e.startsWith('af_tutorial_completion')));
assert.deepEqual(await p.evaluate(() => [PF.REVIVE.prices[0], PF.REVIVE.prices[1], PF.ECON.coinStep, PF.BOOSTERS.sort.price]), [150, 300, 10, 2000], 'live settings are range-checked');
await p.close();

// 2. Loss: free revive by ad; a closed ad gives nothing; then a booster without coins offers an ad
p = await open({ width: 375, height: 667 }, { level: 20, progress: 19, coins: 0, boosters: { slot: 0, sort: 0, unpark: 0 }, tips: true });
await p.click('#mPlay'); assert.equal(await lose(p), 'lost'); await p.waitForTimeout(1900); await p.screenshot({ path: shots + 'web-offer.png' });
await p.evaluate(() => { window.adResult = false; }); await tap(p, 200, 512); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => game.status), 'lost');
await p.evaluate(() => { window.adResult = true; }); await tap(p, 200, 512); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => game.revives), 1);
await p.close();

// 3. Ads between levels from level 8, every third win; none after buying No Ads
for (const owned of [{}, { noads: true }]) {
  p = await open({ width: 412, height: 915 }, { level: 8, progress: 7, coins: 50, owned, winsSinceAd: 0 });
  await p.click('#mPlay');
  for (let i = 0; i < 3; i++) { assert.equal(await win(p), 'won'); await p.waitForTimeout(1500); await tap(p, 130, 545); await p.waitForTimeout(1000); }
  assert.deepEqual(await p.evaluate(() => adLog), owned.noads ? [] : ['inter:level_break']); assert.equal(await level(p), 11);
  await p.close();
}
// 4. Shop shows the store's price and hands over the goods; the back button walks out
p = await open({ width: 393, height: 852 }, { level: 9, progress: 8, coins: 0 });
await p.click('#mShop'); assert.match(await p.textContent('[data-buy=chest]'), /₪3.90/); await p.click('[data-buy=chest]'); await p.waitForTimeout(100);
assert.equal((await p.evaluate(() => SF.econ())).coins, 4000); await p.click('[data-buy=noads]'); await p.waitForTimeout(100); assert.equal(await p.textContent('[data-buy=noads]'), 'Owned');
await p.screenshot({ path: shots + 'web-shop.png' });
assert.equal(await p.evaluate(() => MENU.back()), true); assert.equal(await p.evaluate(() => MENU.back()), false);
await p.click('#mMap'); await p.screenshot({ path: shots + 'web-map.png' }); await p.close();
// 5. The end of the game
const total = JSON.parse(readFileSync(new URL('game.js', dir), 'utf8').match(/window\.SF_LEVELS=(\[.*?\]);\n/s)[1]).length;
p = await open({ width: 393, height: 852 }, { level: total, progress: total - 1, coins: 0 });
await p.click('#mPlay'); assert.equal(await win(p), 'won'); await p.waitForTimeout(1500); await tap(p, 130, 545); await p.waitForTimeout(1200);
assert.match(await p.textContent('#mnCard'), /cleared every level/); await p.close();

assert.deepEqual(errors, []); await browser.close(); srv.close();
console.log(`e2e passed: ${total} levels in the build, ${events.length} events seen`);
