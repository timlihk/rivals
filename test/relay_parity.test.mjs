// The two relays (server.js and edge/src) must not drift apart: the client shows their messages, the page
// they serve carries the same CSP, and both accept the same frames. This file compares the constants that
// used to be kept in step by hand, including the idle timeout a lobby relies on (src/net.js keepalive).
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeRelay from '../server.js';
import { ALPHA, CODE_RE, PROTOCOL, NAME_MAX, MSG, REASON, CLOSE, limitsFrom, messageBytes } from '../edge/src/config.js';
import { SECURITY_HEADERS } from '../edge/src/headers.js';
import { wireCost, BYTES_PER_TOKEN, MAX_VALUES, MAX_DEPTH, MAX_BATCH } from '../edge/src/wire.js';
import { NET } from '../src/config_net.js';

const edge = limitsFrom({});
const WIRE = nodeRelay.WIRE;

test('idle timeout: Node and edge close a silent socket at the same 900 s', () => {
  assert.equal(nodeRelay.POLICY.idleMs, 900000, 'Node POLICY.idleMs is 15 minutes');
  assert.equal(edge.idleMs, 900000, 'edge IDLE_MINUTES is 15');
  assert.equal(nodeRelay.POLICY.idleMs, edge.idleMs);
  // a client keepalive every NET.keepaliveMs is ~36 pings per idle window: one lost ping cannot matter
  assert.ok(nodeRelay.POLICY.idleMs / NET.keepaliveMs >= 30, String(nodeRelay.POLICY.idleMs / NET.keepaliveMs));
});

test('a socket that has spoken gets a person’s minute before a relay ends it', () => {
  // the never-spoke drop stays short; the not-in-room deadline is long enough to mistype a code and retry
  assert.equal(nodeRelay.POLICY.pendingMs, 10000);
  assert.equal(nodeRelay.POLICY.notInRoomMs, 60000, 'Node POLICY.notInRoomMs is one minute');
  assert.equal(edge.notInRoomMs, 60000, 'edge NOT_IN_ROOM_SECONDS is 60');
  assert.equal(nodeRelay.POLICY.notInRoomMs, edge.notInRoomMs);
  // both relays end that socket with the same clean close, and the page maps exactly this pair
  assert.equal(CLOSE.policy, 1008);
  assert.equal(nodeRelay.REASON.joinLimit, REASON.joinLimit);
  assert.equal(REASON.joinLimit, 'join limit');
});

test('protocol number, size and name limits match', () => {
  assert.equal(nodeRelay.PROTOCOL, PROTOCOL);
  assert.equal(nodeRelay.MAX_BYTES, edge.maxBytes);
  assert.equal(nodeRelay.NAME_MAX, NAME_MAX);
  assert.equal(nodeRelay.MAX_MEMBERS, edge.maxMembers);
  assert.equal(messageBytes('x'.repeat(4096), edge.maxBytes), 4096, 'the edge size probe counts bytes');
});

test('rate limit buckets match, and a keepalive frame can never eat the budget', () => {
  assert.equal(nodeRelay.LIMITS.ratePerSec, edge.ratePerSec);
  assert.equal(nodeRelay.LIMITS.burst, edge.burst);
  // what one keepalive costs the relay's bucket, against what the bucket refills between two of them
  const bytes = Buffer.byteLength(JSON.stringify({ t: 'ping', ts: Date.now(), ka: 1 }));
  const cost = Math.max(1, Math.ceil(bytes / BYTES_PER_TOKEN));
  const refill = (NET.keepaliveMs / 1000) * edge.ratePerSec;
  assert.ok(refill >= cost * 100, `${refill} tokens refilled per keepalive, ${cost} spent`);
});

test('wire cost limits match and the two copies agree', () => {
  assert.equal(WIRE.maxValues, MAX_VALUES);
  assert.equal(WIRE.maxDepth, MAX_DEPTH);
  assert.equal(WIRE.maxBatch, MAX_BATCH);
  assert.equal(WIRE.bytesPerToken, BYTES_PER_TOKEN);
  for (const [m, bytes, members] of [
    [{ t: 'relay', d: { t: 'b', m: Array(3).fill({ t: 'st' }) } }, 100, 8],
    [{ t: 'relay', d: { t: 'b', m: Array(65).fill({ t: 'st' }) } }, 100, 8],
    [{ t: 'relay', d: { x: Infinity } }, 100, 8],
    [{ t: 'relay', to: Array(9).fill(1) }, 100, 8],
    [{ t: 'ping', ts: 1 }, 20, 8],
  ]) {
    assert.equal(nodeRelay.wireCost(m, bytes, members), wireCost(m, bytes, members), JSON.stringify(m));
  }
});

test('the CSP and the other security headers are one string, not two', () => {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    assert.equal(nodeRelay.SECURITY_HEADERS[key], value, key);
  }
  assert.deepEqual(Object.keys(nodeRelay.SECURITY_HEADERS).sort(), Object.keys(SECURITY_HEADERS).sort());
  assert.match(SECURITY_HEADERS['Content-Security-Policy'], /connect-src 'self' blob: data:/);
  // frame-ancestors 'none' for current browsers; X-Frame-Options for older iPad Safari and webviews
  assert.equal(SECURITY_HEADERS['X-Frame-Options'], 'DENY');
});

test('every client-facing message reads the same from either relay', () => {
  for (const key of ['noRoom', 'full2', 'outdated', 'kicked', 'hostAway']) assert.equal(nodeRelay.MSG[key], MSG[key], key);
  assert.equal(nodeRelay.MSG.full(8), MSG.full(8));
  assert.equal(nodeRelay.MSG.busy, MSG.busy, 'the busy wording is shared');
});

test('room codes: same alphabet, same shape', () => {
  assert.equal(nodeRelay.ALPHA, ALPHA);
  const code = 'ABCD';
  assert.ok(CODE_RE.test(code) && nodeRelay.ALPHA.includes('A'));
  for (const c of ALPHA) assert.ok(nodeRelay.ALPHA.includes(c));
});
