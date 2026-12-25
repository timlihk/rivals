// Old Town's photographed dressing: scanned models as a pack-only prop group (src/town_models.js), leaf cards
// on its trees (src/town_trees.js), and glazed casements (src/town_panes.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PACK_ONLY_PROPS, PROP_GROUPS, MAP_PROPS, propGroups, activePropFiles } from '../src/asset_pack_groups.js';
import { embeddedAssetFiles, packAssetPlan } from '../build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test("Old Town's scanned models ship as a pack and never inside the single-file page", () => {
  assert.deepEqual([...PACK_ONLY_PROPS], ['town', 'scenekit', 'scenestreet', 'sceneworks', 'f4trees', 'f4near', 'f4peak', 'f4taxi', 'f4bus', 'f4school', 'f4town', 'f4park', 'village', 'f7peak']);
  assert.equal(MAP_PROPS.town, 'town f4town');
  const files = PROP_GROUPS.town.map((k) => `props/${k}.glb`);
  assert.equal(files.length, 15);
  for (const rel of files) assert.ok(fs.existsSync(path.join(root, 'assets', rel)), 'on disk: ' + rel);
  assert.deepEqual(propGroups('town')[0], { name: 'props-town', paths: files });
  assert.deepEqual(propGroups('town').map((g) => g.name), ['props-town', 'props-f4town']); // and the modelled hatchback (round 6)
  assert.deepEqual(propGroups('town', false), [], 'a page without packs asks for nothing');
  const single = new Set(embeddedAssetFiles(true)), active = new Set(activePropFiles());
  for (const rel of files) {
    assert.equal(single.has(rel), false, 'not embedded: ' + rel);
    assert.equal(active.has(rel), false, 'not an embedded prop: ' + rel);
  }
  const pack = packAssetPlan().find((p) => p.name === 'props-town');
  assert.ok(pack, 'the packs build writes props-town');
  assert.deepEqual([...pack.files].sort(), [...files].sort());
});

test('the other maps keep their prop groups whether or not packs are in use', () => {
  // the School's classroom models are embedded; its modelled coach (round 4) is a pack only
  assert.deepEqual(propGroups('school', false), propGroups('school').filter((g) => g.name === 'props-school'));
  // the Bridge and the Port add the scene pass's pack-only groups; the single-file page asks for the others only
  for (const map of ['bridge', 'port']) {
    const kept = propGroups(map).filter((g) => !PACK_ONLY_PROPS.includes(g.name.slice('props-'.length)));
    assert.deepEqual(propGroups(map, false), kept, map);
    assert.ok(kept.length >= 2, map);
  }
});

test('every model key Old Town places names a file of its pack, and is credited', () => {
  const src = read('src/assets_props.js'), credits = read('CREDITS.md'), used = new Set();
  for (const file of ['src/town_models.js']) for (const m of read(file).matchAll(/'(town_[a-z_]+)'/g)) used.add(m[1]);
  assert.ok(used.size >= 15, 'keys found: ' + used.size);
  for (const key of used) {
    const row = src.match(new RegExp(`\\b${key}: \\['props/(town_[a-z_]+)\\.glb'`));
    assert.ok(row, 'registered in assets_props.js: ' + key);
    assert.ok(PROP_GROUPS.town.includes(row[1]), `${key} -> ${row[1]}.glb is in the town group`);
  }
  for (const k of PROP_GROUPS.town) assert.match(credits, new RegExp('`assets/props/' + k + '\\.glb` \\| [^|]+ \\| https://polyhaven\\.com/a/[A-Za-z0-9_]+ \\| CC0 1\\.0 \\|'), 'credited: ' + k);
  for (const k of ['broad', 'broadn', 'shrub', 'shrubn', 'grass']) {
    assert.ok(credits.includes('`assets/realtown/{full,tablet}/leaves_' + k + '.ktx2`'), 'leaf file credited: ' + k);
    for (const tier of ['full', 'tablet']) assert.ok(fs.existsSync(path.join(root, 'assets/realtown', tier, `leaves_${k}.ktx2`)), `${tier}/leaves_${k}`);
  }
});

test('the scanned leaves are an optional group of the map, drawn with the fine leaf set', async () => {
  const { REAL_MAPS } = await import('../src/real_maps.js');
  assert.deepEqual(REAL_MAPS.town.groups.leaves, ['leaves']);
  assert.ok(REAL_MAPS.town.leaves.length > 0);
  assert.match(read('src/real_hooks.js'), /town: 'fine'/);
});

test('leaf clump sizes are sane', async () => {
  const { TOWN_LEAF } = await import('../src/town_trees.js');
  for (const [name, c] of Object.entries(TOWN_LEAF)) for (const [k, v] of Object.entries(c)) assert.ok(Number.isFinite(v) && v > 0, `${name}.${k}`);
  assert.ok(TOWN_LEAF.column.far < TOWN_LEAF.column.near, 'far cypresses carry fewer clumps');
});

test('the casement panes are breakable, see-through glass', async () => {
  const { isGlassMat, glassSeeThrough } = await import('../src/destruct_glass.js');
  const { casementGlass } = await import('../src/town_panes.js');
  const M = {}, pane = casementGlass(M);
  assert.equal(casementGlass(M), pane, 'one material per map build');
  assert.equal(isGlassMat(pane, M), true, 'registered as breakable glass');
  assert.equal(glassSeeThrough(pane), true, 'a broken pane opens a hole');
  assert.equal(pane.userData.noShadow, true);
});

test('no new dressing collides: the model module adds drawn geometry only', () => {
  const src = read('src/town_models.js') + read('src/town_trees.js') + read('src/town_panes.js');
  assert.doesNotMatch(src, /\b(colliders|addCollider|b\.box\(|solid\(|cover\()/);
});
