// Seating of support hands and the thumb laid along the held part (src/viewmodel_seat.js, viewmodel_hand_pose.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { carryHip, seatRest, seatTweak } from '../src/viewmodel_seat.js';
import { thumbAlong } from '../src/viewmodel_hand_pose.js';
import { wristAngles } from '../src/viewmodel_wrist.js';
import { FP_CARRY, FP_ELBOW, FP_SEAT, FP_THUMB_ALONG, FP_WRIST } from '../src/viewmodel_config.js';

// a left hand square under a fore-end: gripped axis across the gun, knuckles up the far side, back of the hand down
function squareRest() {
  const x = new THREE.Vector3(0, 0, -1), y = new THREE.Vector3(0, -1, 0), z = new THREE.Vector3().crossVectors(x, y);
  return { pos: new THREE.Vector3(0, -0.03, -0.25), elbow: new THREE.Vector3(-0.3, -0.4, 0.3), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)) };
}
const W = { hip: [0.11, -0.098, -0.28], hipRot: [0, 0, 0], holdId: 'none' };
const axes = (q) => ({ A: new THREE.Vector3(1, 0, 0).applyQuaternion(q), F: new THREE.Vector3(0, 0, -1).applyQuaternion(q), B: new THREE.Vector3(0, 1, 0).applyQuaternion(q) });
function wristOf(rest) {
  const { F, B } = axes(rest.q), T = new THREE.Vector3().crossVectors(F, B);
  const el = FP_ELBOW.base.l, E = new THREE.Vector3(el[0] - W.hip[0], el[1] - W.hip[1], el[2] - W.hip[2]);
  const wrist = rest.pos.clone().addScaledVector(F, -FP_SEAT.back).addScaledVector(B, FP_SEAT.seat);
  return wristAngles(E.sub(wrist).negate().normalize(), F, B, T);
}

test('seatRest: a style that is not seated, an opted-out hand and a weapon without a hip carry stay as built', () => {
  for (const [w, style] of [[W, 'open'], [{ ...W, seat: { l: false } }, 'fore'], [{ ...W, hip: null }, 'fore']]) {
    const rest = squareRest(), q = rest.q.clone();
    assert.equal(seatRest(rest, w, 'l', style), rest);
    assert.ok(rest.q.angleTo(q) < 1e-9);
    assert.equal(rest.seat, undefined);
  }
});

test('seatRest: a fore-end hand is turned within the style limits, keeps an orthonormal frame and eases the wrist', () => {
  const before = wristOf(squareRest()), rest = seatRest(squareRest(), W, 'l', 'fore'), after = wristOf(rest);
  const lim = FP_SEAT.styles.fore;
  assert.ok(rest.seat[0] >= lim.roll[0] - 1e-9 && rest.seat[0] <= lim.roll[1] + 1e-9);
  assert.ok(rest.seat[1] >= lim.yaw[0] - 1e-9 && rest.seat[1] <= lim.yaw[1] + 1e-9);
  assert.ok(Math.abs(rest.q.length() - 1) < 1e-9);
  assert.ok(Math.hypot(...after) < Math.hypot(...before), `wrist ${after} should be straighter than ${before}`);
  assert.ok(after[0] > -FP_WRIST.extend - 0.2 && after[0] < FP_WRIST.flex + 0.2);
  assert.ok(rest.pos.equals(squareRest().pos), 'the grip point does not move');
});

test('seatRest: a weapon can give its own turn, which is applied as given', () => {
  const rest = seatRest(squareRest(), { ...W, seat: { l: [0.2, 0] } }, 'l', 'fore'), a0 = axes(squareRest().q), a1 = axes(rest.q);
  assert.ok(a1.A.distanceTo(a0.A) < 1e-9, 'a roll keeps the gripped axis');
  assert.ok(Math.abs(a1.F.angleTo(a0.F) - 0.2) < 1e-9);
});

test('seatTweak: gives the held axis in the hand\'s own axes, and leaves a weapon\'s own thumb alone', () => {
  const rest = seatRest(squareRest(), W, 'l', 'fore'), t = seatTweak(rest, { need: 5 });
  assert.equal(t.need, 5);
  assert.ok(Math.abs(Math.hypot(...t.along) - 1) < 1e-9);
  const own = { thumb: { fixed: [1, 0, 0] } };
  assert.equal(seatTweak(rest, own), own);
  assert.equal(seatTweak(squareRest(), own), own);
  assert.equal(seatTweak(squareRest(), undefined), undefined);
});

test('seatRest: pistol styles lay the thumb along the barrel', () => {
  const rest = seatRest(squareRest(), W, 'l', 'support');
  assert.ok(rest.axis.equals(new THREE.Vector3(0, 0, -1)));
});

