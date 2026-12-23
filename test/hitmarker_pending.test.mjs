// The instant "pending" hit marker (ds/hitfeel part B): a hit on a REMOTE human shows a faint marker + soft
// tick at the shooter's local detection, then upgrades to the full marker + number + sound on the receipt,
// or drops quietly on refusal / timeout. Hits on the local client's own bots are unchanged (no pending path).
import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { CombatPart } from '../src/hits.js';
import { receiveReceipt, dropPending } from '../src/hit_receipt.js';

const point = { x: 0, y: 0, z: -5 };
function makeGame(o = {}) {
  const g = new CombatPart();
  const calls = [];
  const markers = [];
  const timers = [];
  const ent = { life: 3, remote: o.remote === undefined ? true : o.remote, alive: true, hp: 100, body: point,
    damage(amount, ...args) { (g.qs ||= []).push(args.at(-1)); if (!this.remote) this.hp -= amount; } };
  const c = { id: 2, owner: 2, ent };
  Object.assign(g, {
    camera: new PerspectiveCamera(), time: 5, player: { alive: true, life: 1 }, input: { touch: true },
    state: 'live', round: 1, physics: { los: o.los === undefined ? () => true : o.los }, roster: { localId: 1, get: () => c },
    hud: {
      num: (p, v) => calls.push(['num', v]),
      hitmarker: (k) => calls.push(['marker', k]),
      pendingHit: (head) => { const m = { head }; markers.push(m); calls.push(['pending', head]); return m; },
      dropPending: (m) => calls.push(['drop', m === markers[markers.indexOf(m)]]),
    },
    audio: { hit: (h) => calls.push(['sound', h]), kill: () => calls.push(['killSound']), pending: () => calls.push(['pendingSound']) },
    later: (delay, fn) => timers.push({ delay, fn }),
  });
  return { g, c, calls, markers, timers };
}
const fire = (g, p = point, extra = {}) => g.hit(2, 10, extra.head ? 'head' : 'body', { ...p }, 'ar', 1);
const ack = (q, extra = {}) => ({ t: 'hurtAck', v: 2, s: 1, l: 3, q, loss: 9, kill: false, ts: 30, ...extra });

test('pending -> confirmed: a faint marker + soft tick at fire, then the full marker + number + sound', () => {
  const { g, calls } = makeGame();
  fire(g);
  assert.deepEqual(calls, [['pending', false], ['pendingSound']], 'only the pending marker and soft tick at fire');
  const q = g.qs[0];
  receiveReceipt(g, ack(q));
  assert.deepEqual(calls, [['pending', false], ['pendingSound'], ['drop', true], ['num', 9], ['marker', 'hit'], ['sound', false]], 'then the full feedback');
  assert.equal(g.pendingHits.size, 0, 'the pending hit is gone');
});

test('pending -> refused: a refused receipt drops the marker with no number and no sound', () => {
  const { g, calls } = makeGame();
  fire(g);
  const q = g.qs[0];
  // a receipt the victim refused: no loss (d.loss 0) never arrives; here a mismatched field stands in for it
  receiveReceipt(g, ack(q, { loss: 0 }));
  assert.deepEqual(calls, [['pending', false], ['pendingSound'], ['drop', true]], 'marker dropped, nothing else');
});

test('pending -> timeout: no receipt within the timeout drops the marker quietly', () => {
  const { g, calls, timers } = makeGame();
  fire(g);
  assert.equal(timers.length, 1, 'a timeout is armed');
  assert.deepEqual(calls, [['pending', false], ['pendingSound']]);
  timers[0].fn(); // the receipt never came: the timeout fires
  assert.deepEqual(calls, [['pending', false], ['pendingSound'], ['drop', true]], 'timeout drops the marker, no number ever');
  assert.equal(g.pendingHits.size, 0);
});

test('several pending hits at once (automatic fire): each has its own marker and confirms on its own receipt', () => {
  const { g, calls, markers } = makeGame();
  fire(g); fire(g); fire(g);
  assert.equal(markers.length, 3, 'three pending markers');
  assert.equal(calls.filter((c) => c[0] === 'pending').length, 3);
  const [q1, q2, q3] = g.qs;
  receiveReceipt(g, ack(q2)); // confirm out of order
  assert.equal(calls.filter((c) => c[0] === 'num').length, 1, 'one confirmed so far');
  receiveReceipt(g, ack(q1));
  receiveReceipt(g, ack(q3));
  assert.equal(calls.filter((c) => c[0] === 'num').length, 3, 'all three confirmed');
  assert.equal(calls.filter((c) => c[0] === 'drop').length, 3, 'all three markers dropped');
  assert.equal(g.pendingHits.size, 0);
});

test('no pending marker when the contact is not visible (cover / walls)', () => {
  const { g, calls, markers } = makeGame({ los: () => false });
  fire(g);
  assert.equal(markers.length, 0, 'no pending marker through cover');
  assert.deepEqual(calls, []);
  assert.deepEqual(g.qs, [undefined], 'no receipt expected (q undefined)');
});

test('hits on a bot the local client owns stay exactly as now (immediate full feedback, no pending)', () => {
  const { g, calls, markers } = makeGame({ remote: false });
  fire(g);
  assert.equal(markers.length, 0, 'no pending marker for a locally-owned bot');
  assert.deepEqual(g.qs, [undefined], 'no receipt for a locally-owned bot');
  // the existing immediate feedback path shows the number + marker + sound at once
  assert.deepEqual(calls.filter((c) => c[0] === 'num'), [['num', 10]]);
  assert.deepEqual(calls.filter((c) => c[0] === 'marker'), [['marker', 'hit']]);
  assert.deepEqual(calls.filter((c) => c[0] === 'sound'), [['sound', false]]);
});

test('dropPending removes only its own marker and the queue entry', () => {
  const { g, calls, markers } = makeGame();
  fire(g); fire(g);
  const [q1, q2] = g.qs;
  dropPending(g, q1);
  assert.equal(markers.length, 2, 'both markers were created');
  assert.equal(calls.filter((c) => c[0] === 'drop').length, 1, 'only q1 dropped');
  assert.equal(g.pendingHits.has(q1), false);
  assert.equal(g.pendingHits.has(q2), true);
});
