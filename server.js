// ജൂട്ട് കളി / Jootu Kali — multiplayer card game server
// Created by Chumi
//
// Every card decision happens here: shuffling, dealing, passing and checking wins.
// A player's browser only ever receives that player's own cards, so nobody can
// inspect the page code to see another player's hand.
//
// Messages are sent as keys (e.g. { key: 'sys_joined', params: { name } }) so each
// player sees them in the language they picked (English or Malayalam).

const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const MIN_PLAYERS = 3;
const MAX_PLAYERS = 10; // one card name per player, so every theme has 10 names
const CARDS_EACH = 4;

const app = express();
const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => res.send('ok'));

// ---------------------------------------------------------------- themes (Malayalam + English names)
const T = (name, en, emoji, color) => ({ name, en, emoji, color });
const THEMES = {
  flowers: {
    label: { ml: 'പൂക്കൾ', en: 'Flowers' }, icon: '🌸',
    items: [
      T('റോസ്', 'Rose', '🌹', '#c0263d'), T('താമര', 'Lotus', '🪷', '#d4588a'),
      T('സൂര്യകാന്തി', 'Sunflower', '🌻', '#c98a00'), T('ചെമ്പരത്തി', 'Hibiscus', '🌺', '#d63a1e'),
      T('മുല്ല', 'Jasmine', '🤍', '#6f7f4f'), T('ജമന്തി', 'Marigold', '🏵️', '#d96c00'),
      T('ട്യൂലിപ്', 'Tulip', '🌷', '#b8336a'), T('ചെറിപ്പൂവ്', 'Blossom', '🌸', '#c76b98'),
      T('ഡെയ്സി', 'Daisy', '🌼', '#9c8200'), T('ലില്ലി', 'Lily', '💮', '#6a5acd'),
    ],
  },
  chocolates: {
    label: { ml: 'ചോക്ലേറ്റ്', en: 'Chocolates' }, icon: '🍫',
    items: [
      T('ഡെയറി മിൽക്ക്', 'Dairy Milk', '🍫', '#5b2a86'), T('കിറ്റ്കാറ്റ്', 'KitKat', '🍫', '#c8102e'),
      T('ഫൈവ് സ്റ്റാർ', '5 Star', '⭐', '#c99a12'), T('മഞ്ച്', 'Munch', '🥜', '#a0522d'),
      T('പെർക്ക്', 'Perk', '🍪', '#d9701b'), T('ബൗണ്ടി', 'Bounty', '🥥', '#1f7a8c'),
      T('മിൽക്കി ബാർ', 'Milkybar', '🥛', '#3b6fb6'), T('ജെംസ്', 'Gems', '🍬', '#d6336c'),
      T('ഫെറേറോ', 'Ferrero', '🌰', '#8a6a1f'), T('ടോബ്ലറോൺ', 'Toblerone', '🔺', '#b07a00'),
    ],
  },
  fruits: {
    label: { ml: 'പഴങ്ങൾ', en: 'Fruits' }, icon: '🥭',
    items: [
      T('മാങ്ങ', 'Mango', '🥭', '#d98f00'), T('ചക്ക', 'Jackfruit', '🍈', '#6f8c17'),
      T('പഴം', 'Banana', '🍌', '#b89400'), T('പൈനാപ്പിൾ', 'Pineapple', '🍍', '#a8700f'),
      T('മുന്തിരി', 'Grapes', '🍇', '#6d2f8f'), T('ആപ്പിൾ', 'Apple', '🍎', '#c62828'),
      T('ഓറഞ്ച്', 'Orange', '🍊', '#e06200'), T('തണ്ണിമത്തൻ', 'Watermelon', '🍉', '#2e7d32'),
      T('സ്ട്രോബെറി', 'Strawberry', '🍓', '#d81b60'), T('ചെറി', 'Cherry', '🍒', '#8e1b2e'),
    ],
  },
  dishes: {
    label: { ml: 'വിഭവങ്ങൾ', en: 'Dishes' }, icon: '🍛',
    items: [
      T('പുട്ട്', 'Puttu', '🍚', '#8a6a3b'), T('അപ്പം', 'Appam', '🥞', '#b87f25'),
      T('ദോശ', 'Dosa', '🫓', '#b5651d'), T('പായസം', 'Payasam', '🍮', '#a8461b'),
      T('ബിരിയാണി', 'Biryani', '🍛', '#9c2f1f'), T('ഇഡ്ഡലി', 'Idli', '🍘', '#4f6f80'),
      T('പഴംപൊരി', 'Pazhampori', '🍌', '#b88a00'), T('പൊറോട്ട', 'Porotta', '🥐', '#a0662a'),
      T('ഉണ്ണിയപ്പം', 'Unniyappam', '🧆', '#6b3e1f'), T('ചായ', 'Chaya', '☕', '#7b4b2a'),
    ],
  },
  animals: {
    label: { ml: 'മൃഗങ്ങൾ', en: 'Animals' }, icon: '🐘',
    items: [
      T('ആന', 'Elephant', '🐘', '#5f6b73'), T('കടുവ', 'Tiger', '🐅', '#d0661a'),
      T('മയിൽ', 'Peacock', '🦚', '#137a7f'), T('തത്ത', 'Parrot', '🦜', '#2f8a2f'),
      T('പൂച്ച', 'Cat', '🐈', '#8b5e3c'), T('പട്ടി', 'Dog', '🐕', '#a1662f'),
      T('കുരങ്ങ്', 'Monkey', '🐒', '#795548'), T('മുയൽ', 'Rabbit', '🐇', '#8e6b8b'),
      T('മാൻ', 'Deer', '🦌', '#b5651d'), T('സിംഹം', 'Lion', '🦁', '#b88400'),
    ],
  },
};
const PALETTE = ['#c0263d', '#c98a00', '#137a7f', '#5b2a86', '#2f8a2f', '#d96c00', '#b8336a', '#3b6fb6', '#8a6a1f', '#6a5acd'];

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
const copyItems = (theme) => THEMES[theme].items.map((x) => ({ ...x }));

