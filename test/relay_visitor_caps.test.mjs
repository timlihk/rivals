// Visitor budgets in the public relay behind its tunnel (server.js, PUBLIC=1 + TRUSTED_TUNNEL_IP).
// 1. Every visitor arrives from the tunnel's one TCP address, so the per-address TCP cap (MAX_PER_ADDRESS, 64)
//    must not apply to the trusted tunnel peer: before the fix four visitors with 16 sockets each filled it and
//    nobody else could connect. Each visitor keeps its own cap (POLICY.visitors).
// 2. An IPv6 visitor is budgeted by its /64 (one household or one phone): a single /64 holds 2^64 addresses,
//    so per-address budgets let one stranger fill the admission table and lock everyone out.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { freePort } from '../tools/net-lib.mjs';
import { startRelay } from '../tools/net-fuzz.mjs';
import { rawConnect, waitFor } from '../tools/net-fuzz-ws.mjs';

const { addressBucket } = createRequire(import.meta.url)('../src/relay_pair.cjs');
const relay = createRequire(import.meta.url)('../server.js');
let proc, port;
const open = [];

before(async () => {
  port = await freePort({ env: 'RIVALS_VISITOR_CAPS_PORT', avoid: [8080] });
  proc = await startRelay(port, { MAX_PER_ADDRESS: '8' });
});
after(() => { for (const c of open) c.close(); proc?.proc.kill(); });

const socketFrom = async (addr) => {
  const c = await rawConnect(port, { headers: { 'CF-Connecting-IP': addr } });
  if (c) { open.push(c); c.send({ t: 'ping', ts: 1 }); if (!(await waitFor(c, (m) => m.t === 'pong', 1000))) return null; }
  return c;
};

test('addressBucket keeps IPv4 and folds IPv6 to its /64', () => {
  assert.equal(addressBucket('203.0.113.5'), '203.0.113.5');
  assert.equal(addressBucket('::ffff:203.0.113.5'), '203.0.113.5');
  assert.equal(addressBucket('2001:db8:1:2:aaaa::1'), '2001:db8:1:2::/64');
  assert.equal(addressBucket('2001:0db8:0001:0002:ffff:ffff:ffff:ffff'), '2001:db8:1:2::/64');
  assert.equal(addressBucket('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(addressBucket('::1'), '0:0:0:0::/64');
  assert.equal(addressBucket('not an address'), 'not an address');
  assert.equal(addressBucket(''), '');
});

test('the trusted tunnel peer is not held to the per-address TCP cap', async () => {
  for (let v = 0; v < 3; v++) for (let i = 0; i < 4; i++) { // 12 sockets from the tunnel, cap 8
    assert.ok(await socketFrom('198.51.100.' + (v + 1)), `visitor ${v} socket ${i}`);
  }
  assert.ok(relay.POLICY.visitors >= 4);
});

test('IPv6 visitors in one /64 share one visitor cap', async () => {
  let admitted = 0;
  for (let i = 0; i < relay.POLICY.visitors + 4; i++) if (await socketFrom(`2001:db8:9:9::${(i + 1).toString(16)}`)) admitted++;
  assert.equal(admitted, relay.POLICY.visitors);
  assert.ok(await socketFrom('2001:db8:9:a::1'), 'the next /64 is a different visitor');
});
