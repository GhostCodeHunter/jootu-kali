// ജൂട്ട് കളി / Jootu Kali — browser client · Created by Chumi
// The browser only shows what the server sends. It never sees anyone else's cards.
(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const socket = io({ transports: ['websocket', 'polling'] });
  const SESSION_KEY = 'jootu:session';

  // ------------------------------------------------------------ language
  let lang = localStorage.getItem('jootu:lang') === 'en' ? 'en' : 'ml';
  function t(key, params = {}) {
    const dict = window.I18N[lang];
    let s = dict[key] ?? window.I18N.ml[key] ?? key;
    if (typeof s !== 'string') return s;
    return s.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? ''));
  }
  const itemName = (it) => (lang === 'en' && it?.en ? it.en : it?.name ?? '');

  // ------------------------------------------------------------ icons (inline SVG, Lucide-style)
  const ICONS = {
    mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
    micoff: '<path d="m2 2 20 20"/><path d="M18.9 13.2A7 7 0 0 0 19 12v-2"/><path d="M5 10v2a7 7 0 0 0 12 5"/><path d="M15 9.3V5a3 3 0 0 0-5.7-1.3"/><path d="M9 9v3a3 3 0 0 0 5.1 2.1"/><path d="M12 19v3"/>',
    volume: '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>',
    volumeoff: '<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>',
    book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
    chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4"/><path d="m15.4 6.5-6.8 4"/>',
    shuffle: '<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="m4 4 5 5"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    crown: '<path d="m2 6 4 12h12l4-12-6 5-4-7-4 7z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9"/><path d="M16 3.1a4 4 0 0 1 0 7.8"/>',
    arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    timer: '<path d="M10 2h4"/><path d="m12 14 3-3"/><circle cx="12" cy="14" r="8"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 15v2c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22"/><path d="M14 15v2c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    cards: '<rect x="3" y="5" width="12" height="16" rx="2"/><path d="M9 3h10a2 2 0 0 1 2 2v12"/>',
  };
  const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  const paintIcons = (root = document) => $$('[data-icon]', root).forEach((el) => { el.innerHTML = icon(el.dataset.icon); el.style.display = 'contents'; });

  function applyLanguage() {
    document.documentElement.lang = lang;
    $$('[data-t]').forEach((el) => { el.innerHTML = t(el.dataset.t); });
    $$('[data-t-ph]').forEach((el) => { el.placeholder = t(el.dataset.tPh); });
    $$('[data-tip]').forEach((el) => { el.title = t(el.dataset.tip); el.setAttribute('aria-label', t(el.dataset.tip)); });
    $$('.lang-switch').forEach((box) => {
      box.innerHTML = ['ml', 'en'].map((l) => `<button type="button" data-lang="${l}" aria-pressed="${l === lang}" lang="${l}" aria-label="${l === 'ml' ? 'മലയാളം' : 'English'}"><span class="full">${l === 'ml' ? 'മലയാളം' : 'English'}</span><span class="short">${l === 'ml' ? 'മല' : 'EN'}</span></button>`).join('');
    });
    $('#rules-list').innerHTML = t('rules').map((r) => `<li>${r}</li>`).join('');
    $('#templates').innerHTML = t('templates').map((x, i) => `<button type="button" data-tpl="${i}">${esc(x)}</button>`).join('');
    renderChatLog();
    S.settingsKey = '';
    paintVoice();
    paintSound();
    if (S.state && S.me) render();
    if (!$('#win-overlay').classList.contains('hidden')) openWin(false);
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]');
    if (!b || b.dataset.lang === lang) return;
    lang = b.dataset.lang;
    localStorage.setItem('jootu:lang', lang);
    applyLanguage();
  });

  const S = {
    me: null, state: null, hand: [], receivedId: null, selected: null, clockOffset: 0,
    lastPassN: 0, lastPhase: null, lastRound: 0, winShown: 0,
    sound: localStorage.getItem('jootu:sound') !== 'off', unread: 0, settingsKey: '', picking: false, chat: [],
  };

  // ------------------------------------------------------------ sound (WebAudio, no files)
  let actx = null;
  function tone(freq, dur = 0.12, type = 'sine', vol = 0.15, when = 0) {
    if (!S.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const at = actx.currentTime + when;
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, at);
      g.gain.setValueAtTime(vol, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
      o.connect(g).connect(actx.destination);
      o.start(at);
      o.stop(at + dur + 0.02);
    } catch { /* audio not available */ }
  }
  const sfx = {
    pass: () => { tone(520, 0.08, 'triangle'); tone(780, 0.1, 'triangle', 0.12, 0.06); },
    receive: () => { tone(660, 0.1); tone(990, 0.16, 'sine', 0.12, 0.08); },
    turn: () => { tone(392, 0.12, 'square', 0.05); tone(523, 0.18, 'square', 0.05, 0.12); },
    drum: () => { [0, 0.14, 0.28, 0.36].forEach((w, i) => tone(i % 2 ? 140 : 95, 0.18, 'sine', 0.35, w)); }, // chenda-style
    win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 'triangle', 0.14, i * 0.12)); sfx.drum(); },
    pop: () => tone(880, 0.05, 'sine', 0.08),
    error: () => { tone(220, 0.15, 'sawtooth', 0.05); tone(180, 0.2, 'sawtooth', 0.05, 0.12); },
  };

  // ------------------------------------------------------------ helpers
  let toastTimer;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }
  function emit(ev, data = {}) {
    return new Promise((resolve) => {
      socket.timeout(8000).emit(ev, data, (err, res) => {
        if (err) { toast(t('conn_problem')); return resolve({ ok: false }); }
        if (!res?.ok && res?.error) { toast(t(res.error, res.params)); sfx.error(); }
        resolve(res || { ok: false });
      });
    });
  }
  const show = (screen) => $$('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${screen}`));
  const item = (idx) => S.state?.settings.items[idx] || { name: '?', emoji: '🎴', color: '#888' };
  const myPlayer = () => S.state?.players.find((p) => p.id === S.me);
  const isHost = () => S.state?.hostId === S.me;
  const nameOf = (id) => S.state?.players.find((p) => p.id === id)?.name || '';

  function cardHTML(card, extra = '', inner = '') {
    if (!card) return `<div class="card back ${extra}"><div class="lattice"></div><div class="medal">ജൂ</div></div>`;
    const it = item(card.idx);
    return `<div class="card ${extra}" style="--c:${esc(it.color)}" data-id="${esc(card.id || '')}">
      <div class="band"></div><div class="band b"></div>${inner}
      <div class="medal">${esc(it.emoji)}</div><div class="label">${esc(itemName(it))}</div></div>`;
  }
  const backHTML = () => cardHTML(null);
  function hasJootu(hand) {
    const c = {};
    return hand.some((x) => (c[x.idx] = (c[x.idx] || 0) + 1) >= 4);
  }

  // ------------------------------------------------------------ join
  $('#in-name').value = '';
  $('#in-code').value = (new URLSearchParams(location.search).get('room') || '').toUpperCase();

  $('#btn-random').addEventListener('click', () => {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $('#in-code').value = Array.from({ length: 5 }, () => A[Math.floor(Math.random() * A.length)]).join('');
    sfx.pop();
  });

  async function join(name, code, token, rejoin = false) {
    $('#btn-join').disabled = true;
    $('#join-error').textContent = '';
    const res = await new Promise((r) => socket.timeout(8000).emit('join', { name, code, token, rejoin }, (e, x) => r(e ? { ok: false, error: 'server_unreachable' } : x)));
    $('#btn-join').disabled = false;
    if (!res.ok) {
      if (token) localStorage.removeItem(SESSION_KEY);
      if (rejoin) { history.replaceState(null, '', location.pathname); $('#in-code').value = ''; return false; }
      $('#join-error').textContent = t(res.error || 'err_notnow', res.params);
      return false;
    }
    S.me = res.you;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ code: res.code, token: res.token, name }));
    history.replaceState(null, '', `?room=${res.code}`);
    S.chat = res.chat || [];
    renderChatLog();
    S.unread = 0;
    updateBadge();
    sfx.drum();
    return true;
  }

  $('#join-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#in-name').value.trim();
    const code = $('#in-code').value.trim().toUpperCase();
    if (!name) { $('#join-error').textContent = t('err_name'); $('#in-name').focus(); return; }
    if (code.length < 3) { $('#join-error').textContent = t('err_code'); $('#in-code').focus(); return; }
    const sess = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    join(name, code, sess?.code === code ? sess.token : undefined);
  });

  socket.on('connect', () => {
    // Rejoin automatically only after a refresh or reconnect while inside that same room.
    const sess = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
    if (sess?.token && urlRoom && urlRoom === sess.code) join(sess.name, sess.code, sess.token, true);
  });
  socket.on('disconnect', () => { if (S.me) toast(t('disconnected')); });
  socket.on('kicked', () => {
    localStorage.removeItem(SESSION_KEY);
    S.me = null; S.state = null;
    voiceStop();
    history.replaceState(null, '', location.pathname);
    show('join');
    toast(t('kicked_msg'));
  });

  $$('.btn-leave').forEach((b) => b.addEventListener('click', () => {
    if (!confirm(t('leave_confirm'))) return;
    socket.emit('leave');
    localStorage.removeItem(SESSION_KEY);
    S.me = null; S.state = null; S.hand = [];
    voiceStop();
    history.replaceState(null, '', location.pathname);
    $('#in-code').value = '';
    show('join');
  }));

  // ------------------------------------------------------------ state
  socket.on('state', (st) => {
    S.clockOffset = (st.serverNow || Date.now()) - Date.now();
    const prev = S.state;
    S.state = st;
    if (!S.me) return;
    document.body.classList.toggle('is-host', isHost());
    document.body.classList.toggle('is-guest', !isHost());
    $$('.room-code').forEach((el) => (el.textContent = st.code));

    if (st.lastPass && st.lastPass.n !== S.lastPassN) {
      if (S.lastPassN && prev) flyCard(st.lastPass.from, st.lastPass.to);
      S.lastPassN = st.lastPass.n;
      sfx.pass();
      if (st.turnId === S.me) setTimeout(sfx.turn, 350);
    }
    if (st.phase !== S.lastPhase) {
      if (st.phase === 'playing') sfx.drum();
      if (st.phase === 'shuffling' && st.round !== S.lastRound) { S.selected = null; S.receivedId = null; S.lastPassN = 0; }
      S.lastPhase = st.phase;
      S.lastRound = st.round;
    }
    if (st.phase === 'over' && S.winShown !== st.round) { S.winShown = st.round; openWin(true); }
    if (st.phase !== 'over') $('#win-overlay').classList.add('hidden');
    render();
  });

  socket.on('hand', ({ cards, receivedId }) => {
    S.hand = cards;
    if (receivedId) { S.receivedId = receivedId; sfx.receive(); }
    if (S.selected && !cards.some((c) => c.id === S.selected)) S.selected = null;
    if (!cards.length) S.receivedId = null;
    if (S.state) render();
  });

  function render() {
    const st = S.state;
    if (!st || !S.me) return;
    if (st.phase === 'lobby') { show('lobby'); renderLobby(); } else { show('game'); renderGame(); }
  }

  // ------------------------------------------------------------ lobby
  function renderLobby() {
    const st = S.state;
    const size = st.settings.size;
    const n = st.players.length;
    const rows = st.players.map((p) => `<li>
        <span class="av">${esc(p.avatar)}</span>
        <span class="nm">${esc(p.name)}</span>
        ${p.id === S.me ? `<span class="tag you">${t('you')}</span>` : ''}
        ${p.id === st.hostId ? `<span class="tag host">${icon('crown')}${t('host')}</span>` : ''}
        ${p.connected ? '' : `<span class="tag off">${t('offline')}</span>`}
        ${isHost() && p.id !== S.me ? `<button class="kick" data-kick="${p.id}" title="${t('tip_kick')}" aria-label="${t('tip_kick')}">${icon('x')}</button>` : ''}
      </li>`);
    for (let i = n; i < size; i++) rows.push(`<li class="empty"><span class="av">${i + 1}</span><span class="nm">${t('empty_seat')}</span></li>`);
    $('#lobby-players').innerHTML = rows.join('');
    $('#lobby-count').textContent = `${n}/${size}`;

    $('#size-value').textContent = size;
    $('#size-minus').disabled = !isHost() || size <= Math.max(st.minPlayers, n);
    $('#size-plus').disabled = !isHost() || size >= st.maxPlayers;
    $('.size-row .help').textContent = isHost() ? t('num_hint') : t('num_hint_guest');

    const allOn = st.players.every((p) => p.connected);
    $('#lobby-status').textContent = n < size ? t('need_more', { n: size - n }) : !allOn ? t('some_offline') : isHost() ? t('all_here_host') : t('all_here_guest');
    $('#btn-deal').disabled = !(n === size && allOn);
    const link = `${location.origin}/?room=${st.code}`;
    $('#btn-whatsapp').href = `https://wa.me/?text=${encodeURIComponent(t('invite_text', { code: st.code, link }))}`;
    renderSettings();
  }

  $('#lobby-players').addEventListener('click', (e) => {
    const id = e.target.closest('[data-kick]')?.dataset.kick;
    if (id && confirm(t('kick_confirm', { name: nameOf(id) }))) emit('room:kick', { id });
  });
  async function copyLink() {
    const link = `${location.origin}/?room=${S.state.code}`;
    try { await navigator.clipboard.writeText(link); toast(t('link_copied')); } catch { prompt(t('copy_link'), link); }
  }
  $('#btn-copy').addEventListener('click', copyLink);
  $('#btn-room-chip').addEventListener('click', copyLink);
  $('#btn-deal').addEventListener('click', () => emit('round:deal'));
  $('#size-minus').addEventListener('click', () => { emit('settings:update', { size: S.state.settings.size - 1 }); sfx.pop(); });
  $('#size-plus').addEventListener('click', () => { emit('settings:update', { size: S.state.settings.size + 1 }); sfx.pop(); });

  function renderSettings() {
    const st = S.state;
    const s = st.settings;
    const wrap = $('#settings');
    const key = JSON.stringify([s, isHost(), lang]);
    if (key === S.settingsKey) return;
    if (wrap.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    S.settingsKey = key;
    const host = isHost();
    const used = s.items.slice(0, s.size);
    const chips = Object.entries(st.themes)
      .map(([k, th]) => `<button type="button" class="theme-chip" data-theme="${k}" aria-pressed="${s.theme === k}" ${host ? '' : 'disabled'}><span class="e">${th.icon}</span>${esc(th.label[lang])}</button>`)
      .join('') + `<button type="button" class="theme-chip" data-theme="custom" aria-pressed="${s.theme === 'custom'}" ${host ? '' : 'disabled'}><span class="e">✍️</span>${t('custom')}</button>`;
    const editor = host && s.theme === 'custom'
      ? used.map((it, i) => `<div class="item-edit">
          <input class="emo" data-f="emoji" data-i="${i}" value="${esc(it.emoji)}" maxlength="4" aria-label="${t('emoji_n', { n: i + 1 })}" />
          <input data-f="name" data-i="${i}" value="${esc(itemName(it))}" maxlength="18" aria-label="${t('name_n', { n: i + 1 })}" />
          <input type="color" data-f="color" data-i="${i}" value="${esc(it.color)}" aria-label="${t('color_n', { n: i + 1 })}" />
        </div>`).join('') + `<p class="help">${t('custom_hint')}</p>`
      : '';
    const timers = [0, 15, 20, 30, 45, 60].map((x) => `<option value="${x}" ${s.timer === x ? 'selected' : ''}>${x ? t('seconds', { n: x }) : t('no_limit')}</option>`).join('');
    wrap.innerHTML = `<div class="theme-grid" role="group">${chips}</div>${editor}
      <h3>${t('preview')} <span class="deck-info">· ${t('deck_info', { n: s.size, c: s.size * 4 + 1 })}</span></h3>
      <div class="preview-row">${used.map((_, i) => cardHTML({ idx: i })).join('')}</div>
      <div class="opt-row">
        <label for="opt-timer">${icon('timer')}${t('timer_label')}</label>
        <select id="opt-timer" ${host ? '' : 'disabled'}>${timers}</select>
      </div>`;
  }

  $('#settings').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-theme]');
    if (!chip || !isHost()) return;
    S.settingsKey = '';
    emit('settings:update', { theme: chip.dataset.theme });
    sfx.pop();
  });
  $('#settings').addEventListener('change', (e) => {
    if (!isHost()) return;
    if (e.target.id === 'opt-timer') return emit('settings:update', { timer: Number(e.target.value) });
    const f = e.target.dataset.f;
    if (!f) return;
    const items = S.state.settings.items.map((x) => ({ ...x }));
    const i = Number(e.target.dataset.i);
    if (f === 'name') { items[i].name = e.target.value; delete items[i].en; } // a typed name shows the same in both languages
    else items[i][f] = e.target.value;
    S.settingsKey = '';
    emit('settings:update', { theme: 'custom', items }).then((r) => { if (!r.ok) { S.settingsKey = ''; renderSettings(); } });
  });

  // ------------------------------------------------------------ game table
  function renderGame() {
    const st = S.state;
    $('#round-no').textContent = st.round;
    const myTurn = st.turnId === S.me;
    const n = st.players.length;
    const myIdx = Math.max(0, st.players.findIndex((p) => p.id === S.me));
    const nextId = st.players[(myIdx + 1) % n]?.id;

    // seats around the table: me at the bottom, then clockwise in passing order
    const table = $('#table');
    const small = innerWidth <= 640;
    const seat = (n <= 5 ? 54 : n <= 7 ? 46 : 38) * (small ? 0.8 : 1);
    table.style.setProperty('--seat', `${Math.round(seat)}px`);
    $('#seats').innerHTML = st.players.map((p, i) => {
      const k = (i - myIdx + n) % n;
      const a = (90 + k * (360 / n)) * (Math.PI / 180);
      const x = 50 + 50 * Math.cos(a);
      const y = 50 + 50 * Math.sin(a);
      const cls = ['seat', p.id === S.me && 'me', p.id === st.turnId && 'turn', !p.connected && 'offline', speaking.has(p.id) && 'speaking'].filter(Boolean).join(' ');
      const chips = [];
      if (p.id === st.dealerId && ['shuffling', 'picking'].includes(st.phase)) chips.push(`<span class="chip gold">${t('dealer')}</span>`);
      if (st.phase === 'ready') chips.push(`<span class="chip">${p.ready ? '✓' : '…'}</span>`);
      else if (st.phase === 'picking' && p.id !== st.dealerId) chips.push(`<span class="chip">${p.cardCount}/4</span>`);
      else if (p.cardCount) chips.push(`<span class="chip">${p.cardCount}</span>`);
      if (k === 1 && st.phase === 'playing') chips.push(`<span class="chip next">${t('next_label')}</span>`);
      if (p.score) chips.push(`<span class="chip">★${p.score}</span>`);
      return `<div class="${cls}" data-seat="${p.id}" style="left:${x}%;top:${y}%">
        <div class="av">${esc(p.avatar)}${p.id === st.hostId ? `<span class="crown">${icon('crown')}</span>` : ''}${p.voice ? `<span class="vo">${icon('mic')}</span>` : ''}
          ${p.id === st.turnId && st.turnDeadline ? '<svg class="ring-timer" viewBox="0 0 64 64"><circle cx="32" cy="32" r="29"/></svg>' : ''}</div>
        <div class="nm">${esc(p.name)}</div>
        <div class="meta">${chips.join('')}</div>
      </div>`;
    }).join('');

    renderCenter(st, myTurn);

    // hand — matching cards grouped together
    const counts = {};
    S.hand.forEach((c) => { counts[c.idx] = (counts[c.idx] || 0) + 1; });
    const sorted = [...S.hand].sort((a, b) => counts[b.idx] - counts[a.idx] || a.idx - b.idx);
    const handEl = $('#hand');
    handEl.classList.toggle('can-pick', myTurn);
    handEl.innerHTML = sorted.length
      ? sorted.map((c) => {
          const cls = [c.id === S.selected && 'sel', counts[c.idx] >= 2 && 'match'].filter(Boolean).join(' ');
          const inner = `${c.id === S.receivedId ? `<span class="new-tag">${t('new_tag')}</span>` : ''}${counts[c.idx] >= 2 ? `<span class="count">${counts[c.idx]}/4</span>` : ''}`;
          return cardHTML(c, cls, inner);
        }).join('')
      : `<div class="hand-empty">${st.phase === 'picking' && st.dealerId !== S.me ? t('pick_hint') : t('cards_here')}</div>`;

    // banner
    let bt = '';
    if (st.phase === 'playing') bt = myTurn ? t('your_turn_long', { name: esc(nameOf(nextId)) }) : t('passing', { name: esc(nameOf(st.turnId)) });
    else if (st.phase === 'ready') bt = t('private_cards');
    else if (st.phase === 'picking') bt = st.dealerId === S.me ? t('dealer_rest') : t('picked', { n: S.hand.length });
    else if (st.phase === 'over') bt = t('won', { name: esc(st.winner?.name) });
    const banner = $('#turn-banner');
    banner.innerHTML = bt;
    banner.classList.toggle('mine', myTurn);

    // buttons
    const me = myPlayer();
    const pass = $('#btn-pass');
    pass.classList.toggle('hidden', !(st.phase === 'playing' && myTurn));
    pass.disabled = !S.selected;
    const ready = $('#btn-ready');
    ready.classList.toggle('hidden', st.phase !== 'ready');
    ready.className = `btn ${me?.ready ? 'secondary' : 'primary'}${st.phase !== 'ready' ? ' hidden' : ''}`;
    ready.style.color = me?.ready ? 'var(--on-dark)' : '';
    ready.innerHTML = me?.ready ? t('not_ready_btn') : `${icon('check')}${t('ready_btn')}`;
    const start = $('#btn-start');
    start.classList.toggle('hidden', !(st.phase === 'ready' && isHost()));
    start.disabled = !st.players.every((p) => p.ready);
    const jootu = $('#btn-jootu');
    jootu.classList.toggle('hidden', !['playing', 'ready'].includes(st.phase));
    jootu.classList.toggle('armed', hasJootu(S.hand));
  }

  function renderCenter(st, myTurn) {
    const c = $('#center');
    if (st.phase === 'shuffling') {
      const me = st.dealerId === S.me;
      c.innerHTML = `<div class="deck-stack" id="deck">${Array.from({ length: 6 }, backHTML).join('')}</div>
        <div class="big-msg">${me ? t('shuffle_you') : t('shuffle_other', { name: esc(nameOf(st.dealerId)) })}</div>
        ${me ? `<div class="center-actions"><button class="btn jootu" id="btn-shuffle">${icon('shuffle')}${t('shuffle_btn')}</button><button class="btn primary" id="btn-spread">${t('spread_btn')}</button></div>` : `<div class="small-msg">${t('get_ready')}</div>`}`;
    } else if (st.phase === 'picking') {
      const me = st.dealerId === S.me;
      const full = S.hand.length >= 4;
      c.innerHTML = `<div class="big-msg">${me ? t('others_picking') : full ? t('waiting_others') : t('pick_one')}</div>
        <div class="spread ${st.slots.length > 25 ? 'many' : ''}">${st.slots.map((owner, i) => {
          const op = st.players.find((p) => p.id === owner);
          return `<button class="slot ${owner ? (owner === S.me ? 'mine' : 'taken') : ''}" data-slot="${i}" ${owner || me || full ? 'disabled' : ''} aria-label="${i + 1}">${backHTML()}${op && owner !== S.me ? `<span class="who">${esc(op.avatar)}</span>` : ''}</button>`;
        }).join('')}</div>`;
    } else if (st.phase === 'ready') {
      const r = st.players.filter((p) => p.ready).length;
      const n = st.players.length;
      c.innerHTML = `<div class="big-msg">${t('ready_count', { r, n })}</div><div class="small-msg">${r === n ? (isHost() ? t('all_ready_host') : t('all_ready_guest')) : t('look_ready')}</div>`;
    } else if (st.phase === 'playing') {
      const lp = st.lastPass;
      c.innerHTML = `<div class="deck-stack" style="--cw:52px">${backHTML()}</div>
        <div class="big-msg">${myTurn ? t('your_turn') : t('turn_of', { name: esc(nameOf(st.turnId)) })}</div>
        <div class="small-msg">${lp ? t('pass_n', { n: lp.n, from: esc(nameOf(lp.from)), to: esc(nameOf(lp.to)) }) + (lp.auto ? ' ⏰' : '') : t('first_pass', { name: esc(nameOf(st.dealerId)) })}</div>`;
    } else if (st.phase === 'over') {
      const w = st.winner;
      c.innerHTML = `<div style="--cw:64px">${cardHTML({ idx: w?.idx ?? 0 })}</div>
        <div class="big-msg">${t('won', { name: esc(w?.name) })}</div>
        <button class="btn jootu" id="btn-showwin">${t('show_result')}</button>`;
    }
  }

  $('#center').addEventListener('click', async (e) => {
    if (e.target.closest('#btn-shuffle')) return emit('round:shuffle');
    if (e.target.closest('#btn-spread')) return emit('round:spread');
    if (e.target.closest('#btn-showwin')) return openWin(true);
    const slot = e.target.closest('[data-slot]');
    if (slot && !slot.disabled && !S.picking) {
      S.picking = true;
      slot.disabled = true;
      sfx.pop();
      await emit('round:pick', { slot: Number(slot.dataset.slot) });
      S.picking = false;
    }
  });
  socket.on('fx:shuffle', () => {
    const d = $('#deck');
    if (!d) return;
    d.classList.remove('shuffling');
    void d.offsetWidth;
    d.classList.add('shuffling');
    [0, 0.12, 0.24, 0.5, 0.62, 0.74].forEach((w) => tone(300 + Math.random() * 200, 0.04, 'triangle', 0.05, w));
  });

  $('#hand').addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (!card || S.state?.phase !== 'playing' || S.state.turnId !== S.me) return;
    S.selected = S.selected === card.dataset.id ? null : card.dataset.id;
    sfx.pop();
    renderGame();
  });
  $('#hand').addEventListener('dblclick', (e) => {
    const card = e.target.closest('.card');
    if (card && S.state?.turnId === S.me) { S.selected = card.dataset.id; passSelected(); }
  });
  async function passSelected() {
    if (!S.selected) return;
    $('#btn-pass').disabled = true;
    const r = await emit('game:pass', { cardId: S.selected });
    if (r.ok) { S.selected = null; S.receivedId = null; }
  }
  $('#btn-pass').addEventListener('click', passSelected);
  $('#btn-ready').addEventListener('click', () => emit('player:ready', { ready: !myPlayer()?.ready }));
  $('#btn-start').addEventListener('click', () => emit('round:start'));
  $('#btn-jootu').addEventListener('click', async () => { if ((await emit('game:jootu')).ok) sfx.win(); });

  // a face-down card flies from one seat to the next
  function flyCard(fromId, toId) {
    const a = $(`[data-seat="${fromId}"] .av`);
    const b = $(`[data-seat="${toId}"] .av`);
    if (!a || !b) return;
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'fly-card';
    el.innerHTML = backHTML();
    el.style.left = `${ra.left + ra.width / 2 - 20}px`;
    el.style.top = `${ra.top + ra.height / 2 - 28}px`;
    $('#fx-layer').appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transform = `translate(${rb.left - ra.left}px, ${rb.top - ra.top}px) rotate(360deg)`; }));
    setTimeout(() => { el.style.opacity = '0'; }, 600);
    setTimeout(() => el.remove(), 1100);
  }

  // turn timer ring
  setInterval(() => {
    const st = S.state;
    const ring = $('.seat.turn .ring-timer circle');
    if (!st?.turnDeadline || !ring) return;
    const total = (st.settings.timer || 30) * 1000;
    const left = Math.max(0, st.turnDeadline - (Date.now() + S.clockOffset));
    const C = 2 * Math.PI * 29;
    ring.style.strokeDasharray = C;
    ring.style.strokeDashoffset = C * (1 - left / total);
    ring.style.stroke = left < 6000 ? '#ff7b72' : '';
    if (st.turnId === S.me && left < 5000 && left > 4700) tone(880, 0.06, 'square', 0.05);
  }, 250);

  // ------------------------------------------------------------ win sheet
  function openWin(celebrate) {
    const st = S.state;
    if (!st?.winner) return;
    const w = st.winner;
    const it = item(w.idx);
    $('#win-title').textContent = w.id === S.me ? t('you_won') : t('won', { name: w.name });
    $('#win-sub').textContent = `${it.emoji} ${t('four_of', { item: itemName(it), n: w.passes })}`;
    $('#reveal').innerHTML = st.players.map((p) => `<div class="rv ${p.id === w.id ? 'win' : ''}"><span class="nm">${esc(p.avatar)} ${esc(p.name)}</span>
      <div class="cards">${(st.reveal?.[p.id] || []).map((c) => cardHTML(c)).join('')}</div></div>`).join('');
    $('#scoreboard').innerHTML = [...st.players].sort((a, b) => b.score - a.score)
      .map((p) => `<li><span>${esc(p.avatar)} ${esc(p.name)}</span><span class="pts">${icon('trophy')}${p.score}</span></li>`).join('');
    $('#win-overlay').classList.remove('hidden');
    if (celebrate) { rainPetals(it.emoji); sfx.win(); }
  }
  function rainPetals(extra) {
    const box = $('#petals');
    box.innerHTML = '';
    const flowers = ['🌼', '🌸', '🏵️', '🌺', '✨', extra];
    for (let i = 0; i < 40; i++) {
      const s = document.createElement('span');
      s.className = 'petal';
      s.textContent = flowers[i % flowers.length];
      s.style.left = `${Math.random() * 100}%`;
      s.style.fontSize = `${1 + Math.random() * 1.3}rem`;
      s.style.animationDuration = `${3 + Math.random() * 3}s`;
      s.style.animationDelay = `${Math.random() * 1.6}s`;
      box.appendChild(s);
    }
  }
  $('#btn-next').addEventListener('click', () => emit('round:deal'));
  $('#btn-tolobby').addEventListener('click', () => emit('room:lobby'));
  $('#btn-closewin').addEventListener('click', () => $('#win-overlay').classList.add('hidden'));

  // ------------------------------------------------------------ rules / sound
  $$('[data-open]').forEach((b) => b.addEventListener('click', () => $(`#${b.dataset.open}`).classList.remove('hidden')));
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('.overlay').classList.add('hidden')));
  $('#rules').addEventListener('click', (e) => { if (e.target.id === 'rules') e.target.classList.add('hidden'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('#rules').classList.add('hidden'); $('#chat-panel').classList.remove('open'); } });
  function paintSound() { $('#btn-sound').innerHTML = icon(S.sound ? 'volume' : 'volumeoff'); }
  $('#btn-sound').addEventListener('click', () => { S.sound = !S.sound; localStorage.setItem('jootu:sound', S.sound ? 'on' : 'off'); paintSound(); sfx.pop(); });

  // ------------------------------------------------------------ chat
  function msgText(m) {
    if (m.kind === 'system') {
      const p = { ...m.params };
      if (m.key === 'sys_win') p.item = itemName(item(p.idx));
      return t(m.key, p);
    }
    if (m.kind === 'template') return t('templates')[m.tpl] ?? '';
    return m.text;
  }
  function msgEl(m) {
    const d = document.createElement('div');
    d.className = `msg ${m.kind}${m.from === S.me ? ' mine' : ''}`;
    d.innerHTML = m.kind === 'system' ? esc(msgText(m)) : `<span class="who">${esc(m.avatar || '')} ${esc(m.name)}</span>${esc(msgText(m))}`;
    return d;
  }
  function renderChatLog() {
    const log = $('#chat-log');
    log.innerHTML = '';
    S.chat.forEach((m) => log.appendChild(msgEl(m)));
    log.scrollTop = log.scrollHeight;
  }
  $('#templates').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tpl]');
    if (b) emit('chat:send', { template: Number(b.dataset.tpl) });
  });
  $('#chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = $('#chat-input');
    const text = inp.value.trim();
    if (!text) return;
    if ((await emit('chat:send', { text })).ok) inp.value = '';
  });
  socket.on('chat:msg', (m) => {
    S.chat.push(m);
    if (S.chat.length > 120) S.chat.shift();
    const log = $('#chat-log');
    log.appendChild(msgEl(m));
    log.scrollTop = log.scrollHeight;
    if (m.kind !== 'system' && m.from !== S.me) {
      tone(740, 0.06, 'sine', 0.06);
      if (innerWidth <= 1000 && !$('#chat-panel').classList.contains('open')) {
        S.unread++;
        updateBadge();
        toast(`${m.name}: ${msgText(m)}`);
      }
    }
  });
  function updateBadge() {
    const b = $('#chat-badge');
    b.textContent = S.unread;
    b.classList.toggle('hidden', !S.unread);
  }
  $('#btn-chat').addEventListener('click', () => { $('#chat-panel').classList.toggle('open'); S.unread = 0; updateBadge(); });
  $('#btn-chat-close').addEventListener('click', () => $('#chat-panel').classList.remove('open'));

  $('.reactions').addEventListener('click', (e) => {
    const b = e.target.closest('[data-react]');
    if (b) socket.emit('react', { emoji: b.dataset.react });
  });
  socket.on('fx:react', ({ from, emoji }) => {
    const a = $(`[data-seat="${from}"] .av`);
    if (!a) return;
    const r = a.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'float-emoji';
    el.textContent = emoji;
    el.style.left = `${r.left + r.width / 2}px`;
    el.style.top = `${r.top - 10}px`;
    $('#fx-layer').appendChild(el);
    setTimeout(() => el.remove(), 1600);
  });

  // ------------------------------------------------------------ voice chat (WebRTC mesh, audio only)
  const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
  const voice = { on: false, stream: null, peers: new Map(), muted: false, ctx: null, meters: new Map() };
  const speaking = new Set();

  async function voiceStart() {
    if (!navigator.mediaDevices?.getUserMedia) return toast(t('voice_unsupported'));
    try {
      voice.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      return toast(t('mic_denied'));
    }
    voice.on = true;
    voice.muted = false;
    voice.ctx = voice.ctx || new (window.AudioContext || window.webkitAudioContext)();
    addMeter(S.me, voice.stream);
    const r = await emit('voice:join');
    (r.peers || []).forEach((id) => makePeer(id, true));
    paintVoice();
    toast(t('voice_on'));
  }
  function voiceStop() {
    if (!voice.on) return;
    voice.on = false;
    socket.emit('voice:leave');
    [...voice.peers.keys()].forEach(closePeer);
    voice.stream?.getTracks().forEach((tr) => tr.stop());
    voice.stream = null;
    voice.meters.clear();
    speaking.clear();
    paintVoice();
  }
  function makePeer(id, initiator) {
    if (voice.peers.has(id)) return voice.peers.get(id);
    const pc = new RTCPeerConnection(ICE);
    voice.peers.set(id, pc);
    voice.stream.getTracks().forEach((tr) => pc.addTrack(tr, voice.stream));
    pc.onicecandidate = (e) => { if (e.candidate) socket.emit('rtc:signal', { to: id, data: { candidate: e.candidate } }); };
    pc.ontrack = (e) => {
      let a = document.getElementById(`audio-${id}`);
      if (!a) { a = document.createElement('audio'); a.id = `audio-${id}`; a.autoplay = true; a.playsInline = true; document.body.appendChild(a); }
      a.srcObject = e.streams[0];
      a.play().catch(() => {});
      addMeter(id, e.streams[0]);
    };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) closePeer(id); };
    if (initiator) pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => socket.emit('rtc:signal', { to: id, data: { sdp: pc.localDescription } }));
    return pc;
  }
  function closePeer(id) {
    const pc = voice.peers.get(id);
    if (pc) { try { pc.close(); } catch { /* ignore */ } }
    voice.peers.delete(id);
    voice.meters.delete(id);
    speaking.delete(id);
    document.getElementById(`audio-${id}`)?.remove();
  }
  socket.on('rtc:signal', async ({ from, data }) => {
    if (!voice.on) return;
    const pc = voice.peers.get(from) || makePeer(from, false);
    try {
      if (data.sdp) {
        await pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer') {
          await pc.setLocalDescription(await pc.createAnswer());
          socket.emit('rtc:signal', { to: from, data: { sdp: pc.localDescription } });
        }
      } else if (data.candidate) {
        await pc.addIceCandidate(data.candidate).catch(() => {});
      }
    } catch (err) { console.warn('rtc', err); }
  });
  socket.on('rtc:peer-left', ({ id }) => closePeer(id));

  function addMeter(id, stream) {
    try {
      const an = voice.ctx.createAnalyser();
      an.fftSize = 512;
      voice.ctx.createMediaStreamSource(stream).connect(an);
      voice.meters.set(id, { an, buf: new Uint8Array(an.fftSize) });
    } catch { /* meter optional */ }
  }
  setInterval(() => {
    if (!voice.on) return;
    voice.meters.forEach(({ an, buf }, id) => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += (v - 128) ** 2;
      const loud = Math.sqrt(sum / buf.length) > 6 && !(id === S.me && voice.muted);
      const was = speaking.has(id);
      if (loud) speaking.add(id); else speaking.delete(id);
      if (loud !== was) $(`[data-seat="${id}"]`)?.classList.toggle('speaking', loud);
    });
  }, 160);

  function paintVoice() {
    const b = $('#btn-voice');
    b.classList.toggle('on', voice.on);
    b.innerHTML = icon('mic');
    const m = $('#btn-mute');
    m.classList.toggle('hidden', !voice.on);
    m.classList.toggle('warn', voice.muted);
    m.innerHTML = icon(voice.muted ? 'micoff' : 'mic');
  }
  $('#btn-voice').addEventListener('click', () => (voice.on ? (voiceStop(), toast(t('voice_off'))) : voiceStart()));
  $('#btn-mute').addEventListener('click', () => {
    voice.muted = !voice.muted;
    voice.stream?.getAudioTracks().forEach((tr) => (tr.enabled = !voice.muted));
    paintVoice();
    toast(voice.muted ? t('mic_off') : t('mic_on'));
  });

  // ------------------------------------------------------------ boot
  paintIcons();
  applyLanguage();
  addEventListener('resize', () => { if (S.state?.phase && S.state.phase !== 'lobby') renderGame(); });
})();
