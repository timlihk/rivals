// Relay limits that players sharing one address can hit (server.js POLICY, src/relay_pair.cjs, edge/src/quota.js):
// wrong codes 6 per socket but 12 per address, resume attempts 64 per address, Play Together actions 16 per
// address. Both relays keep the same numbers (the edge counts misses per address only: one code per socket).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { freePort } from '../tools/net-lib.mjs';
import { connect, V } from './helpers/relay_client.mjs';
import nodeRelay from '../server.js';
import { QUOTA } from '../edge/src/quota.js';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const closedWithin = (c, ms) => Promise.race([c.closedP.then((e) => e), sleep(ms).then(() => null)]);

test('the shared-address limits: per-socket and per-address wrong codes, resumes, pairing', () => {
  const P = nodeRelay.POLICY;
  assert.equal(P.misses, 6, 'wrong codes per socket stay 6');
  assert.equal(P.addressMisses, 12, 'wrong codes per address 12');
  assert.equal(P.resumes, 64, 'resume attempts per address 64');
  assert.equal(QUOTA.misses, P.addressMisses, 'the edge relay counts the same misses per address');
  assert.ok(QUOTA.attempts >= P.resumes, 'the edge attempt budget (resumes included) is not tighter');
  const nodePair = require('../src/relay_pair.cjs'), edgePair = require('../edge/src/relay_pair.cjs');
  assert.equal(nodePair.LIMIT, 16, 'Play Together actions per address 16');
  assert.equal(edgePair.LIMIT, nodePair.LIMIT);
});

test('the pairing directory allows 16 actions per address in a window, then refuses', () => {
  const { PairDirectory, LIMIT } = require('../src/relay_pair.cjs');
  const d = new PairDirectory(60000);
  for (let i = 0; i < LIMIT; i++) assert.equal(d.take('home', 1000), true, 'action ' + (i + 1));
  assert.equal(d.take('home', 1000), false, 'the 17th is refused');
  assert.equal(d.take('other', 1000), true, 'another address has its own budget');
  d.expire(61001);
  assert.equal(d.take('home', 61001), true, 'a new window starts over');
});

let proc, base;
const open = [];
before(async () => {
  const port = await freePort({ env: 'RIVALS_FAMILY_PORT', avoid: [8080] });
  base = 'http://127.0.0.1:' + port;
  // not PUBLIC: every socket is the same known address (127.0.0.1), so the per-address budget applies
  proc = spawn(process.execPath, [path.join(ROOT, 'server.js'), String(port)], {
    stdio: 'ignore', env: { ...process.env, PUBLIC: '', HOST: '127.0.0.1', IDLE_MS: '60000' },
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base + '/info')).ok) return; } catch { /* not up yet */ }
    await sleep(50);
  }
  throw new Error('server.js did not start');
});
after(async () => { await Promise.all(open.map((c) => c.close())); if (proc) proc.kill(); });

const wrong = (c) => c.send({ t: 'join', v: V, room: 'ZZZZ' });

test('two devices on one address get 12 wrong codes between them, 6 each', { timeout: 15000 }, async () => {
  const a = await connect(base); open.push(a);
  for (let i = 0; i < 6; i++) { wrong(a); assert.equal((await a.type('error')).t, 'error'); }
  wrong(a); // the seventh on this socket: the per-socket budget
  const ca = await closedWithin(a, 2000);
  assert.ok(ca, 'the first device is closed after 6');
  assert.equal(ca.code, 1008);
  const b = await connect(base); open.push(b);
  for (let i = 0; i < 6; i++) { wrong(b); assert.equal((await b.type('error')).t, 'error', 'second device, code ' + (i + 1)); }
  const c = await connect(base); open.push(c);
  wrong(c); // the address has spent 12
  const cc = await closedWithin(c, 2000);
  assert.ok(cc, 'a third device is closed once the address spent 12');
  assert.equal(cc.code, 1008);
  assert.equal(cc.reason, 'join limit');
});
