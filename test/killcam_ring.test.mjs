// The kill replay's history (src/killcam_ring.js): slots, samples, interpolation, events, items, wrap-around.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRing, clearRing, slotFor, beginSample, writePose, writeItem, pushEvent, span, poseAt, eventsIn, evField, EVF,
  itemsAt, lastSeenIn, slotOf, oldestT, POSE, F_PRESENT, F_ALIVE, EV_SHOT, EV_BLAST,
} from '../src/killcam_ring.js';

const ring = () => createRing({ cap: 10, slots: 3, items: 2, events: 4 });
const src = (o = {}) => ({ ...Object.fromEntries(POSE.map((k) => [k, 0])), flags: F_ALIVE, ...o });
const out = () => Object.fromEntries(POSE.map((k) => [k, 0]));

test('slots: one per id, kept, reused only after the keep time', () => {
  const r = ring();
  assert.equal(slotFor(r, 7, 0, 8), 0);
  assert.equal(slotFor(r, 9, 0, 8), 1);
  assert.equal(slotFor(r, 7, 1, 8), 0);
  assert.equal(slotFor(r, 11, 1, 8), 2);
  assert.equal(slotFor(r, 12, 2, 8), -1, 'full while everyone was seen recently');
  assert.equal(slotFor(r, 7, 9.5, 8), 0);
  assert.equal(slotFor(r, 12, 9.5, 8), 1, 'id 9 unseen for longer than keep: its slot goes');
  assert.equal(slotOf(r, 12), 1);
  assert.equal(slotOf(r, 9), -1);
});

test('poses interpolate between samples, angles the short way round', () => {
  const r = ring(), s = slotFor(r, 5, 0, 8);
  writePose(r, beginSample(r, 0), s, src({ x: 0, yaw: Math.PI - 0.1, gun: 3 }));
  writePose(r, beginSample(r, 1), s, src({ x: 4, yaw: -Math.PI + 0.1, gun: 4 }));
  const o = out();
  assert.ok(poseAt(r, s, 0.25, o));
  assert.equal(o.x, 1);
  assert.ok(Math.abs(Math.abs(o.yaw) - (Math.PI - 0.05)) < 1e-6, 'through pi, not through 0');
  assert.equal(o.gun, 3);
  assert.ok(o.flags & F_PRESENT);
  poseAt(r, s, 0.75, o);
  assert.equal(o.gun, 4);
  assert.equal(poseAt(r, s, 1.5, o), false, 'after the newest sample');
  assert.equal(poseAt(r, s, -0.5, o), false, 'before the oldest');
});

test('a combatant absent from one sample holds the other; absent from both is not present', () => {
  const r = ring(), a = slotFor(r, 1, 0, 8), b = slotFor(r, 2, 0, 8);
  let i = beginSample(r, 0); writePose(r, i, a, src({ x: 1 })); writePose(r, i, b, src({ x: 5 }));
  i = beginSample(r, 1); writePose(r, i, a, src({ x: 3 }));
  const o = out();
  assert.ok(poseAt(r, b, 0.5, o));
  assert.equal(o.x, 5);
  i = beginSample(r, 2); writePose(r, i, a, src({ x: 4 }));
  assert.equal(poseAt(r, b, 1.5, o), false);
  assert.equal(lastSeenIn(r, b), 0);
  assert.equal(lastSeenIn(r, a), 2);
});

test('a jump of more than 6 m (a respawn) is never blended', () => {
  const r = ring(), s = slotFor(r, 1, 0, 8);
  writePose(r, beginSample(r, 0), s, src({ x: 0 }));
  writePose(r, beginSample(r, 1), s, src({ x: 40 }));
  const o = out();
  poseAt(r, s, 0.3, o); assert.equal(o.x, 0);
  poseAt(r, s, 0.7, o); assert.equal(o.x, 40);
});

test('the ring wraps: the oldest samples go, the span still finds its pair', () => {
  const r = ring(), s = slotFor(r, 1, 0, 8);
  for (let k = 0; k < 25; k++) writePose(r, beginSample(r, k), s, src({ x: k }));
  assert.equal(r.count, 10);
  assert.equal(oldestT(r), 15);
  const o = out(), sp = {};
  assert.ok(span(r, 20.5, sp));
  poseAt(r, s, 20.5, o);
  assert.equal(o.x, 20.5);
  assert.equal(poseAt(r, s, 10, o), false);
});

test('a reused slot forgets the previous combatant', () => {
  const r = ring(), s = slotFor(r, 1, 0, 2);
  writePose(r, beginSample(r, 0), s, src({ x: 9 }));
  beginSample(r, 5);
  const again = slotFor(r, 4, 5, 2);
  assert.equal(again, s, 'id 1 unseen for longer than keep');
  assert.equal(poseAt(r, again, 0.0, out()), false, 'id 1 poses are not id 4 poses');
});

test('events: oldest first inside (t0, t1], fields kept, wraps', () => {
  const r = ring(), seen = [];
  pushEvent(r, 1, EV_SHOT, 100, 1, 2, 3, 0, 0, -1, 7);
  pushEvent(r, 2, EV_BLAST, 101, 4, 5, 6, 0, 0, 0, 1);
  pushEvent(r, 3, EV_SHOT, 100, 0, 0, 0, 1, 0, 0, 2);
  eventsIn(r, 1, 3, (rr, k) => seen.push([evField(rr, k, EVF.t), evField(rr, k, EVF.type), evField(rr, k, EVF.owner)]));
  assert.deepEqual(seen, [[2, EV_BLAST, 101], [3, EV_SHOT, 100]]);
  for (let k = 4; k < 10; k++) pushEvent(r, k, EV_SHOT, 1, 0, 0, 0, 0, 0, 1, 0);
  const all = [];
  eventsIn(r, -1, 100, (rr, k) => all.push(evField(rr, k, EVF.t)));
  assert.deepEqual(all, [6, 7, 8, 9]);
});

test('items: capped per sample, read from the nearest sample', () => {
  const r = ring();
  let i = beginSample(r, 0);
  assert.ok(writeItem(r, i, 1, 2, 3, 100, 0));
  assert.ok(writeItem(r, i, 4, 5, 6, 101, 2));
  assert.equal(writeItem(r, i, 7, 8, 9, 102, 1), false);
  i = beginSample(r, 1);
  writeItem(r, i, 9, 9, 9, 100, 0);
  const got = [];
  itemsAt(r, 0.2, (x, y, z, owner, kind) => got.push([x, owner, kind]));
  assert.deepEqual(got, [[1, 100, 0], [4, 101, 2]]);
  got.length = 0;
  itemsAt(r, 0.8, (x) => got.push(x));
  assert.deepEqual(got, [9]);
});

test('clear empties everything', () => {
  const r = ring(), s = slotFor(r, 1, 0, 8);
  writePose(r, beginSample(r, 0), s, src());
  pushEvent(r, 0, EV_SHOT, 1, 0, 0, 0, 0, 0, 1, 0);
  clearRing(r);
  assert.equal(r.count, 0); assert.equal(r.evCount, 0); assert.equal(slotOf(r, 1), -1);
  assert.equal(oldestT(r), Infinity);
});

test('non-finite pose values are stored as 0', () => {
  const r = ring(), s = slotFor(r, 1, 0, 8);
  writePose(r, beginSample(r, 0), s, src({ x: NaN, y: Infinity }));
  writePose(r, beginSample(r, 1), s, src({ x: NaN }));
  const o = out();
  poseAt(r, s, 0.5, o);
  assert.equal(o.x, 0); assert.equal(o.y, 0);
});
