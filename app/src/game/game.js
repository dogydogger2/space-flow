(() => {
  const PF = window.PF, COLORS = PF.COLORS, CFG = PF.CFG;
  const VW = 400, VH = 820, FONT = 'system-ui, -apple-system, sans-serif';
  const cv = document.getElementById('c'), ctx = cv.getContext('2d');
  const P = window.PLATFORM;
  // The 400x820 stage is centred inside the safe area; the background fills the whole screen (OX/OY = side margins).
  let scale = 1, dpr = 1, OX = 0, OY = 0, FW = VW, FH = VH;
  const store = { get(k, d) { try { const v = localStorage.getItem('sf_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
                  set(k, v) { try { localStorage.setItem('sf_' + k, JSON.stringify(v)); } catch (e) {} } };
  let levelIndex = Math.min(PF.LEVELS.length - 1, Math.max(0, store.get('level', 1) - 1));
  let coins = store.get('coins', 0), coinShown = coins, muted = store.get('muted', false);
  let vibrate = store.get('vibrate', true), progress = store.get('progress', 0), boosters = store.get('boosters', { slot: 1, sort: 1, unpark: 1 });
  // CR-05 economy + CR-08 store build: real purchases and ads go through window.PLATFORM
  const LEDGER0 = { purchases: 0, rewarded: 0, interstitial: 0, revivesCoins: 0, revivesAd: 0, coinsEarned: 0, coinsSpent: 0, boosterUses: 0, levelsWon: 0, levelsLost: 0 };
  let ledger = Object.assign({}, LEDGER0, store.get('ledger', {})), owned = store.get('owned', {}), ads = store.get('ads', { d: '', n: 0 }), winsSinceAd = store.get('winsSinceAd', 0);
  const saveAll = () => { store.set('coins', coins); store.set('muted', muted); store.set('vibrate', vibrate); store.set('progress', progress); store.set('boosters', boosters);
    store.set('ledger', ledger); store.set('owned', owned); store.set('ads', ads); store.set('winsSinceAd', winsSinceAd); P.saved(); };
  const today = () => new Date().toISOString().slice(0, 10);
  const track = (t, d = {}) => { P.track(t, Object.assign({ lvl: levelIndex + 1 }, d)); };
  const adsLeft = () => PF.ADS.dailyCap - (ads.d === today() ? ads.n : 0);
  function countAd(kind, placement) { if (ads.d !== today()) ads = { d: today(), n: 0 }; ads.n++; ledger[kind]++; saveAll(); track('ad', { kind, placement }); }
  function spend(n) { coins -= n; ledger.coinsSpent += n; }
  // Rewarded ad: the reward is given only when the ad network confirms it was earned.
  async function rewarded(placement, onReward) {
    if (adBusy) return;
    if (adsLeft() <= 0) return toast('No more ads today');
    adBusy = true; paused = true; suspendAudio();
    const r = await P.ads.rewarded(placement);
    adBusy = false; paused = false; resumeAudio();
    if (r.rewarded) { countAd('rewarded', placement); onReward(); }
    else toast(r.shown ? 'Ad closed early: no reward' : 'No ad available right now');
  }
  let adBusy = false;
  let g, L, fx, T = 0, paused = false;

  // ---------- colour helpers ----------
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (h, t, k) => { const a = hex(h), b = t === 'w' ? [255, 255, 255] : [0, 0, 0]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`; };
  const ease = { out: t => 1 - (1 - t) ** 3, back: t => { const c = 1.7; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; }, inOut: t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2 };

  function resize() {
    const safe = getComputedStyle(document.getElementById('safe')); // notch and home-bar margins
    const w = window.innerWidth, h = window.innerHeight, top = parseFloat(safe.paddingTop) || 0, bottom = parseFloat(safe.paddingBottom) || 0;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    scale = Math.min(w / VW, (h - top - bottom) / VH);
    FW = w / scale; FH = h / scale; OX = (FW - VW) / 2; OY = top / scale + ((h - top - bottom) / scale - VH) / 2;
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cubeCache = {}; bgCache = null;
  }
  window.addEventListener('resize', resize);

  // ---------- sound (synthesised, no files) ----------
  let ac = null;
  function audio() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (ac && ac.state === 'suspended') ac.resume(); return ac; }
  function suspendAudio() { if (ac && ac.state === 'running') ac.suspend(); }
  function resumeAudio() { if (ac && ac.state !== 'running') ac.resume(); }
  function tone(f0, f1, dur, type = 'sine', vol = .12, delay = 0) {
    if (muted || !ac) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), gn = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    gn.gain.setValueAtTime(vol, t); gn.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(gn).connect(ac.destination); o.start(t); o.stop(t + dur + .02);
  }
  const sfx = {
    launch: () => { tone(220, 880, .22, 'triangle', .1); },
    push: () => { tone(300, 1200, .1, 'sawtooth', .04); },
    pew: () => tone(1400 + Math.random() * 300, 380, .07, 'square', .035),
    pop: n => tone(500 + Math.min(n, 30) * 18, 260, .09, 'sine', .09),
    slot: () => tone(180, 110, .12, 'triangle', .12),
    warp: () => tone(900, 1800, .16, 'sine', .06),
    deny: () => { tone(160, 140, .12, 'square', .05); },
    win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, .22, 'triangle', .12, i * .11)),
    lose: () => [392, 330, 262].forEach((f, i) => tone(f, f * .97, .25, 'triangle', .1, i * .14))
  };
  const buzz = ms => { if (vibrate) P.haptic(Array.isArray(ms) ? 'success' : ms >= 60 ? 'error' : ms >= 20 ? 'medium' : 'light'); };

  // ---------- level setup ----------
  function newGame(i) {
    levelIndex = i; store.set('level', i + 1);
    g = PF.createGame(i);
    track('start');
    fx = { shots: [], shards: [], flashes: [], flights: [], rings: [], toasts: [], confetti: [], coinsFly: [],
           lastPos: {}, recoil: {}, bump: {}, boost: {}, laneOff: g.lanes.map(() => 0), laneShake: {}, hiddenSlot: {}, slotShake: 0,
           combo: 0, comboT: 0, endT: 0, panelT: -1, shake: 0, reward: 0, rewardShown: 0, boardFlash: 0 };
    const m = CFG.margin, maxDim = Math.max(g.W, g.H);
    const cs = Math.floor(320 / (maxDim + 2 * m + 1));
    const top = 96;
    L = { cs, bx: VW / 2 - g.W * cs / 2, by: top + (m + .5) * cs + (maxDim - g.H) * cs / 2 };
    L.trackBottom = top + (maxDim + 2 * m + 1) * cs;
    L.slotY = L.trackBottom + 64;
    L.laneY = L.slotY + 84;
    cubeCache = {};
    window.game = g;
  }
  const toScreen = (x, y) => [L.bx + x * L.cs, L.by + y * L.cs];
  function slotRect(i) { const n = g.slots.length, gap = n > 5 ? 7 : 10, w = Math.min(54, Math.floor((VW - 24 - (n - 1) * gap) / n)), x0 = VW / 2 - (n * w + (n - 1) * gap) / 2; return { x: x0 + i * (w + gap), y: L.slotY - 27, w, h: 54 }; }
  const laneX = i => VW / 2 + (i - (g.lanes.length - 1) / 2) * 104;
  const dockPos = () => toScreen(-CFG.margin, g.H + CFG.margin);
  const BTN = { pause: { x: 12, y: 16, w: 44, h: 34 } };
  // booster bar along the bottom (CR-03)
  const BOOST_KEYS = ['slot', 'sort', 'unpark'], BOOST_LABEL = { slot: '+1 Slot', sort: 'Sort', unpark: 'Unpark' };
  const boostRect = i => ({ x: 16 + i * 126, y: VH - 58, w: 116, h: 46 });
  const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

  // ---------- input ----------
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); audio();
    const b = cv.getBoundingClientRect(), p = { x: (e.clientX - b.left) / scale - OX, y: (e.clientY - b.top) / scale - OY };
    if (paused) return;
    if (inRect(p, BTN.pause) && fx.panelT < 0) return window.MENU && window.MENU.pause();
    if (fx.panelT >= 0) {
      const pb = panelButtons();
      if (g.status === 'won' && inRect(p, pb.main)) return collectAndNext(1);
      if (g.status === 'won' && inRect(p, pb.alt)) return rewarded('x2_coins', () => collectAndNext(2));
      if (g.status === 'lost' && offerOpen()) {
        const ob = offerButtons(), price = PF.REVIVE.prices[g.revives || 0];
        if (inRect(p, ob.coins)) { if (coins < price) { window.MENU.shop(`You need ${price - coins} more coins to continue.`); return; } spend(price); ledger.revivesCoins++; track('revive', { via: 'coins', price }); return doRevive(); }
        if (adReviveOk() && inRect(p, ob.ad)) return rewarded('revive', () => { ledger.revivesAd++; track('revive', { via: 'ad' }); doRevive(); });
        if (inRect(p, ob.no)) { fx.declined = true; ledger.levelsLost++; saveAll(); track('lose', { revives: g.revives || 0 }); fx.panelT = 0; }
        return;
      }
      if (g.status === 'lost' && inRect(p, pb.main)) return newGame(levelIndex);
      if (g.status === 'lost' && inRect(p, pb.alt)) return window.MENU && window.MENU.home();
      return;
    }
    if (inRect(p, { x: 300, y: 12, w: 96, h: 42 })) return window.MENU && window.MENU.shop();
    if (g.status !== 'playing') return;
    for (let i = 0; i < 3; i++) if (inRect(p, boostRect(i))) return useBooster(BOOST_KEYS[i]);
    for (let i = 0; i < g.slots.length; i++) {
      const s = g.slots[i];
      if (s && !fx.hiddenSlot[s.id] && inRect(p, slotRect(i))) {
        const r = slotRect(i), shooter = { ...s };
        if (PF.launchFromSlot(g, i)) startLaunch(shooter, r.x + r.w / 2, r.y + r.h / 2, 40); else deny('s' + i);
        return;
      }
    }
    for (let i = 0; i < g.lanes.length; i++) {
      const dx = p.x - laneX(i), dy = p.y - L.laneY;
      if (dx * dx + dy * dy < 34 * 34 && g.lanes[i].length) {
        const shooter = g.lanes[i][0];
        if (PF.launchFromLane(g, i)) { startLaunch(shooter, laneX(i), L.laneY, 50); fx.laneOff[i] = 52; }
        else deny('l' + i);
        return;
      }
    }
  });
  function startLaunch(sh, x, y, size) {
    const [dx, dy] = dockPos();
    fx.flights.push({ id: sh.id, color: sh.color, ammo: sh.ammo, x0: x, y0: y, x1: dx, y1: dy, s0: size, s1: L.cs * 1.85, t: 0, dur: CFG.launchDelay, arc: 60 });
    sfx.launch(); buzz(8);
  }
  // Only a full belt blocks a launch now; a busy dock gets pushed instead.
  function deny(key) {
    fx.laneShake[key] = .3; sfx.deny();
    toast(`Belt full (${g.cap}/${g.cap}): wait for a saucer to leave`);
  }
  function toast(msg, ok) { fx.toasts = [{ msg, t: 1.3, ok }]; }
  // Own one → free. Otherwise buy with coins. Refused boosters cost nothing.
  const REFUSE = { slot: 'Already at the 7-slot maximum', sort: 'Every lane front is already playable', unpark: 'No saucer is parked' };
  function useBooster(k) {
    const B = PF.BOOSTERS[k], own = boosters[k] > 0;
    if (!B.fn(structuredClone(g))) { sfx.deny(); return toast(REFUSE[k]); } // would do nothing: don't sell it or show an ad for it
    if (!own && coins < B.price) { sfx.deny(); paused = true; return window.MENU.boosterOffer(k, B.price, coins, !fx.freeBoosterUsed && adsLeft() > 0); }
    if (!B.fn(g)) { sfx.deny(); return toast(REFUSE[k]); }
    if (own) boosters[k]--; else spend(B.price);
    ledger.boosterUses++; track('booster', { k, via: own ? 'own' : 'coins' });
    saveAll(); fx.boostFlash = { k, t: .5 }; sfx.warp(); buzz(15);
    toast(own ? `${BOOST_LABEL[k]} used` : `${BOOST_LABEL[k]} bought: −${B.price} coins`, true);
  }
  // free booster from a rewarded ad (once per level)
  function adBooster(k) { rewarded('booster', () => { fx.freeBoosterUsed = true; if (PF.BOOSTERS[k].fn(g)) { ledger.boosterUses++; saveAll(); track('booster', { k, via: 'ad' }); fx.boostFlash = { k, t: .5 }; sfx.warp(); toast(`${BOOST_LABEL[k]}: free from ad`, true); } else toast(REFUSE[k]); }); }
  // revive (CR-05): +1 slot, stranded saucer parks in it
  const offerOpen = () => g.status === 'lost' && !fx.declined && (g.revives || 0) < PF.REVIVE.maxPerLevel;
  const adReviveOk = () => PF.REVIVE.adForFirst && !(g.revives || 0) && adsLeft() > 0;
  function doRevive() { if (PF.revive(g)) { fx.panelT = -1; fx.endT = 0; saveAll(); sfx.win(); buzz(30); toast('Back in the game: +1 parking slot', true); } }
  function collectAndNext(mult) {
    const [px, py] = [VW / 2, 470];
    for (let k = 0; k < 10; k++) fx.coinsFly.push({ x: px + (Math.random() - .5) * 60, y: py + (Math.random() - .5) * 30, t: -k * .04 });
    coins += fx.reward * mult; ledger.coinsEarned += fx.reward * mult; ledger.levelsWon++;
    const I = PF.ADS.interstitial, showAd = !owned.noads && levelIndex + 1 >= I.fromLevel && ++winsSinceAd >= I.everyWins;
    if (showAd) winsSinceAd = 0;
    saveAll();
    const next = () => levelIndex + 1 < PF.LEVELS.length ? newGame(levelIndex + 1) : window.MENU && window.MENU.home();
    setTimeout(async () => {
      if (showAd) {
        adBusy = true; paused = true; suspendAudio();
        const r = await P.ads.interstitial('level_break');
        adBusy = false; paused = false; resumeAudio();
        if (r.shown) countAd('interstitial', 'level_break');
      }
      next();
    }, 650);
    fx.panelT = -2;
  }

  // ---------- art: cached cube sprites ----------
  let cubeCache = {};
  function cubeSprite(color) {
    const key = color + L.cs;
    if (cubeCache[key]) return cubeCache[key];
    const s = L.cs, px = Math.ceil(s * scale * dpr), c = document.createElement('canvas');
    c.width = c.height = px; const x = c.getContext('2d'); x.scale(px / s, px / s);
    const base = COLORS[color], p = 1, w = s - 2 * p, r = Math.max(2, s * .16);
    x.fillStyle = mix(base, 'k', .45); x.beginPath(); x.roundRect(p, p, w, w, r); x.fill();
    x.fillStyle = base; x.beginPath(); x.roundRect(p, p, w, w - s * .14, r); x.fill();
    x.fillStyle = mix(base, 'w', .35); x.beginPath(); x.roundRect(p + w * .12, p + w * .1, w * .76, w * .26, r * .6); x.fill();
    x.fillStyle = 'rgba(255,255,255,.75)'; x.fillRect(p + w * .2, p + w * .16, w * .14, w * .1);
    return (cubeCache[key] = c);
  }

  // saucer = shooter sprite (original design: alien pilot in a mini saucer)
  function saucer(x, y, size, color, ammo, o = {}) {
    const a = o.alpha ?? 1, sx = o.sx ?? 1, sy = o.sy ?? 1, look = o.look ?? [0, 1];
    if (a <= 0) return;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); if (o.rot) ctx.rotate(o.rot); ctx.scale(sx, sy);
    const base = COLORS[color], w = size, h = size * .42;
    // glow
    ctx.fillStyle = mix(base, 'w', .1); ctx.globalAlpha = a * .18; ctx.beginPath(); ctx.ellipse(0, h * .3, w * .62, h * .7, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = a;
    // cannon
    if (o.cannon) { ctx.save(); ctx.rotate(Math.atan2(look[1], look[0])); ctx.fillStyle = '#C9D2F2'; ctx.fillRect(w * .18, -w * .07, w * .32, w * .14); ctx.fillStyle = '#7C86B5'; ctx.fillRect(w * .42, -w * .09, w * .1, w * .18); ctx.restore(); }
    // dome
    ctx.beginPath(); ctx.ellipse(0, -h * .2, w * .3, w * .3, 0, Math.PI, 0); ctx.closePath();
    ctx.fillStyle = 'rgba(190,235,255,.35)'; ctx.fill(); ctx.strokeStyle = 'rgba(230,248,255,.85)'; ctx.lineWidth = Math.max(1, w * .04); ctx.stroke();
    // pilot eye
    ctx.fillStyle = mix(base, 'w', .55); ctx.beginPath(); ctx.arc(0, -h * .5, w * .17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, -h * .5, w * .11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#141833'; ctx.beginPath(); ctx.arc(look[0] * w * .04, -h * .5 + look[1] * w * .04, w * .055, 0, Math.PI * 2); ctx.fill();
    // body
    ctx.fillStyle = mix(base, 'k', .35); ctx.beginPath(); ctx.ellipse(0, h * .12, w * .5, h * .5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = base; ctx.beginPath(); ctx.ellipse(0, 0, w * .5, h * .46, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = mix(base, 'w', .35); ctx.beginPath(); ctx.ellipse(-w * .12, -h * .18, w * .26, h * .13, 0, 0, Math.PI * 2); ctx.fill();
    // rim lights
    for (let k = -2; k <= 2; k++) { const on = Math.sin(T * 6 + k + (o.seed || 0)) > 0; ctx.fillStyle = on ? '#FFF6B0' : 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(k * w * .19, h * .2, Math.max(1, w * .035), 0, Math.PI * 2); ctx.fill(); }
    // ammo
    if (ammo !== '' && ammo != null) {
      const fs = Math.max(11, Math.round(w * (o.small ? .36 : .4))) * (o.bump ? 1 + o.bump : 1);
      ctx.font = `800 ${fs}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(2.5, fs * .22); ctx.strokeStyle = '#141833'; ctx.lineJoin = 'round';
      ctx.strokeText(ammo, 0, h * .02); ctx.fillStyle = '#fff'; ctx.fillText(ammo, 0, h * .02);
    }
    ctx.restore();
  }

  // ---------- background ----------
  let bgCache = null;
  function background() {
    if (!bgCache) {
      const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
      const x = c.getContext('2d'); x.scale(scale * dpr, scale * dpr);
      const gr = x.createLinearGradient(0, 0, 0, FH); gr.addColorStop(0, '#0B0E24'); gr.addColorStop(1, '#1A1240'); x.fillStyle = gr; x.fillRect(0, 0, FW, FH);
      [[60, 180, 220, 'rgba(155,93,229,.18)'], [340, 560, 240, 'rgba(46,230,230,.10)'], [300, 90, 160, 'rgba(255,93,200,.10)']].forEach(([cx, cy, r, col]) => {
        const rg = x.createRadialGradient(cx, cy, 0, cx, cy, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = rg; x.fillRect(0, 0, FW, FH); });
      const rnd = PF.mulberry32(7);
      for (let i = 0; i < 140; i++) { x.fillStyle = `rgba(255,255,255,${.15 + rnd() * .5})`; const r = rnd() * 1.2 + .3; x.beginPath(); x.arc(rnd() * FW, rnd() * FH, r, 0, Math.PI * 2); x.fill(); }
      bgCache = c;
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(bgCache, 0, 0); ctx.restore();
    const rnd = PF.mulberry32(99);
    for (let i = 0; i < 18; i++) { const x = rnd() * VW, y = rnd() * VH, ph = rnd() * 6; const a = .5 + .5 * Math.sin(T * 2 + ph);
      ctx.fillStyle = `rgba(255,255,255,${a * .9})`; ctx.fillRect(x - .5, y - 2, 1, 4); ctx.fillRect(x - 2, y - .5, 4, 1); }
  }

  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
  function hudButton(r, label) {
    rr(r.x, r.y, r.w, r.h, 10); ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#DDE4FF'; ctx.font = `600 15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 1);
  }
  function coinIcon(x, y, r) {
    ctx.fillStyle = '#E8A317'; ctx.beginPath(); ctx.arc(x, y + 1, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFD23F'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFF2B0'; ctx.beginPath(); ctx.arc(x - r * .3, y - r * .3, r * .3, 0, Math.PI * 2); ctx.fill();
  }

  // ---------- main draw ----------
  function draw() {
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, OX * scale * dpr, OY * scale * dpr);
    background();
    const sh = fx.shake > 0 ? fx.shake * 6 : 0;
    ctx.save(); if (sh) ctx.translate((Math.random() - .5) * sh, (Math.random() - .5) * sh);
    const cs = L.cs, m = CFG.margin;

    // HUD
    hudButton(BTN.pause, '❚❚');
    rr(VW / 2 - 75, 16, 150, 34, 17); ctx.fillStyle = '#3D8BFF'; ctx.fill(); ctx.strokeStyle = '#9CC3FF'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `800 14px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`Level ${levelIndex + 1}`, VW / 2, 27); ctx.font = `500 10.5px ${FONT}`; ctx.fillStyle = '#DCEAFF'; ctx.fillText(g.name, VW / 2, 41);
    rr(304, 16, 84, 34, 17); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fill();
    ctx.fillStyle = '#3DDC84'; ctx.beginPath(); ctx.arc(377, 33, 10, 0, 7); ctx.fill(); ctx.fillStyle = '#0D4A2A'; ctx.font = `900 16px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('+', 377, 34);
    coinIcon(321, 33, 10); ctx.fillStyle = '#fff'; ctx.font = `800 15px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(Math.round(coinShown), 335, 34);
    rr(16, 62, VW - 32, 6, 3); ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fill();
    rr(16, 62, (VW - 32) * (1 - g.remaining / g.total), 6, 3); ctx.fillStyle = '#3DDC84'; ctx.fill();

    // orbital track
    const [tx, ty] = toScreen(-m - .62, -m - .62), tw = (g.W + 2 * m + 1.24) * cs, th = (g.H + 2 * m + 1.24) * cs;
    rr(tx, ty, tw, th, cs * 1.1); ctx.fillStyle = '#2B3266'; ctx.fill(); ctx.strokeStyle = '#5A66B0'; ctx.lineWidth = 2; ctx.stroke();
    rr(tx + cs * 1.24, ty + cs * 1.24, tw - cs * 2.48, th - cs * 2.48, cs * .45); ctx.fillStyle = '#121633'; ctx.fill(); ctx.strokeStyle = '#5A66B0'; ctx.lineWidth = 2; ctx.stroke();
    // moving chevrons show belt direction
    const gap = 1.6, off = (T * CFG.speed) % gap;
    for (let s = off; s < g.lapLen; s += gap) {
      const p = PF.beltPos(g, s), [x, y] = toScreen(p.x, p.y);
      const ang = { bottom: 0, right: -Math.PI / 2, top: Math.PI, left: Math.PI / 2 }[p.side];
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.strokeStyle = 'rgba(150,170,255,.28)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-cs * .12, -cs * .22); ctx.lineTo(cs * .1, 0); ctx.lineTo(-cs * .12, cs * .22); ctx.stroke(); ctx.restore();
    }
    // dock (launch pad): yellow when free, cyan "push" arrow when a tap would shove the saucer on it
    const [dx, dy] = dockPos(), busy = PF.dockBlocked(g);
    rr(dx - cs * .8, dy - cs * .8, cs * 1.6, cs * 1.6, 6); ctx.fillStyle = '#39417F'; ctx.fill();
    ctx.strokeStyle = busy ? '#2EE6E6' : (Math.sin(T * 5) > 0 ? '#FFD23F' : '#8A93D6'); ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.stroke(); ctx.setLineDash([]);
    const beltFull = g.belt.length >= g.cap;
    rr(16, L.slotY - 52, 84, 24, 12); ctx.fillStyle = beltFull ? '#FF4D6D' : 'rgba(255,255,255,.08)'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `700 12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`Belt ${g.belt.length}/${g.cap}`, 58, L.slotY - 39);

    // board
    rr(L.bx - 5, L.by - 5, g.W * cs + 10, g.H * cs + 10, 8); ctx.fillStyle = fx.boardFlash > 0 ? `rgba(255,255,255,${.12 + fx.boardFlash * .4})` : '#1C2250'; ctx.fill();
    for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) {
      const v = g.grid[r][c]; if (!v) continue; const [x, y] = toScreen(c, r); ctx.drawImage(cubeSprite(v), x, y, cs, cs);
    }
    for (const f of fx.flashes) { const k = f.t / .18; const [x, y] = toScreen(f.c + .5, f.r + .5), s = cs * (1 + k * .8);
      ctx.globalAlpha = 1 - k; ctx.fillStyle = '#fff'; rr(x - s / 2, y - s / 2, s, s, 4); ctx.fill(); ctx.globalAlpha = 1; }
    for (const s of fx.shards) { ctx.globalAlpha = Math.max(0, 1 - s.t / s.life); ctx.fillStyle = s.col; ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot); ctx.fillRect(-s.s / 2, -s.s / 2, s.s, s.s); ctx.restore(); }
    ctx.globalAlpha = 1;
    // laser bolts
    for (const s of fx.shots) {
      const k = Math.min(1, s.t / .1), [x1, y1] = toScreen(s.c + .5, s.r + .5);
      const hx = s.sx + (x1 - s.sx) * k, hy = s.sy + (y1 - s.sy) * k, k0 = Math.max(0, k - .45), tx0 = s.sx + (x1 - s.sx) * k0, ty0 = s.sy + (y1 - s.sy) * k0;
      ctx.lineCap = 'round'; ctx.strokeStyle = COLORS[s.color]; ctx.lineWidth = Math.max(3, cs * .28); ctx.globalAlpha = .55;
      ctx.beginPath(); ctx.moveTo(tx0, ty0); ctx.lineTo(hx, hy); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, cs * .1); ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(tx0, ty0); ctx.lineTo(hx, hy); ctx.stroke();
    }
    // saucers on the belt
    const look = { bottom: [0, -1], right: [-1, 0], top: [0, 1], left: [1, 0] };
    for (const s of g.belt) {
      if (s.delay > 0) continue;
      const p = PF.beltPos(g, s.s); let [x, y] = toScreen(p.x, p.y);
      const lk = look[p.side], rc = fx.recoil[s.id] || 0, bo = fx.boost[s.id] || 0;
      x -= lk[0] * rc * 6; y -= lk[1] * rc * 6;
      fx.lastPos[s.id] = [x, y, s.color];
      if (bo > 0) { // push streak behind the shoved saucer
        const back = { bottom: [-1, 0], right: [0, 1], top: [1, 0], left: [0, -1] }[p.side];
        ctx.strokeStyle = '#2EE6E6'; ctx.globalAlpha = bo * 2.5; ctx.lineWidth = cs * .5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + back[0] * cs * 1.6, y + back[1] * cs * 1.6); ctx.stroke(); ctx.globalAlpha = 1;
      }
      saucer(x, y, cs * 1.85, s.color, s.ammo, { cannon: true, look: lk, bump: fx.bump[s.id] || 0, seed: s.id });
    }
    for (const r of fx.rings) { const k = r.t / r.life; ctx.strokeStyle = r.col; ctx.globalAlpha = 1 - k; ctx.lineWidth = 3 * (1 - k) + .5;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r0 + k * r.r1, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1; }

    // slots
    const full = g.slots.every(Boolean), oneLeft = g.slots.filter(v => !v).length === 1;
    ctx.fillStyle = '#9AA4D8'; ctx.font = `500 12px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('Parking slots', VW / 2, L.slotY - 39);
    for (let i = 0; i < g.slots.length; i++) {
      const r = slotRect(i), shk = (fx.slotShake > 0 ? Math.sin(T * 60) * fx.slotShake * 6 : 0) + (fx.laneShake['s' + i] ? Math.sin(T * 60) * fx.laneShake['s' + i] * 10 : 0);
      rr(r.x + shk, r.y, r.w, r.h, 12); ctx.fillStyle = 'rgba(10,12,34,.75)'; ctx.fill();
      const warn = full || (oneLeft && Math.sin(T * 8) > 0);
      ctx.strokeStyle = warn ? '#FF4D6D' : 'rgba(140,155,230,.35)'; ctx.lineWidth = 1.5; ctx.stroke();
      const s = g.slots[i]; if (s && !fx.hiddenSlot[s.id]) saucer(r.x + r.w / 2 + shk, r.y + r.h / 2 + 3, 40, s.color, s.ammo, { small: true, seed: s.id });
    }

    // lanes
    const can = PF.canLaunchWithPush(g);
    for (let i = 0; i < g.lanes.length; i++) {
      const lane = g.lanes[i], x = laneX(i), off = fx.laneOff[i], shk = fx.laneShake['l' + i] ? Math.sin(T * 60) * fx.laneShake['l' + i] * 10 : 0;
      rr(x - 38, L.laneY - 36, 76, Math.min(4 * 50 + 22, VH - 70 - (L.laneY - 36)), 18); ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fill();
      for (let k = Math.min(3, lane.length - 1); k >= 0; k--) {
        const s = lane[k], front = k === 0, y = L.laneY + k * 50 + off;
        const bob = front && can ? Math.sin(T * 4 + i) * 2 : 0;
        saucer(x + (front ? shk : 0), y + bob, front ? 50 : 40, s.color, s.ammo, { alpha: front ? 1 : .55, small: !front, seed: s.id });
      }
      if (lane.length > 4) { ctx.fillStyle = '#8A93C6'; ctx.font = `500 12px ${FONT}`; ctx.fillText(`+${lane.length - 4}`, x, L.laneY + 4 * 50 - 4); }
    }

    // booster bar
    for (let i = 0; i < 3; i++) {
      const k = BOOST_KEYS[i], r = boostRect(i), own = boosters[k], fl = fx.boostFlash && fx.boostFlash.k === k ? fx.boostFlash.t : 0;
      rr(r.x, r.y, r.w, r.h, 14); ctx.fillStyle = fl > 0 ? `rgba(46,230,230,${.25 + fl})` : '#232A62'; ctx.fill(); ctx.strokeStyle = '#4A55A0'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `800 14px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(BOOST_LABEL[k], r.x + r.w / 2, r.y + 16);
      if (own > 0) { ctx.font = `700 11.5px ${FONT}`; ctx.fillStyle = '#3DDC84'; ctx.fillText(`own ×${own}`, r.x + r.w / 2, r.y + 33); }
      else { coinIcon(r.x + r.w / 2 - 18, r.y + 33, 6); ctx.font = `700 11.5px ${FONT}`; ctx.fillStyle = coins >= PF.BOOSTERS[k].price ? '#FFD23F' : '#8A93C6'; ctx.textAlign = 'left'; ctx.fillText(PF.BOOSTERS[k].price, r.x + r.w / 2 - 9, r.y + 34); }
    }

    // flights (lane -> dock, belt -> slot)
    for (const f of fx.flights) {
      const k = Math.min(1, f.t / f.dur), e = ease.inOut(k);
      const x = f.x0 + (f.x1 - f.x0) * e, y = f.y0 + (f.y1 - f.y0) * e - Math.sin(Math.PI * k) * f.arc;
      const size = f.s0 + (f.s1 - f.s0) * e, sq = k < .15 ? 1 - k * 1.5 : 1;
      saucer(x, y, size, f.color, f.ammo, { sx: 2 - sq, sy: sq, seed: f.id });
    }
    for (const c of fx.confetti) { ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); ctx.fillStyle = c.col; ctx.globalAlpha = Math.min(1, c.life);
      ctx.beginPath(); for (let j = 0; j < 5; j++) { const a = j * Math.PI * 2 / 5 - Math.PI / 2; ctx.lineTo(Math.cos(a) * c.s, Math.sin(a) * c.s); ctx.lineTo(Math.cos(a + .63) * c.s * .45, Math.sin(a + .63) * c.s * .45); } ctx.fill(); ctx.restore(); }
    ctx.globalAlpha = 1;
    ctx.restore();

    // toasts
    for (const t of fx.toasts) {
      ctx.globalAlpha = Math.min(1, t.t * 3); ctx.font = `600 13px ${FONT}`; const w = ctx.measureText(t.msg).width + 28;
      rr(VW / 2 - w / 2, L.slotY - 82, w, 28, 14); ctx.fillStyle = t.ok ? '#1FA866' : '#FF4D6D'; ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(t.msg, VW / 2, L.slotY - 67); ctx.globalAlpha = 1;
    }
    if (fx.panelT >= 0 && offerOpen() && fx.offerSeen !== (g.revives || 0) + 1) { fx.offerSeen = (g.revives || 0) + 1; track('offer', { n: fx.offerSeen }); }
    drawTips();
    if (fx.panelT >= 0) offerOpen() ? drawOffer() : drawPanel();
    for (const c of fx.coinsFly) { if (c.t < 0) continue; const k = ease.inOut(Math.min(1, c.t / .55)); coinIcon(c.x + (327 - c.x) * k, c.y + (33 - c.y) * k - Math.sin(Math.PI * k) * 60, 9); }
  }

  // ---------- first-level tutorial (CR-08): three short tips, no blocking ----------
  let tipsDone = store.get('tips', false);
  function drawTips() {
    if (tipsDone || levelIndex !== 0 || g.status !== 'playing') return;
    const parked = g.slots.some(Boolean);
    const [msg, tx, ty] = !g.taps ? ['Tap a saucer to launch it', laneX(1), L.laneY + 6]
      : parked ? ['Leftover saucers park here. Tap to relaunch!', slotRect(0).x + 27, L.slotY + 6]
      : ['Each saucer clears cubes of its own color', null, 0];
    const y = L.slotY - 41; // over the "Parking slots" label
    ctx.font = `700 13px ${FONT}`; const w = ctx.measureText(msg).width + 28;
    rr(VW / 2 - w / 2, y - 15, w, 30, 15); ctx.fillStyle = '#FFD23F'; ctx.fill();
    ctx.fillStyle = '#3A2A00'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(msg, VW / 2, y + 1);
    if (tx != null) { // tapping ring over the target
      const k = (T * 1.2) % 1; ctx.strokeStyle = '#FFD23F'; ctx.lineWidth = 3; ctx.globalAlpha = 1 - k;
      ctx.beginPath(); ctx.arc(tx, ty - 4, 26 + k * 16, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
  }

  function offerButtons() { return { coins: { x: 70, y: 420, w: 260, h: 54 }, ad: { x: 70, y: 484, w: 260, h: 50 }, no: { x: 120, y: 544, w: 160, h: 36 } }; }
  function drawOffer() {
    const k = Math.min(1, fx.panelT / .45), s = ease.back(k), price = PF.REVIVE.prices[g.revives || 0], ob = offerButtons(), afford = coins >= price;
    ctx.fillStyle = `rgba(5,6,20,${.72 * Math.min(1, fx.panelT * 3)})`; ctx.fillRect(-OX, -OY, FW, FH);
    ctx.save(); ctx.translate(VW / 2, 440); ctx.scale(s, s); ctx.translate(-VW / 2, -440);
    rr(50, 270, 300, 330, 24); ctx.fillStyle = '#B8324F'; ctx.fill(); ctx.strokeStyle = '#FF9AB0'; ctx.lineWidth = 3; ctx.stroke();
    rr(70, 290, 260, 50, 14); ctx.fillStyle = '#7E1F35'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `900 22px ${FONT}`; ctx.fillText('OUT OF SPACE!', VW / 2, 315);
    ctx.font = `700 16px ${FONT}`; ctx.fillText('Keep going with 1 more parking slot?', VW / 2, 364);
    ctx.font = `500 13px ${FONT}`; ctx.fillStyle = '#FFE3EA'; ctx.fillText(`${g.total - g.remaining}/${g.total} cubes cleared`, VW / 2, 390);
    const pulse = 1 + Math.sin(T * 5) * .025;
    ctx.save(); ctx.translate(VW / 2, ob.coins.y + ob.coins.h / 2); ctx.scale(pulse, pulse); ctx.translate(-VW / 2, -(ob.coins.y + ob.coins.h / 2));
    rr(ob.coins.x, ob.coins.y, ob.coins.w, ob.coins.h, 16); ctx.fillStyle = '#3DDC84'; ctx.fill();
    ctx.fillStyle = '#0D4A2A'; ctx.font = `900 19px ${FONT}`; ctx.fillText('Continue', VW / 2 - 38, ob.coins.y + 28);
    coinIcon(VW / 2 + 40, ob.coins.y + 27, 10); ctx.textAlign = 'left'; ctx.fillText(price, VW / 2 + 55, ob.coins.y + 28); ctx.textAlign = 'center';
    ctx.restore();
    if (!afford) { ctx.font = `600 11.5px ${FONT}`; ctx.fillStyle = '#FFE3EA'; ctx.fillText(`you have ${coins} · tap to get coins`, VW / 2, ob.coins.y + ob.coins.h + 8); }
    if (adReviveOk()) { rr(ob.ad.x, ob.ad.y + 6, ob.ad.w, ob.ad.h - 6, 14); ctx.fillStyle = '#FF8A3D'; ctx.fill(); ctx.fillStyle = '#5A2500'; ctx.font = `900 16px ${FONT}`; ctx.fillText('▶  Watch ad: continue free', VW / 2, ob.ad.y + 28); }
    ctx.fillStyle = '#FFE3EA'; ctx.font = `600 14px ${FONT}`; ctx.fillText('No thanks', VW / 2, ob.no.y + 18);
    ctx.restore();
  }
  function panelButtons() { return { main: { x: VW / 2 - 130, y: 520, w: 124, h: 50 }, alt: { x: VW / 2 + 6, y: 520, w: 124, h: 50 } }; }
  function drawPanel() {
    const k = Math.min(1, fx.panelT / .45), s = ease.back(k), won = g.status === 'won';
    ctx.fillStyle = `rgba(5,6,20,${.72 * Math.min(1, fx.panelT * 3)})`; ctx.fillRect(-OX, -OY, FW, FH);
    ctx.save(); ctx.translate(VW / 2, 440); ctx.scale(s, s); ctx.translate(-VW / 2, -440);
    rr(50, 270, 300, 320, 24); ctx.fillStyle = won ? '#2F6FE0' : '#B8324F'; ctx.fill(); ctx.strokeStyle = won ? '#9CC3FF' : '#FF9AB0'; ctx.lineWidth = 3; ctx.stroke();
    rr(70, 300, 260, 52, 14); ctx.fillStyle = won ? '#1C4FB0' : '#7E1F35'; ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `900 22px ${FONT}`;
    ctx.fillText(won ? `LEVEL ${levelIndex + 1} CLEAR!` : 'OUT OF SPACE!', VW / 2, 326);
    if (won) {
      // badge: planet with ring + rays
      ctx.save(); ctx.translate(VW / 2, 252); ctx.rotate(T * .6);
      for (let j = 0; j < 12; j++) { ctx.rotate(Math.PI / 6); ctx.fillStyle = 'rgba(255,230,120,.35)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-10, -78); ctx.lineTo(10, -78); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = '#FFD23F'; ctx.beginPath(); ctx.arc(VW / 2, 252, 38, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#FFF2B0'; ctx.beginPath(); ctx.arc(VW / 2 - 12, 240, 11, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#FF8A3D'; ctx.lineWidth = 6; ctx.beginPath(); ctx.ellipse(VW / 2, 256, 62, 14, -.25, 0, Math.PI * 2); ctx.stroke();
      ctx.font = `600 14px ${FONT}`; ctx.fillStyle = '#DCEAFF'; ctx.fillText('REWARDS', VW / 2, 378);
      rr(110, 395, 180, 96, 16); ctx.fillStyle = '#1C4FB0'; ctx.fill();
      coinIcon(VW / 2 - 30, 443, 24); ctx.fillStyle = '#fff'; ctx.font = `900 30px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText('+' + Math.round(fx.rewardShown), VW / 2, 445);
      ctx.textAlign = 'center'; ctx.font = `500 12.5px ${FONT}`; ctx.fillStyle = '#DCEAFF';
      ctx.fillText(`${g.time.toFixed(1)}s  ·  ${g.taps} taps  ·  ${g.total} cubes`, VW / 2, 503);
      const b = panelButtons();
      rr(b.main.x, b.main.y, b.main.w, b.main.h, 14); ctx.fillStyle = '#3DDC84'; ctx.fill(); ctx.fillStyle = '#0D4A2A'; ctx.font = `900 17px ${FONT}`; ctx.fillText('Continue', b.main.x + b.main.w / 2, b.main.y + 26);
      rr(b.alt.x, b.alt.y, b.alt.w, b.alt.h, 14); ctx.fillStyle = '#FF8A3D'; ctx.fill(); ctx.fillStyle = '#5A2500'; ctx.fillText('▶ x2 coins', b.alt.x + b.alt.w / 2, b.alt.y + 26);
    } else {
      saucer(VW / 2, 448, 80, 'k', '', { look: [Math.sin(T * 3), .3] });
      ctx.font = `600 15px ${FONT}`; ctx.fillStyle = '#FFE3EA';
      ctx.fillText('Parking slots are full.', VW / 2, 372); ctx.fillText('Clear the belt before slots run out.', VW / 2, 394);
      ctx.font = `500 12.5px ${FONT}`; ctx.fillText(`${g.total - g.remaining}/${g.total} cubes cleared`, VW / 2, 496);
      const b = panelButtons();
      rr(b.main.x, b.main.y, b.main.w, b.main.h, 14); ctx.fillStyle = '#3DDC84'; ctx.fill(); ctx.fillStyle = '#0D4A2A'; ctx.font = `900 17px ${FONT}`; ctx.fillText('Try again', b.main.x + b.main.w / 2, b.main.y + 26);
      rr(b.alt.x, b.alt.y, b.alt.w, b.alt.h, 14); ctx.fillStyle = '#39417F'; ctx.fill(); ctx.fillStyle = '#DDE4FF'; ctx.fillText('Home', b.alt.x + b.alt.w / 2, b.alt.y + 26);
    }
    ctx.restore();
  }

  // ---------- loop ----------
  let last = performance.now();
  function handleEvents() {
    for (const e of g.events) {
      if (e.type === 'push') {
        // the shoved saucer skips the rest of its hop and gets a speed streak
        for (const f of fx.flights) if (f.id === e.id && !f.toSlot) f.t = f.dur;
        fx.boost[e.id] = .35; sfx.push(); buzz(5);
      }
      if (e.type === 'hit') {
        const p = fx.lastPos[e.id]; const [sx, sy] = p ? [p[0], p[1]] : dockPos();
        fx.shots.push({ ...e, sx, sy, t: 0 }); fx.recoil[e.id] = 1; fx.bump[e.id] = .35; sfx.pew();
      }
      if (e.type === 'empty') {
        const [x, y, color] = fx.lastPos[e.id] || [...dockPos(), 'w'];
        fx.rings.push({ x, y, r0: 6, r1: 26, t: 0, life: .35, col: COLORS[color] }); sfx.warp();
        for (let j = 0; j < 8; j++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 60; fx.shards.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 2.5, col: '#FFF6B0', rot: 0, vr: 0, t: 0, life: .4 }); }
        fx.flights = fx.flights.filter(f => f.id !== e.id || f.toSlot);
      }
      if (e.type === 'toSlot') {
        const [x, y] = dockPos(), r = slotRect(e.slot);
        fx.hiddenSlot[e.id] = true;
        fx.flights.push({ id: e.id, color: e.color, ammo: e.ammo, x0: x, y0: y, x1: r.x + r.w / 2, y1: r.y + r.h / 2 + 3, s0: L.cs * 1.85, s1: 40, t: 0, dur: .38, arc: 40, toSlot: true });
      }
      if (e.type === 'won') { if (!tipsDone) { tipsDone = true; store.set('tips', true); } if (levelIndex >= progress) { progress = levelIndex + 1; saveAll(); } fx.endT = 0; fx.boardFlash = 1; sfx.win(); buzz([20, 40, 30]); fx.reward = PF.levelReward(levelIndex); track('win', { secs: Math.round(g.time), revives: g.revives || 0 }); fx.shake = .4;
        const [cx, cy] = toScreen(g.W / 2, g.H / 2);
        for (let j = 0; j < 60; j++) { const a = Math.random() * 6.28, v = 80 + Math.random() * 260; fx.confetti.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, s: 4 + Math.random() * 5, rot: 0, vr: (Math.random() - .5) * 8, life: 2.4, col: Object.values(COLORS)[j % 7] }); } }
      if (e.type === 'revive') {
        const si = g.slots.length - 1, sl = g.slots[si];
        if (sl) { const [x, y] = dockPos(), r = slotRect(si); fx.hiddenSlot[sl.id] = true;
          fx.flights.push({ id: sl.id, color: sl.color, ammo: sl.ammo, x0: x, y0: y, x1: r.x + r.w / 2, y1: r.y + r.h / 2 + 3, s0: L.cs * 1.85, s1: 40, t: 0, dur: .45, arc: 50, toSlot: true }); }
      }
      if (e.type === 'lost') { if ((g.revives || 0) >= PF.REVIVE.maxPerLevel) { ledger.levelsLost++; saveAll(); track('lose', { revives: g.revives || 0 }); } fx.endT = 0; fx.slotShake = .6; sfx.lose(); buzz(80); toast('Slots are full!'); }
    }
    g.events.length = 0;
  }
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (paused) { requestAnimationFrame(frame); return; }
    T += dt;
    handleEvents(); // events raised by taps (push) since last frame
    PF.step(g, dt);
    handleEvents();
    // projectile impact -> shards + flash
    for (const s of fx.shots) { s.t += dt; if (s.t >= .1 && !s.done) { s.done = true; fx.combo++; fx.comboT = .6; sfx.pop(fx.combo);
      fx.flashes.push({ r: s.r, c: s.c, t: 0 });
      const [x, y] = toScreen(s.c + .5, s.r + .5), col = COLORS[s.color];
      for (let j = 0; j < 6; j++) { const a = Math.random() * 6.28, v = 50 + Math.random() * 110; fx.shards.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: L.cs * (.18 + Math.random() * .2), col, rot: Math.random() * 6, vr: (Math.random() - .5) * 14, t: 0, life: .45 + Math.random() * .25 }); } } }
    fx.shots = fx.shots.filter(s => !s.done);
    fx.flashes.forEach(f => f.t += dt); fx.flashes = fx.flashes.filter(f => f.t < .18);
    for (const s of fx.shards) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= .96; s.vy *= .96; s.rot += s.vr * dt; }
    fx.shards = fx.shards.filter(s => s.t < s.life);
    fx.rings.forEach(r => r.t += dt); fx.rings = fx.rings.filter(r => r.t < r.life);
    for (const f of fx.flights) { f.t += dt; if (f.t >= f.dur && !f.done) { f.done = true;
      if (f.toSlot) { delete fx.hiddenSlot[f.id]; sfx.slot(); } else { const [x, y] = dockPos(); fx.rings.push({ x, y, r0: 8, r1: 18, t: 0, life: .3, col: COLORS[f.color] }); } } }
    fx.flights = fx.flights.filter(f => !f.done);
    for (const k in fx.recoil) fx.recoil[k] = Math.max(0, fx.recoil[k] - dt * 10);
    for (const k in fx.bump) fx.bump[k] = Math.max(0, fx.bump[k] - dt * 3);
    for (const k in fx.boost) fx.boost[k] = Math.max(0, fx.boost[k] - dt);
    for (const k in fx.laneShake) fx.laneShake[k] = Math.max(0, fx.laneShake[k] - dt);
    fx.laneOff = fx.laneOff.map(v => v * Math.pow(.0005, dt));
    if (fx.boostFlash) { fx.boostFlash.t -= dt; if (fx.boostFlash.t <= 0) fx.boostFlash = null; }
    fx.slotShake = Math.max(0, fx.slotShake - dt); fx.shake = Math.max(0, fx.shake - dt); fx.boardFlash = Math.max(0, fx.boardFlash - dt * 1.5);
    fx.comboT -= dt; if (fx.comboT <= 0) fx.combo = 0;
    fx.toasts.forEach(t => t.t -= dt); fx.toasts = fx.toasts.filter(t => t.t > 0);
    for (const c of fx.confetti) { c.vy += 260 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .99; c.rot += c.vr * dt; c.life -= dt * .5; }
    fx.confetti = fx.confetti.filter(c => c.life > 0 && c.y < VH + 20);
    for (const c of fx.coinsFly) c.t += dt; fx.coinsFly = fx.coinsFly.filter(c => c.t < .55);
    coinShown += (coins - coinShown) * Math.min(1, dt * 6);
    if (g.status !== 'playing' && fx.panelT !== -2) {
      fx.endT += dt;
      const delay = g.status === 'won' ? .9 : 1.1;
      if (fx.endT >= delay) { if (fx.panelT < 0) fx.panelT = 0; fx.panelT += dt; }
      if (g.status === 'won' && fx.panelT > .3) fx.rewardShown = Math.min(fx.reward, fx.rewardShown + dt * fx.reward * 1.6);
    }
    draw();
    requestAnimationFrame(frame);
  }
  window.SF = {
    start(i) { newGame(Math.max(0, Math.min(PF.LEVELS.length - 1, i))); paused = false; },
    restart() { newGame(levelIndex); paused = false; },
    state: () => ({ coins, progress, boosters: { ...boosters }, muted, vibrate, levelIndex, name: g.name, total: PF.LEVELS.length }),
    set(k, v) { if (k === 'muted') muted = v; if (k === 'vibrate') vibrate = v; if (k === 'progress') progress = v; saveAll(); },
    econ: () => ({ coins, owned: { ...owned }, ledger: { ...ledger }, adsLeft: adsLeft(), progress }),
    // Called by the store bridge after the App Store / Google Play confirmed a purchase.
    // restored = the player already got this pack's coins on another phone, so only ownership comes back.
    grant(id, { restored } = {}) {
      const it = PF.SHOP.find(x => x.id === id); if (!it) return;
      if (it.oneTime) owned[id] = true;
      if (!restored) {
        if (it.coins) { coins += it.coins; ledger.coinsEarned += it.coins; }
        if (it.boosters) for (const k of BOOST_KEYS) boosters[k] += it.boosters;
        ledger.purchases++; sfx.win();
      }
      saveAll();
    },
    adBooster(k) { adBooster(k); },
    resume() { paused = false; },
    pause() { paused = true; },
    active(on) { on ? resumeAudio() : suspendAudio(); if (!on) saveAll(); },
    playing: () => !paused && g.status === 'playing',
    busy: () => adBusy
  };
  resize(); newGame(Math.min(progress, PF.LEVELS.length - 1));
  requestAnimationFrame(frame);
})();