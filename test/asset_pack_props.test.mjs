// Prop packs per map (src/asset_pack_groups.js MAP_PROPS): every map in MAP_ORDER answers the question, and a
// map that places no loaded prop model says so explicitly instead of being absent. An absent entry is what a
// packs build reads as "nothing to fetch", so a new map could silently ship without its prop pack; a map like
// Central, whose props and planting are all procedural, must instead be a deliberate empty
// entry. No WebGL here: the map registry and the group tables are plain data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_ORDER } from '../src/maps.js';
import { ASSET_PACK_CONFIG } from '../src/asset_pack_format.js';
import { MAP_PROPS, PROP_GROUPS, propGroups } from '../src/asset_pack_groups.js';
import { selectPacks } from '../src/asset_pack_plan.js';

const maps = Object.keys(MAP_PROPS);
const owned = (map) => Object.prototype.hasOwnProperty.call(MAP_PROPS, map);
const keysOf = (map) => (MAP_PROPS[map] || '').split(' ').filter(Boolean);

test('every map in MAP_ORDER has its own MAP_PROPS entry', () => {
  for (const map of MAP_ORDER) assert.ok(owned(map), `${map} has no MAP_PROPS entry`);
});

test('MAP_PROPS lists no map the game does not have', () => {
  for (const map of maps) assert.ok(MAP_ORDER.includes(map), `${map} is in MAP_PROPS but not in MAP_ORDER`);
  assert.equal(new Set(maps).size, maps.length, 'no duplicate group keys: an object has one key per map anyway');
});

// The pack planner keeps its own copy of the map ids (ASSET_PACK_CONFIG.maps); drift there means a map's packs
// are never planned, whatever MAP_PROPS says.
test('the pack planner covers the same maps as the registry', () => {
  assert.deepEqual([...ASSET_PACK_CONFIG.maps].sort(), [...MAP_ORDER].sort());
  for (const map of ASSET_PACK_CONFIG.maps) assert.ok(owned(map), `${map} is a pack map with no MAP_PROPS entry`);
});

test('every group named by a map exists in PROP_GROUPS and resolves to prop model files', () => {
  for (const map of maps) {
    for (const key of keysOf(map)) {
      assert.ok(PROP_GROUPS[key], `${map} asks for group ${key}, which PROP_GROUPS does not have`);
      const paths = propGroups(map).find((g) => g.name === 'props-' + key).paths;
      assert.deepEqual(paths, PROP_GROUPS[key].map((file) => 'props/' + file + '.glb'));
      for (const p of paths) assert.match(p, /^props\/[a-z0-9_]+\.glb$/);
    }
  }
});

// Hillside School loads one prop pack: its scanned classroom furniture and small props (src/school_models.js).
// Its planters, benches, trees and shrubs are still built from geometry.
test('school asks for its own prop pack and nothing else', () => {
  assert.equal(owned('school'), true);
  assert.deepEqual(keysOf('school'), ['school']);
  assert.deepEqual(propGroups('school').map((g) => g.name), ['props-school']);
  const packs = selectPacks({ map: 'school', primary: 'ar', quality: 'high', touch: false });
  assert.deepEqual(packs.filter((name) => name.startsWith('props-')), ['props-school']);
  for (const map of ['oceanpark', 'peak', 'pier']) assert.deepEqual(propGroups(map), [], map + ' fetches no prop pack');
  // Central and Nam Wai build their furniture in code and add the scene pass's small things from two packs only
  for (const map of ['hkcentral', 'namwai']) {
    assert.deepEqual(propGroups(map).map((g) => g.name), ['props-scenekit', 'props-scenestreet'], map);
    assert.deepEqual(propGroups(map, false), [], map + ' asks for no prop pack without packs');
  }
  // Old Town's scanned dressing is a pack-only group: fetched by a packs page, never asked for by the single file
  assert.deepEqual(propGroups('town').map((g) => g.name), ['props-town']);
  assert.deepEqual(propGroups('town', false), [], 'town asks for no prop pack without packs');
});

test('an unknown map fetches no prop pack (a link from an older build)', () => {
  assert.deepEqual(propGroups('freight'), []);
  assert.equal(owned('freight'), false);
});
