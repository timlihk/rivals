// The client's own keepalive (src/net.js): a socket that carries no game traffic must still tell the
// relay it is alive, or a lobby that waits, an end screen left open or a backgrounded tablet loses the
// room to the relay's idle timeout. The timer belongs to Net, independent of the game state, and its
// pong must not feed the clock estimate (measure() does that).
import test from 'node:test';
import assert from 'node:assert/strict';
import { NET } from '../src/config_net.js';

// A WebSocket stand-in that records what the client sends; the test opens it when it likes.
class FakeWS {
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeWS.last = this; }
  send(raw) { this.sent.push(JSON.parse(raw)); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen(); }
  get pings() { return this.sent.filter((m) => m.t === 'ping'); }
}

// one fake-timer clock per test; a test may open more than one lobby on it
function fakeClock(t) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const saved = { WebSocket: globalThis.WebSocket, location: globalThis.location };
  t.after(() => { globalThis.WebSocket = saved.WebSocket; globalThis.location = saved.location; });
}

async function lobby() {
  const saved = { WebSocket: globalThis.WebSocket, location: globalThis.location };
  globalThis.WebSocket = FakeWS;
  globalThis.location = { protocol: 'http:', host: 'relay.test' };
  const { Net } = await import('../src/net.js');
  const net = new Net();
  const opened = net.connect('host=1');
  const ws = FakeWS.last;
  ws.open();
  await opened;
  globalThis.WebSocket = saved.WebSocket; globalThis.location = saved.location;
  return { net, ws };
}

test('the keepalive interval is between 25 and 30 s', () => {
  assert.equal(NET.keepaliveMs, 25000, 'the relay-timeout budget assumes exactly one ping per 25 s');
});

test('a lobby-only connection pings the relay, whatever the game state', async (t) => {
  fakeClock(t);
  const { net, ws } = await lobby();
  assert.equal(ws.pings.length, 0, 'nothing is sent before the first interval');
  t.mock.timers.tick(NET.keepaliveMs - 1);
  assert.equal(ws.pings.length, 0);
  t.mock.timers.tick(1);
  assert.equal(ws.pings.length, 1, 'one ping at the interval');
  assert.deepEqual(Object.keys(ws.pings[0]).sort(), ['ka', 't', 'ts']);
  assert.equal(ws.pings[0].ka, 1);
  // a long wait in a lobby: no game tick, no state, no frame - only the keepalive
  for (let i = 0; i < 20; i++) t.mock.timers.tick(NET.keepaliveMs);
  assert.equal(ws.pings.length, 21, 'the keepalive never stops while the socket is open');
  assert.equal(net.open, true);
  assert.ok(ws.sent.every((m) => m.t === 'ping'), 'nothing else is sent from a lobby');
  assert.equal(net.outbox.length, 0, 'the keepalive does not go through the game queue');
  assert.equal(net.direct.size, 0);
});

test('closing or dropping the socket stops the keepalive at once', async (t) => {
  fakeClock(t);
  const { net, ws } = await lobby();
  t.mock.timers.tick(NET.keepaliveMs);
  net.close();
  // close() says 'leave' first (the relay frees the seat at once, joinflow fix), then nothing more
  assert.equal(ws.sent.at(-1).t, 'leave');
  const sent = ws.sent.length;
  t.mock.timers.tick(NET.keepaliveMs * 5);
  assert.equal(ws.sent.length, sent, 'a closed socket is silent');

  const second = await lobby();
  second.net._drop();
  const before = second.ws.sent.length;
  t.mock.timers.tick(NET.keepaliveMs * 5);
  assert.equal(second.ws.sent.length, before, 'a dropped socket is silent');

  const third = await lobby();
  third.ws.readyState = 3;
  third.ws.onclose && third.ws.onclose();
  const mark = third.ws.sent.length;
  t.mock.timers.tick(NET.keepaliveMs * 5);
  assert.equal(third.ws.sent.length, mark, 'a socket the relay closed is silent');
});

test('a keepalive pong does not move the clock estimate; a measure() pong still does', async (t) => {
  fakeClock(t);
  const { net, ws } = await lobby();
  t.mock.timers.tick(NET.keepaliveMs);
  const keep = ws.pings.at(-1);
  assert.equal(net.clock.n, 0);
  net._recv(JSON.stringify({ t: 'pong', ts: keep.ts, st: 123456 }));
  assert.equal(net.clock.n, 0, 'no round-trip sample from the keepalive');
  assert.equal(net.clock.offset, null);
  net.measure();
  const measured = ws.pings.at(-1);
  net._recv(JSON.stringify({ t: 'pong', ts: measured.ts, st: measured.ts + 20 }));
  assert.equal(net.clock.n, 1, 'the game ping still feeds the clock');
  assert.ok(Number.isFinite(net.clock.offset));
});
