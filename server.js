// ജൂട്ട് കളി — multiplayer card game server
// Created by Chumi
//
// Every card decision happens here: shuffling, dealing, passing and checking wins.
// A player's browser only ever receives that player's own cards, so nobody can
// inspect the page code to see another player's hand.

const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 5;
const CARDS_EACH = 4;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.send('ok'));

// ---------------------------------------------------------------- themes
const THEMES = {
  flowers: {
    label: 'പൂക്കൾ', emoji: '🌸',
    items: [
      { name: 'റോസ്', emoji: '🌹', color: '#c0263d' },
      { name: 'താമര', emoji: '🪷', color: '#d4588a' },
      { name: 'സൂര്യകാന്തി', emoji: '🌻', color: '#d99a00' },
      { name: 'ചെമ്പരത്തി', emoji: '🌺', color: '#d63a1e' },
      { name: 'മുല്ല', emoji: '🤍', color: '#7a8b5a' },
    ],
  },
  chocolates: {
    label: 'ചോക്ലേറ്റുകൾ', emoji: '🍫',
    items: [
      { name: 'ഡെയറി മിൽക്ക്', emoji: '🍫', color: '#5b2a86' },
      { name: 'കിറ്റ്കാറ്റ്', emoji: '🍫', color: '#c8102e' },
      { name: 'ഫൈവ് സ്റ്റാർ', emoji: '⭐', color: '#d4a017' },
      { name: 'മഞ്ച്', emoji: '🥜', color: '#a0522d' },
      { name: 'പെർക്ക്', emoji: '🍪', color: '#e0771b' },
    ],
  },
  fruits: {
    label: 'പഴങ്ങൾ', emoji: '🥭',
    items: [
      { name: 'മാങ്ങ', emoji: '🥭', color: '#e8a10c' },
      { name: 'ചക്ക', emoji: '🍈', color: '#7c9a1f' },
      { name: 'പഴം', emoji: '🍌', color: '#caa400' },
      { name: 'പൈനാപ്പിൾ', emoji: '🍍', color: '#b07a12' },
      { name: 'മുന്തിരി', emoji: '🍇', color: '#6d2f8f' },
    ],
  },
  dishes: {
    label: 'നാടൻ വിഭവങ്ങൾ', emoji: '🍛',
    items: [
      { name: 'പുട്ട്', emoji: '🍚', color: '#8a6a3b' },
      { name: 'അപ്പം', emoji: '🥞', color: '#c28a2c' },
      { name: 'ദോശ', emoji: '🫓', color: '#b5651d' },
      { name: 'പായസം', emoji: '🍮', color: '#a8461b' },
      { name: 'ബിരിയാണി', emoji: '🍛', color: '#9c2f1f' },
    ],
  },
  animals: {
    label: 'മൃഗങ്ങൾ', emoji: '🐘',
    items: [
      { name: 'ആന', emoji: '🐘', color: '#5f6b73' },
      { name: 'കടുവ', emoji: '🐅', color: '#d9731a' },
      { name: 'മയിൽ', emoji: '🦚', color: '#137a7f' },
      { name: 'തത്ത', emoji: '🦜', color: '#2f8a2f' },
      { name: 'പൂച്ച', emoji: '🐈', color: '#8b5e3c' },
    ],
  },
};
const PALETTE = ['#c0263d', '#d99a00', '#137a7f', '#5b2a86', '#2f8a2f'];

// ---------------------------------------------------------------- helpers
const rooms = new Map();

function secureShuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const newId = () => crypto.randomBytes(8).toString('hex');
const clean = (s, max) => String(s ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanCode = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);

function defaultSettings() {
  return { theme: 'flowers', items: THEMES.flowers.items.map((x) => ({ ...x })), timer: 30, joker: true };
}

function createRoom(code) {
  const room = {
    code,
    hostId: null,
    players: [], // seat order
    settings: defaultSettings(),
    phase: 'lobby', // lobby | shuffling | picking | ready | playing | over
    round: 0,
    dealerIndex: 0,
    turnIndex: 0,
    deck: [], // shuffled card objects — never sent to any browser
    slotOwner: [], // during picking: which seat took which face-down slot
    hands: {}, // playerId -> cards (private)
    locked: {}, // playerId -> joker id that cannot be passed straight back out
    passCount: 0,
    lastPass: null,
    turnDeadline: null,
    timer: null,
    phaseTimer: null,
    winner: null,
    reveal: null,
    chat: [],
    voice: new Set(),
  };
  rooms.set(code, room);
  return room;
}

