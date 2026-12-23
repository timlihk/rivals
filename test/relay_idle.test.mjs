// The relay closes a socket that sends nothing (server.js POLICY.idleMs), so a lobby that waits, an end
// screen left open or a backgrounded tablet must keep its socket alive with a keepalive (src/net.js,
// test/net_keepalive.test.mjs). This test runs the real server.js with the idle limit scaled down:
// IDLE_MS 3 s stands in for the production 900 s (15 minutes, the edge relay's IDLE_MINUTES; the two are
// asserted equal in test/relay_parity.test.mjs), so "three idle limits" costs nine seconds here.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { freePort } from '../tools/net-lib.mjs';
import path from 'node:path';
import { hostRoom, joinRoom } from './helpers/relay_client.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const IDLE_MS = 3000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let proc, base;
const open = [];
const track = (...cs) => { open.push(...cs); return cs; };


before(async () => {
  const port = await freePort({ env: 'RIVALS_IDLE_PORT', avoid: [8080] });
  base = 'http://127.0.0.1:' + port;
  proc = spawn(process.execPath, [path.join(ROOT, 'server.js'), String(port)], {
    stdio: 'ignore',
    env: { ...process.env, PUBLIC: '1', HOST: '127.0.0.1', IDLE_MS: String(IDLE_MS), PENDING_MS: '5000' },
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base + '/info')).ok) return; } catch { /* not up yet */ }
    await sleep(50);
  }
  throw new Error('server.js did not start');
});
after(async () => { await Promise.all(open.map((c) => c.close())); if (proc) proc.kill(); });

test('a quiet but pinging host survives three idle limits; a silent guest is closed at the limit', { timeout: 30000 }, async () => {
  const { h, room } = await hostRoom(base); track(h);
  const { g } = await joinRoom(base, room); track(g);
  await h.type('peer');
  const start = Date.now();
  const pinger = setInterval(() => h.send({ t: 'ping', ts: Date.now() }), Math.round(IDLE_MS / 3));
  try {
    // the guest never sends again: the relay drops it one idle limit after its own last message
    const closedAt = await Promise.race([g.closedP.then(() => Date.now() - start), sleep(IDLE_MS * 2).then(() => -1)]);
    assert.ok(closedAt >= IDLE_MS - 200, 'not closed early: ' + closedAt);
    assert.ok(closedAt <= IDLE_MS + 1500, 'closed at the limit: ' + closedAt);
    // the host only ever sent keepalives: its socket must still be there after three limits
    while (Date.now() - start < IDLE_MS * 3 + 200) {
      assert.equal(h.closed, null, 'the pinging host was closed after ' + (Date.now() - start) + ' ms');
      await sleep(100);
    }
    assert.equal(h.closed, null);
    h.send({ t: 'ping', ts: Date.now() });
    assert.ok(Number.isFinite((await h.type('pong')).st), 'the lobby is still usable');
  } finally { clearInterval(pinger); }
});

test('an active member does not extend a silent member’s deadline', { timeout: 20000 }, async () => {
  const { h, room } = await hostRoom(base); track(h);
  const { g } = await joinRoom(base, room); track(g);
  await h.type('peer');
  const start = Date.now();
  const chatter = setInterval(() => g.send({ t: 'ping', ts: 1 }), 200);
  try {
    const closedAt = await Promise.race([h.closedP.then(() => Date.now() - start), sleep(IDLE_MS * 2).then(() => -1)]);
    assert.ok(closedAt >= IDLE_MS - 200 && closedAt <= IDLE_MS + 1500, 'the silent host went at the limit: ' + closedAt);
    assert.equal(g.closed, null, 'the busy guest keeps its socket');
  } finally { clearInterval(chatter); }
});