test('thumbAlong: starts on the thumb\'s own side along the part, no wider than the limit, and ends beside the index', () => {
  for (const ts of [1, -1]) {
    for (const along of [[1, 0, 0], [-1, 0, 0], [0.5, 0.86, 0], [-0.5, -0.86, 0], [0, 1, 0]]) {
      const t = thumbAlong(along, ts, { r: 1 }, FP_THUMB_ALONG);
      assert.equal(t.r, 1);
      assert.ok(t.from[0] >= 0 && t.from[0] <= Math.sin(FP_THUMB_ALONG.out) + 1e-9, `${along} ${ts}`);
      assert.ok(Math.abs(Math.hypot(t.from[0], t.from[1]) - 1) < 1e-9);
      assert.ok(Math.abs(t.to[0] - Math.sin(FP_THUMB_ALONG.in)) < 1e-9);
    }
  }
  const a = thumbAlong([0.5, 0.86, 0], 1, {}, FP_THUMB_ALONG), b = thumbAlong([-0.5, -0.86, 0], 1, {}, FP_THUMB_ALONG);
  assert.deepEqual(a.from, b.from);
});

test('carryHip: long guns are carried further out, a handgun, a knife and a hand-less model are not moved', () => {
  const hip = [0.1, -0.1, -0.3], hands = { r: [] };
  const built = hip.map((v, i) => v + FP_CARRY.shift[i] + FP_CARRY.builtin[i]);
  assert.deepEqual(carryHip({ hip, hands, grip: { r: 'pistol' } }), built);
  assert.deepEqual(carryHip({ hip, hands }), built);
  // a service weapon's grip point is already low on the grip; a builder's carry that is far out already stays there
  assert.deepEqual(carryHip({ hip, hands, serviceId: 'm4a1' }), hip.map((v, i) => v + FP_CARRY.shift[i]));
  const far = [0.16, -0.11, FP_CARRY.far - 0.05];
  assert.deepEqual(carryHip({ hip: far, hands }), far.map((v, i) => v + FP_CARRY.shift[i]));
  // a weapon's own carry comes on top
  const own = FP_CARRY.own.qbu203.shift;
  assert.deepEqual(carryHip({ hip, hands, serviceId: 'qbu203' }), hip.map((v, i) => v + FP_CARRY.shift[i] + own[i]));
  for (const w of [{ hip, hands, grip: { r: 'handgun' } }, { hip, hands, grip: { r: 'fist' } }, { hip, hands: {}, grip: { r: 'pistol' } }]) assert.equal(carryHip(w), hip);
  assert.deepEqual(hip, [0.1, -0.1, -0.3]);
});

test('closeThumb: a tucked thumb goes as far round as it can stay clear, and a thumb that starts inside swings out', async () => {
  const { HAND, closeThumb } = await import('../src/viewmodel_hand_pose.js');
  const th = { from: [0.15, -0.25, -1], to: [0.1, 0.9, -0.45], toward: [0, 1, -0.1], max: [0.4, 0.6], free: [0.9, 0.2, 0.3] };
  const unit = (v) => Math.abs(Math.hypot(...v) - 1) < 1e-6;
  // nothing near: the tucked thumb takes the far end of its swing, the sweeping thumb its free pose
  const open = closeThumb(HAND.thumb, 1, { ...th, tuck: true }, () => false);
  assert.ok(open.hit && unit(open.dir) && open.dir[1] > 0.8, `tucked, free: ${open.dir}`);
  // a slab ahead of the thumb base (y beyond the base, below the palm): the tucked thumb stops short of it
  const slab = (x, y, z) => y > HAND.thumb.p[1] + 0.03 && z < -0.005;
  const kept = closeThumb(HAND.thumb, 1, { ...th, tuck: true }, slab);
  assert.ok(unit(kept.dir) && kept.dir[1] < open.dir[1], `stops short: ${kept.dir}`);
  // everything solid: no clear swing, so the free pose
  assert.equal(closeThumb(HAND.thumb, 1, { ...th, tuck: true }, () => true).hit, false);
  // a part across the start of the sweep only: the sweeping thumb is taken out of it
  const start = (x, y, z) => y < HAND.thumb.p[1] + 0.01 && z < -0.015;
  const out = closeThumb(HAND.thumb, 1, th, start), first = closeThumb(HAND.thumb, 1, { ...th, to: th.from }, start);
  assert.ok(out.hit && unit(out.dir) && out.dir[1] > first.dir[1], `swung out: ${out.dir} from ${first.dir}`);
});