const playerById = (room, id) => room.players.find((p) => p.id === id);
const seatOf = (room, id) => room.players.findIndex((p) => p.id === id);
const isFull = (room) => room.players.length >= MAX_PLAYERS;

function pushChat(room, msg) {
  const m = { id: newId(), ts: Date.now(), ...msg };
  room.chat.push(m);
  if (room.chat.length > 80) room.chat.shift();
  io.to(room.code).emit('chat:msg', m);
}
const sys = (room, text) => pushChat(room, { kind: 'system', text });

function publicState(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    round: room.round,
    dealerId: room.players[room.dealerIndex]?.id ?? null,
    turnId: room.phase === 'playing' ? room.players[room.turnIndex]?.id ?? null : null,
    turnDeadline: room.turnDeadline,
    serverNow: Date.now(),
    passCount: room.passCount,
    lastPass: room.lastPass,
    settings: room.settings,
    themes: Object.fromEntries(Object.entries(THEMES).map(([k, v]) => [k, { label: v.label, emoji: v.emoji, items: v.items }])),
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      connected: p.connected,
      ready: p.ready,
      score: p.score,
      cardCount: (room.hands[p.id] || []).length, // count only, never the cards
      voice: room.voice.has(p.id),
    })),
    slots: room.phase === 'picking' ? room.slotOwner : null,
    winner: room.winner,
    reveal: room.phase === 'over' ? room.reveal : null, // hands shown only after the round ends
  };
}

function sendHand(room, player, extra = {}) {
  if (!player?.socketId) return;
  io.to(player.socketId).emit('hand', { cards: room.hands[player.id] || [], lockedId: room.locked[player.id] || null, ...extra });
}
function broadcast(room) {
  io.to(room.code).emit('state', publicState(room));
}

function clearTimers(room) {
  clearTimeout(room.timer);
  clearTimeout(room.phaseTimer);
  room.timer = null;
  room.phaseTimer = null;
  room.turnDeadline = null;
}

// ---------------------------------------------------------------- round flow
function buildDeck(room) {
  const deck = [];
  room.settings.items.forEach((_, idx) => {
    for (let c = 0; c < CARDS_EACH; c++) deck.push({ id: newId(), idx });
  });
  // The dealer starts with an extra card so the pass loop works (21 cards).
  if (room.settings.joker) deck.push({ id: newId(), idx: -1 });
  else deck.push({ id: newId(), idx: crypto.randomInt(room.settings.items.length) });
  return secureShuffle(deck);
}

function startDeal(room) {
  clearTimers(room);
  room.round += 1;
  room.phase = 'shuffling';
  room.hands = {};
  room.locked = {};
  room.players.forEach((p) => { room.hands[p.id] = []; p.ready = false; });
  room.deck = buildDeck(room);
  room.passCount = 0;
  room.lastPass = null;
  room.winner = null;
  room.reveal = null;
  const dealer = room.players[room.dealerIndex];
  sys(room, `റൗണ്ട് ${room.round}: ${dealer.name} കാർഡുകൾ കശക്കുന്നു 🃏`);
  room.phaseTimer = setTimeout(() => beginPicking(room), 25000); // dealer AFK fallback
  room.players.forEach((p) => sendHand(room, p));
  broadcast(room);
}

function beginPicking(room) {
  if (room.phase !== 'shuffling') return;
  clearTimers(room);
  secureShuffle(room.deck);
  room.phase = 'picking';
  room.slotOwner = new Array(room.deck.length).fill(null);
  sys(room, 'കാർഡുകൾ നിരത്തി! ഓരോരുത്തരും 4 കാർഡ് വീതം എടുക്കൂ ✋');
  room.phaseTimer = setTimeout(() => autoFinishPicking(room), 40000);
  broadcast(room);
}

function pickSlot(room, player, slot) {
  if (room.slotOwner[slot] !== null) return false;
  room.slotOwner[slot] = player.id;
  room.hands[player.id].push(room.deck[slot]);
  return true;
}

function maybeFinishPicking(room) {
  const dealer = room.players[room.dealerIndex];
  const done = room.players.every((p) => p.id === dealer.id || room.hands[p.id].length >= CARDS_EACH);
  if (!done) return;
  // The dealer gets every card that is left (5).
  room.slotOwner.forEach((owner, i) => { if (owner === null) pickSlot(room, dealer, i); });
  clearTimers(room);
  room.phase = 'ready';
  room.deck = [];
  room.slotOwner = [];
  room.players.forEach((p) => sendHand(room, p));
  sys(room, 'എല്ലാവർക്കും കാർഡ് കിട്ടി. തയ്യാറായാൽ "തയ്യാർ" അമർത്തൂ ✅');
  broadcast(room);
}

