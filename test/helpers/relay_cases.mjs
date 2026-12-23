// Relay protocol v2 cases shared by server.js (test/relay_v2.test.mjs) and the edge relay
// (edge/test/relay.test.mjs). relayCases(test, base, track): base() is the server URL, track(...clients)
// registers sockets for the caller to close at the end.
import assert from 'node:assert/strict';
import { connect, hostRoom, joinRoom, V } from './relay_client.mjs';

export const MSG = {
  noRoom: 'No match has that code. Check with the host.',
  full2: 'That match already has two players.',
  full8: 'That match is full (8 players).',
  outdated: 'This page is out of date. Refresh to play.',
  kicked: 'The host removed you from the match.',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ids = (members) => members.map((m) => m.id);

// a host plus n joiners, every earlier member having seen each join (roster + peer) so inboxes start empty
export async function room(base, track, n, opts = {}) {
  const { h, room: code, hello } = await hostRoom(base, opts);
  const all = [h];
  track(h);
  for (let i = 0; i < n; i++) {
    const { g, reply } = await joinRoom(base, code);
    track(g);
    assert.equal(reply.t, 'joined', JSON.stringify(reply));
    for (const c of all) { await c.type('roster'); await c.type('peer'); }
    all.push(g);
  }
  return { code, all, hello };
}

export function relayCases(test, base, track) {
  test('host and joins: welcome, roster order, roster then peer for earlier members', async () => {
    const { h, room: code, hello } = await hostRoom(base(), { name: 'ALICE' }); track(h);
    assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
    assert.deepEqual(hello, { t: 'hosted', v: V, room: code, me: 1, host: 1, roster: [{ id: 1, n: 'ALICE' }] });
    const { g: b, reply } = await joinRoom(base(), code.toLowerCase(), { name: 'BOB' }); track(b);
    assert.deepEqual(reply, { t: 'joined', v: V, room: code, me: 2, host: 1, roster: [{ id: 1, n: 'ALICE' }, { id: 2, n: 'BOB' }] });
    assert.deepEqual(await h.next(), { t: 'roster', host: 1, members: [{ id: 1, n: 'ALICE' }, { id: 2, n: 'BOB' }] });
    assert.deepEqual(await h.next(), { t: 'peer', on: true, id: 2 });
    const { g: c, reply: r3 } = await joinRoom(base(), code, { name: 'CAT' }); track(c);
    assert.deepEqual(ids(r3.roster), [1, 2, 3]);
    for (const x of [h, b]) {
      assert.deepEqual(await x.next(), { t: 'roster', host: 1, members: [{ id: 1, n: 'ALICE' }, { id: 2, n: 'BOB' }, { id: 3, n: 'CAT' }] });
      assert.deepEqual(await x.next(), { t: 'peer', on: true, id: 3 });
    }
    assert.ok(await c.none(), 'the joiner gets only its welcome');
  });

  test('a bad code is refused', async () => {
    const { g, reply } = await joinRoom(base(), 'ZZZZ'); track(g);
    assert.deepEqual(reply, { t: 'error', msg: MSG.noRoom });
    const { g: g2, reply: r2 } = await joinRoom(base(), 'no!'); track(g2);
    assert.deepEqual(r2, { t: 'error', msg: MSG.noRoom });
  });

  test('cap 2: a third player gets the duel message', async () => {
    const { code, all } = await room(base(), track, 1, { cap: 2 });
    const { g, reply } = await joinRoom(base(), code); track(g);
    assert.deepEqual(reply, { t: 'error', msg: MSG.full2 });
    assert.ok(await all[0].none((m) => m.t === 'peer' || m.t === 'roster'), 'members not disturbed');
  });

  test('cap 8 (default, and a larger cap is clamped): the 9th is refused', async () => {
    for (const opts of [{}, { cap: 20 }]) {
      const { code, all } = await room(base(), track, 7, opts);
      assert.equal(all.length, 8);
      const { g, reply } = await joinRoom(base(), code); track(g);
      assert.deepEqual(reply, { t: 'error', msg: MSG.full8 });
    }
  });

  test('sender id f is stamped by the relay and cannot be spoofed', async () => {
    const { all: [a, b, c] } = await room(base(), track, 2);
    b.send({ t: 'relay', f: 1, d: { t: 'st', f: 1, x: 1 } });
    for (const x of [a, c]) assert.deepEqual(await x.type('relay'), { t: 'relay', f: 2, d: { t: 'st', f: 1, x: 1 } });
    assert.ok(await b.none((m) => m.t === 'relay'), 'no echo to the sender');
  });

  test('broadcast by default, to: one id or an array of ids', async () => {
    const { all: [a, b, c] } = await room(base(), track, 2);
    a.send({ t: 'relay', d: 'all' });
    assert.equal((await b.type('relay')).d, 'all'); assert.equal((await c.type('relay')).d, 'all');
    a.send({ t: 'relay', d: 'c', to: 3 });
    a.send({ t: 'relay', d: 'bc', to: [2, 3, 3] });
    a.send({ t: 'relay', d: 'nobody', to: [1, 42] });
    b.send({ t: 'relay', d: 'b2a', to: 1 });
    assert.equal((await c.type('relay')).d, 'c');
    assert.equal((await b.type('relay')).d, 'bc');
    assert.equal((await c.type('relay')).d, 'bc');
    assert.deepEqual(await a.type('relay'), { t: 'relay', f: 2, d: 'b2a' });
    assert.ok(await b.none((m) => m.t === 'relay') && await c.none((m) => m.t === 'relay'), 'no duplicates, nothing for unknown ids');
    assert.ok(await a.none((m) => m.t === 'relay'), 'to: self is dropped');
  });

  test('relay keeps payload and order for 150 messages each way', async () => {
    const { all: [h, g] } = await room(base(), track, 1);
    const payload = (i, who) => ({ t: 'st', i, who, x: i * 0.01, s: 'ünïcødé ✓ "q"', arr: [1, null, { n: i }] });
    for (let i = 0; i < 150; i++) { h.send({ t: 'relay', d: payload(i, 'h') }); g.send({ t: 'relay', d: payload(i, 'g') }); await sleep(1000 / 75); }
    for (let i = 0; i < 150; i++) {
      assert.deepEqual(await g.type('relay'), { t: 'relay', f: 1, d: payload(i, 'h') });
      assert.deepEqual(await h.type('relay'), { t: 'relay', f: 2, d: payload(i, 'g') });
    }
  });

  test('kick: host only; the kicked member gets the message and is closed', async () => {
    const { all: [a, b, c] } = await room(base(), track, 2);
    b.send({ t: 'kick', id: 3 });
    assert.ok(await c.none((m) => m.t === 'error'), 'a non-host cannot kick');
    a.send({ t: 'kick', id: 2 });
    assert.deepEqual(await b.type('error'), { t: 'error', msg: MSG.kicked });
    assert.equal((await b.closedP).code, 4003);
    for (const x of [a, c]) {
      assert.deepEqual(ids((await x.type('roster')).members), [1, 3]);
      assert.deepEqual(await x.type('peer'), { t: 'peer', on: false, id: 2 });
    }
  });

  test('host leaves: the earliest-joined member is promoted and the code survives', async () => {
    const { code, all: [a, b, c] } = await room(base(), track, 2);
    await a.close();
    for (const x of [b, c]) {
      assert.deepEqual(await x.next(), { t: 'roster', host: 2, members: [{ id: 2, n: 'PLAYER 2' }, { id: 3, n: 'PLAYER 3' }] });
      assert.deepEqual(await x.next(), { t: 'peer', on: false, id: 1 });
    }
    const { g: d, reply } = await joinRoom(base(), code); track(d);
    assert.equal(reply.host, 2); assert.equal(reply.me, 4);
    await b.type('roster'); await c.type('roster');
    b.send({ t: 'kick', id: 3 }); // the new host has the host's rights
    assert.equal((await c.closedP).code, 4003);
  });

  test('member ids are never reused while the room exists', async () => {
    const { code, all: [a, b] } = await room(base(), track, 1);
    await b.close(); await a.type('peer');
    const { g: c, reply } = await joinRoom(base(), code); track(c);
    assert.equal(reply.me, 3);
    await a.type('peer');
    await c.close(); await a.type('peer'); // the highest id leaves too
    const { g: d, reply: r4 } = await joinRoom(base(), code); track(d);
    assert.equal(r4.me, 4);
    assert.deepEqual(ids(r4.roster), [1, 4]);
  });

  test('the last member leaving ends the room', async () => {
    const { code, all: [a] } = await room(base(), track, 0);
    await a.close();
    await sleep(200);
    const { g, reply } = await joinRoom(base(), code); track(g);
    assert.deepEqual(reply, { t: 'error', msg: MSG.noRoom });
  });

  test('names: trimmed to 12 characters, control characters removed, default PLAYER n', async () => {
    const { h, hello, room: code } = await hostRoom(base(), { name: '   Abcdefghijklmnopq  ' }); track(h);
    assert.equal(hello.roster[0].n, 'Abcdefghijkl');
    const { g, reply } = await joinRoom(base(), code, { name: '\u0007<b>x</b>\n' }); track(g);
    assert.equal(reply.roster[1].n, '<b>x</b>');
    const { g: g2, reply: r3 } = await joinRoom(base(), code, { name: '    ' }); track(g2);
    assert.equal(r3.roster[2].n, 'PLAYER 3');
  });

  test('a v1 page (host / join without v) gets the refresh message', async () => {
    const c = await connect(base()); track(c);
    c.send({ t: 'host' });
    assert.deepEqual(await c.type('error'), { t: 'error', msg: MSG.outdated });
    const { code } = await room(base(), track, 0);
    const d = await connect(base()); track(d);
    d.send({ t: 'join', room: code });
    assert.deepEqual(await d.type('error'), { t: 'error', msg: MSG.outdated });
    const e = await connect(base(), 'join=' + code); track(e);
    e.send({ t: 'join', room: code, v: 1 });
    assert.deepEqual(await e.type('error'), { t: 'error', msg: MSG.outdated });
  });

  test('ping gets a pong with the same ts and the server time st', async () => {
    const { all: [h] } = await room(base(), track, 0);
    const t0 = Date.now();
    h.send({ t: 'ping', ts: 1234.5 });
    const p = await h.type('pong');
    assert.equal(p.ts, 1234.5);
    assert.ok(Number.isFinite(p.st) && Math.abs(p.st - t0) < 5000, 'st is server ms: ' + p.st);
  });

  test('oversize frame closes the sender (1009) without disturbing the others', async () => {
    const { code, all: [h, g, c] } = await room(base(), track, 2);
    g.send({ t: 'relay', d: 'x'.repeat(262144) });
    assert.equal((await g.closedP).code, 1009);
    for (const x of [h, c]) assert.deepEqual(await x.type('peer'), { t: 'peer', on: false, id: 2 });
    assert.ok(await h.none((m) => m.t === 'relay'), 'oversize payload was not relayed');
    const big = 'y'.repeat(200000);
    c.send({ t: 'relay', d: big });
    assert.equal((await h.type('relay', 5000)).d.length, big.length);
    const { reply } = await joinRoom(base(), code).then((r) => { track(r.g); return r; });
    assert.equal(reply.t, 'joined');
  });

  test('rate limit: a flooder is closed (1008), 2x normal traffic and the others are fine', async () => {
    const { all: [h, g, f] } = await room(base(), track, 2);
    for (let i = 0; i < 120; i++) { g.send({ t: 'relay', d: i, to: 1 }); await sleep(1000 / 60); }
    for (let i = 0; i < 120; i++) assert.equal((await h.type('relay')).d, i);
    for (let i = 0; i < 2000; i++) f.send({ t: 'relay', d: i, to: 2 });
    assert.equal((await f.closedP).code, 1008);
    assert.deepEqual(ids((await h.type('roster')).members), [1, 2]);
    while ((await g.next((m) => m.t === 'relay' || m.t === 'peer')).t === 'relay') { /* the flood's allowed part */ }
    assert.equal(g.closed, null); assert.equal(h.closed, null);
    g.send({ t: 'relay', d: 'still here' });
    assert.equal((await h.type('relay')).d, 'still here');
  });
}
