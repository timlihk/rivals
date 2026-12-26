// Headland Park: the furnished station hall (parked cabins are cover inside the hall and block no doorway or
// gate) and the lawns' turf mask (lawn cells only, worn round what stands on them, paths on lawn).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
const { parkedCabins } = await import('../src/oceanpark_station_hall.js');
const { stationHall } = await import('../src/oceanpark_station.js');
const { parkLawnAt } = await import('../src/oceanpark_terrain.js');
const { turfMaskData, turfMaskAt } = await import('../src/turf.js');
const { OP_HALL, OP_STATION, OP_TURF, OP_RIDES, OP_SPAWN } = await import('../src/oceanpark_config.js');
const { OP_PLAY } = await import('../assets/maps/hk_oceanpark/oceanpark_data.js');

test('hall: the parked cabins stand inside the hall, clear of the doors, gates, machinery pens and columns', async () => {
  const H = stationHall(), S = OP_STATION, [w, , d] = OP_RIDES.gondola.cabin, cabins = parkedCabins(H);
  assert.equal(cabins.length, OP_HALL.parked.length);
  const Hm = await loadMaps(), { physics } = Hm.build('oceanpark');
  for (const c of cabins) {
    assert.ok(c.x - w > H.x0 && c.x + w < H.x1 && c.z - d > H.z0 && c.z + d < H.z1, 'inside the hall');
    assert.ok(c.z < S.bayZ[0] - 2 || c.x > 81.7 + 1 && c.x < 91.6 - 1, 'in the lane between the pens or north of them');
    assert.ok(c.z + d < S.coreZ0, 'north of the Red spawn bay');
    for (const [x, z] of S.columns) assert.ok(Math.hypot(c.x - x, c.z - z) > 1.6, 'a body passes between cabin and column');
    const solid = physics.solids.find((s) => Math.abs((s.minX + s.maxX) / 2 - c.x) < 0.01 && Math.abs((s.minZ + s.maxZ) / 2 - c.z) < 0.01 && Math.abs(s.minY - H.y) < 0.01 && s.maxY < H.y + 3);
    assert.ok(solid && !solid.bulletPass, 'the cabin is solid cover');
  }
  assert.ok(OP_SPAWN.B, 'spawn bay present');
});

test('turf: the mask covers lawn cells only, wears round what stands on the lawn, and its paths lie on lawn', async () => {
  const Hm = await loadMaps(), { physics } = Hm.build('oceanpark');
  const m = turfMaskData({ bounds: OP_PLAY, turfAt: parkLawnAt, solids: physics.solids, paths: OP_TURF.paths });
  assert.ok(m.turf > 500, `lawn texels ${m.turf}`);
  let lawn = 0, off = 0;
  for (let x = OP_PLAY.minX + 1; x < OP_PLAY.maxX; x += 3.1) for (let z = OP_PLAY.minZ + 1; z < OP_PLAY.maxZ; z += 3.1) {
    const y = parkLawnAt(x, z), s = turfMaskAt(m, x, z);
    if (y === null) { off++; continue; }
    lawn++;
    assert.ok(Math.abs(s.y - y) < 0.06, `mask height at ${x},${z}: ${s.y} vs ${y}`);
  }
  assert.ok(lawn > 50 && off > 50);
  for (const [x0, z0, x1, z1] of OP_TURF.paths) {
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    assert.notEqual(parkLawnAt(mx, mz), null, `path middle ${mx},${mz} is on lawn`);
    assert.ok(turfMaskAt(m, mx, mz).worn > 0.6, 'the path is trodden');
  }
});