function autoFinishPicking(room) {
  if (room.phase !== 'picking') return;
  const dealer = room.players[room.dealerIndex];
  room.players.forEach((p) => {
    if (p.id === dealer.id) return;
    while (room.hands[p.id].length < CARDS_EACH) {
      const free = room.slotOwner.map((o, i) => (o === null ? i : -1)).filter((i) => i >= 0);
      pickSlot(room, p, free[crypto.randomInt(free.length)]);
    }
  });
  sys(room, 'സമയം കഴിഞ്ഞു — ബാക്കി കാർഡുകൾ സിസ്റ്റം തന്നെ നൽകി ⏰');
  maybeFinishPicking(room);
}

function startPlaying(room) {
  clearTimers(room);
  room.phase = 'playing';
  room.turnIndex = room.dealerIndex;
  sys(room, `കളി തുടങ്ങി! ${room.players[room.turnIndex].name} ആദ്യം പാസ് ചെയ്യും ➡️`);
  armTurnTimer(room);
  broadcast(room);
}

function armTurnTimer(room) {
  clearTimeout(room.timer);
  room.turnDeadline = null;
  const secs = Number(room.settings.timer) || 0;
  if (!secs || room.phase !== 'playing') return;
  room.turnDeadline = Date.now() + secs * 1000;
  const turnAt = room.turnIndex;
  const passAt = room.passCount;
  room.timer = setTimeout(() => {
    if (room.phase !== 'playing' || room.turnIndex !== turnAt || room.passCount !== passAt) return;
    const p = room.players[room.turnIndex];
    const card = pickAutoCard(room.hands[p.id], room.locked[p.id]);
    sys(room, `${p.name}-ന്റെ സമയം കഴിഞ്ഞു — ഒരു കാർഡ് തനിയെ പാസ് ചെയ്തു ⏰`);
    doPass(room, p, card.id, true);
  }, secs * 1000 + 300);
}

// When time runs out, pass the joker or a card from the smallest group.
function pickAutoCard(allCards, lockedId) {
  const hand = allCards.filter((c) => c.id !== lockedId);
  const joker = hand.find((c) => c.idx === -1);
  if (joker) return joker;
  const counts = {};
  hand.forEach((c) => { counts[c.idx] = (counts[c.idx] || 0) + 1; });
  return [...hand].sort((a, b) => counts[a.idx] - counts[b.idx])[0];
}

function hasJootu(hand) {
  const counts = {};
  for (const c of hand) {
    if (c.idx < 0) continue;
    counts[c.idx] = (counts[c.idx] || 0) + 1;
    if (counts[c.idx] >= CARDS_EACH) return c.idx;
  }
  return null;
}

function doPass(room, player, cardId, auto = false) {
  const hand = room.hands[player.id];
  const i = hand.findIndex((c) => c.id === cardId);
  if (i < 0) return 'ആ കാർഡ് നിങ്ങളുടെ കയ്യിൽ ഇല്ല';
  // The joker must stay for one turn after it arrives, otherwise it just circles forever.
  if (room.locked[player.id] === cardId) return 'ജോക്കർ കിട്ടിയ ഊഴത്തിൽ തന്നെ പാസ് ചെയ്യാൻ പറ്റില്ല 🔒';
  const [card] = hand.splice(i, 1);
  room.locked[player.id] = null;
  const nextIndex = (room.turnIndex + 1) % room.players.length;
  const next = room.players[nextIndex];
  // Give the passed card a new id so the passer cannot track it in the next hand.
  const moved = { id: newId(), idx: card.idx };
  room.hands[next.id].push(moved);
  room.locked[next.id] = moved.idx === -1 ? moved.id : null;
  room.passCount += 1;
  room.lastPass = { from: player.id, to: next.id, n: room.passCount, auto };
  room.turnIndex = nextIndex;
  sendHand(room, player);
  sendHand(room, next, { receivedId: moved.id });
  armTurnTimer(room);
  broadcast(room);
  return null;
}

function declareWin(room, player, idx) {
  clearTimers(room);
  room.phase = 'over';
  player.score += 1;
  const item = room.settings.items[idx];
  room.winner = { id: player.id, name: player.name, idx, passes: room.passCount };
  room.reveal = Object.fromEntries(room.players.map((p) => [p.id, room.hands[p.id]]));
  sys(room, `🎉 ${player.name} ജൂട്ട് അടിച്ചു! നാല് ${item.name} ${item.emoji}`);
  broadcast(room);
}

