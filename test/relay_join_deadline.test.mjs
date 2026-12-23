// server.js drops a socket that never speaks (POLICY.pendingMs). It used to apply that same timer to a
// socket that had spoken but was not in a room yet, so a client that mistyped a code for longer than
// pendingMs was destroyed (close 1006, "Disconnected") instead of getting a refusal, and a slow typist lost
// the socket. A spoken socket is now held by the join-attempt budget (misses / limited) and by an overall
// not-in-room deadline, refreshed by each host / join attempt and long enough for a person, ended by the
// clean 1008 'join limit' close that src/hud_room_feedback.js maps ("Too many wrong codes…").
// The two limits are scaled down here: PENDING_MS 0.4 s and NOT_IN_ROOM_MS 1.2 s stand in for 10 s and 60 s
// (their production values are asserted in test/relay_parity.test.mjs).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { freePort } from '../tools/net-lib.mjs';
import path from 'node:path';
import { connect, hostRoom, joinRoom, V } from './helpers/relay_client.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const PENDING_MS = 400, NOT_IN_ROOM_MS = 1200;
const JOIN_LIMIT = { code: 1008, reason: 'join limit' }; // what src/hud_room_feedback.js looks for
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let proc, base;
const open = [];
const track = (...cs) => { open.push(...cs); return cs; };

// a mistyped code: the message a client sends when the room does not exist
const wrongCode = (c, room = 'ZZZZ') => c.send({ t: 'join', v: V, room });
const closedWithin = (c, ms) => Promise.race([c.closedP.then((e) => ({ at: Date.now(), e })), sleep(ms).then(() => null)]);

before(async () => {
  const port = await freePort({ env: 'RIVALS_DEADLINE_PORT', avoid: [8080] });
  base = 'http://127.0.0.1:' + port;
  proc = spawn(process.execPath, [path.join(ROOT, 'server.js'), String(port)], {
    stdio: 'ignore',
    env: { ...process.env, PUBLIC: '1', HOST: '127.0.0.1', PENDING_MS: String(PENDING_MS), NOT_IN_ROOM_MS: String(NOT_IN_ROOM_MS), IDLE_MS: '60000' },
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base + '/info')).ok) return; } catch { /* not up yet */ }
    await sleep(50);
  }
  throw new Error('server.js did not start');
});
after(async () => { await Promise.all(open.map((c) => c.close())); if (proc) proc.kill(); });

test('a socket that never speaks is still dropped at the pending limit', { timeout: 10000 }, async () => {
  const start = Date.now();
  const c = await connect(base); track(c);
  const closed = await closedWithin(c, PENDING_MS + 2000);
  assert.ok(closed, 'the silent socket was dropped');
  assert.ok(closed.at - start >= PENDING_MS - 150, 'not dropped early: ' + (closed.at - start));
  assert.ok(closed.at - start <= PENDING_MS + 1500, 'dropped at the limit: ' + (closed.at - start));
  assert.equal(closed.e.code, 1006, 'a socket that never spoke is destroyed, not refused politely');
});

test('mistyping for longer than the pending limit keeps the socket, then ends it with a 1008 join limit close', { timeout: 20000 }, async () => {
  const c = await connect(base, 'join=ZZZZ'); track(c);
  const start = Date.now();
  let last = 0;
  // four wrong codes, spaced below the not-in-room deadline: the budget allows six misses per minute
  for (let i = 0; i < 4; i++) {
    wrongCode(c);
    assert.deepEqual(await c.type('error'), { t: 'error', msg: 'No match has that code. Check with the host.' });
    last = Date.now() - start;
    if (i < 3) await sleep(PENDING_MS);
  }
  assert.ok(last >= PENDING_MS, 'the socket outlived the pending drop: ' + last + ' ms');
  assert.equal(c.closed, null, 'still waiting for the next code');
  const closed = await closedWithin(c, NOT_IN_ROOM_MS + 2500);
  assert.ok(closed, 'the not-in-room deadline ended the socket');
  const waited = Date.now() - start - last;
  assert.ok(waited >= NOT_IN_ROOM_MS - 300, 'the deadline is long enough for a person: ' + waited);
  assert.ok(waited <= NOT_IN_ROOM_MS + 2000, 'ended at the deadline: ' + waited);
  assert.equal(closed.e.code, JOIN_LIMIT.code);
  assert.equal(closed.e.reason, JOIN_LIMIT.reason);
});

test('a slow typist can still join after several wrong codes: membership drops the deadline', { timeout: 20000 }, async () => {
  const { h, room } = await hostRoom(base); track(h);
  const g = await connect(base, 'join=' + room); track(g);
  wrongCode(g);
  await g.type('error');
  wrongCode(g);
  await g.type('error');
  g.send({ t: 'join', v: V, room });
  assert.equal((await g.type('joined')).room, room);
  await h.type('peer');
  await sleep(NOT_IN_ROOM_MS * 2 + 400); // well past the deadline that used to be armed for this socket
  assert.equal(g.closed, null, 'a member has no not-in-room deadline');
  g.send({ t: 'ping', ts: 7 });
  assert.equal((await g.type('pong')).ts, 7, 'the socket is still usable');
  g.send({ t: 'relay', d: 'hi' });
  assert.equal((await h.type('relay')).d, 'hi');
});

test('the join-attempt budget still ends a stream of wrong codes before the deadline', { timeout: 10000 }, async () => {
  const c = await connect(base, 'join=ZZZZ'); track(c);
  for (let i = 0; i < 6; i++) { wrongCode(c); assert.equal((await c.type('error')).t, 'error'); }
  wrongCode(c); // the seventh: the misses budget is spent (POLICY.misses 6)
  const closed = await closedWithin(c, 2000);
  assert.ok(closed, 'the budget closed the socket');
  assert.equal(closed.e.code, JOIN_LIMIT.code);
  assert.equal(closed.e.reason, JOIN_LIMIT.reason);
});

test('a member re-sending join for its own room is answered and never gets a deadline', { timeout: 10000 }, async () => {
  const { h, room } = await hostRoom(base); track(h);
  const { g } = await joinRoom(base, room); track(g);
  await h.type('peer');
  g.send({ t: 'join', v: V, room });
  assert.equal((await g.type('joined')).room, room, 'the same room again is a welcome, not a refusal');
  await sleep(NOT_IN_ROOM_MS + 300);
  for (const c of [h, g]) assert.equal(c.closed, null, 'members keep their sockets');
  g.send({ t: 'ping', ts: 3 });
  assert.equal((await g.type('pong')).ts, 3);
});
