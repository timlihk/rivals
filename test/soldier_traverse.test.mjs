// A vault and a mantle as others see them: the weights of the pose over the move (src/soldier_traverse.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Object3D, Vector3 } from 'three';
import { faceDistance, gripSurface, hangShift, ledgeFoot, traverseWeights } from '../src/soldier_traverse.js';
import { TRAVERSE } from '../src/soldier_config.js';
import { VAULT } from '../src/move_vault.js';

const KEYS = ['tuck', 'plant', 'fold', 'swing', 'reach', 'hang', 'trail', 'knee', 'over', 'near', 'pull'];

test('every weight starts and ends at rest and never steps: no pop when a move begins, ends or is joined late', () => {
  for (const mantle of [false, true]) {
    const a = traverseWeights(0, mantle, {}), z = traverseWeights(1, mantle, {});
    for (const k of KEYS) {
      if (k === 'pull') continue; // the old rise weight ends at 1 by design
      assert.ok(Math.abs(a[k]) < 1e-9, `${k} at the start (${mantle ? 'mantle' : 'vault'})`);
      assert.ok(Math.abs(z[k]) < 1e-9, `${k} at the end (${mantle ? 'mantle' : 'vault'})`);
    }
    // a 0.6 s vault at 60 Hz advances the phase by about 0.028 a frame
    let prev = traverseWeights(0, mantle, {});
    for (let p = 0.028; p <= 1; p += 0.028) {
      const w = traverseWeights(p, mantle, {});
      // (the legs' reach follows the capsule, which itself rises and drops a metre in four frames)
      for (const k of KEYS) assert.ok(Math.abs(w[k] - prev[k]) < (k === 'reach' ? 0.65 : 0.36), `${k} steps ${Math.abs(w[k] - prev[k]).toFixed(2)} at ${p.toFixed(2)}`);
      prev = w;
    }
  }
});

test('vault: hands on the top while he passes over it, legs long only at the take-off and the landing', () => {
  for (const p of [0.25, 0.35, 0.45]) {
    const w = traverseWeights(p, false, {});
    assert.equal(w.plant, 1);
    assert.ok(w.tuck > 0.8 && (p < 0.3 || w.reach < 0.2), 'tucked over the top at ' + p);
  }
  assert.ok(traverseWeights(0.2, false, {}).reach > 0.9, 'legs trail as he leaves the ground');
  assert.ok(traverseWeights(0.12, false, {}).reach * TRAVERSE.vault.legReach < 0.1, 'but do not reach under the floor before he has left it');
  assert.ok(traverseWeights(0.92, false, {}).reach > 0.9, 'and reach down as he lands');
  assert.equal(traverseWeights(0.8, false, {}).plant, 0, 'hands are off before the drop');
});

test('mantle: hang, then the lead boot rises before it goes in over the edge, then the trailing leg, then stand', () => {
  const hang = traverseWeights(0.35, true, {});
  assert.ok(hang.hang > 0.99 && hang.trail > 0.99 && hang.plant === 1);
  const up = traverseWeights(0.42, true, {});
  assert.ok(up.knee > 0.99 && up.over < 0.2, 'the boot is level with the top before it crosses the edge');
  const late = traverseWeights(0.7, true, {});
  assert.ok(late.trail < 0.01 && late.hang > 0.2, 'the trailing leg is up while the hips are still coming over');
  assert.ok(traverseWeights(0.9, true, {}).plant === 0);
});

test('the hips of a hanging man keep their clearance from the wall whatever distance the climb started at', () => {
  const M = TRAVERSE.mantle;
  for (const face of [0.2, 0.5, 0.89]) assert.ok(Math.abs(face - hangShift(face, 1) - M.clear) < 1e-9 || face - hangShift(face, 1) > M.clear, 'face at ' + face);
  assert.equal(hangShift(5, 1), M.forward);
  assert.equal(hangShift(-5, 1), -M.back);
  assert.equal(hangShift(0.5, 0), 0);
});

test('a vault presses on the middle of a thin top, a mantle on the edge; the lead boot lands on the ledge', () => {
  const bin = { minX: -0.27, maxX: 0.27, minZ: -1.4, maxZ: -0.86, minY: 0, maxY: 1.05 };
  const grip = {};
  gripSurface([bin], { x: 0, y: 0, z: 0 }, 0, 0, 'vault', grip);
  assert.equal(grip.surface, bin);
  assert.ok(Math.abs(grip.z - (bin.minZ + bin.maxZ) / 2) < 0.02, 'the middle of a 0.54 m top');
  const wall = { minX: -2, maxX: 2, minZ: -3, maxZ: -0.7, minY: 0, maxY: 1.6 };
  gripSurface([wall], { x: 0, y: 0, z: 0 }, 0, 0, 'mantle', grip);
  assert.ok(Math.abs(grip.z - (wall.maxZ - VAULT.topInset)) < 1e-9);
  const root = new Object3D(); root.updateMatrixWorld(true);
  assert.ok(Math.abs(faceDistance(root, grip) - 0.7) < 1e-9);
  const foot = new Vector3();
  assert.ok(ledgeFoot(root, grip, 0.1, 0.09, foot));
  assert.ok(foot.z < wall.maxZ && foot.z > wall.maxZ - 0.3 && Math.abs(foot.y - (wall.maxY + 0.09)) < 1e-9 && Math.abs(foot.x - 0.1) < 1e-9);
  assert.equal(ledgeFoot(root, { surface: null }, 0.1, 0.09, foot), false);
});