function backToLobby(room) {
  clearTimers(room);
  room.phase = 'lobby';
  room.hands = {};
  room.deck = [];
  room.slotOwner = [];
  room.winner = null;
  room.reveal = null;
  room.players.forEach((p) => { p.ready = false; sendHand(room, p); });
  broadcast(room);
}

function removePlayer(room, player) {
  const idx = seatOf(room, player.id);
  if (idx < 0) return;
  room.players.splice(idx, 1);
  room.voice.delete(player.id);
  io.to(room.code).emit('rtc:peer-left', { id: player.id });
  if (room.dealerIndex >= room.players.length) room.dealerIndex = 0;
  if (room.hostId === player.id) {
    const nh = room.players.find((p) => p.connected) || room.players[0];
    room.hostId = nh ? nh.id : null;
    if (nh) sys(room, `${nh.name} ഇപ്പോൾ മുറിയുടെ ഹോസ്റ്റ് ആണ് 👑`);
  }
  if (room.players.length === 0) {
    clearTimers(room);
    rooms.delete(room.code);
    return;
  }
  if (room.phase !== 'lobby') {
    sys(room, `${player.name} പോയതിനാൽ കളി നിർത്തി ലോബിയിലേക്ക് മടങ്ങി`);
    backToLobby(room);
  } else broadcast(room);
}

// ---------------------------------------------------------------- sockets
const AVATARS = ['🐘', '🦚', '🥥', '🛶', '🪔', '🌴', '🥁', '🐅'];

