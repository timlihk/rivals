// The support hand's reload work and the long guns' carry (src/viewmodel_load.js, src/viewmodel_seat.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { heldShape, loadPath, loadPort, magPath, partShape, workPath } from '../src/viewmodel_load.js';
import { carried, carryHands, carryHip, carryRot, reachHip, supportZ, viewFov } from '../src/viewmodel_seat.js';
import { HAND, fitGrip, itemOcc } from '../src/viewmodel_hand_pose.js';
import { FP_HAND, FP_SWITCH, FP_ARM, FP_ELBOW } from '../src/viewmodel_config.js';
import { FP_CARRY, FP_LOAD, FP_RELOAD, FP_SPRINT, FP_VIEW, FP_WORK } from '../src/viewmodel_config.js';

const MD = [0, -0.24, 0.035];
const near = (a, b, eps = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < eps);

test('magPath: seated at 0, straight out of the well first, then away and well below the gun', () => {
  assert.ok(near(magPath(MD, 0), [0, 0, 0]));
  const clear = magPath(MD, FP_RELOAD.clearAt);
  assert.ok(near(clear, MD.map((v) => v * FP_RELOAD.clear)), 'the first part of the travel is along magDrop only');
  const half = magPath(MD, FP_RELOAD.clearAt / 2);
  assert.ok(near(half, clear.map((v) => v / 2)));
  const away = magPath(MD, 1);
  assert.ok(near(away, MD.map((v, i) => v * FP_RELOAD.clear + FP_RELOAD.away[i])));
  assert.ok(away[1] < -0.28, 'the magazine ends at least 28 cm under its well (out of the picture)');
});

test('magPath: the travel never jumps (the fresh magazine comes back the same way)', () => {
  let last = magPath(MD, 0).slice();
  for (let i = 1; i <= 100; i++) {
    const at = magPath(MD, i / 100);
    assert.ok(Math.hypot(at[0] - last[0], at[1] - last[1], at[2] - last[2]) < 0.012, `step ${i}`);
    last = at.slice();
  }
});

test('loadPath: the hand starts and ends at the belt, seats the shell at the port, then pushes it home', () => {
  const port = FP_LOAD.ports.benelli, at = [0, 0, 0];
  const from = port.map((v, i) => v + FP_LOAD.from[i]);
  assert.equal(loadPath(port, 0, at), 0);
  assert.ok(near(at, from));
  assert.equal(loadPath(port, FP_LOAD.reach, at), 0);
  assert.ok(near(at, port.map((v, i) => v + FP_LOAD.seat[i])), 'at the port, not yet pushed');
  assert.equal(loadPath(port, FP_LOAD.home, at), 1);
  assert.ok(near(at, port.map((v, i) => v + FP_LOAD.seat[i] + FP_LOAD.push[i])), 'pushed into the tube');
  assert.ok(FP_LOAD.push[2] < 0, 'the push is toward the muzzle');
  loadPath(port, 1, at);
  assert.ok(near(at, from));
});

test('loadPort: only the guns loaded shell by shell have one', () => {
  assert.deepEqual(loadPort({ holdId: 'shotgun' }), FP_LOAD.ports.shotgun);
  assert.deepEqual(loadPort({ serviceId: 'benelli', holdId: undefined }), FP_LOAD.ports.benelli);
  assert.equal(loadPort({ holdId: 'ar' }), null);
  assert.equal(loadPort({ serviceId: 'm4a1' }), null);
});

test('carry: a long gun is moved out and canted, a handgun and a knife are left alone', () => {
  const hands = { r: [0, -0.05, 0.08, 0.17, -0.34, 0.36, 0, -0.95, 0.3, 1, 0, 0.3] };
  const gun = { hip: [0.11, -0.12, -0.25], hipRot: [0, 0.03, 0], hands, grip: { r: 'pistol' }, holdId: 'ar' };
  assert.ok(carried(gun));
  assert.deepEqual(carryRot(gun), [0, 0.03, 0].map((v, i) => v + FP_CARRY.rot[i]));
  assert.deepEqual(carryRot({ ...gun, hipRot: undefined }), FP_CARRY.rot);
  assert.ok(carryHip(gun)[2] < gun.hip[2] - 0.1, 'carried at least 10 cm further from the eye');
  for (const style of ['handgun', 'fist']) {
    const w = { ...gun, grip: { r: style } };
    assert.equal(carried(w), false);
    assert.equal(carryRot(w), w.hipRot);
    assert.equal(carryHands(w), hands);
  }
});

