// Receiver bound on a remote drone pose (fix from the review of the unlimited range): inside the map bounds
// plus the pad the honest client is walled in by, and under the height limit over the floor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { DRONE, DRONE_HULL } from '../src/config_specials.js';
import { poseInMap } from '../src/specials_logic.js';
import { droneMessageOk } from '../src/specials_play_net.js';
import { floorBelow } from '../src/specials_play_fx.js';

const B = { minX: -40, maxX: 40, minZ: -30, maxZ: 30 };
const pad = DRONE_HULL.boundsPad;

test('poseInMap: inside the padded bounds and under floor + maxAlt is a pose; outside is not', () => {
  assert.equal(poseInMap({ x: 0, y: 5, z: 0 }, B, 0), true);
  assert.equal(poseInMap({ x: B.maxX + pad, y: 5, z: B.minZ - pad }, B, 0), true, 'the pad itself is inside');
  assert.equal(poseInMap({ x: B.maxX + pad + 0.01, y: 5, z: 0 }, B, 0), false);
  assert.equal(poseInMap({ x: 0, y: 5, z: B.minZ - pad - 0.01 }, B, 0), false);
  assert.equal(poseInMap({ x: 900, y: 5, z: 900 }, B, 0), false, 'anywhere in the codec box is not anywhere');
  assert.equal(poseInMap({ x: 0, y: DRONE.maxAlt + DRONE.poseAltSlack, z: 0 }, B, 0), true);
  assert.equal(poseInMap({ x: 0, y: DRONE.maxAlt + DRONE.poseAltSlack + 0.01, z: 0 }, B, 0), false);
  assert.equal(poseInMap({ x: 0, y: 30, z: 0 }, B, 20), true, 'the limit is over the floor under the pose (a roof)');
  assert.equal(poseInMap({ x: 0, y: DRONE.poseMinY - 1, z: 0 }, B, null), false);
  assert.equal(poseInMap({ x: 0, y: NaN, z: 0 }, B, 0), false);
  assert.equal(poseInMap(null, B, 0), false);
  assert.equal(poseInMap({ x: 900, y: 5, z: 900 }, null, 0), true, 'no map bounds: only the codec bounds it');
});

test('droneMessageOk: the receiver probes its own floor under the claimed pose', () => {
  const sp = { g: { map: { bounds: B } }, _floor: () => 2 };
  const msg = (x, y, z) => ({ x: 0, y: 0, z: 0, sd: { pos: { x, y, z } } });
  assert.equal(droneMessageOk(sp, msg(10, 6, 10)), true);
  assert.equal(droneMessageOk(sp, msg(10, 2 + DRONE.maxAlt + DRONE.poseAltSlack + 1, 10)), false);
  assert.equal(droneMessageOk(sp, msg(B.maxX + 20, 6, 0)), false);
});

const { build, MAP_ORDER } = await loadMaps();

// every map: a pose an honest drone can hold (floor + minAlt .. floor + maxAlt anywhere over the play area) is
// accepted, a pose past the padded bounds or above the height limit is refused
for (const key of MAP_ORDER) {
  test(`${key}: honest drone poses are accepted, poses outside the map are refused`, () => {
    const w = build(key), b = w.map.bounds;
    const sp = { g: { physics: w.physics, map: w.map }, _phit: {}, _floor: null };
    sp._floor = (x, y, z) => floorBelow(sp, x, y, z);
    const N = 9;
    let inside = 0, highs = 0;
    for (let i = 0; i <= N; i++) for (let k = 0; k <= N; k++) {
      const x = b.minX + DRONE.radius + (b.maxX - b.minX - 2 * DRONE.radius) * i / N;
      const z = b.minZ + DRONE.radius + (b.maxZ - b.minZ - 2 * DRONE.radius) * k / N;
      // the honest client's floor probe from where the drone flies: top of the play space down to the floor
      const floor = floorBelow(sp, x, 35, z);
      for (const up of [DRONE.minAlt, DRONE.maxAlt / 2, DRONE.maxAlt]) {
        const y = floor + up;
        const p = { x, y, z };
        assert.equal(poseInMap(p, b, sp._floor(x, y, z)), true, `${key} (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`);
        inside++;
      }
      // too high over that same floor (a column where the probe from up there meets the same floor)
      const high = { x, y: floor + DRONE.maxAlt + DRONE.poseAltSlack + 3, z }, under = sp._floor(high.x, high.y, high.z);
      if (Math.abs(under - floor) < 0.01 && ++highs) assert.equal(poseInMap(high, b, under), false, `${key} above the limit at (${x.toFixed(1)}, ${z.toFixed(1)})`);
    }
    for (const p of [{ x: b.maxX + pad + 2, y: 3, z: (b.minZ + b.maxZ) / 2 }, { x: b.minX - pad - 2, y: 3, z: b.minZ },
      { x: (b.minX + b.maxX) / 2, y: 3, z: b.maxZ + pad + 5 }, { x: 999, y: 3, z: -999 }]) {
      assert.equal(poseInMap(p, b, sp._floor(p.x, p.y, p.z)), false, `${key} outside ${JSON.stringify(p)}`);
    }
    assert.ok(inside >= 300 && highs >= 50, `${inside} honest poses, ${highs} too-high poses checked`);
  });
}
