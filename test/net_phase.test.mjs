// The page side of the lobby seat hold: which page state counts as a running match (net_phase.js), the host page
// telling the relay once per change (net.js syncPhase), and the reconnect window following the relay's grace.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRunning } from '../src/net_phase.js';
import { Net } from '../src/net.js';

test('a duel runs from the load after Start until its end screen; a team match until its end screen', () => {
  const mp = { role: 'host' };
  assert.equal(matchRunning({ mp, state: 'menu' }), false, 'duel room before Start');
  assert.equal(matchRunning({ mp, state: 'menu', deploying: true }), true, 'loading after Start');
  for (const state of ['countdown', 'live', 'roundEnd']) assert.equal(matchRunning({ mp, state }), true, state);
  assert.equal(matchRunning({ mp, state: 'matchEnd' }), false, 'duel end screen');
  const teamCtx = { online: true };
  assert.equal(matchRunning({ teamCtx, state: 'menu' }), false, 'team lobby');
  assert.equal(matchRunning({ teamCtx, state: 'menu', _tdmLoading: true }), true);
  assert.equal(matchRunning({ teamCtx, state: 'live', tdm: { over: null } }), true);
  assert.equal(matchRunning({ teamCtx, state: 'matchEnd', tdm: { over: { win: 0 } } }), false, 'team end screen');
  assert.equal(matchRunning({ state: 'live' }), false, 'a solo match is not online');
});

function hostNet(live) {
  const n = new Net(), sent = [];
  n.ws = { readyState: 1, send: (t) => sent.push(JSON.parse(t)), close() {} };
  Object.assign(n, { me: 1, hostId: 1 });
  n.recovery.token = 'a'.repeat(48);
  n.matchLive = () => live.value;
  return { n, sent };
}

test('the host page says its phase once per change and again on a new socket; a member page never does', () => {
  const live = { value: false };
  const { n, sent } = hostNet(live);
  n.syncPhase(); n.syncPhase();
  assert.deepEqual(sent, [{ t: 'phase', live: 0 }]);
  live.value = true; n.syncPhase();
  assert.deepEqual(sent.at(-1), { t: 'phase', live: 1 });
  n.ws = { readyState: 1, send: (t) => sent.push(JSON.parse(t)), close() {} }; // resumed on a new socket
  n.syncPhase();
  assert.equal(sent.length, 3);
  n.hostId = 2; live.value = false; n.syncPhase(); // promoted away: a member
  assert.equal(sent.length, 3);
});

test('the reconnect window is the grace the relay gave last', () => {
  const n = new Net();
  n.recovery.grace = 45000;
  n._recv(JSON.stringify({ t: 'grace', ms: 180000 }));
  assert.equal(n.recovery.grace, 180000);
  for (const ms of [0, -5, 1.5, 'x', 7200000]) n._recv(JSON.stringify({ t: 'grace', ms }));
  assert.equal(n.recovery.grace, 180000, 'invalid values are ignored');
  n.recovery.sleeping = true; // lost() opens its window from it
  const t0 = Date.now();
  n.recovery.lost();
  assert.ok(n.recovery.until >= t0 + 180000 && n.recovery.until < t0 + 181000);
  n.recovery.clear();
});