test('carryHands: the trigger hand of a built-in gun goes down its grip axis; service guns and stocked guns keep theirs', () => {
  const r = [0, -0.05, 0.08, 0.17, -0.34, 0.36, 0, -0.95, 0.3, 1, 0, 0.3], l = [0, 0, -0.27, -0.32, -0.34, 0, 0, 0, 1, -0.25, -1, 0];
  const gun = { hip: [0.11, -0.12, -0.25], hands: { r, l }, grip: { r: 'pistol' }, holdId: 'ar' };
  const got = carryHands(gun);
  assert.notEqual(got.r, r, 'the builder array is not edited');
  assert.deepEqual(r.slice(0, 3), [0, -0.05, 0.08]);
  const d = got.r.slice(0, 3).map((v, i) => v - r[i]);
  assert.ok(Math.abs(Math.hypot(...d) - FP_CARRY.drop) < 1e-9);
  assert.ok(d[1] < 0 && d[2] > 0, 'down and back, as the grip rakes');
  assert.deepEqual(got.r.slice(3), r.slice(3));
  assert.equal(carryHands({ ...gun, serviceId: 'm4a1' }).r, r);
  for (const id of FP_CARRY.none) assert.equal(carryHands({ ...gun, holdId: id }).r, r);
});

test('sprint carry: the long guns swing further across than the other weapons', () => {
  assert.ok(FP_SPRINT.rot[1] > FP_SPRINT.other.rot[1]);
  assert.equal(FP_SPRINT.pos.length, 3);
  assert.equal(FP_SPRINT.other.rot.length, 3);
});

test('support hand: brought back to within the span of the trigger hand, never under the magazine, never further out', () => {
  const r = [0, -0.05, 0.08, 0.17, -0.34, 0.36, 0, -0.95, 0.3, 1, 0, 0.3], l = [0, 0, -0.34, -0.32, -0.34, 0, 0, 0, 1, -0.25, -1, 0];
  const gun = { hip: [0.11, -0.12, -0.25], hands: { r, l }, grip: { r: 'pistol', l: 'fore' }, holdId: 'ar', parts: {} };
  assert.ok(Math.abs(supportZ(gun) - (0.08 - FP_CARRY.span)) < 1e-9);
  const got = carryHands(gun);
  assert.notEqual(got.l, l, 'the builder array is not edited');
  assert.equal(l[2], -0.34);
  assert.ok(Math.abs(got.l[2] - (0.08 - FP_CARRY.span)) < 1e-9);
  assert.ok(Math.abs((got.l[5] - l[5]) - (got.l[2] - l[2])) < 1e-9, 'the elbow hint goes with the hand');
  // the front of the magazine is in the way: the hand stops a hand's width ahead of it
  assert.ok(Math.abs(supportZ(gun, -0.2) - (-0.2 - FP_CARRY.magClear)) < 1e-9);
  // ... and a magazine far forward never sends the hand further out than the builder had it
  assert.equal(supportZ(gun, -0.33), -0.34);
  // a hand already inside the span, a hand on a pump, a post or a side handle, and an opted-out weapon stay
  assert.equal(supportZ({ ...gun, hands: { r, l: [0, 0, -0.15, 0, 0, 0] } }), -0.15);
  assert.equal(supportZ({ ...gun, parts: { pump: {} } }), null);
  assert.equal(supportZ({ ...gun, grip: { r: 'pistol', l: 'vgrip' } }), null);
  assert.equal(supportZ({ ...gun, hands: { r, l: [-0.11, 0, -0.34, 0, 0, 0] } }), null);
  for (const [id, o] of Object.entries(FP_CARRY.own)) {
    if (o.support === false) assert.equal(supportZ({ ...gun, holdId: id }), null);
    if (typeof o.support === 'number') assert.equal(supportZ({ ...gun, holdId: id }), o.support);
  }
  assert.equal(carryHands({ ...gun, holdId: 'disc' }).l, l);
});

