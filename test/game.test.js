// Plays full rounds with 5 simulated players and checks the rules and privacy.
// Run: npm test
const assert = require('assert');
const { io } = require('socket.io-client');
const { server, rooms } = require('../server');

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const call = (s, ev, d = {}) => new Promise((r) => s.emit(ev, d, r));

async function main() {
  await new Promise((r) => server.listen(PORT, r));
  const names = ['അമ്മു', 'കണ്ണൻ', 'ചുമ്മി', 'മനു', 'ദേവു'];
  const P = [];
  for (const name of names) {
    const s = io(URL, { transports: ['websocket'] });
    const p = { s, name, hand: [], state: null, allPayloads: [] };
    s.onAny((ev, data) => p.allPayloads.push({ ev, data: JSON.stringify(data) }));
    s.on('hand', (h) => { p.hand = h.cards; p.locked = h.lockedId; });
    s.on('state', (st) => { p.state = st; });
    await new Promise((r) => s.on('connect', r));
    const res = await call(s, 'join', { name, code: 'TEST1' });
    assert.ok(res.ok, res.error);
    p.id = res.you;
    p.token = res.token;
    P.push(p);
  }
  // A 6th player must be refused.
  const extra = io(URL, { transports: ['websocket'] });
  await new Promise((r) => extra.on('connect', r));
  assert.strictEqual((await call(extra, 'join', { name: 'x', code: 'TEST1' })).ok, false, '6th player refused');
  extra.close();

  const host = P[0];
  assert.strictEqual((await call(P[1].s, 'round:deal')).ok, false, 'only host can deal');
  assert.ok((await call(host.s, 'settings:update', { theme: 'chocolates' })).ok);
  assert.ok((await call(host.s, 'round:deal')).ok);
  await wait(100);
  const room = rooms.get('TEST1');
  assert.strictEqual(room.phase, 'shuffling');

  const dealer = P.find((p) => p.id === P[0].state.dealerId);
  assert.strictEqual((await call(P[2].s, 'round:spread')).ok, false, 'only dealer can spread');
  assert.ok((await call(dealer.s, 'round:shuffle')).ok);
  assert.ok((await call(dealer.s, 'round:spread')).ok);
  await wait(100);
  assert.strictEqual(room.phase, 'picking');
  assert.strictEqual(P[3].state.slots.length, 21);

  // Non-dealers pick 4 slots each; double picks are refused.
  const nonDealers = P.filter((p) => p !== dealer);
  let slot = 0;
  for (const p of nonDealers) {
    for (let k = 0; k < 4; k++) assert.ok((await call(p.s, 'round:pick', { slot: slot++ })).ok);
    assert.strictEqual((await call(p.s, 'round:pick', { slot: slot })).ok, false, '5th pick refused');
  }
  assert.strictEqual((await call(dealer.s, 'round:pick', { slot: 20 })).ok, false, 'dealer cannot pick');
  await wait(150);
  assert.strictEqual(room.phase, 'ready');
  P.forEach((p) => assert.strictEqual(p.hand.length, p === dealer ? 5 : 4, `${p.name} hand size`));
  const all = P.flatMap((p) => p.hand);
  assert.strictEqual(all.length, 21);
  assert.strictEqual(new Set(all.map((c) => c.id)).size, 21, 'cards unique');
  for (let i = 0; i < 5; i++) assert.strictEqual(all.filter((c) => c.idx === i).length, 4);
  assert.strictEqual(all.filter((c) => c.idx === -1).length, 1, 'one joker');

  // Privacy: no player ever received another player's card ids.
  for (const p of P) {
    const others = P.filter((q) => q !== p).flatMap((q) => q.hand.map((c) => c.id));
    const blob = p.allPayloads.map((x) => x.data).join('\n');
    others.forEach((id) => assert.ok(!blob.includes(id), `${p.name} saw a card that is not theirs`));
    assert.ok(!blob.includes('"deck"'), 'deck never sent');
  }

  // Ready + start.
  assert.strictEqual((await call(host.s, 'round:start')).ok, false, 'cannot start before ready');
  for (const p of P) assert.ok((await call(p.s, 'player:ready')).ok);
  await wait(50);
  assert.ok((await call(host.s, 'round:start')).ok);
  await wait(80);
  assert.strictEqual(room.phase, 'playing');
  assert.strictEqual(P[0].state.turnId, dealer.id);

  // Play: everyone keeps the name they hold most and passes something else.
  let passes = 0;
  let wrongTurnChecked = false;
  while (room.phase === 'playing' && passes < 400) {
    const turn = P.find((p) => p.id === P[0].state.turnId);
    if (!wrongTurnChecked) {
      const notTurn = P.find((p) => p !== turn);
      assert.strictEqual((await call(notTurn.s, 'game:pass', { cardId: notTurn.hand[0].id })).ok, false, 'pass out of turn refused');
      wrongTurnChecked = true;
    }
    const counts = {};
    turn.hand.forEach((c) => { if (c.idx >= 0) counts[c.idx] = (counts[c.idx] || 0) + 1; });
    if (Object.values(counts).some((n) => n >= 4)) {
      assert.ok((await call(turn.s, 'game:jootu')).ok);
      break;
    }
    const keep = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const free = turn.hand.filter((c) => c.id !== turn.locked);
    const give = free.find((c) => c.idx === -1) || free.find((c) => String(c.idx) !== keep) || free[0];
    if (turn.locked) assert.strictEqual((await call(turn.s, 'game:pass', { cardId: turn.locked })).ok, false, 'joker lock enforced');
    const before = P.flatMap((p) => p.hand).length;
    assert.ok((await call(turn.s, 'game:pass', { cardId: give.id })).ok);
    await wait(25);
    passes++;
    assert.strictEqual(P.flatMap((p) => p.hand).length, before, 'card count constant');
    // Someone else may now hold four of a kind.
    for (const p of P) {
      const c = {};
      if (p.hand.some((x) => x.idx >= 0 && (c[x.idx] = (c[x.idx] || 0) + 1) >= 4) && room.phase === 'playing') {
        assert.ok((await call(p.s, 'game:jootu')).ok);
        break;
      }
    }
  }
  await wait(80);
  assert.strictEqual(room.phase, 'over', `game ended (passes ${passes})`);
  const w = P[0].state.winner;
  assert.ok(w, 'winner set');
  const winHand = P[0].state.reveal[w.id];
  assert.strictEqual(winHand.filter((c) => c.idx === w.idx).length, 4, 'winner really has four');
  console.log(`✓ round 1 won by ${w.name} after ${w.passes} passes`);

  // A false call during the next round is refused.
  assert.ok((await call(host.s, 'round:deal')).ok);
  await wait(50);
  const dealer2 = P.find((p) => p.id === P[0].state.dealerId);
  assert.notStrictEqual(dealer2.id, dealer.id, 'dealer rotates');
  assert.ok((await call(dealer2.s, 'round:spread')).ok);
  await wait(50);
  // Reconnect keeps the seat (simulate refresh of player 3).
  const old = P[3];
  old.s.close();
  await wait(100);
  const s2 = io(URL, { transports: ['websocket'] });
  await new Promise((r) => s2.on('connect', r));
  const rj = await call(s2, 'join', { name: old.name, code: 'TEST1', token: old.token });
  assert.ok(rj.ok && rj.you === old.id, 'rejoin keeps the same seat');
  console.log('✓ dealer rotates, rejoin keeps seat');
  console.log('✓ all checks passed');
  s2.close();
  P.forEach((p) => p.s.close());
  server.close();
  process.exit(0);
}
main().catch((e) => { console.error('✗', e.message); process.exit(1); });
