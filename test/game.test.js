// Plays full rounds with 3, 5 and 10 simulated players and checks the rules and privacy.
// Run: npm test
const assert = require('assert');
const { io } = require('socket.io-client');
const { server, rooms } = require('../server');

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const call = (s, ev, d = {}) => new Promise((r) => s.emit(ev, d, r));

async function connect(name, code, extra = {}) {
  const s = io(URL, { transports: ['websocket'], forceNew: true });
  const p = { s, name, hand: [], state: null, payloads: [] };
  s.onAny((ev, data) => p.payloads.push(JSON.stringify(data)));
  s.on('hand', (h) => { p.hand = h.cards; });
  s.on('state', (st) => { p.state = st; });
  await new Promise((r) => s.on('connect', r));
  p.res = await call(s, 'join', { name, code, ...extra });
  if (p.res.ok) { p.id = p.res.you; p.token = p.res.token; }
  return p;
}

async function playRoom(n) {
  const code = `T${n}X`;
  const host = await connect('host', code);
  assert.ok(host.res.ok);
  assert.strictEqual((await call(host.s, 'settings:update', { size: 2 })).ok, false, 'size 2 refused');
  assert.strictEqual((await call(host.s, 'settings:update', { size: 11 })).ok, false, 'size 11 refused');
  assert.ok((await call(host.s, 'settings:update', { size: n, theme: 'fruits' })).ok);
  const P = [host];
  for (let i = 1; i < n; i++) {
    const p = await connect(`p${i}`, code);
    assert.ok(p.res.ok, p.res.error);
    P.push(p);
  }
  const extra = await connect('extra', code);
  assert.strictEqual(extra.res.ok, false, 'room full at chosen size');
  assert.strictEqual(extra.res.error, 'err_full');
  extra.s.close();
  if (n > 3) assert.strictEqual((await call(host.s, 'settings:update', { size: n - 1 })).ok, false, 'cannot shrink below joined');

  const room = rooms.get(code);
  assert.ok((await call(host.s, 'round:deal')).ok);
  await wait(80);
  const dealer = P.find((p) => p.id === host.state.dealerId);
  assert.ok((await call(dealer.s, 'round:spread')).ok);
  await wait(80);
  assert.strictEqual(host.state.slots.length, n * 4, 'deck = players × 4, no extra card');
  let slot = 0;
  for (const p of P) {
    if (p === dealer) continue;
    for (let k = 0; k < 4; k++) assert.ok((await call(p.s, 'round:pick', { slot: slot++ })).ok);
  }
  await wait(120);
  assert.strictEqual(room.phase, 'ready');
  const all = P.flatMap((p) => p.hand);
  assert.strictEqual(all.length, n * 4);
  assert.ok(all.every((c) => c.idx >= 0 && c.idx < n), 'only n names');
  for (let i = 0; i < n; i++) assert.strictEqual(all.filter((c) => c.idx === i).length, 4, 'exactly 4 of each name');
  P.forEach((p) => assert.strictEqual(p.hand.length, 4, 'everyone gets exactly 4'));

  // Privacy: nobody ever received another player's card ids.
  for (const p of P) {
    const blob = p.payloads.join('\n');
    P.filter((q) => q !== p).flatMap((q) => q.hand).forEach((c) => assert.ok(!blob.includes(c.id), 'leak'));
  }

  for (const p of P) await call(p.s, 'player:ready');
  await wait(50);
  assert.ok((await call(host.s, 'round:start')).ok);
  await wait(60);

  const winCheck = async () => {
    for (const p of P) {
      const c = {};
      if (p.hand.some((x) => (c[x.idx] = (c[x.idx] || 0) + 1) >= 4)) {
        assert.ok((await call(p.s, 'game:jootu')).ok);
        return true;
      }
    }
    return false;
  };
  let passes = 0;
  while (room.phase === 'playing' && passes < 1500) {
    if (await winCheck()) break;
    const turn = P.find((p) => p.id === host.state.turnId);
    const counts = {};
    turn.hand.forEach((c) => { counts[c.idx] = (counts[c.idx] || 0) + 1; });
    const keep = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
    const give = turn.hand.find((c) => String(c.idx) !== keep) || turn.hand[0];
    assert.ok((await call(turn.s, 'game:pass', { cardId: give.id })).ok);
    passes++;
    await wait(15);
  }
  await wait(60);
  assert.strictEqual(room.phase, 'over', `${n} players: game ended`);
  const w = host.state.winner;
  assert.strictEqual(host.state.reveal[w.id].filter((c) => c.idx === w.idx).length, 4);
  console.log(`✓ ${n} players: deck ${n * 4}, everyone 4 cards, won after ${w.passes} passes`);
  P.forEach((p) => p.s.close());
}

async function main() {
  await new Promise((r) => server.listen(PORT, r));
  // Auto-rejoin to a room that no longer exists must not create a seat.
  const ghost = await connect('ghost', 'NOPE1', { token: 'x', rejoin: true });
  assert.strictEqual(ghost.res.ok, false);
  assert.ok(!rooms.has('NOPE1'));
  ghost.s.close();

  for (const n of [3, 5, 10]) await playRoom(n);

  // Messages are language-neutral keys.
  assert.ok([...rooms.values()].every((r) => r.chat.every((m) => m.kind !== 'system' || m.key)));
  console.log('✓ all checks passed');
  server.close();
  process.exit(0);
}
main().catch((e) => { console.error('✗', e.message); process.exit(1); });
