// Golden nav grid: every map's graph (nodes, links with costs and jump flags, cells, components, main
// area), ~200 seeded findPath queries, the other public queries and a patch/restore round must match the
// digests recorded from the object-graph layout (test/fixtures/nav_golden.json, tools/nav-golden.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadMaps } from './helpers/map_harness.mjs';
import { mapDigest } from './helpers/nav_digest.mjs';

const GOLD = JSON.parse(fs.readFileSync(new URL('./fixtures/nav_golden.json', import.meta.url), 'utf8'));
const H = await loadMaps();

test('the fixture covers every map in MAP_ORDER', () => {
  assert.deepEqual(Object.keys(GOLD).sort(), H.MAP_ORDER.slice().sort());
});

for (const key of H.MAP_ORDER) {
  test(`${key}: nav graph, paths, queries and patches match the golden digests`, () => {
    const d = mapDigest(H, key), g = GOLD[key];
    assert.deepEqual(d.graph, g.graph, `${key} graph`);
    assert.deepEqual(d.queries, g.queries, `${key} findPath queries`);
    assert.equal(d.api, g.api, `${key} nodeAt / randomNear / randomSpot / findCover / findPeek / levelsAt`);
    assert.deepEqual(d.patch, g.patch, `${key} patch / restore / routeCritical`);
    if (!d.patch.none) assert.ok(d.patch.restores && d.patch.routeRestores, `${key} restore() rebuilds the grid as built`);
  });
}