function createRoom(code) {
  const room = {
    code,
    hostId: null,
    players: [], // seat order = passing order
    settings: { theme: 'flowers', items: copyItems('flowers'), timer: 30, size: 5 },
    phase: 'lobby', // lobby | shuffling | picking | ready | playing | over
    round: 0,
    dealerIndex: 0,
    turnIndex: 0,
    deck: [], // shuffled cards — never sent to any browser
    slotOwner: [],
    hands: {}, // playerId -> cards (private)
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

function pushChat(room, msg) {
  const m = { id: newId(), ts: Date.now(), ...msg };
  room.chat.push(m);
  if (room.chat.length > 80) room.chat.shift();
  io.to(room.code).emit('chat:msg', m);
}
const sys = (room, key, params = {}) => pushChat(room, { kind: 'system', key, params });

function publicState(room) {
  return {
    code: room.code,
    minPlayers: MIN_PLAYERS,
    maxPlayers: MAX_PLAYERS,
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
    themes: Object.fromEntries(Object.entries(THEMES).map(([k, v]) => [k, { label: v.label, icon: v.icon }])),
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
  io.to(player.socketId).emit('hand', { cards: room.hands[player.id] || [], ...extra });
}
const broadcast = (room) => io.to(room.code).emit('state', publicState(room));

function clearTimers(room) {
  clearTimeout(room.timer);
  clearTimeout(room.phaseTimer);
  room.timer = null;
  room.phaseTimer = null;
  room.turnDeadline = null;
}

// ---------------------------------------------------------------- round flow
function buildDeck(room) {
  const names = room.players.length; // one card name per player
  const deck = [];
  for (let idx = 0; idx < names; idx++) {
    for (let c = 0; c < CARDS_EACH; c++) deck.push({ id: newId(), idx });
  }
  // The dealer starts with one extra card so the pass loop works: an extra copy of a random name.
  deck.push({ id: newId(), idx: crypto.randomInt(names) });
  return secureShuffle(deck);
}

function startDeal(room) {
  clearTimers(room);
  room.round += 1;
  room.phase = 'shuffling';
  room.hands = {};
  room.players.forEach((p) => { room.hands[p.id] = []; p.ready = false; });
  room.deck = buildDeck(room);
  room.passCount = 0;
  room.lastPass = null;
  room.winner = null;
  room.reveal = null;
  sys(room, 'sys_shuffling', { round: room.round, name: room.players[room.dealerIndex].name });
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
  sys(room, 'sys_spread', { count: room.deck.length });
  room.phaseTimer = setTimeout(() => autoFinishPicking(room), 45000);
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
  room.slotOwner.forEach((owner, i) => { if (owner === null) pickSlot(room, dealer, i); }); // dealer gets the last 5
  clearTimers(room);
  room.phase = 'ready';
  room.deck = [];
  room.slotOwner = [];
  room.players.forEach((p) => sendHand(room, p));
  sys(room, 'sys_dealt');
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
  sys(room, 'sys_autopick');
  maybeFinishPicking(room);
}

function startPlaying(room) {
  clearTimers(room);
  room.phase = 'playing';
  room.turnIndex = room.dealerIndex;
  sys(room, 'sys_start', { name: room.players[room.turnIndex].name });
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
    sys(room, 'sys_autopass', { name: p.name });
    doPass(room, p, pickAutoCard(room.hands[p.id]).id, true);
  }, secs * 1000 + 300);
}

// When time runs out, pass a card from the smallest group.
function pickAutoCard(hand) {
  const counts = {};
  hand.forEach((c) => { counts[c.idx] = (counts[c.idx] || 0) + 1; });
  return [...hand].sort((a, b) => counts[a.idx] - counts[b.idx])[0];
}

function hasJootu(hand) {
  const counts = {};
  for (const c of hand) {
    counts[c.idx] = (counts[c.idx] || 0) + 1;
    if (counts[c.idx] >= CARDS_EACH) return c.idx;
  }
  return null;
}

function doPass(room, player, cardId, auto = false) {
  const hand = room.hands[player.id];
  const i = hand.findIndex((c) => c.id === cardId);
  if (i < 0) return 'err_not_in_hand';
  const [card] = hand.splice(i, 1);
  const nextIndex = (room.turnIndex + 1) % room.players.length;
  const next = room.players[nextIndex];
  // New id so the passer cannot follow the card into the next hand.
  const moved = { id: newId(), idx: card.idx };
  room.hands[next.id].push(moved);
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
  room.winner = { id: player.id, name: player.name, idx, passes: room.passCount };
  room.reveal = Object.fromEntries(room.players.map((p) => [p.id, room.hands[p.id]]));
  sys(room, 'sys_win', { name: player.name, idx });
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
    if (nh) sys(room, 'sys_newhost', { name: nh.name });
  }
  if (room.players.length === 0) {
    clearTimers(room);
    rooms.delete(room.code);
    return;
  }
  if (room.phase !== 'lobby') {
    sys(room, 'sys_left_reset', { name: player.name });
    backToLobby(room);
  } else broadcast(room);
}

