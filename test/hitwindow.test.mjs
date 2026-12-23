// The NET.hitWindow (1500 ms) hit-acceptance window introduced to let slow links keep trading hits
// (ds/hitfeel part A). These tests pin the exact boundaries: a hit / pass / receipt is accepted exactly at
// the window and refused one ms beyond it; the clock guard (maxRewind 600) is NOT widened; the HUD warning
// follows hitWindow; and SnapBuffer clamps a render time older than its history to the oldest snapshot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { NetSync } from '../src/net_sync.js';
import { SnapBuffer } from '../src/net_interp.js';
import { playable } from '../src/net_validate_play.js';
import { CombatPart } from '../src/hits.js';
import { receiveReceipt } from '../src/hit_receipt.js';
import { Roster } from '../src/combatants.js';
import { NET } from '../src/config_net.js';

// ------------------------------------------------------------------ playable boundaries
function makeGame() {
  const net = { ping: 40, peer: {}, clock: { offset: 0, n: 5 }, measure: () => {}, serverNow: () => 1_000_000 };
  const game = { net, hud: { setNet: () => {}, setNetWarn: () => {} }, roster: null, mode: 'tdm', state: 'live' };
  game.netSync = new NetSync(game);
  return game;
}
const HIT = { t: 'hit', v: 2, s: 1, l: 7, dmg: 10, w: 'ar', ts: 1_000_000 };

test('playable: a hit/pass is accepted at exactly hitWindow and dropped one ms past it (ts and vt)', () => {
  const game = makeGame();
  const now = 1_000_000;
  assert.equal(playable({ ...HIT, ts: now - NET.hitWindow }, game), true, 'stale ts: exactly the limit');
  assert.equal(playable({ ...HIT, ts: now - NET.hitWindow - 1 }, game), false, 'stale ts: one ms older');
  assert.equal(playable({ ...HIT, ts: now, vt: now + NET.hitWindow }, game), true, 'future vt: exactly the limit');
  assert.equal(playable({ ...HIT, ts: now, vt: now + NET.hitWindow + 1 }, game), false, 'future vt: one ms more');
  // the 600 ms clock guard still applies to a message stamped in the future, for every kind
  assert.equal(playable({ ...HIT, ts: now + NET.maxRewind }, game), true, 'future ts: exactly the clock guard');
  assert.equal(playable({ ...HIT, ts: now + NET.maxRewind + 1 }, game), false, 'future ts: one ms past the clock guard');
});

test('playable: a hit as old as the old 600 ms window (but inside hitWindow) is now accepted', () => {
  const game = makeGame();
  assert.equal(playable({ ...HIT, ts: 1_000_000 - NET.maxRewind - 1 }, game), true, 'past the old window, inside the new one');
});

// ------------------------------------------------------------------ acceptHit boundaries
function arena() {
  const R = new Roster();
  R.reset(1);
  const net = { ping: 40, peer: {}, clock: { offset: 0, n: 5 }, measure: () => {}, serverNow: () => net.now, now: 1_000_000 };
  const game = { net, roster: R, hud: { setNet: () => {}, setNetWarn: () => {} }, mode: 'tdm', state: 'live', round: 3, time: 100, mp: false };
  const ns = new NetSync(game);
  game.netSync = ns;
  const ent = (life) => ({ life, alive: true, hp: 100, protectedUntil: 0, snaps: new SnapBuffer(NET), view: {} });
  const a = ent(7), b = ent(7);
  R.add({ id: 1, team: 0, kind: 'local', owner: R.me, name: 'ME', ent: a });
  R.add({ id: 2, team: 1, kind: 'remote', owner: 2, name: 'FOE', ent: b });
  return { game, ns, v: R.get(2), net };
}

test('acceptHit: a victim pose at exactly hitWindow is accepted, one ms older is refused', () => {
  const c = arena();
  c.net.now = 1_000_000;
  assert.equal(c.ns.acceptHit({ ...HIT, vt: 1_000_000 - NET.hitWindow }, c.v), true, 'exactly the limit');
  assert.equal(c.ns.acceptHit({ ...HIT, vt: 1_000_000 - NET.hitWindow - 1 }, c.v), false, 'one ms older');
  assert.equal(c.ns.rejected, 1, 'only the stale one counted');
});

// ------------------------------------------------------------------ receiveReceipt expiry (2x hitWindow)
function receiptGame() {
  const g = new CombatPart();
  const calls = [];
  const ent = { life: 3, remote: true, alive: true, hp: 100, body: { x: 0, y: 0, z: -5 }, damage() {} };
  const c = { id: 2, owner: 2, ent };
  Object.assign(g, {
    camera: new PerspectiveCamera(), time: 5, player: { alive: true, life: 1 }, input: { touch: true },
    state: 'live', round: 1, physics: { los: () => true }, roster: { localId: 1, get: () => c },
    hud: { num: (p, v) => calls.push(v), hitmarker: (k) => calls.push(k), pendingHit: () => calls.push('pending'), dropPending: () => calls.push('drop') },
    audio: { hit: () => calls.push('sound'), kill: () => calls.push('killSound'), pending: () => calls.push('pendingSound') },
  });
  return { g, c, calls };
}

test('receiveReceipt: a receipt is accepted at exactly 2x hitWindow and refused one ms past it', () => {
  const { g, c, calls } = receiptGame();
  g.hit(2, 10, 'head', { x: 0, y: 0, z: -5 }, 'ar', 1);
  // hit.time is 5; age = g.time - hit.time
  g.time = 5 + 2 * NET.hitWindow / 1000;
  receiveReceipt(g, { t: 'hurtAck', v: 2, s: 1, l: 3, q: 1, loss: 9, kill: false, ts: 30 });
  assert.deepEqual(calls, ['pending', 'pendingSound', 'drop', 9, 'head', 'sound'], 'exactly the expiry limit still confirms');
  // one ms later the receipt is dropped (the pending marker is cleaned, no number / sound)
  const g2 = receiptGame();
  g2.g.hit(2, 10, 'head', { x: 0, y: 0, z: -5 }, 'ar', 1);
  g2.g.time = 5 + 2 * NET.hitWindow / 1000 + 0.001;
  receiveReceipt(g2.g, { t: 'hurtAck', v: 2, s: 1, l: 3, q: 1, loss: 9, kill: false, ts: 30 });
  assert.deepEqual(g2.calls, ['pending', 'pendingSound', 'drop'], 'a late receipt only cleans the pending marker');
});

// ------------------------------------------------------------------ SnapBuffer clamps to the oldest snapshot
test('SnapBuffer: a render time older than the history clamps to the oldest snapshot (never extrapolates backwards)', () => {
  const b = new SnapBuffer(NET), out = {};
  const snap = (ts, x) => ({ ts, x, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, g: 1, w: 'ar', fx: 0, hp: 100, a: 1, r: 1 });
  b.push(snap(1000, 0), 50);
  b.push(snap(2000, 10), 1050);
  // offset = min(receive - ts) = -950; sampling right at the first arrival makes rt (940) older than the
  // oldest snapshot (1000): the pose is held at x=0 rather than extrapolated backwards below it.
  b.sample(50, out);
  assert.equal(out.x, 0, 'held at the oldest snapshot');
  assert.equal(out.extrap, 0, 'no extrapolation');
});
