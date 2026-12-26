// Wrist comfort maths of the first-person arms (src/viewmodel_wrist.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { wristAngles, wristElbow, seatSupport, underView } from '../src/viewmodel_wrist.js';
import { FP_FRAME, FP_VIEW } from '../src/viewmodel_config.js';

const v = (x, y, z) => ({ x, y, z });
const F = v(0, 1, 0), B = v(0, 0, 1), T = v(1, 0, 0); // hand along +Y, back of the hand +Z, thumb +X
const LIM = { flex: 0.45, extend: 0.6, ulnar: 0.5, radial: 0.3 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('wristAngles: a forearm in line with the hand is at rest; the back and thumb sides give flexion and ulnar turn', () => {
  assert.deepEqual(wristAngles(F, F, B, T), [0, 0]);
  const [flex] = wristAngles(v(0, Math.cos(0.3), Math.sin(0.3)), F, B, T);
  assert.ok(Math.abs(flex - 0.3) < 1e-9);
  const [, dev] = wristAngles(v(-Math.sin(0.2), Math.cos(0.2), 0), F, B, T);
  assert.ok(Math.abs(dev + 0.2) < 1e-9);
});

test('wristElbow: an elbow inside the range is only brought to forearm length', () => {
  const W = v(0, 0, 0), want = v(0.05, -0.5, 0.05), out = wristElbow(W, F, B, T, want, 0.26, LIM, v(0, 0, 0));
  assert.ok(Math.abs(dist(out, W) - 0.26) < 1e-9);
  const k = 0.26 / dist(want, W);
  assert.ok(dist(out, v(want.x * k, want.y * k, want.z * k)) < 1e-9);
});

test('wristElbow: an elbow beside or ahead of the hand is swung back until the wrist is within its range', () => {
  const W = v(0.1, 0.2, -0.4);
  for (const want of [v(-0.4, 0.2, -0.4), v(0.1, 0.9, -0.4), v(0.1, 0.2, 0.3), v(0.6, 0.1, -0.9), v(0.1, 0.2, -0.9)]) {
    const E = wristElbow(W, F, B, T, want, 0.26, LIM, v(0, 0, 0));
    const d = v((W.x - E.x) / 0.26, (W.y - E.y) / 0.26, (W.z - E.z) / 0.26), [flex, dev] = wristAngles(d, F, B, T);
    assert.ok(Math.abs(dist(E, W) - 0.26) < 1e-9);
    assert.ok(flex <= LIM.flex + 1e-9 && flex >= -LIM.extend - 1e-9, `flex ${flex}`);
    assert.ok(dev <= LIM.ulnar + 1e-9 && dev >= -LIM.radial - 1e-9, `dev ${dev}`);
  }
});

test('wristElbow writes into the vector it is given, also when that is the wanted elbow', () => {
  const E = v(-0.4, 0.2, -0.4), got = wristElbow(v(0, 0, 0), F, B, T, E, 0.26, LIM, E);
  assert.equal(got, E);
  assert.ok(Math.abs(Math.hypot(E.x, E.y, E.z) - 0.26) < 1e-9);
});

const OPT = { roll: [-0.5, 0.5], yaw: [-0.52, 0.52], step: 0.0873, rest: [0, 0], stiff: [0.3, 0.1] };
test('seatSupport: a hand already in line with its forearm stays as authored', () => {
  const got = seatSupport(v(0, 0, 0), T, F, B, 1, v(0, -0.5, 0.04), 0.065, 0.04, OPT);
  assert.ok(Math.abs(got.roll) < 1e-6 && Math.abs(got.yaw) < 1e-6);
});

test('seatSupport: turns the hand toward an elbow off to the side, inside its range, and lowers the wrist bend', () => {
  const elbow = v(-0.3, -0.25, -0.15), G = v(0, 0, 0);
  const bend = (f, b) => {
    const W = v(G.x - f.x * 0.065 + b.x * 0.04, G.y - f.y * 0.065 + b.y * 0.04, G.z - f.z * 0.065 + b.z * 0.04);
    const l = dist(W, elbow), d = v((W.x - elbow.x) / l, (W.y - elbow.y) / l, (W.z - elbow.z) / l);
    return Math.acos(Math.min(1, d.x * f.x + d.y * f.y + d.z * f.z));
  };
  const got = seatSupport(G, T, F, B, 1, elbow, 0.065, 0.04, OPT);
  assert.ok(Math.abs(got.roll) <= 0.5 + 1e-6 && Math.abs(got.yaw) <= 0.52 + 1e-6);
  assert.ok(bend(got.F, got.B) < bend(F, B) - 0.2, `${bend(got.F, got.B)} < ${bend(F, B)}`);
  assert.ok(Math.abs(Math.hypot(got.F.x, got.F.y, got.F.z) - 1) < 1e-9);
  assert.ok(Math.abs(got.F.x * got.B.x + got.F.y * got.B.y + got.F.z * got.B.z) < 1e-9, 'axes stay square');
});

test('underView: a point in the picture is lowered to under its lower edge; one already below, or behind the eye, stays', () => {
  const tan = Math.tan(Math.PI / 6);
  // a shoulder carried 30 cm ahead of the eye, 14 cm under the view axis: inside a 60 degree view
  const p = underView(v(-0.1, -0.14, -0.3), tan, 0.12);
  assert.ok(Math.abs(p.y - (-0.3 * tan - 0.12)) < 1e-9);
  assert.equal(p.x, -0.1); assert.equal(p.z, -0.3);
  assert.deepEqual(underView(v(0.3, -0.4, -0.1), tan, 0.07), v(0.3, -0.4, -0.1));
  // behind the eye only the margin counts
  assert.equal(underView(v(0.2, 0.05, 0.1), tan, 0.12).y, -0.12);
});

test('FP_FRAME covers the widest first-person field of view', () => {
  const widest = Math.max(FP_VIEW.aim, FP_VIEW.carry);
  assert.ok(FP_FRAME.tan >= Math.tan(widest * Math.PI / 360) - 1e-4);
  assert.ok(FP_FRAME.shoulder >= 0.1 && FP_FRAME.elbow >= 0.05);
});
