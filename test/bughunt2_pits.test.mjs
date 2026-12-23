// Bughunt2: no map has a narrow pit next to its walkable area that a player can drop into and never climb out
// of. Found by tools/bughunt2-walk.mjs and tools/bughunt2-trench.mjs on The Peak: the slot between the hairpin
// ramp's retaining wall and the Peak Garden terrace (x -76..-62, z 36..36.8, 4-8 m deep), and the strip between
// the tram gorge blocker and the East Ridge Terrace (x 61.95..64, z -36..-26, 16 m deep; a fall from the terrace
// leaves 19 hp and no way out).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { trenchCells, clusters, topGrid, escapes } from './helpers/trench_scan.mjs';
import { PLAYER } from '../src/config.js';

const H = await loadMaps();

// trench cells a standing player fits into (narrower slots cannot be fallen into) and cannot climb out of: no
// way back to the main walkable area over steps no higher than a mantle (2.1 m; src/move_vault.js)
function pits(key) {
  const w = H.build(key), grid = topGrid(w.physics, w.map.bounds);
  const cells = trenchCells(w.physics, w.map.bounds, { drop: 2, width: 1.2, nav: w.nav, grid })
    .filter((c) => w.physics.boxFree(c.x, c.floor + 0.05, c.z, PLAYER.radius, PLAYER.height));
  return clusters(cells).filter((c) => !escapes(grid, w.nav, (c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2));
}

for (const key of H.MAP_ORDER) {
  test(`${key}: no pit beside the walkable area that a player can fall into and not leave`, () => {
    const found = pits(key);
    assert.deepEqual(found.map((c) => `x ${c.minX}..${c.maxX} z ${c.minZ}..${c.maxZ} floor ${c.floor} rim ${c.rim}`), []);
  });
}

// a body at (x, z) stands on the fill at least minTop high, or there is no room for it at the sub-floor
function closed(w, x, z, minTop) {
  const top = w.physics.groundY(x, 60, z);
  return top >= minTop || !w.physics.boxFree(x, 0.05, z, PLAYER.radius, PLAYER.height);
}

test('peak: the slot between the hairpin ramp and the Peak Garden terrace is filled', () => {
  const w = H.build('peak');
  for (const x of [-75.5, -69, -62.5]) assert.ok(closed(w, x, 36.4, 3.9), `(${x}, 36.4) open to the sub-floor`);
});

test('peak: the strip between the tram gorge blocker and the East Ridge Terrace is closed', () => {
  const w = H.build('peak');
  for (const z of [-35.5, -31, -26.5]) assert.ok(closed(w, 63, z, 16), `(63, ${z}) open to the sub-floor`);
});

// GEO-oceanpark: the 1 m slot between the side of the stair up to level 5 (x -79.6..-73.3, z 2.0..5.2) and the
// retaining wall at z 1 was a dead end a bot once stuck in (-74.5, 15.9, 1.66); a raised planter fills it.
test('oceanpark: the slot beside the level-5 stair at z 1..2 is filled by a planter', () => {
  const w = H.build('oceanpark');
  for (const x of [-79, -76.5, -74.5, -73.6]) {
    assert.ok(w.physics.groundY(x, 30, 1.5) >= 15.85, `(${x}, 1.5) still open down to the level-4 terrace`);
    assert.ok(!w.physics.boxFree(x, 15.05, 1.5, PLAYER.radius, PLAYER.height), `a player fits into the slot at x ${x}`);
  }
});
