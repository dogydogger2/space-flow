{
  const PF = window.PF, P = window.PLATFORM, CFG = P.config, root = document.getElementById('mn'), card = document.getElementById('mnCard');
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let cameFrom = 'home', onBack = null; // onBack = what Android's back button does on this screen
  const S = () => window.SF.state();
  function open(html, back) { onBack = back || null; card.innerHTML = html; root.hidden = false; window.SF.pause(); }
  function close() { onBack = null; root.hidden = true; card.innerHTML = ''; }
  function bind(map) { for (const [id, fn] of Object.entries(map)) { const el = document.getElementById(id); if (el) el.onclick = fn; } }

  function home() {
    const s = S(), done = s.progress >= s.total, nxt = Math.min(s.progress, s.total - 1);
    open(`<h1 class="logo">${esc(CFG.appName)}</h1><div class="coins"><i></i>${s.coins} coins</div>
      <button class="go" id="mPlay">${done ? 'Play again · Level ' : 'Play · Level '}${nxt + 1}</button>
      ${done ? '<div class="sub">You cleared every level! New ones are on the way.</div>' : ''}
      <button class="blue" id="mMap">Level map</button>
      <button class="purple" id="mShop">Shop</button>
      <button class="quiet" id="mSet">Settings</button>`);
    bind({ mShop: () => { cameFrom = 'home'; shop(); }, mPlay: () => { close(); window.SF.start(nxt); }, mMap: () => { cameFrom = 'home'; map(); }, mSet: () => { cameFrom = 'home'; settings(); } });
  }
  function pause() {
    const s = S(), resume = () => { close(); window.SF.resume(); };
    open(`<h1>Paused</h1><div class="sub">Level ${s.levelIndex + 1} · ${esc(s.name)}</div>
      <button class="go" id="mRes">Resume</button>
      <button class="blue" id="mRst">Restart level</button>
      <button class="quiet" id="mMap">Level map</button>
      <button class="quiet" id="mSet">Settings</button>
      <button class="quiet" id="mHome">Home</button>`, resume);
    bind({ mRes: resume, mRst: () => { close(); window.SF.restart(); }, mMap: () => { cameFrom = 'pause'; map(); }, mSet: () => { cameFrom = 'pause'; settings(); }, mHome: home });
  }
  function map() {
    const s = S(), L = PF.LEVELS;
    // top of the path = furthest level (classic level-map direction); zig-zag rows
    const rows = L.map((lv, i) => i).reverse().map(i => {
      const done = i < s.progress, cur = i === s.progress, hard = (L[i].target || 1) <= .55;
      return `<button class="${i % 2 ? '' : 'r'}${hard ? ' hard' : ''}" data-i="${i}" ${i > s.progress ? 'disabled' : ''} aria-label="Level ${i + 1} ${esc(lv(i))}${done ? ', cleared' : cur ? ', current' : ', locked'}">
        <span class="n ${done ? 'done' : cur ? 'cur' : ''}">${done ? '✓' : i + 1}</span>${esc(L[i].name)}</button>`;
    }).join('');
    function lv(i) { return L[i].name; }
    open(`<h1>Level map</h1><div class="sub">${Math.min(s.progress, s.total)} of ${s.total} cleared</div>
      <div class="path" id="mPath">${rows}</div><button class="quiet" id="mBack">Back</button>`, () => cameFrom === 'pause' ? pause() : home());
    const path = document.getElementById('mPath');
    path.onclick = e => { const b = e.target.closest('button[data-i]'); if (!b || b.disabled) return; close(); window.SF.start(+b.dataset.i); };
    const cur = path.querySelector('.cur'); if (cur) cur.parentElement.scrollIntoView({ block: 'center' });
    bind({ mBack: () => cameFrom === 'pause' ? pause() : home() });
  }
  function settings(note = '') {
    const s = S(), back = () => cameFrom === 'pause' ? pause() : home();
    open(`<h1>Settings</h1>${note ? `<div class="note">${esc(note)}</div>` : ''}
      <div class="row"><button class="blue" id="mSnd">Sound: ${s.muted ? 'off' : 'on'}</button><button class="blue" id="mVib">Vibration: ${s.vibrate ? 'on' : 'off'}</button></div>
      <button class="quiet" id="mRestore">Restore purchases</button>
      ${P.ads.consent().gdpr ? '<button class="quiet" id="mConsent">Privacy choices</button>' : ''}
      <button class="quiet" id="mPrivacy">Privacy policy</button>
      <div class="row"><button class="quiet" id="mTerms">Terms</button><button class="quiet" id="mSupport">Support</button></div>
      <button class="quiet" id="mBack">Back</button><div class="sub">Version ${esc(CFG.version)} (${esc(CFG.build)})</div>`, back);
    bind({ mSnd: () => { window.SF.set('muted', !s.muted); settings(); }, mVib: () => { window.SF.set('vibrate', !s.vibrate); settings(); },
      mRestore: async ev => { ev.target.disabled = true; ev.target.textContent = 'Checking the store…'; const r = await P.store.restore(); if (!root.hidden) settings({ ok: 'Purchases restored', none: 'No earlier purchases found', failed: 'Could not reach the store. Try again.', unavailable: 'The store is not available on this device' }[r]); },
      mConsent: () => P.ads.privacyOptions(), mPrivacy: () => P.openUrl(CFG.urls.privacy), mTerms: () => P.openUrl(CFG.urls.terms), mSupport: () => P.openUrl(CFG.urls.support), mBack: back });
  }
  // ---------- shop (CR-05, real store since CR-08) ----------
  const ICON = { pouch: '🪙', sack: '💰', chest: '🧰', starter: '🚀', noads: '🚫' };
  let backTo = null, buying = false; // backTo: where the shop returns; null = resume the game
  function shop(note = '', returnFn = null, good = false) {
    // returnFn: 'game' = back to the paused game; a screen function; or work it out from where we came from
    const again = returnFn !== null;
    backTo = returnFn === 'game' ? null : returnFn || (cameFrom === 'home' && !root.hidden ? home : null);
    if (!again) P.track('shop', { source: backTo ? 'home' : note ? 'need_coins' : 'level' });
    if (cameFrom === 'game') cameFrom = 'home';
    const e = window.SF.econ(), loading = P.store.state() === 'loading';
    const items = PF.SHOP.filter(it => !(it.fromLevel && e.progress < it.fromLevel - 1 && !e.owned[it.id])).map(it => {
      const have = it.oneTime && e.owned[it.id], p = P.store.product(it.id);
      const what = it.coins ? `${it.coins.toLocaleString('en-US')} coins${it.boosters ? ` + ${it.boosters} of each booster` : ''}` : 'Removes ads between levels. Reward ads stay optional.';
      return `<div class="item"><span class="ic">${ICON[it.id]}</span><div><b>${esc(it.name)}${it.tag ? `<span class="tag">${esc(it.tag)}</span>` : ''}</b><small>${what}</small></div>
        <button data-buy="${it.id}" ${have || !p ? 'disabled' : ''}>${have ? 'Owned' : p ? esc(p.priceString) : loading ? '…' : 'N/A'}</button></div>`;
    }).join('');
    const offline = !loading && P.store.state() !== 'ready';
    open(`<h1>Shop</h1><div class="coins"><i></i>${e.coins} coins</div>${note ? `<div class="note${good ? ' good' : ''}">${esc(note)}</div>` : ''}
      <div class="shop" id="mItems">${items}</div>${offline ? '<div class="err">The store is not reachable right now.</div>' : ''}
      <button class="quiet" id="mBack">${backTo ? 'Back' : 'Back to game'}</button>`, leaveShop);
    document.getElementById('mItems').onclick = ev => { const b = ev.target.closest('[data-buy]'); if (b && !b.disabled) buy(b.dataset.buy, b); };
    bind({ mBack: leaveShop });
  }
  function leaveShop() { if (buying) return; if (backTo) backTo(); else { close(); window.SF.resume(); } }
  async function buy(id, btn) {
    if (buying) return;
    const it = PF.SHOP.find(x => x.id === id), ret = backTo || 'game';
    buying = true; btn.textContent = '…'; btn.disabled = true;
    const r = await P.store.buy(id); buying = false;
    shop({ ok: `${it.name} added. Thank you!`, cancelled: '', pending: 'Waiting for approval. You get it as soon as the store confirms.', failed: 'The purchase did not go through. You were not charged.', unavailable: 'The store is not reachable right now.' }[r], ret, r === 'ok');
  }
  function boosterOffer(k, price, coins, adOk) {
    cameFrom = 'game';
    const name = { slot: '+1 Slot', sort: 'Sort', unpark: 'Unpark' }[k], no = () => { close(); window.SF.resume(); };
    open(`<h1>${name}</h1><div class="sub">Costs ${price} coins · you have ${coins}</div>
      ${adOk ? `<button class="go" id="mAd" style="font-size:19px">▶ Watch ad: use it free</button>` : ''}
      <button class="purple" id="mShop">Get coins</button><button class="quiet" id="mNo">Not now</button>`, no);
    bind({ mAd: () => { no(); window.SF.adBooster(k); }, mShop: () => shop(`${name} costs ${price} coins.`), mNo: no });
  }
  // Android back button. true = handled here; false = leave the app.
  function back() {
    if (buying || window.SF.busy()) return true;
    if (root.hidden) { pause(); return true; }
    if (onBack) { onBack(); return true; }
    return false;
  }
  // Prices arrived while the shop was open: draw it again.
  function storeChanged() { if (!root.hidden && !buying && document.getElementById('mItems')) shop('', backTo || 'game'); }
  window.MENU = { home, pause, map, settings, close, shop, boosterOffer, back, storeChanged };
  // New players go straight into level 1; everyone else starts at Home.
  if (S().progress > 0) home();
  P.start();
}
