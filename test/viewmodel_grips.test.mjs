// First-person hold adjustments (src/viewmodel_grips.js): the revolver's two-hand grip sits low on the grip
// and the gun far enough out in ADS that the hands stay small and clear of the sights, while the hip carry
// rises to keep the hands where they were on screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGrips, FP_GRIPS } from '../src/viewmodel_grips.js';
import { gripPose } from '../src/weapon_revolver_parts.js';

const builder = () => {
  const r = gripPose(0.28);
  return {
    hands: { r: [...r.at, 0.2, -0.46, 0.34, ...r.axis, 1, 0, 0.25], l: [-0.012, r.at[1] - 0.016, r.at[2] - 0.008, -0.2, -0.46, 0.34, 0, -0.9, 0.42, -1, -0.15, 0.1] },
    hip: [0.1, -0.1, -0.4], adsZ: -0.54, grip: { r: 'handgun', l: 'tube' },
  };
};

test('revolver: builder arrays are replaced, never edited', () => {
  const w = builder(), r0 = w.hands.r, copy = r0.slice();
  const out = applyGrips(w, 'revolver');
  assert.deepEqual(r0, copy);
  assert.notEqual(out.hands.r, r0);
  assert.equal(out.grip.l, 'support');
});

test('revolver ADS: the grip hand is at least 45 cm out and 9 cm under the sight line', () => {
  const w = applyGrips(builder(), 'revolver'), SIGHT_Y = 0.0255, h = w.hands.r;
  const y = h[1] - SIGHT_Y, z = h[2] + w.adsZ;
  assert.ok(-z >= 0.45, `eye distance ${-z}`);
  assert.ok(-y >= 0.09, `below the sight line ${-y}`);
});

test('revolver hip: carried high enough that both hands and wrists are in the picture', () => {
  const w = applyGrips(builder(), 'revolver');
  const hand = w.hands.r[1] + w.hip[1]; // height of the trigger hand's grip point against the eye (m)
  assert.ok(hand > -0.12 && hand < -0.05, `hand height at the hip ${hand}`);
  assert.ok(w.hipRot[1] > 0.1 && w.hipRot[2] > 0.1, 'muzzle in and canted, so the hold is seen from its side');
  assert.equal(FP_GRIPS.revolver.hands.r.shift[1], FP_GRIPS.revolver.hands.l.shift[1]); // both hands move together
});