io.on('connection', (socket) => {
  let room = null;
  let me = null;
  let lastChat = 0;

  const ok = (cb, data = {}) => typeof cb === 'function' && cb({ ok: true, ...data });
  const fail = (cb, error) => typeof cb === 'function' && cb({ ok: false, error });
  const isHost = () => room && me && room.hostId === me.id;

  socket.on('join', (data, cb) => {
    const code = cleanCode(data?.code);
    const name = clean(data?.name, 16);
    const token = clean(data?.token, 64);
    if (!name) return fail(cb, 'പേര് നൽകൂ');
    if (code.length < 3) return fail(cb, 'ശരിയായ മുറി കോഡ് നൽകൂ (കുറഞ്ഞത് 3 അക്ഷരം)');

    const r = rooms.get(code) || createRoom(code);
    // A player who refreshes or reconnects gets the same seat back.
    let p = token ? r.players.find((x) => x.token === token) : null;
    if (!p && data?.rejoin) {
      // Automatic rejoin for a seat that no longer exists: do not create a new player.
      if (!r.players.length) rooms.delete(code);
      return fail(cb, 'പഴയ മുറി ഇപ്പോൾ ഇല്ല');
    }
    if (!p) {
      if (isFull(r)) return fail(cb, 'ഈ മുറി നിറഞ്ഞു (5 പേർ ഇതിനകം ഉണ്ട്)');
      if (r.phase !== 'lobby') return fail(cb, 'ഈ മുറിയിൽ കളി നടക്കുകയാണ്');
      let finalName = name;
      let n = 2;
      while (r.players.some((x) => x.name === finalName)) finalName = `${name} ${n++}`;
      p = {
        id: newId(),
        token: crypto.randomBytes(16).toString('hex'),
        name: finalName,
        avatar: AVATARS[r.players.length % AVATARS.length],
        socketId: null,
        connected: true,
        ready: false,
        score: 0,
      };
      r.players.push(p);
      if (!r.hostId) r.hostId = p.id;
      sys(r, `${p.name} മുറിയിൽ എത്തി 🙏`);
    }
    clearTimeout(p.dropTimer);
    p.socketId = socket.id;
    p.connected = true;
    room = r;
    me = p;
    socket.join(r.code);
    ok(cb, { you: p.id, token: p.token, code: r.code, chat: r.chat });
    sendHand(r, p);
    broadcast(r);
  });

  socket.on('settings:update', (data, cb) => {
    if (!isHost()) return fail(cb, 'ഹോസ്റ്റിന് മാത്രം');
    if (room.phase !== 'lobby' && room.phase !== 'over') return fail(cb, 'കളിക്കിടയിൽ മാറ്റാൻ പറ്റില്ല');
    const s = room.settings;
    if (data?.theme && (THEMES[data.theme] || data.theme === 'custom')) {
      s.theme = data.theme;
      if (THEMES[data.theme]) s.items = THEMES[data.theme].items.map((x) => ({ ...x }));
    }
    if (Array.isArray(data?.items) && data.items.length === 5) {
      const items = data.items.map((it, i) => ({
        name: clean(it?.name, 18) || `കാർഡ് ${i + 1}`,
        emoji: clean(it?.emoji, 4) || '🎴',
        color: /^#[0-9a-f]{6}$/i.test(it?.color) ? it.color : PALETTE[i],
      }));
      if (new Set(items.map((x) => x.name)).size !== 5) return fail(cb, 'അഞ്ച് പേരുകളും വ്യത്യസ്തമായിരിക്കണം');
      s.items = items;
    }
    if (data?.timer !== undefined && [0, 15, 20, 30, 45, 60].includes(Number(data.timer))) s.timer = Number(data.timer);
    if (data?.joker !== undefined) s.joker = !!data.joker;
    ok(cb);
    broadcast(room);
  });

  socket.on('room:kick', (data, cb) => {
    if (!isHost()) return fail(cb, 'ഹോസ്റ്റിന് മാത്രം');
    const p = playerById(room, data?.id);
    if (!p || p.id === me.id) return fail(cb, 'സാധ്യമല്ല');
    if (p.socketId) io.to(p.socketId).emit('kicked');
    sys(room, `${p.name}-നെ ഹോസ്റ്റ് പുറത്താക്കി`);
    removePlayer(room, p);
    ok(cb);
  });

  socket.on('round:deal', (_d, cb) => {
    if (!isHost()) return fail(cb, 'ഹോസ്റ്റിന് മാത്രം');
    if (!['lobby', 'over'].includes(room.phase)) return fail(cb, 'ഇപ്പോൾ സാധ്യമല്ല');
    if (room.players.length !== MAX_PLAYERS) return fail(cb, '5 കളിക്കാർ വേണം');
    if (room.players.some((p) => !p.connected)) return fail(cb, 'എല്ലാവരും ഓൺലൈനിൽ ഉണ്ടാകണം');
    if (room.phase === 'over') room.dealerIndex = (room.dealerIndex + 1) % room.players.length;
    startDeal(room);
    ok(cb);
  });

  socket.on('round:shuffle', (_d, cb) => {
    if (!room || room.phase !== 'shuffling') return fail(cb, 'ഇപ്പോൾ സാധ്യമല്ല');
    if (room.players[room.dealerIndex].id !== me.id) return fail(cb, 'കശക്കുന്നയാൾക്ക് മാത്രം');
    secureShuffle(room.deck);
    io.to(room.code).emit('fx:shuffle', { by: me.id });
    ok(cb);
  });

  socket.on('round:spread', (_d, cb) => {
    if (!room || room.phase !== 'shuffling') return fail(cb, 'ഇപ്പോൾ സാധ്യമല്ല');
    if (room.players[room.dealerIndex].id !== me.id) return fail(cb, 'കശക്കുന്നയാൾക്ക് മാത്രം');
    beginPicking(room);
    ok(cb);
  });

  socket.on('round:pick', (data, cb) => {
    if (!room || room.phase !== 'picking') return fail(cb, 'ഇപ്പോൾ സാധ്യമല്ല');
    if (room.players[room.dealerIndex].id === me.id) return fail(cb, 'ബാക്കി കാർഡുകൾ നിങ്ങൾക്ക് കിട്ടും');
    const slot = Number(data?.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot >= room.slotOwner.length) return fail(cb, 'തെറ്റായ കാർഡ്');
    if (room.hands[me.id].length >= CARDS_EACH) return fail(cb, 'നിങ്ങൾക്ക് 4 കാർഡ് കിട്ടി');
    if (!pickSlot(room, me, slot)) return fail(cb, 'ആ കാർഡ് വേറൊരാൾ എടുത്തു');
    sendHand(room, me);
    ok(cb);
    broadcast(room);
    maybeFinishPicking(room);
  });

  socket.on('player:ready', (data, cb) => {
    if (!room || room.phase !== 'ready') return fail(cb, 'ഇപ്പോൾ സാധ്യമല്ല');
    me.ready = data?.ready !== false;
    ok(cb);
    broadcast(room);
  });

  socket.on('round:start', (_d, cb) => {
    if (!isHost()) return fail(cb, 'ഹോസ്റ്റിന് മാത്രം');
    if (room.phase !== 'ready') return fail(cb, 'ഇപ്പോൾ സാധ്യമല്ല');
    if (!room.players.every((p) => p.ready)) return fail(cb, 'എല്ലാവരും തയ്യാറായിട്ടില്ല');
    startPlaying(room);
    ok(cb);
  });

  socket.on('game:pass', (data, cb) => {
    if (!room || room.phase !== 'playing') return fail(cb, 'ഇപ്പോൾ സാധ്യമല്ല');
    if (room.players[room.turnIndex].id !== me.id) return fail(cb, 'നിങ്ങളുടെ ഊഴമല്ല');
    const err = doPass(room, me, String(data?.cardId));
    if (err) return fail(cb, err);
    ok(cb);
  });

  socket.on('game:jootu', (_d, cb) => {
    if (!room || !['playing', 'ready'].includes(room.phase)) return fail(cb, 'ഇപ്പോൾ സാധ്യമല്ല');
    const idx = hasJootu(room.hands[me.id] || []);
    if (idx === null) {
      sys(room, `${me.name} തെറ്റായി ജൂട്ട് വിളിച്ചു! 😂`);
      return fail(cb, 'നാല് ഒരേ കാർഡ് ഇല്ല!');
    }
    declareWin(room, me, idx);
    ok(cb);
  });

  socket.on('room:lobby', (_d, cb) => {
    if (!isHost()) return fail(cb, 'ഹോസ്റ്റിന് മാത്രം');
    sys(room, 'ഹോസ്റ്റ് ലോബിയിലേക്ക് മടക്കി');
    backToLobby(room);
    ok(cb);
  });

  socket.on('chat:send', (data, cb) => {
    if (!room || !me) return fail(cb, '');
    const now = Date.now();
    if (now - lastChat < 600) return fail(cb, 'പതുക്കെ 🙂');
    lastChat = now;
    const text = clean(data?.text, 200);
    if (!text) return fail(cb, '');
    pushChat(room, { kind: data?.template ? 'template' : 'chat', from: me.id, name: me.name, avatar: me.avatar, text });
    ok(cb);
  });

  socket.on('react', (data) => {
    if (!room || !me) return;
    const emoji = clean(data?.emoji, 4);
    if (emoji) io.to(room.code).emit('fx:react', { from: me.id, emoji });
  });

  // ---- voice chat: the server only relays WebRTC signalling between players in the same room
  socket.on('voice:join', (_d, cb) => {
    if (!room || !me) return fail(cb, '');
    const others = [...room.voice].filter((id) => id !== me.id);
    room.voice.add(me.id);
    ok(cb, { peers: others });
    broadcast(room);
  });
  socket.on('voice:leave', () => {
    if (!room || !me) return;
    room.voice.delete(me.id);
    socket.to(room.code).emit('rtc:peer-left', { id: me.id });
    broadcast(room);
  });
  socket.on('rtc:signal', (data) => {
    if (!room || !me) return;
    const target = playerById(room, data?.to);
    if (!target?.socketId || !room.voice.has(me.id)) return;
    io.to(target.socketId).emit('rtc:signal', { from: me.id, data: data.data });
  });

  socket.on('leave', () => {
    if (room && me) {
      sys(room, `${me.name} മുറി വിട്ടു 👋`);
      socket.leave(room.code);
      removePlayer(room, me);
      room = null;
      me = null;
    }
  });

  socket.on('disconnect', () => {
    if (!room || !me || me.socketId !== socket.id) return;
    const r = room;
    const p = me;
    p.connected = false;
    p.socketId = null;
    if (r.voice.delete(p.id)) io.to(r.code).emit('rtc:peer-left', { id: p.id });
    broadcast(r);
    // Keep the seat for a while so a refresh or a weak network does not end the game.
    p.dropTimer = setTimeout(() => {
      if (p.connected || !r.players.includes(p)) return;
      if (r.phase === 'lobby') {
        sys(r, `${p.name}-ന്റെ കണക്ഷൻ പോയി`);
        removePlayer(r, p);
      } else if (r.hostId === p.id) {
        const nh = r.players.find((x) => x.connected);
        if (nh) {
          r.hostId = nh.id;
          sys(r, `${nh.name} ഇപ്പോൾ ഹോസ്റ്റ് ആണ് 👑`);
          broadcast(r);
        }
      }
    }, r.phase === 'lobby' ? 30000 : 20000);
  });
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`ജൂട്ട് കളി running on http://localhost:${PORT}`));
}
module.exports = { server, rooms, hasJootu };
