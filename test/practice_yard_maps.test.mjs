// The practice yard on every map (src/practice_yard.js, src/practice_yard_play.js): from every point a blue life can
// start at, the targets stand on walkable ground of the map's main area, with room for a body, in the player's view
// and ahead of it; a walking target's whole walk is free and level; the player does not start against a wall.
// The measuring is test/helpers/yard_audit.mjs (run it with node to print the table).
import test from 'node:test';
import assert from 'node:assert/strict';
import { auditYard } from './helpers/yard_audit.mjs';
import { loadMaps } from './helpers/map_harness.mjs';
import { YARD } from '../src/config_practice.js';
import { FULL_SCORE } from '../src/practice_yard.js';

const { MAP_ORDER, build } = await loadMaps();

for (const key of MAP_ORDER) {
  test(`${key}: the practice yard's targets stand and walk in the open, in view of every start`, () => {
    const rows = auditYard(build(key));
    assert.ok(rows.length >= 6, 'start points: ' + rows.length);
    for (const r of rows) {
      assert.deepEqual(r.faults, [], `${key} ${r.key} (${r.at.join(', ')})`);
      assert.ok(r.posts >= YARD.minPosts, `${key} ${r.key}: ${r.posts} targets`);
      assert.ok(r.free >= YARD.minDist, `${key} ${r.key}: ${r.free.toFixed(1)} m clear ahead`);
    }
    // every drill can be done on every map: all the targets, one that walks, one far enough
    assert.ok(rows.every((r) => r.score >= FULL_SCORE), `${key}: scores ${rows.map((r) => r.score).join(' ')}`);
  });
}
