// Headland Park spawns open on a lit view: the Blue pavilion's canopy leaves real openings to the sky (the
// baked sky light inside was nil under a closed slab, so the spawn was black), and no pier of the Red shelter
// stands straight in front of a spawn row.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
const { buildCover, heightAt, NONE } = await import('../src/weather_cover.js');
const { OP_SPAWN, OP_ROOFLIGHT } = await import('../src/oceanpark_config.js');

const H = await loadMaps();
const { physics } = H.build('oceanpark');
const A = OP_SPAWN.A, floorY = 15;

test('Blue pavilion: both rooflights are open to the sky, the rest of the canopy still shelters', () => {
  const cover = buildCover({ minX: A.x0 - 2, maxX: A.x1 + 2, minZ: A.z0 - 2, maxZ: A.z1 + 2 }, physics.solids, 0.25, 0);
  const open = (x, z) => { const h = heightAt(cover, x, z); return h === NONE || h < floorY + 1; };
  let cells = 0, sky = 0;
  for (let x = A.x0 + 0.5; x < A.x1; x += 0.25) for (let z = A.z0 + 0.5; z < A.z1; z += 0.25) { cells++; if (open(x, z)) sky++; }
  assert.ok(sky / cells > 0.3 && sky / cells < 0.65, `open share of the canopy ${(sky / cells).toFixed(2)}`);
  for (const [z0, z1] of OP_ROOFLIGHT.z) {
    assert.ok(z1 - z0 >= 2.5, 'an opening is wide enough to survive the light bake (0.75 m voxels on both sides)');
    assert.ok(open((A.x0 + A.x1) / 2, A.z0 + (z0 + z1) / 2), 'opening is open');
  }
  assert.ok(!open(A.x0 + 0.6, (A.z0 + A.z1) / 2), 'the rear strip is roofed');
  assert.ok(!open((A.x0 + A.x1) / 2, A.z0 + (OP_ROOFLIGHT.z[0][1] + OP_ROOFLIGHT.z[1][0]) / 2), 'the middle strip is roofed');
});

test('Red shelter: every front pier stands clear of the spawn rows', () => {
  for (const pz of OP_SPAWN.shelterPiersB) {
    for (const sz of OP_SPAWN.rowsB.z) assert.ok(Math.abs(pz - sz) >= 1.2, `pier z ${pz} against spawn row z ${sz}`);
    assert.ok(pz > OP_SPAWN.shelterB.z0 && pz < OP_SPAWN.shelterB.z1);
  }
});
