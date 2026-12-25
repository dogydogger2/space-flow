// Core rules. Pure logic, no rendering: runs in browser and in Node (for bot tests).
(function (root) {
  const COLORS = {
    r: '#FF4D6D', b: '#3D8BFF', y: '#FFD23F', g: '#3DDC84', p: '#9B5DE5',
    o: '#FF8A3D', k: '#3A3F66', w: '#EEF3FF', n: '#A0673A', c: '#2EE6E6', m: '#FF5DC8'
  };
  const COLOR_NAMES = { r: 'red', b: 'blue', y: 'yellow', g: 'green', p: 'purple', o: 'orange', k: 'dark', w: 'white', n: 'brown', c: 'cyan', m: 'pink' };

  // Space-themed pixel art (original designs). '.' = empty
  // Level format (shared by web + Godot): name, art[], cap = belt capacity (min 4), slots = parking slots (min 4),
  // minChunk/maxChunk = ammo per piece, hardness 0-1 = how much the queue feeds buried colors first,
  // lanes = number of queues (default 3), seed = which deal, queue (optional) = hand-made lanes [[['g',5],...],...].
  // Levels live in levels.json (shared with the Godot routes). Browser: build.py injects them as window.SF_LEVELS.
  const LEVELS = typeof module !== 'undefined' && module.exports ? require('./levels.json') : (root.SF_LEVELS || []);

  // spacing = min gap between pieces on the belt; launchDelay = hop time from queue to dock
  const CFG = { margin: 1, speed: 8, slots: 5, minSlots: 4, minCap: 4, lanes: 3, spacing: 1.2, maxStep: 0.25, launchDelay: 0.3 };
  const LIMITS = { cap: [4, 8], slots: [4, 7], lanes: [2, 4], minChunk: [1, 20], maxChunk: [1, 30], hardness: [0, 1], W: [4, 20], H: [4, 20] };

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Level generator: split each color's cube count into shooters, shuffle.
  function generateShooters(counts, rng, minC, maxC) {
    const list = [];
    if (maxC < minC) maxC = minC;
    for (const color of Object.keys(counts).sort()) {
      let left = counts[color];
      while (left > 0) {
        let s = minC + Math.floor(rng() * (maxC - minC + 1));
        if (s > left || left - s < minC) s = left;
        list.push({ color, ammo: s });
        left -= s;
      }
    }
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // Peel depth: how many "layers" must be cleared before each cube is reachable from outside.
  function peelDepth(grid) {
    const H = grid.length, W = grid[0].length, g = { W, H, grid: grid.map(r => r.slice()) }, depth = {};
    for (let layer = 0; layer < 99; layer++) {
      const hits = [];
      for (let c = 0; c < W; c++) { const a = firstCube(g, 'top', c), b = firstCube(g, 'bottom', c); a && hits.push(a); b && hits.push(b); }
      for (let r = 0; r < H; r++) { const a = firstCube(g, 'left', r), b = firstCube(g, 'right', r); a && hits.push(a); b && hits.push(b); }
      if (!hits.length) break;
      for (const h of hits) if (g.grid[h.r][h.c]) { const col = g.grid[h.r][h.c]; (depth[col] = depth[col] || []).push(layer); g.grid[h.r][h.c] = null; }
    }
    const avg = {}; for (const k in depth) avg[k] = depth[k].reduce((a, b) => a + b, 0) / depth[k].length;
    return avg;
  }

  // Queue order knob. hardness 0 = pure shuffle; 1 = colors buried deepest in the picture come out first.
  function orderShooters(list, grid, hardness, rng) {
    if (!hardness) return list;
    const d = peelDepth(grid), max = Math.max(1, ...Object.values(d));
    return list.map(s => ({ s, k: hardness * d[s.color] / max + (1 - hardness) * rng() }))
      .sort((a, b) => b.k - a.k).map(x => x.s);
  }

  // Apply floors/ceilings so every level (built-in, edited, imported) respects the design rules.
  function normalize(L) {
    const n = Object.assign({ name: 'Custom', seed: 1, minChunk: 3, maxChunk: 8, cap: 4, slots: 4, lanes: CFG.lanes, hardness: 0 }, L);
    const clamp = (k, v) => Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v));
    n.cap = clamp('cap', n.cap); n.slots = clamp('slots', n.slots); n.lanes = clamp('lanes', n.lanes);
    n.minChunk = clamp('minChunk', n.minChunk); n.maxChunk = Math.max(n.minChunk, clamp('maxChunk', n.maxChunk));
    n.hardness = clamp('hardness', +n.hardness || 0);
    return n;
  }

  function parseArt(art) {
    const H = art.length, W = art[0].length, grid = [], counts = {};
    let remaining = 0;
    for (let r = 0; r < H; r++) {
      grid.push([]);
      for (let c = 0; c < W; c++) {
        const ch = art[r][c] || '.';
        const v = ch === '.' || !COLORS[ch] ? null : ch;
        grid[r].push(v);
        if (v) { counts[v] = (counts[v] || 0) + 1; remaining++; }
      }
    }
    return { W, H, grid, counts, remaining };
  }

  // The deal: which pieces wait in which lane. Hand-made queue wins if it matches the picture's cube counts.
  function buildQueue(L, seedOverride) {
    const { grid, counts } = parseArt(L.art);
    if (L.queue && queueMatches(L.queue, counts)) return L.queue.map(lane => lane.map(([color, ammo]) => ({ color, ammo })));
    const rng = mulberry32(seedOverride != null ? seedOverride : L.seed);
    const shooters = orderShooters(generateShooters(counts, rng, L.minChunk, L.maxChunk), grid, L.hardness || 0, rng);
    const lanes = Array.from({ length: L.lanes || CFG.lanes }, () => []);
    shooters.forEach((s, i) => lanes[i % lanes.length].push(s));
    return lanes;
  }
  function queueMatches(queue, counts) {
    const sum = {};
    for (const lane of queue) for (const [c, a] of lane) sum[c] = (sum[c] || 0) + a;
    const keys = new Set([...Object.keys(sum), ...Object.keys(counts)]);
    for (const k of keys) if ((sum[k] || 0) !== (counts[k] || 0)) return false;
    return true;
  }

  function createGame(levelOrIndex, seedOverride) {
    const L = normalize(typeof levelOrIndex === 'number' ? LEVELS[levelOrIndex] : levelOrIndex);
    const { W, H, grid, counts, remaining } = parseArt(L.art);
    let id = 0;
    const lanes = buildQueue(L, seedOverride).map(lane => lane.map(s => ({ id: ++id, color: s.color, ammo: s.ammo })));
    const m = CFG.margin;
    const segs = [W + 2 * m, H + 2 * m, W + 2 * m, H + 2 * m];
    return {
      level: typeof levelOrIndex === 'number' ? levelOrIndex : -1, name: L.name, W, H, grid, counts, remaining, total: remaining,
      lanes, slots: Array(L.slots).fill(null), belt: [], cap: L.cap,
      status: remaining ? 'playing' : 'won', time: 0, taps: 0, shots: 0, pushes: 0, parks: 0, events: [],
      segs, lapLen: segs.reduce((a, b) => a + b, 0)
    };
  }

  // Position on the conveyor loop -> board-space coords + which line of cubes it faces.
  function beltPos(g, s) {
    const m = CFG.margin, L = -m, R = g.W + m, T = -m, B = g.H + m;
    const [a, b, c] = g.segs;
    if (s < a) { const x = L + s; return { x, y: B, side: 'bottom', idx: Math.floor(x) }; }
    s -= a;
    if (s < b) { const y = B - s; return { x: R, y, side: 'right', idx: Math.floor(y) }; }
    s -= b;
    if (s < c) { const x = R - s; return { x, y: T, side: 'top', idx: Math.floor(x) }; }
    s -= c;
    const y = T + s; return { x: L, y, side: 'left', idx: Math.floor(y) };
  }

  // First cube visible from a side along a row/column.
  function firstCube(g, side, idx) {
    const { W, H, grid } = g;
    if (side === 'bottom' || side === 'top') {
      if (idx < 0 || idx >= W) return null;
      if (side === 'bottom') { for (let r = H - 1; r >= 0; r--) if (grid[r][idx]) return { r, c: idx }; }
      else { for (let r = 0; r < H; r++) if (grid[r][idx]) return { r, c: idx }; }
    } else {
      if (idx < 0 || idx >= H) return null;
      if (side === 'right') { for (let c = W - 1; c >= 0; c--) if (grid[idx][c]) return { r: idx, c }; }
      else { for (let c = 0; c < W; c++) if (grid[idx][c]) return { r: idx, c }; }
    }
    return null;
  }

  function exposedColors(g) {
    const set = new Set();
    for (const side of ['bottom', 'top']) for (let i = 0; i < g.W; i++) { const f = firstCube(g, side, i); if (f) set.add(g.grid[f.r][f.c]); }
    for (const side of ['left', 'right']) for (let i = 0; i < g.H; i++) { const f = firstCube(g, side, i); if (f) set.add(g.grid[f.r][f.c]); }
    return set;
  }

  const dockBlocked = g => g.belt.some(sh => sh.s < CFG.spacing);
  function canLaunch(g) {
    if (g.status !== 'playing' || g.belt.length >= g.cap) return false;
    return !dockBlocked(g);
  }
  // Can launch if we're allowed to push the piece blocking the dock.
  const canLaunchWithPush = g => g.status === 'playing' && g.belt.length < g.cap;

  function launch(g, shooter) {
    g.belt.push({ id: shooter.id, color: shooter.color, ammo: shooter.ammo, s: 0, lastKey: null, delay: CFG.launchDelay });
    g.taps++;
    g.events.push({ type: 'launch', id: shooter.id });
  }

  // Move one piece forward along the belt, firing on the way. Returns true if it left the belt.
  function advance(g, sh, dist) {
    let left = dist;
    while (left > 0) {
      const d = Math.min(left, CFG.maxStep);
      sh.s += d; left -= d;
      if (sh.s >= g.lapLen) {
        const slot = g.slots.indexOf(null);
        if (slot === -1) { g.status = 'lost'; g.lostPiece = { id: sh.id, color: sh.color, ammo: sh.ammo }; g.events.push({ type: 'lost', color: sh.color, ammo: sh.ammo }); }
        else { g.slots[slot] = { id: sh.id, color: sh.color, ammo: sh.ammo }; g.parks++; g.events.push({ type: 'toSlot', id: sh.id, slot, color: sh.color, ammo: sh.ammo }); }
        return true;
      }
      tryFire(g, sh);
      if (sh.ammo <= 0) { g.events.push({ type: 'empty', id: sh.id }); return true; }
    }
    return false;
  }

  // Tap while the dock is busy: shove the blocking piece(s) forward so the new one fits.
  // Pieces still fire at everything they pass, so pushing never skips shots.
  function clearDock(g) {
    const order = g.belt.slice().sort((a, b) => a.s - b.s), gone = new Set();
    let need = CFG.spacing;
    for (const sh of order) {
      if (sh.s >= need) break;
      sh.delay = 0;
      g.events.push({ type: 'push', id: sh.id });
      if (advance(g, sh, need - sh.s)) gone.add(sh); else need = sh.s + CFG.spacing;
      if (g.status !== 'playing') break;
    }
    if (gone.size) g.belt = g.belt.filter(sh => !gone.has(sh));
    g.pushes++;
    if (g.remaining === 0 && g.status === 'playing') { g.status = 'won'; g.events.push({ type: 'won' }); }
  }

  function prepLaunch(g, push) {
    if (canLaunch(g)) return true;
    if (!push || !canLaunchWithPush(g)) return false;
    clearDock(g);
    return canLaunch(g);
  }

  function launchFromLane(g, i, push = true) {
    if (!g.lanes[i] || !g.lanes[i].length || !prepLaunch(g, push)) return false;
    launch(g, g.lanes[i].shift()); return true;
  }

  function launchFromSlot(g, i, push = true) {
    if (!g.slots[i] || !prepLaunch(g, push)) return false;
    launch(g, g.slots[i]); g.slots[i] = null; return true;
  }

  function tryFire(g, sh) {
    const p = beltPos(g, sh.s);
    const key = p.side + p.idx;
    if (key === sh.lastKey) return;
    sh.lastKey = key;
    const hit = firstCube(g, p.side, p.idx);
    if (!hit || g.grid[hit.r][hit.c] !== sh.color) return;
    g.grid[hit.r][hit.c] = null;
    g.remaining--; sh.ammo--; g.shots++;
    g.events.push({ type: 'hit', id: sh.id, r: hit.r, c: hit.c, color: sh.color, x: p.x, y: p.y });
  }

  function step(g, dt) {
    if (g.status !== 'playing') return;
    g.time += dt;
    const keep = [];
    for (const sh of g.belt) {
      if (sh.delay > 0) { sh.delay -= dt; keep.push(sh); continue; }
      if (g.status !== 'playing' || !advance(g, sh, CFG.speed * dt)) keep.push(sh);
    }
    g.belt = keep;
    if (g.remaining === 0 && g.status === 'playing') { g.status = 'won'; g.events.push({ type: 'won' }); }
  }

  // ---------- boosters (CR-03, same logic as Godot rules.gd) ----------
  // +1 Slot: one extra parking slot for this level (max 7).
  function boosterAddSlot(g) {
    if (g.status !== 'playing' || g.slots.length >= LIMITS.slots[1]) return false;
    g.slots.push(null); g.events.push({ type: 'booster', kind: 'slot' }); return true;
  }
  // Sort: in every lane, bring forward the first piece whose colour can be hit right now.
  function boosterSort(g) {
    if (g.status !== 'playing') return false;
    const ex = exposedColors(g); let changed = false;
    for (const lane of g.lanes) {
      if (!lane.length || ex.has(lane[0].color)) continue;
      for (let i = 1; i < lane.length; i++) if (ex.has(lane[i].color)) { lane.unshift(lane.splice(i, 1)[0]); changed = true; break; }
    }
    if (changed) g.events.push({ type: 'booster', kind: 'sort' });
    return changed;
  }
  // Unpark: every parked saucer goes back to the front of the shortest lane.
  function boosterUnpark(g) {
    if (g.status !== 'playing') return false;
    let moved = false;
    for (let i = 0; i < g.slots.length; i++) {
      if (!g.slots[i]) continue;
      let best = 0; for (let li = 0; li < g.lanes.length; li++) if (g.lanes[li].length < g.lanes[best].length) best = li;
      g.lanes[best].unshift(g.slots[i]); g.slots[i] = null; moved = true;
    }
    if (moved) g.events.push({ type: 'booster', kind: 'unpark' });
    return moved;
  }
  // ---------- revive (CR-05 fail offer) ----------
  // After a loss: +1 parking slot and the saucer that had nowhere to go parks in it; play continues.
  // Bots: hard levels go from ~48% to ~82% random-tapper wins with one revive (a +2-slot revive gave 95%: pay-to-win).
  // Revive slots may go beyond the normal 7-slot cap, up to REVIVE.maxSlots.
  const REVIVE = { addSlots: 1, maxSlots: 9, maxPerLevel: 2, prices: [200, 400], adForFirst: true };
  function revive(g) {
    if (g.status !== 'lost' || !g.lostPiece || (g.revives || 0) >= REVIVE.maxPerLevel) return false;
    const add = Math.max(1, Math.min(REVIVE.addSlots, REVIVE.maxSlots - g.slots.length));
    for (let i = 0; i < add; i++) g.slots.push(null);
    g.slots[g.slots.indexOf(null)] = g.lostPiece;
    g.lostPiece = null; g.revives = (g.revives || 0) + 1; g.status = 'playing';
    g.events.push({ type: 'revive', n: g.revives });
    return true;
  }

  // Monetization config (CR-05). The store's own localized price is shown and charged; `usd` is only the fallback label.
  const SHOP = [
    { id: 'pouch', name: 'Coin pouch', coins: 500, usd: 0.99 },
    { id: 'sack', name: 'Coin sack', coins: 1500, usd: 2.99 },
    { id: 'chest', name: 'Coin chest', coins: 4000, usd: 6.99, tag: 'Best value' },
    { id: 'starter', name: 'Starter pack', coins: 1000, boosters: 2, usd: 1.99, oneTime: true, fromLevel: 5, tag: 'One-time' },
    { id: 'noads', name: 'No Ads', noAds: true, usd: 3.99, oneTime: true, tag: 'Ad-free' }
  ];
  // Coin reward per level clear = base + step × level index (remote config can change it).
  // CR-09: the per-level part stops growing after level `coinStepCap`, so remix levels don't flood the economy.
  const ECON = { coinBase: 20, coinStep: 10, coinStepCap: 29 };
  const levelReward = i => ECON.coinBase + Math.min(i, ECON.coinStepCap) * ECON.coinStep;
  const ADS = { dailyCap: 10, rewardedSeconds: 5, interstitial: { fromLevel: 8, everyWins: 3, skipAfter: 3 } };

  const BOOSTERS = { slot: { price: 100, fn: boosterAddSlot }, sort: { price: 60, fn: boosterSort }, unpark: { price: 120, fn: boosterUnpark } };

  // ---------- bots: automatic playtesters (shared by bot_test.js and the in-game editor) ----------
  const bots = {
    // "sensible player": launches pieces whose color is reachable now, relaunches parked pieces when useful
    greedy(g) {
      const ex = exposedColors(g), onBelt = new Set(g.belt.map(s => s.color));
      for (let i = 0; i < g.slots.length; i++) { const s = g.slots[i]; if (s && ex.has(s.color) && !onBelt.has(s.color)) return launchFromSlot(g, i, false); }
      for (let i = 0; i < g.lanes.length; i++) { const s = g.lanes[i][0]; if (s && ex.has(s.color)) return launchFromLane(g, i, false); }
      const free = g.slots.filter(s => !s).length;
      if (free >= 2 && g.belt.length === 0) for (let i = 0; i < g.lanes.length; i++) if (g.lanes[i].length) return launchFromLane(g, i, false);
    },
    // "random tapper": casual player who taps any available piece, sometimes waits
    random(g, rng) {
      const opts = [];
      g.lanes.forEach((l, i) => l.length && opts.push(['lane', i]));
      g.slots.forEach((s, i) => s && opts.push(['slot', i]));
      if (!opts.length || rng() < 0.5) return;
      const [t, i] = opts[Math.floor(rng() * opts.length)];
      t === 'lane' ? launchFromLane(g, i, false) : launchFromSlot(g, i, false);
    }
  };

  function playBot(level, seed, policy, rng, dt = 1 / 20) {
    const g = createGame(level, seed);
    let guard = 0;
    while (g.status === 'playing' && guard++ < 40000) {
      if (canLaunch(g)) bots[policy](g, rng);
      step(g, dt);
      if (g.time > 600) break;
    }
    return g;
  }

  // Win rates for one level. fixedDeal = only the level's own seed (what players actually get);
  // otherwise many seeds (how hard these settings are in general).
  function simulate(level, { n = 60, fixedDeal = false, seedBase = 1000 } = {}) {
    const L = normalize(level);
    const out = { n, greedy: 0, random: 0, time: 0, parks: 0 };
    for (let k = 0; k < n; k++) {
      const seed = fixedDeal || L.queue ? L.seed : seedBase + k;
      const a = playBot(L, seed, 'greedy');
      if (a.status === 'won') { out.greedy++; out.time += a.time; }
      const b = playBot(L, seed, 'random', mulberry32(seedBase * 7 + k * 13 + 1));
      if (b.status === 'won') out.random++;
      out.parks += b.parks;
    }
    out.avgTime = out.greedy ? out.time / out.greedy : 0;
    out.greedy /= n; out.random /= n; out.parks /= n;
    return out;
  }
  function difficultyLabel(randomWin, greedyWin) {
    if (greedyWin < 0.8) return 'Unfair';
    if (randomWin >= 0.9) return 'Easy';
    if (randomWin >= 0.7) return 'Medium';
    if (randomWin >= 0.45) return 'Hard';
    return 'Very hard';
  }

  // Auto-tuner: search knob settings so the random tapper wins ~target, with a fairness floor
  // (sensible player >= 85%), then pick the deal (seed) closest to target. Generator so a UI can show progress.
  const TUNE_KNOBS = [['hardness', 0.1], ['minChunk', 1], ['maxChunk', 1], ['cap', 1], ['slots', 1], ['lanes', 1]];
  function* tune(level, target, locks = {}, { n = 40, maxEvals = 90, rng = Math.random } = {}) {
    const knobs = TUNE_KNOBS.filter(([k]) => !locks[k]);
    const score = s => Math.abs(s.random - target) + Math.max(0, 0.85 - s.greedy) * 3;
    const evalL = lv => simulate(lv, { n, seedBase: 5000 });
    const base = Object.assign({}, normalize(level)); delete base.queue;
    let cur = base, curS = evalL(cur), best = score(curS), evals = 1;
    const tryCand = cand => { evals++; const s = evalL(cand), sc = score(s); return { cand, s, sc }; };
    // 0) coarse scan: hardness x ammo size, the two knobs that move difficulty most
    const lockH = locks.hardness, lockA = locks.minChunk || locks.maxChunk;
    if (!(lockH && lockA)) {
      const hs = lockH ? [cur.hardness] : [0, 0.3, 0.6, 0.8, 1];
      const ammo = lockA ? [[cur.minChunk, cur.maxChunk]] : [[cur.minChunk, cur.maxChunk], [Math.max(1, cur.minChunk - 2), cur.minChunk + 1], [1, 3], [cur.maxChunk, cur.maxChunk + 4]];
      for (const h of hs) for (const [a, b] of ammo) {
        const r = tryCand(normalize(Object.assign({}, cur, { hardness: h, minChunk: a, maxChunk: b })));
        if (r.sc < best) { best = r.sc; cur = r.cand; curS = r.s; }
        yield { evals, maxEvals, best, s: curS, cur };
      }
    }
    while (evals < maxEvals && best > 0.04) {
      let winner = null;
      // 1) single-knob steps
      for (const [k, st] of knobs) for (const dir of [-1, 1]) {
        const cand = normalize(Object.assign({}, cur, { [k]: +(cur[k] + dir * st).toFixed(2) }));
        if (cand[k] === cur[k]) continue;
        const r = tryCand(cand); if (r.sc < best - 0.01 && (!winner || r.sc < winner.sc)) winner = r;
        yield { evals, maxEvals, best, s: curS, cur };
      }
      // 2) stuck: random jumps on 2-3 knobs at once
      for (let j = 0; !winner && j < 10 && knobs.length; j++) {
        const cand = Object.assign({}, cur);
        for (let m = 0; m < 2 + (rng() < 0.5 ? 1 : 0); m++) {
          const [k, st] = knobs[Math.floor(rng() * knobs.length)];
          cand[k] = +(cand[k] + (rng() < 0.5 ? -1 : 1) * st * (1 + Math.floor(rng() * 3))).toFixed(2);
        }
        const r = tryCand(normalize(cand)); if (r.sc < best - 0.01) winner = r;
        yield { evals, maxEvals, best, s: curS, cur };
      }
      if (!winner) break;
      cur = winner.cand; curS = winner.s; best = winner.sc;
    }
    // deal pick: the exact shuffle players get should also land near target and be winnable
    let bestSeed = cur.seed, bestD = Infinity;
    for (let i = 0; i < 20; i++) {
      const seed = i === 0 ? cur.seed : 1 + Math.floor(rng() * 9999);
      const d = simulate(Object.assign({}, cur, { seed }), { n: 30, fixedDeal: true });
      const sc = Math.abs(d.random - target) + (d.greedy < 0.95 ? 1 : 0);
      if (sc < bestD) { bestD = sc; bestSeed = seed; }
      yield { evals, maxEvals, best, s: curS, cur, dealPick: i };
    }
    cur = Object.assign({}, cur, { seed: bestSeed });
    return { level: cur, settings: curS, evals };
  }

  // Level codes: compact text you can paste into chat ("SF1:" + base64 JSON).
  function encodeLevel(L) {
    const keep = ['name', 'art', 'cap', 'slots', 'lanes', 'minChunk', 'maxChunk', 'hardness', 'seed', 'queue', 'note'];
    const o = {}; for (const k of keep) if (L[k] !== undefined && L[k] !== '' && L[k] !== null) o[k] = L[k];
    const json = JSON.stringify(o);
    const b64 = typeof btoa !== 'undefined' ? btoa(unescape(encodeURIComponent(json))) : Buffer.from(json, 'utf8').toString('base64');
    return 'SF1:' + b64;
  }
  function decodeLevel(code) {
    const t = String(code).trim().replace(/^SF1:/, '');
    const json = typeof atob !== 'undefined' ? decodeURIComponent(escape(atob(t))) : Buffer.from(t, 'base64').toString('utf8');
    const L = JSON.parse(json);
    if (!Array.isArray(L.art) || !L.art.length || typeof L.art[0] !== 'string') throw new Error('No picture in code');
    return normalize(L);
  }

  const api = { REVIVE, revive, SHOP, ADS, ECON, levelReward, BOOSTERS, boosterAddSlot, boosterSort, boosterUnpark, COLORS, COLOR_NAMES, LEVELS, CFG, LIMITS, createGame, step, beltPos, firstCube, exposedColors, peelDepth, parseArt, buildQueue, normalize,
    canLaunch, canLaunchWithPush, dockBlocked, launchFromLane, launchFromSlot, mulberry32, bots, playBot, simulate, difficultyLabel, tune, encodeLevel, decodeLevel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PF = api;
})(typeof window !== 'undefined' ? window : this);