test('viewFov: wider at the hip for a carried long gun only, the aiming field down the sights', () => {
  assert.equal(viewFov(false, 0), FP_VIEW.aim);
  assert.equal(viewFov(false, 1), FP_VIEW.aim);
  assert.equal(viewFov(true, 0), FP_VIEW.carry);
  assert.equal(viewFov(true, 1), FP_VIEW.aim);
  assert.equal(viewFov(true, 2), FP_VIEW.aim);
  assert.equal(viewFov(true, -1), FP_VIEW.carry);
  assert.ok(FP_VIEW.carry > FP_VIEW.aim);
  let last = viewFov(true, 0);
  for (let i = 1; i <= 20; i++) { const f = viewFov(true, i / 20); assert.ok(f <= last); last = f; }
});

test('workPath: the hand leaves the fore-end, comes up from the belt onto the part and goes back', () => {
  const at = [0, 0.02, -0.1];
  for (const [id, c] of Object.entries(FP_WORK.weapons)) {
    const off = c.off || FP_WORK.off, p = [0, 0, 0];
    assert.equal(workPath(at, c, -1, p), 0, id);
    assert.equal(workPath(at, c, 0, p), 0, id);
    assert.ok(p[1] < at[1] - 0.2, `${id}: starts at the belt`);
    assert.equal(workPath(at, c, FP_WORK.rise, p), 1, `${id}: off the fore-end before it comes up`);
    assert.equal(workPath(at, c, c.home, p), 1);
    assert.ok(p.every((v, i) => Math.abs(v - at[i] - off[i]) < 1e-9), `${id}: on the part at home`);
    assert.equal(workPath(at, c, 1, p), 0, `${id}: back on the fore-end at the end`);
    assert.ok(c.home + FP_WORK.stay + FP_WORK.back <= 1, `${id}: back before the reload ends`);
    assert.ok(c.home - FP_WORK.reach > FP_WORK.rise, id);
    let last = null;
    for (let i = 0; i <= 200; i++) {
      workPath(at, c, i / 200, p);
      if (last) assert.ok(Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) < 0.02, `${id} step ${i}`);
      last = p.slice();
    }
  }
});

