// The first-person weapon's answer to a kerb or terrace step (src/viewmodel_step.js, used by poseHolder in
// src/viewmodel.js). The collider's feet land on a step in one frame while the eye moves over it at a capped
// rate (src/eye_follow.js); the weapon used to take 0.45 x their difference directly, so it jumped 4-15 cm in
// one frame at every kerb (tools/walk-trace.mjs: Nam Wai kerb +3.8 cm, Old Town kerb -5.2 cm, School
// terrace -14 cm). It now trails the eye's vertical rate through its own spring: no jump, the same dip direction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { eyeStep } from '../src/eye_follow.js';
import { holderStepY } from '../src/viewmodel_step.js';
import { FP_STEP } from '../src/viewmodel_config.js';

const DT = 1 / 60;

// 60 Hz frames of a walk onto (rise > 0) or off (rise < 0) a step at frame 10, as player.js feeds them
function walkOver(rise, { stairFrom = Infinity } = {}) {
  const eye = {}, ars = {}, out = [];
  let feet = 0;
  eyeStep(eye, feet, feet, DT, false);
  for (let i = 0; i < 90; i++) {
    if (i === 10) feet = rise;
    eyeStep(eye, feet, feet, DT, false);
    const player = { groundView: eye, stepLag: eye.y - feet, body: { onGround: true, stair: i >= stairFrom ? {} : null } };
    out.push(holderStepY(ars, player, DT));
  }
  return out;
}

const maxD1 = (ys) => Math.max(...ys.slice(1).map((y, i) => Math.abs(y - ys[i])));
const maxD2 = (ys) => Math.max(...ys.slice(1, -1).map((y, i) => Math.abs(ys[i + 2] - 2 * y + ys[i])));

for (const [name, rise] of [['kerb up', 0.12], ['kerb down', -0.1], ['terrace edge up', 0.4], ['terrace edge down', -0.4]]) {
  test(`weapon step response is continuous: ${name}`, () => {
    const ys = walkOver(rise);
    // the old direct share moved the weapon 4.7-11 cm in one frame here
    assert.ok(maxD1(ys) < 0.01, `one-frame move ${maxD1(ys).toFixed(4)} m`);
    assert.ok(maxD2(ys) < 0.006, `one-frame change of speed ${maxD2(ys).toFixed(4)} m`);
  });
  test(`weapon still answers the step and settles: ${name}`, () => {
    const ys = walkOver(rise);
    const peak = ys.reduce((a, y) => (Math.abs(y) > Math.abs(a) ? y : a), 0);
    assert.ok(Math.abs(peak) > 0.005, `dip ${peak}`);
    assert.equal(Math.sign(peak), -Math.sign(rise), 'dips on the way up, lifts on the way down');
    assert.ok(Math.abs(ys.at(-1)) < 1e-3, `settled ${ys.at(-1)}`);
  });
}

test('stepping onto a flight hands over to the stair camera without a jump', () => {
  const ys = walkOver(0.12, { stairFrom: 14 });
  assert.ok(maxD1(ys) < 0.01 && maxD2(ys) < 0.006);
  assert.ok(Math.abs(ys.at(-1)) < 1e-3);
});

test('a level walk leaves the weapon where it was', () => {
  assert.ok(walkOver(0).every((y) => y === 0));
});

test('poseHolder takes the step through holderStepY, not the raw step lag', () => {
  const src = fs.readFileSync(new URL('../src/viewmodel.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export function poseHolder'));
  assert.match(body, /holderStepY\(ars, player, dt\)/);
  assert.doesNotMatch(body, /stepLag/);
  assert.ok(FP_STEP.lag > 0 && FP_STEP.omega > 0);
});