// ---------------------------------------------------------------- sockets
const AVATARS = ['🐘', '🦚', '🥥', '🛶', '🪔', '🌴', '🥁', '🐅', '🐟', '🌺'];

io.on('connection', (socket) => {
  let room = null;
  let me = null;
  let lastChat = 0;

  const ok = (cb, data = {}) => typeof cb === 'function' && cb({ ok: true, ...data });
  const fail = (cb, error, params = {}) => typeof cb === 'function' && cb({ ok: false, error, params });
  const isHost = () => room && me && room.hostId === me.id;

  socket.on('join', (data, cb) => {
    const code = cleanCode(data?.code);
    const name = clean(data?.name, 16);
    const token = clean(data?.token, 64);
    if (!name) return fail(cb, 'err_name');
    if (code.length < 3) return fail(cb, 'err_code');

    const existing = rooms.get(code);
    let p = token && existing ? existing.players.find((x) => x.token === token) : null;
    if (!p && data?.rejoin) return fail(cb, 'err_room_gone'); // never create a seat on auto-rejoin
    const r = existing || createRoom(code);
    if (!p) {
      if (r.players.length >= r.settings.size) return fail(cb, 'err_full', { size: r.settings.size });
      if (r.phase !== 'lobby') return fail(cb, 'err_inprogress');
      let finalName = name;
      let n = 2;
      while (r.players.some((x) => x.name === finalName)) finalName = `${name} ${n++}`;
      p = {
        id: newId(),
        token: crypto.randomBytes(16).toString('hex'),
        name: finalName,
        avatar: AVATARS.find((a) => !r.players.some((x) => x.avatar === a)) || AVATARS[0],
        socketId: null,
        connected: true,
        ready: false,
        score: 0,
      };
      r.players.push(p);
      if (!r.hostId) r.hostId = p.id;
      sys(r, 'sys_joined', { name: p.name });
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
    if (!isHost()) return fail(cb, 'err_hostonly');
    if (room.phase !== 'lobby' && room.phase !== 'over') return fail(cb, 'err_midgame');
    const s = room.settings;
    if (data?.size !== undefined) {
      const size = Number(data.size);
      if (!Number.isInteger(size) || size < MIN_PLAYERS || size > MAX_PLAYERS) return fail(cb, 'err_size');
      if (size < room.players.length) return fail(cb, 'err_size_small', { count: room.players.length });
      s.size = size;
    }
    if (data?.theme && (THEMES[data.theme] || data.theme === 'custom')) {
      s.theme = data.theme;
      if (THEMES[data.theme]) s.items = copyItems(data.theme);
    }
    if (Array.isArray(data?.items) && data.items.length === MAX_PLAYERS) {
      const items = data.items.map((it, i) => ({
        name: clean(it?.name, 18) || `${i + 1}`,
        en: clean(it?.en, 18) || undefined,
        emoji: clean(it?.emoji, 4) || '🎴',
        color: /^#[0-9a-f]{6}$/i.test(it?.color) ? it.color : PALETTE[i],
      }));
      if (new Set(items.map((x) => x.name)).size !== items.length) return fail(cb, 'err_duplicate');
      s.items = items;
    }
    if (data?.timer !== undefined && [0, 15, 20, 30, 45, 60].includes(Number(data.timer))) s.timer = Number(data.timer);
    ok(cb);
    broadcast(room);
  });

  socket.on('room:kick', (data, cb) => {
    if (!isHost()) return fail(cb, 'err_hostonly');
    const p = playerById(room, data?.id);
    if (!p || p.id === me.id) return fail(cb, 'err_notnow');
    if (p.socketId) io.to(p.socketId).emit('kicked');
    sys(room, 'sys_kicked', { name: p.name });
    removePlayer(room, p);
    ok(cb);
  });

  socket.on('round:deal', (_d, cb) => {
    if (!isHost()) return fail(cb, 'err_hostonly');
    if (!['lobby', 'over'].includes(room.phase)) return fail(cb, 'err_notnow');
    if (room.players.length !== room.settings.size) return fail(cb, 'err_need_players', { size: room.settings.size });
    if (room.players.some((p) => !p.connected)) return fail(cb, 'err_offline');
    if (room.phase === 'over') room.dealerIndex = (room.dealerIndex + 1) % room.players.length;
    startDeal(room);
    ok(cb);
  });

  socket.on('round:shuffle', (_d, cb) => {
    if (!room || room.phase !== 'shuffling') return fail(cb, 'err_notnow');
    if (room.players[room.dealerIndex].id !== me.id) return fail(cb, 'err_dealer_only');
    secureShuffle(room.deck);
    io.to(room.code).emit('fx:shuffle', { by: me.id });
    ok(cb);
  });

  socket.on('round:spread', (_d, cb) => {
    if (!room || room.phase !== 'shuffling') return fail(cb, 'err_notnow');
    if (room.players[room.dealerIndex].id !== me.id) return fail(cb, 'err_dealer_only');
    beginPicking(room);
    ok(cb);
  });

  socket.on('round:pick', (data, cb) => {
    if (!room || room.phase !== 'picking') return fail(cb, 'err_notnow');
    if (room.players[room.dealerIndex].id === me.id) return fail(cb, 'err_dealer_rest');
    const slot = Number(data?.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot >= room.slotOwner.length) return fail(cb, 'err_bad_card');
    if (room.hands[me.id].length >= CARDS_EACH) return fail(cb, 'err_have4');
    if (!pickSlot(room, me, slot)) return fail(cb, 'err_taken');
    sendHand(room, me);
    ok(cb);
    broadcast(room);
    maybeFinishPicking(room);
  });

  socket.on('player:ready', (data, cb) => {
    if (!room || room.phase !== 'ready') return fail(cb, 'err_notnow');
    me.ready = data?.ready !== false;
    ok(cb);
    broadcast(room);
  });

  socket.on('round:start', (_d, cb) => {
    if (!isHost()) return fail(cb, 'err_hostonly');
    if (room.phase !== 'ready') return fail(cb, 'err_notnow');
    if (!room.players.every((p) => p.ready)) return fail(cb, 'err_not_ready');
    startPlaying(room);
    ok(cb);
  });

  socket.on('game:pass', (data, cb) => {
    if (!room || room.phase !== 'playing') return fail(cb, 'err_notnow');
    if (room.players[room.turnIndex].id !== me.id) return fail(cb, 'err_not_turn');
    const err = doPass(room, me, String(data?.cardId));
    if (err) return fail(cb, err);
    ok(cb);
  });

  socket.on('game:jootu', (_d, cb) => {
    if (!room || !['playing', 'ready'].includes(room.phase)) return fail(cb, 'err_notnow');
    const idx = hasJootu(room.hands[me.id] || []);
    if (idx === null) {
      sys(room, 'sys_false_call', { name: me.name });
      return fail(cb, 'err_wrong_call');
    }
    declareWin(room, me, idx);
    ok(cb);
  });

  socket.on('room:lobby', (_d, cb) => {
    if (!isHost()) return fail(cb, 'err_hostonly');
    sys(room, 'sys_to_lobby');
    backToLobby(room);
    ok(cb);
  });

  socket.on('chat:send', (data, cb) => {
    if (!room || !me) return fail(cb, 'err_notnow');
    const now = Date.now();
    if (now - lastChat < 600) return fail(cb, 'err_slow');
    lastChat = now;
    const base = { from: me.id, name: me.name, avatar: me.avatar };
    const tpl = Number(data?.template);
    if (Number.isInteger(tpl) && tpl >= 0 && tpl < 20) {
      pushChat(room, { kind: 'template', tpl, ...base }); // each player sees it in their own language
      return ok(cb);
    }
    const text = clean(data?.text, 200);
    if (!text) return fail(cb, 'err_notnow');
    pushChat(room, { kind: 'chat', text, ...base });
    ok(cb);
  });

  socket.on('react', (data) => {
    if (!room || !me) return;
    const emoji = clean(data?.emoji, 4);
    if (emoji) io.to(room.code).emit('fx:react', { from: me.id, emoji });
  });

  // ---- voice chat: the server only relays WebRTC signalling between players in the same room
  socket.on('voice:join', (_d, cb) => {
    if (!room || !me) return fail(cb, 'err_notnow');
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
      sys(room, 'sys_left', { name: me.name });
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
        sys(r, 'sys_dropped', { name: p.name });
        removePlayer(r, p);
      } else if (r.hostId === p.id) {
        const nh = r.players.find((x) => x.connected);
        if (nh) {
          r.hostId = nh.id;
          sys(r, 'sys_newhost', { name: nh.name });
          broadcast(r);
        }
      }
    }, r.phase === 'lobby' ? 30000 : 20000);
  });
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Jootu Kali running on http://localhost:${PORT}`));
}
module.exports = { server, rooms, hasJootu, MIN_PLAYERS, MAX_PLAYERS };