test('reachHip: a carry is brought back until both hands are within reach, and never nearer than the trigger hand may be', () => {
  const D = FP_CARRY.depth, at = (z) => [0, 0, z, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const near = [0.1, -0.1, -0.4], hands = { r: at(0.08), l: at(-0.2) };
  assert.equal(reachHip(near, hands), near, 'both hands in reach: not moved');
  // a gun held at arm's length (the minigun: hip 0.73 m out)
  const far = reachHip([0.16, -0.08, -0.73], { r: at(0.138), l: at(-0.064) });
  assert.ok(Math.abs(far[2] + 0.138 - D.trigger) < 1e-9, 'the trigger hand is brought back to its depth');
  assert.equal(far[0], 0.16); assert.equal(far[1], -0.08);
  // a pump far down the barrel: the gun comes back for the support hand, but the trigger hand stays in front of the eye
  const pump = reachHip([0.11, -0.1, -0.46], { r: at(0.13), l: at(-0.45) });
  assert.ok(pump[2] + 0.13 <= D.near + 1e-9 && pump[2] > -0.46);
  assert.ok(Math.abs(pump[2] + 0.13 - D.near) < 1e-9, 'as far back as the trigger hand allows');
  assert.equal(reachHip(near, {}), near);
});

test('the working hand closes round what it brings: the fingers wrap a round, the thumb comes over it, and it lies down the gun', () => {
  const shape = heldShape(FP_WORK.pose, 0.021, 0.05);
  assert.ok(Math.abs(Math.hypot(...shape.dir) - 1) < 1e-9);
  assert.ok(Math.abs(shape.dir[0]) > 0.75, 'across the palm, so the fingers can close round it');
  const occ = itemOcc(shape);
  assert.equal(occ(0, 0, 0), true);
  assert.equal(occ(shape.dir[0] * 0.04, shape.dir[1] * 0.04, 0.015), true);
  assert.equal(occ(shape.dir[0] * 0.06, shape.dir[1] * 0.06, 0), false, 'past its end');
  assert.equal(occ(-shape.dir[1] * 0.03, shape.dir[0] * 0.03, 0), false, 'beside it');
  const fit = fitGrip(HAND, -1, { ...FP_HAND.styles.hold, item: shape }, () => false, false);
  // closed on the round: further than the relaxed open hand, and nowhere near a fist
  const cup = FP_HAND.styles.cup.fixed, sum = (c) => c[0] + c[1] + c[2];
  const closed = fit.fingers.filter((c, i) => sum(c) > sum(cup[i]) && sum(c) < 3.2).length;
  assert.ok(closed >= 2, `fingers on the round: ${JSON.stringify(fit.fingers)}`);
  assert.ok(fit.seat > 0.02 && fit.seat < 0.07, `the palm rests on it: ${fit.seat}`);
  assert.ok(fit.thumb.dir[2] < -0.5, 'the thumb goes down the near side of it');
});

test('a plate is held as a plate: as wide as it is, and only as thick as it is', () => {
  const disc = partShape(FP_WORK.pose, 0.095, 0.0135, 0.095), rod = partShape(FP_WORK.pose, 0.004, 0.004, 0.2);
  assert.ok(disc.flat > 0.09 && disc.r < 0.02);
  assert.equal(rod.flat, 0);
  assert.equal(rod.r, FP_WORK.part[0]);
  const occ = itemOcc(disc);
  assert.equal(occ(-disc.dir[1] * 0.08, disc.dir[0] * 0.08, 0), true);
  assert.equal(occ(0, 0, 0.03), false);
});

test('the relaxed open hand is never flat: every finger is bent, each further than the one before, and they stand apart', () => {
  const { fixed, lean } = FP_HAND.styles.cup;
  for (let i = 0; i < 4; i++) {
    assert.ok(fixed[i][0] >= 0.35 && fixed[i][1] >= 0.5, `finger ${i} bent`);
    if (i) { assert.ok(fixed[i][0] > fixed[i - 1][0] && fixed[i][1] > fixed[i - 1][1], 'staggered'); assert.ok(lean[i] < lean[i - 1], 'spread'); }
  }
  assert.ok(FP_HAND.styles.cup.thumb.fixed[2] < -0.4, 'the thumb is in front of the palm');
  assert.equal(FP_HAND.styles.open, undefined);
});

test('devices on a pistol grip are carried nearer, lower and toward the middle, with the support elbow out to the left', () => {
  const hands = { r: [0, -0.05, 0.08, 0.17, -0.34, 0.36, 0, -0.95, 0.3, 1, 0, 0.3] };
  for (const id of ['grapple', 'shrink', 'minigun']) {
    const base = { hip: [0.14, -0.1, -0.3], hands, grip: { r: 'pistol' } };
    const plain = carryHip({ ...base, holdId: 'none' }), own = carryHip({ ...base, holdId: id });
    assert.ok(own[0] < plain[0] && own[1] < plain[1] && own[2] > plain[2], id);
    assert.ok(FP_ELBOW.weapons[id].l[0] < FP_ELBOW.base.l[0] - 0.05, id + ': the forearms converge on the device');
  }
});

test('a reload brings the gun in, a long gun goes down level on a switch, the wrist has a cuff', () => {
  assert.ok(FP_RELOAD.out > 0 && FP_RELOAD.out <= 0.08);
  assert.ok(Math.abs(FP_SWITCH.long.pitch) < Math.abs(FP_SWITCH.pitch) / 2, 'not butt-first');
  assert.ok(FP_SWITCH.long.drop > FP_SWITCH.drop, 'far enough down that a long gun leaves the picture');
  assert.equal(FP_ARM.cuffShare, 1);
});
