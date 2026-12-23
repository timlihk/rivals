// A WebSocket whose peer goes away with a TCP FIN and no close frame (a crashed tab, a killed app, a stranger's
// script) must be released at once: the room hears that the member left and the socket stops counting against
// the per-address and per-visitor connection caps. Before the fix the upgraded socket stayed half-open
// (CLOSE_WAIT) until the 15-minute idle limit, and 64 such sockets locked every new visitor out of the server.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../tools/net-lib.mjs';
import { startRelay } from '../tools/net-fuzz.mjs';
import { rawConnect, waitFor } from '../tools/net-fuzz-ws.mjs';

let relay, port;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ip = (n) => ({ 'CF-Connecting-IP': '192.0.2.' + n });

before(async () => {
  port = await freePort({ env: 'RIVALS_HALFCLOSE_PORT', avoid: [8080] });
  relay = await startRelay(port, { MAX_PER_ADDRESS: '8' });
});
after(() => relay?.proc.kill());

test('a member that half-closes its socket leaves the room at once', async () => {
  const h = await rawConnect(port, { headers: ip(1) });
  h.send({ t: 'host', v: 2 });
  const { room } = await waitFor(h, (m) => m.t === 'hosted');
  const g = await rawConnect(port, { headers: ip(2) });
  g.send({ t: 'join', v: 2, room });
  assert.ok(await waitFor(g, (m) => m.t === 'joined'));
  await waitFor(h, (m) => m.t === 'peer' && m.on);
  const closed = new Promise((r) => g.sock.once('close', r));
  g.sock.end(); // FIN, no close frame
  const left = await waitFor(h, (m) => m.t === 'peer' && m.on === false, 2000);
  assert.ok(left, 'the host was told the guest left');
  assert.equal(await Promise.race([closed.then(() => true), sleep(2000).then(() => false)]), true, 'the relay closed its side');
  h.close();
});

test('half-closed sockets do not use up the visitor connection cap', async () => {
  for (let i = 0; i < 20; i++) { // one visitor, more sockets in turn than POLICY.visitors (16) and MAX_PER_ADDRESS (8)
    const c = await rawConnect(port, { headers: ip(10) });
    assert.ok(c, 'connection ' + i + ' admitted');
    c.send({ t: 'host', v: 2 });
    assert.ok(await waitFor(c, (m) => m.t === 'hosted'), 'room ' + i);
    const closed = new Promise((r) => c.sock.once('close', r));
    c.sock.end();
    await Promise.race([closed, sleep(1500)]);
  }
  assert.ok((await fetch(`http://127.0.0.1:${port}/info`)).ok);
});
