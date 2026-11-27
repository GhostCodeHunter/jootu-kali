// ജൂട്ട് കളി — browser client · Created by Chumi
// The browser only shows what the server sends. It never sees anyone else's cards.
(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const socket = io({ transports: ['websocket', 'polling'] });
  const SESSION_KEY = 'jootu:session';

  const TEMPLATES = [
    'വേഗം പാസ് ചെയ്യ് മച്ചാനേ! ⏳',
    'ജൂട്ട് അടുത്തെത്തി! 🔥',
    'അയ്യോ, നല്ല കാർഡ് പോയി 😭',
    'ആരാ ഈ ജോക്കർ തന്നത്? 🃏',
    'ഇത് എന്റെ റൗണ്ട് ആണ് 😎',
    'കൊള്ളാം! 👏',
    'ഹ ഹ ഹ 😂',
    'ഒന്ന് ക്ഷമിക്ക് 🙏',
    'അടുത്ത റൗണ്ട് ഞാൻ ജയിക്കും 💪',
    'ചായ കുടിച്ചിട്ട് വരാം ☕',
    'എല്ലാവരും റെഡി ആണോ? 🙋',
    'നല്ല കളി, എല്ലാവർക്കും നന്ദി 🙏',
  ];
  const JOKER = { name: 'ജോക്കർ', emoji: '🃏', color: '#1f5e2e' };

  const S = {
    me: null,
    state: null,
    hand: [],
    receivedId: null,
    selected: null,
    clockOffset: 0,
    lastPassN: 0,
    lastPhase: null,
    lastRound: 0,
    winShown: 0,
    sound: localStorage.getItem('jootu:sound') !== 'off',
    unread: 0,
    settingsKey: '',
    picking: false,
  };

  // ------------------------------------------------------------ sound (WebAudio, no files)
  let actx = null;
  function tone(freq, dur = 0.12, type = 'sine', vol = 0.15, when = 0) {
    if (!S.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime + when;
      const o = actx.createOscillator();
      const g = actx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(actx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch { /* audio not available */ }
  }
  const sfx = {
    pass: () => { tone(520, 0.08, 'triangle'); tone(780, 0.1, 'triangle', 0.12, 0.06); },
    receive: () => { tone(660, 0.1, 'sine'); tone(990, 0.16, 'sine', 0.12, 0.08); },
    turn: () => { tone(392, 0.12, 'square', 0.06); tone(523, 0.18, 'square', 0.06, 0.12); },
    // chenda-style drum hits
    drum: () => { [0, 0.14, 0.28, 0.36].forEach((w, i) => tone(i % 2 ? 140 : 95, 0.18, 'sine', 0.35, w)); },
    win: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 'triangle', 0.14, i * 0.12)); sfx.drum(); },
    pop: () => tone(880, 0.05, 'sine', 0.08),
    error: () => { tone(220, 0.15, 'sawtooth', 0.06); tone(180, 0.2, 'sawtooth', 0.06, 0.12); },
  };

  // ------------------------------------------------------------ ui helpers
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function emit(ev, data = {}) {
    return new Promise((resolve) => {
      socket.timeout(8000).emit(ev, data, (err, res) => {
        if (err) { toast('കണക്ഷൻ പ്രശ്നം — വീണ്ടും ശ്രമിക്കൂ'); return resolve({ ok: false }); }
        if (!res?.ok && res?.error) { toast(res.error); sfx.error(); }
        resolve(res || { ok: false });
      });
    });
  }
  function show(screen) {
    $$('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${screen}`));
  }
  const item = (idx) => (idx < 0 ? JOKER : S.state?.settings.items[idx] || JOKER);

  function cardHTML(card, extra = '') {
    if (!card) return `<div class="card back ${extra}"><div class="medal">ജൂ</div></div>`;
    const it = item(card.idx);
    return `<div class="card ${card.idx < 0 ? 'joker' : ''} ${extra}" style="--c:${esc(it.color)}" data-id="${esc(card.id || '')}">
      <div class="frame"></div>
      <span class="corner">${esc(it.emoji)}</span><span class="corner br">${esc(it.emoji)}</span>
      <div class="art">${esc(it.emoji)}</div>
      <div class="label">${esc(it.name)}</div>
    </div>`;
  }
  const backHTML = () => cardHTML(null);

  function hasJootu(hand) {
    const c = {};
    for (const x of hand) if (x.idx >= 0 && (c[x.idx] = (c[x.idx] || 0) + 1) >= 4) return true;
    return false;
  }
  const myPlayer = () => S.state?.players.find((p) => p.id === S.me);
  const isHost = () => S.state?.hostId === S.me;
  const nameOf = (id) => S.state?.players.find((p) => p.id === id)?.name || '';

  // ------------------------------------------------------------ join
  const params = new URLSearchParams(location.search);
  // Both fields start empty. Only an invite link (?room=CODE) fills in the room code.
  $('#in-name').value = '';
  $('#in-code').value = (params.get('room') || '').toUpperCase();

  $('#btn-random').addEventListener('click', () => {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $('#in-code').value = Array.from({ length: 5 }, () => A[Math.floor(Math.random() * A.length)]).join('');
    sfx.pop();
  });

  async function join(name, code, token, rejoin = false) {
    $('#btn-join').disabled = true;
    $('#join-error').textContent = '';
    const res = await new Promise((r) => socket.timeout(8000).emit('join', { name, code, token, rejoin }, (e, x) => r(e ? { ok: false, error: 'സെർവറിൽ എത്താനായില്ല' } : x)));
    $('#btn-join').disabled = false;
    if (!res.ok) {
      if (token) localStorage.removeItem(SESSION_KEY);
      if (rejoin) { history.replaceState(null, '', location.pathname); $('#in-code').value = ''; return false; }
      $('#join-error').textContent = res.error || 'ചേരാനായില്ല';
      return false;
    }
    S.me = res.you;
    localStorage.setItem(SESSION_KEY, JSON.stringify({ code: res.code, token: res.token, name }));
    history.replaceState(null, '', `?room=${res.code}`);
    $('#chat-log').innerHTML = '';
    (res.chat || []).forEach(addChat);
    S.unread = 0;
    updateBadge();
    sfx.drum();
    return true;
  }

  $('#join-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('#in-name').value.trim();
    const code = $('#in-code').value.trim().toUpperCase();
    const sess = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    join(name, code, sess?.code === code ? sess.token : undefined);
  });

  socket.on('connect', () => {
    // Rejoin automatically only after a refresh or reconnect while inside that same room.
    const sess = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
    if (sess?.token && urlRoom && urlRoom === sess.code) join(sess.name, sess.code, sess.token, true);
  });
  socket.on('disconnect', () => toast('കണക്ഷൻ പോയി — വീണ്ടും ബന്ധിപ്പിക്കുന്നു…'));
  socket.on('kicked', () => {
    localStorage.removeItem(SESSION_KEY);
    S.me = null; S.state = null;
    voiceStop();
    show('join');
    toast('ഹോസ്റ്റ് നിങ്ങളെ മുറിയിൽ നിന്ന് മാറ്റി');
  });

  $$('.btn-leave').forEach((b) => b.addEventListener('click', () => {
    if (!confirm('മുറി വിടണോ?')) return;
    socket.emit('leave');
    localStorage.removeItem(SESSION_KEY);
    S.me = null; S.state = null; S.hand = [];
    voiceStop();
    history.replaceState(null, '', location.pathname);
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

    // sounds and animations for changes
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
    if (st.phase === 'over' && S.winShown !== st.round) {
      S.winShown = st.round;
      openWin();
    }
    if (st.phase !== 'over') $('#win-overlay').classList.add('hidden');
    render();
  });

  socket.on('hand', ({ cards, receivedId, lockedId }) => {
    S.hand = cards;
    S.lockedId = lockedId || null;
    if (receivedId) { S.receivedId = receivedId; sfx.receive(); }
    if (S.selected && !cards.some((c) => c.id === S.selected)) S.selected = null;
    if (!cards.length) S.receivedId = null;
    if (S.state) render();
  });

  function render() {
    const st = S.state;
    if (!st || !S.me) return;
    if (st.phase === 'lobby') { show('lobby'); renderLobby(); }
    else { show('game'); renderGame(); }
  }

  // ------------------------------------------------------------ lobby
  function renderLobby() {
    const st = S.state;
    const list = $('#lobby-players');
    const rows = [];
    for (let i = 0; i < 5; i++) {
      const p = st.players[i];
      if (!p) { rows.push(`<li class="empty">🪑 ഒഴിഞ്ഞ സീറ്റ് — കൂട്ടുകാരനെ കാത്തിരിക്കുന്നു…</li>`); continue; }
      rows.push(`<li class="filled"><span class="av">${esc(p.avatar)}</span><span class="nm">${esc(p.name)}${p.id === S.me ? ' (നിങ്ങൾ)' : ''}</span>
        ${p.id === st.hostId ? '<span class="tag host">👑 ഹോസ്റ്റ്</span>' : ''}
        ${p.connected ? '' : '<span class="tag off">ഓഫ്‌ലൈൻ</span>'}
        ${isHost() && p.id !== S.me ? `<button class="kick" data-kick="${p.id}" title="പുറത്താക്കുക">✖</button>` : ''}</li>`);
    }
    list.innerHTML = rows.join('');
    const n = st.players.length;
    $('#lobby-count').textContent = `${n}/5`;
    const allOn = st.players.every((p) => p.connected);
    $('#lobby-status').textContent = n < 5
      ? `${5 - n} പേർ കൂടി വേണം… കോഡ് കൂട്ടുകാർക്ക് അയക്കൂ 📲`
      : !allOn ? 'ചിലർ ഓഫ്‌ലൈനിൽ ആണ്, കാത്തിരിക്കൂ…'
      : isHost() ? 'എല്ലാവരും എത്തി! കാർഡ് വിതരണം തുടങ്ങാം 🎉' : 'എല്ലാവരും എത്തി! ഹോസ്റ്റ് കളി തുടങ്ങും…';
    $('#btn-deal').disabled = !(n === 5 && allOn);
    const link = `${location.origin}/?room=${st.code}`;
    $('#btn-whatsapp').href = `https://wa.me/?text=${encodeURIComponent(`ജൂട്ട് കളിക്കാൻ വാ! 🎴\nമുറി കോഡ്: ${st.code}\n${link}`)}`;
    renderSettings();
  }

  $('#lobby-players').addEventListener('click', (e) => {
    const id = e.target.closest('[data-kick]')?.dataset.kick;
    if (id && confirm(`${nameOf(id)}-നെ പുറത്താക്കണോ?`)) emit('room:kick', { id });
  });
  $('#btn-copy').addEventListener('click', async () => {
    const link = `${location.origin}/?room=${S.state.code}`;
    try { await navigator.clipboard.writeText(link); toast('ലിങ്ക് കോപ്പി ചെയ്തു ✅'); } catch { prompt('ഈ ലിങ്ക് കോപ്പി ചെയ്യൂ', link); }
  });
  $('#btn-deal').addEventListener('click', () => emit('round:deal'));

  function renderSettings() {
    const st = S.state;
    const s = st.settings;
    const wrap = $('#settings');
    const key = JSON.stringify([s, isHost()]);
    if (key === S.settingsKey) return;
    if (wrap.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    S.settingsKey = key;
    const host = isHost();
    const themes = Object.entries(st.themes)
      .map(([k, t]) => `<button class="theme-btn ${s.theme === k ? 'sel' : ''}" data-theme="${k}" ${host ? '' : 'disabled'}><span class="e">${t.emoji}</span>${esc(t.label)}</button>`)
      .join('') + `<button class="theme-btn ${s.theme === 'custom' ? 'sel' : ''}" data-theme="custom" ${host ? '' : 'disabled'}><span class="e">✍️</span>സ്വന്തം പേരുകൾ</button>`;
    const edit = host ? s.items.map((it, i) => `<div class="item-edit">
        <input class="emo" data-f="emoji" data-i="${i}" value="${esc(it.emoji)}" maxlength="4" aria-label="ചിഹ്നം ${i + 1}" />
        <input data-f="name" data-i="${i}" value="${esc(it.name)}" maxlength="18" aria-label="പേര് ${i + 1}" />
        <input type="color" data-f="color" data-i="${i}" value="${esc(it.color)}" aria-label="നിറം ${i + 1}" />
      </div>`).join('') + '<p class="hint">പേര്, ചിഹ്നം (emoji), നിറം — എന്തും മാറ്റാം. മാറ്റിയാൽ എല്ലാവർക്കും ഉടൻ കാണാം.</p>' : '';
    const timers = [0, 15, 20, 30, 45, 60].map((t) => `<option value="${t}" ${s.timer === t ? 'selected' : ''}>${t ? `${t} സെക്കൻഡ്` : 'സമയ പരിധി ഇല്ല'}</option>`).join('');
    wrap.innerHTML = `<div class="theme-grid">${themes}</div>${edit}
      <div class="opt-row">
        <label>⏱️ ഓരോ ഊഴത്തിനും <select id="opt-timer" ${host ? '' : 'disabled'}>${timers}</select></label>
        <label><input type="checkbox" id="opt-joker" ${s.joker ? 'checked' : ''} ${host ? '' : 'disabled'} /> ജോക്കർ കാർഡ് 🃏</label>
      </div>
      <h3>കാർഡുകൾ ഇങ്ങനെ കാണും</h3>
      <div class="preview-row">${s.items.map((_, i) => cardHTML({ idx: i })).join('')}${s.joker ? cardHTML({ idx: -1 }) : ''}</div>`;
  }

  $('#settings').addEventListener('click', (e) => {
    const t = e.target.closest('[data-theme]');
    if (!t || !isHost()) return;
    S.settingsKey = '';
    emit('settings:update', { theme: t.dataset.theme });
    sfx.pop();
  });
  $('#settings').addEventListener('change', (e) => {
    if (!isHost()) return;
    if (e.target.id === 'opt-timer') return emit('settings:update', { timer: Number(e.target.value) });
    if (e.target.id === 'opt-joker') return emit('settings:update', { joker: e.target.checked });
    const f = e.target.dataset.f;
    if (!f) return;
    const items = S.state.settings.items.map((x) => ({ ...x }));
    items[Number(e.target.dataset.i)][f] = e.target.value;
    S.settingsKey = '';
    emit('settings:update', { theme: 'custom', items }).then((r) => { if (!r.ok) { S.settingsKey = ''; renderSettings(); } });
  });

  // ------------------------------------------------------------ game table
  function seatPositions(players) {
    const myIdx = Math.max(0, players.findIndex((p) => p.id === S.me));
    const n = players.length;
    return players.map((p, i) => {
      const k = (i - myIdx + n) % n; // 0 = me (bottom), then clockwise in passing order
      const a = (90 + k * (360 / n)) * (Math.PI / 180);
      return { p, k, x: 50 + 50 * Math.cos(a), y: 50 + 50 * Math.sin(a) };
    });
  }

  function renderGame() {
    const st = S.state;
    $('#round-no').textContent = st.round;
    const myTurn = st.turnId === S.me;
    const n = st.players.length;
    const myIdx = st.players.findIndex((p) => p.id === S.me);
    const nextId = st.players[(myIdx + 1) % n]?.id;

    // seats
    $('#seats').innerHTML = seatPositions(st.players).map(({ p, k, x, y }) => {
      const cls = ['seat', p.id === S.me && 'me', p.id === st.turnId && 'turn', !p.connected && 'offline', speaking.has(p.id) && 'speaking'].filter(Boolean).join(' ');
      const backs = Array.from({ length: Math.min(p.cardCount, 5) }, () => backHTML()).join('');
      const status = st.phase === 'ready' ? (p.ready ? '✅ തയ്യാർ' : '⏳') : st.phase === 'picking' && p.id !== st.dealerId ? `${p.cardCount}/4` : '';
      return `<div class="${cls}" data-seat="${p.id}" style="left:${x}%;top:${y}%">
        <div class="av">${esc(p.avatar)}${p.id === st.hostId ? '<span class="crown">👑</span>' : ''}${p.voice ? '<span class="vo">🎙️</span>' : ''}
          ${p.id === st.turnId && st.turnDeadline ? '<svg class="ring-timer" viewBox="0 0 64 64"><circle cx="32" cy="32" r="29"/></svg>' : ''}</div>
        <div class="nm">${esc(p.name)}</div>
        <div class="meta">${p.id === st.dealerId ? '<span class="dealer-chip">കശക്കുന്നയാൾ</span>' : ''}<span class="mini-backs">${backs}</span>${status ? `<span>${status}</span>` : ''}${k === 1 && st.phase === 'playing' ? '<span title="നിങ്ങൾ ഇവർക്ക് പാസ് ചെയ്യും">⬅️ അടുത്തത്</span>' : ''}${p.score ? `<span>🏆${p.score}</span>` : ''}</div>
      </div>`;
    }).join('');

    renderCenter(st, myTurn);

    // hand
    const counts = {};
    S.hand.forEach((c) => { counts[c.idx] = (counts[c.idx] || 0) + 1; });
    const sorted = [...S.hand].sort((a, b) => (a.idx < 0) - (b.idx < 0) || (counts[b.idx] - counts[a.idx]) || a.idx - b.idx);
    const handEl = $('#hand');
    handEl.classList.toggle('can-pick', myTurn);
    handEl.innerHTML = sorted.length
      ? sorted.map((c) => {
          const extra = [c.id === S.selected && 'sel', c.idx >= 0 && counts[c.idx] >= 2 && 'match'].filter(Boolean).join(' ');
          return cardHTML(c, extra)
            .replace('<div class="frame"></div>', `<div class="frame"></div>${c.id === S.receivedId ? `<span class="new-tag">${c.id === S.lockedId ? '🔒 ' : ''}പുതിയത്</span>` : ''}${c.idx >= 0 && counts[c.idx] >= 2 ? `<span class="group-count">${counts[c.idx]}/4</span>` : ''}`);
        }).join('')
      : `<div class="small-msg" style="font-family:var(--f-hand);color:var(--gold-light);padding:30px">${st.phase === 'picking' && st.dealerId !== S.me ? 'മുകളിലെ കാർഡുകളിൽ നിന്ന് 4 എണ്ണം തൊട്ടെടുക്കൂ ✋' : 'കാർഡുകൾ ഇവിടെ വരും…'}</div>`;

    // banner
    const banner = $('#turn-banner');
    let bt = '';
    if (st.phase === 'playing') bt = myTurn ? `നിങ്ങളുടെ ഊഴം! ഒരു കാർഡ് തിരഞ്ഞെടുത്ത് ${esc(nameOf(nextId))}-ന് പാസ് ചെയ്യൂ` : `${esc(nameOf(st.turnId))} പാസ് ചെയ്യുന്നു…`;
    else if (st.phase === 'ready') bt = 'നിങ്ങളുടെ കാർഡുകൾ — ഇത് നിങ്ങൾക്ക് മാത്രമേ കാണൂ 🤫';
    else if (st.phase === 'picking') bt = st.dealerId === S.me ? 'ബാക്കി വരുന്ന 5 കാർഡ് നിങ്ങൾക്ക്' : `${S.hand.length}/4 കാർഡ് എടുത്തു`;
    else if (st.phase === 'over') bt = `${esc(st.winner?.name)} ജയിച്ചു! 🎉`;
    banner.innerHTML = bt;
    banner.classList.toggle('mine', myTurn);

    // buttons
    const me = myPlayer();
    const pass = $('#btn-pass');
    pass.classList.toggle('hidden', !(st.phase === 'playing' && myTurn));
    pass.disabled = !S.selected;
    const ready = $('#btn-ready');
    ready.classList.toggle('hidden', st.phase !== 'ready');
    ready.textContent = me?.ready ? 'തയ്യാർ അല്ല ↩️' : 'തയ്യാർ ✅';
    ready.className = `btn ${me?.ready ? 'ghost' : 'primary'}${st.phase !== 'ready' ? ' hidden' : ''}`;
    ready.style.color = me?.ready ? 'var(--gold-light)' : '';
    const start = $('#btn-start');
    start.classList.toggle('hidden', !(st.phase === 'ready' && isHost()));
    start.disabled = !st.players.every((p) => p.ready);
    const jootu = $('#btn-jootu');
    jootu.classList.toggle('hidden', !['playing', 'ready'].includes(st.phase));
    jootu.classList.toggle('armed', hasJootu(S.hand));
    $('.reactions').classList.toggle('hidden', st.phase === 'lobby');
  }

  function renderCenter(st, myTurn) {
    const c = $('#center');
    const dealerName = esc(nameOf(st.dealerId));
    if (st.phase === 'shuffling') {
      const amDealer = st.dealerId === S.me;
      c.innerHTML = `<div class="deck-stack" id="deck">${Array.from({ length: 6 }, backHTML).join('')}</div>
        <div class="big-msg">${amDealer ? 'നിങ്ങൾ കാർഡ് കശക്കൂ!' : `${dealerName} കാർഡ് കശക്കുന്നു…`}</div>
        ${amDealer ? '<div class="row center-row"><button class="btn gold small" id="btn-shuffle">കശക്കുക 🔀</button><button class="btn primary small" id="btn-spread">നിരത്തുക ✋</button></div>' : '<div class="small-msg">ഒരുങ്ങിയിരിക്കൂ 🃏</div>'}`;
    } else if (st.phase === 'picking') {
      const amDealer = st.dealerId === S.me;
      const full = S.hand.length >= 4;
      c.innerHTML = `<div class="big-msg">${amDealer ? 'കൂട്ടുകാർ കാർഡ് എടുക്കുന്നു…' : full ? 'മറ്റുള്ളവരെ കാത്തിരിക്കുന്നു…' : 'ഒരു കാർഡ് തൊട്ടെടുക്കൂ ✋'}</div>
        <div class="spread">${st.slots.map((owner, i) => {
          const op = st.players.find((p) => p.id === owner);
          const dis = owner || amDealer || full;
          return `<button class="slot ${owner ? (owner === S.me ? 'mine' : 'taken') : ''}" data-slot="${i}" ${dis ? 'disabled' : ''} aria-label="കാർഡ് ${i + 1}">${backHTML()}${op && owner !== S.me ? `<span class="who">${esc(op.avatar)}</span>` : ''}</button>`;
        }).join('')}</div>`;
    } else if (st.phase === 'ready') {
      const r = st.players.filter((p) => p.ready).length;
      c.innerHTML = `<div class="big-msg">${r}/5 തയ്യാർ</div><div class="small-msg">${r === 5 ? (isHost() ? 'എല്ലാവരും റെഡി! "കളി തുടങ്ങുക" അമർത്തൂ 🥁' : 'ഹോസ്റ്റ് കളി തുടങ്ങും…') : 'കാർഡ് നോക്കി "തയ്യാർ" അമർത്തൂ'}</div>`;
    } else if (st.phase === 'playing') {
      const lp = st.lastPass;
      c.innerHTML = `<div class="deck-stack" style="--cw:60px;width:60px;height:87px">${backHTML()}</div>
        <div class="big-msg">${myTurn ? 'നിങ്ങളുടെ ഊഴം ⭐' : `${esc(nameOf(st.turnId))}-ന്റെ ഊഴം`}</div>
        <div class="small-msg">${lp ? `പാസ് #${lp.n}: ${esc(nameOf(lp.from))} ➜ ${esc(nameOf(lp.to))}${lp.auto ? ' ⏰' : ''}` : `${dealerName} ആദ്യം പാസ് ചെയ്യും`}</div>`;
    } else if (st.phase === 'over') {
      const w = st.winner;
      const it = item(w?.idx ?? 0);
      c.innerHTML = `<div style="--cw:70px">${cardHTML({ idx: w?.idx ?? 0 })}</div><div class="big-msg">🎉 ${esc(w?.name)} ജൂട്ട് അടിച്ചു!</div>
        <div class="small-msg">നാല് ${esc(it.name)} · ${w?.passes ?? 0} പാസുകൾക്ക് ശേഷം</div><button class="btn gold small" id="btn-showwin">ഫലം കാണുക</button>`;
    }
  }

  $('#center').addEventListener('click', async (e) => {
    if (e.target.closest('#btn-shuffle')) { emit('round:shuffle'); return; }
    if (e.target.closest('#btn-spread')) { emit('round:spread'); return; }
    if (e.target.closest('#btn-showwin')) { openWin(); return; }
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
    const id = card.dataset.id;
    if (id === S.lockedId) { toast('ജോക്കർ ഈ ഊഴം നിങ്ങളുടെ കയ്യിൽ തന്നെ വെക്കണം 🔒'); sfx.error(); return; }
    S.selected = S.selected === id ? null : id;
    sfx.pop();
    renderGame();
  });
  $('#hand').addEventListener('dblclick', (e) => {
    const card = e.target.closest('.card');
    if (card && S.state?.turnId === S.me && card.dataset.id !== S.lockedId) { S.selected = card.dataset.id; passSelected(); }
  });
  async function passSelected() {
    if (!S.selected) return;
    const id = S.selected;
    $('#btn-pass').disabled = true;
    const r = await emit('game:pass', { cardId: id });
    if (r.ok) { S.selected = null; S.receivedId = null; }
  }
  $('#btn-pass').addEventListener('click', passSelected);
  $('#btn-ready').addEventListener('click', () => emit('player:ready', { ready: !myPlayer()?.ready }));
  $('#btn-start').addEventListener('click', () => emit('round:start'));
  $('#btn-jootu').addEventListener('click', async () => {
    const r = await emit('game:jootu');
    if (r.ok) sfx.win();
  });

  // pass animation: a face-down card flies from one seat to the next
  function flyCard(fromId, toId) {
    const a = $(`[data-seat="${fromId}"] .av`);
    const b = $(`[data-seat="${toId}"] .av`);
    if (!a || !b) return;
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    const el = document.createElement('div');
    el.className = 'fly-card';
    el.innerHTML = backHTML();
    el.style.left = `${ra.left + ra.width / 2 - 23}px`;
    el.style.top = `${ra.top + ra.height / 2 - 33}px`;
    $('#fx-layer').appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.style.transform = `translate(${rb.left - ra.left}px, ${rb.top - ra.top}px) rotate(360deg)`;
    }));
    setTimeout(() => { el.style.opacity = '0'; }, 650);
    setTimeout(() => el.remove(), 1200);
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
    ring.style.stroke = left < 6000 ? '#ff6b6b' : '';
    if (st.turnId === S.me && left < 5000 && left > 4700) tone(880, 0.06, 'square', 0.05);
  }, 250);

  // ------------------------------------------------------------ win overlay
  function openWin() {
    const st = S.state;
    if (!st?.winner) return;
    const w = st.winner;
    const it = item(w.idx);
    $('#win-title').textContent = w.id === S.me ? `🎉 നിങ്ങൾ ജൂട്ട് അടിച്ചു!` : `🎉 ${w.name} ജൂട്ട് അടിച്ചു!`;
    $('#win-sub').textContent = `നാല് ${it.name} ${it.emoji} · ${w.passes} പാസുകൾക്ക് ശേഷം`;
    $('#reveal').innerHTML = st.players.map((p) => `<div class="rv ${p.id === w.id ? 'win' : ''}"><span class="nm">${esc(p.avatar)} ${esc(p.name)}</span>
      <div class="cards">${(st.reveal?.[p.id] || []).map((c) => cardHTML(c)).join('')}</div></div>`).join('');
    $('#scoreboard').innerHTML = [...st.players].sort((a, b) => b.score - a.score)
      .map((p) => `<li>${esc(p.avatar)} ${esc(p.name)} <span>${p.score} 🏆</span></li>`).join('');
    $('#win-overlay').classList.remove('hidden');
    rainPetals();
    sfx.win();
  }
  function rainPetals() {
    const box = $('#petals');
    box.innerHTML = '';
    const flowers = ['🌼', '🌸', '🏵️', '🌺', '✨', item(S.state.winner.idx).emoji];
    for (let i = 0; i < 46; i++) {
      const s = document.createElement('span');
      s.className = 'petal';
      s.textContent = flowers[i % flowers.length];
      s.style.left = `${Math.random() * 100}%`;
      s.style.animationDuration = `${3 + Math.random() * 3}s`;
      s.style.animationDelay = `${Math.random() * 1.8}s`;
      s.style.fontSize = `${1 + Math.random() * 1.4}rem`;
      box.appendChild(s);
    }
  }
  $('#btn-next').addEventListener('click', () => emit('round:deal'));
  $('#btn-tolobby').addEventListener('click', () => emit('room:lobby'));
  $('#btn-closewin').addEventListener('click', () => $('#win-overlay').classList.add('hidden'));

  // ------------------------------------------------------------ rules / misc
  $$('[data-open]').forEach((b) => b.addEventListener('click', () => $(`#${b.dataset.open}`).classList.remove('hidden')));
  $$('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('.overlay').classList.add('hidden')));
  $('#rules').addEventListener('click', (e) => { if (e.target.id === 'rules') e.target.classList.add('hidden'); });
  const soundBtn = $('#btn-sound');
  const paintSound = () => { soundBtn.textContent = S.sound ? '🔔' : '🔕'; };
  paintSound();
  soundBtn.addEventListener('click', () => { S.sound = !S.sound; localStorage.setItem('jootu:sound', S.sound ? 'on' : 'off'); paintSound(); sfx.pop(); });

  // ------------------------------------------------------------ chat
  $('#templates').innerHTML = TEMPLATES.map((t) => `<button type="button">${esc(t)}</button>`).join('');
  $('#templates').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) emit('chat:send', { text: b.textContent, template: true });
  });
  $('#chat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = $('#chat-input');
    const text = inp.value.trim();
    if (!text) return;
    const r = await emit('chat:send', { text });
    if (r.ok) inp.value = '';
  });
  function addChat(m) {
    const log = $('#chat-log');
    const d = document.createElement('div');
    d.className = `msg ${m.kind}${m.from === S.me ? ' mine' : ''}`;
    d.innerHTML = m.kind === 'system' ? esc(m.text) : `<span class="who">${esc(m.avatar || '')} ${esc(m.name)}</span>${esc(m.text)}`;
    log.appendChild(d);
    while (log.children.length > 120) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
  }
  socket.on('chat:msg', (m) => {
    addChat(m);
    if (m.kind !== 'system' && m.from !== S.me) {
      tone(740, 0.06, 'sine', 0.06);
      if (!$('#chat-panel').classList.contains('open') && innerWidth <= 980) { S.unread++; updateBadge(); }
      if (innerWidth <= 980 && !$('#chat-panel').classList.contains('open')) toast(`${m.name}: ${m.text}`);
    }
  });
  function updateBadge() {
    const b = $('#chat-badge');
    b.textContent = S.unread;
    b.classList.toggle('hidden', !S.unread);
  }
  $('#btn-chat').addEventListener('click', () => { $('#chat-panel').classList.toggle('open'); S.unread = 0; updateBadge(); });
  $('#btn-chat-close').addEventListener('click', () => $('#chat-panel').classList.remove('open'));

  // emoji reactions float above the sender's seat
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
    setTimeout(() => el.remove(), 1700);
  });

  // ------------------------------------------------------------ voice chat (WebRTC mesh, audio only)
  const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
  const voice = { on: false, stream: null, peers: new Map(), muted: false, ctx: null, meters: new Map() };
  const speaking = new Set();

  async function voiceStart() {
    if (!navigator.mediaDevices?.getUserMedia) return toast('ഈ ബ്രൗസറിൽ വോയ്സ് ചാറ്റ് ലഭ്യമല്ല (https ആവശ്യമാണ്)');
    try {
      voice.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      return toast('മൈക്ക് അനുമതി കിട്ടിയില്ല 🎙️');
    }
    voice.on = true;
    voice.muted = false;
    voice.ctx = voice.ctx || new (window.AudioContext || window.webkitAudioContext)();
    addMeter(S.me, voice.stream);
    const r = await emit('voice:join');
    (r.peers || []).forEach((id) => makePeer(id, true));
    paintVoice();
    toast('വോയ്സ് ചാറ്റ് ഓൺ 🎙️');
  }
  function voiceStop() {
    if (!voice.on) return;
    voice.on = false;
    socket.emit('voice:leave');
    voice.peers.forEach((pc, id) => closePeer(id));
    voice.stream?.getTracks().forEach((t) => t.stop());
    voice.stream = null;
    voice.meters.clear();
    speaking.clear();
    paintVoice();
  }
  function makePeer(id, initiator) {
    if (voice.peers.has(id)) return voice.peers.get(id);
    const pc = new RTCPeerConnection(ICE);
    voice.peers.set(id, pc);
    voice.stream.getTracks().forEach((t) => pc.addTrack(t, voice.stream));
    pc.onicecandidate = (e) => { if (e.candidate) socket.emit('rtc:signal', { to: id, data: { candidate: e.candidate } }); };
    pc.ontrack = (e) => {
      let a = document.getElementById(`audio-${id}`);
      if (!a) { a = document.createElement('audio'); a.id = `audio-${id}`; a.autoplay = true; a.playsInline = true; document.body.appendChild(a); }
      a.srcObject = e.streams[0];
      a.play().catch(() => {});
      addMeter(id, e.streams[0]);
    };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) closePeer(id); };
    if (initiator) {
      pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => socket.emit('rtc:signal', { to: id, data: { sdp: pc.localDescription } }));
    }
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
      const src = voice.ctx.createMediaStreamSource(stream);
      const an = voice.ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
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
    b.title = voice.on ? 'വോയ്സ് ചാറ്റ് നിർത്തുക' : 'വോയ്സ് ചാറ്റ് തുടങ്ങുക';
    const m = $('#btn-mute');
    m.classList.toggle('hidden', !voice.on);
    m.textContent = voice.muted ? '🔇' : '🔊';
    m.classList.toggle('off', voice.muted);
  }
  $('#btn-voice').addEventListener('click', () => (voice.on ? voiceStop() : voiceStart()));
  $('#btn-mute').addEventListener('click', () => {
    voice.muted = !voice.muted;
    voice.stream?.getAudioTracks().forEach((t) => (t.enabled = !voice.muted));
    paintVoice();
    toast(voice.muted ? 'മൈക്ക് ഓഫ് 🔇' : 'മൈക്ക് ഓൺ 🎙️');
  });
})();
