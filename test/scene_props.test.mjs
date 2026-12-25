// Scene pass (src/scene_props.js and the four maps' scene modules): the tier rule, the local frame, and that every
// model a map's module names is in a pack that map fetches, is a file on disk, is credited, and is never embedded.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({
  resolve: (spec, ctx, next) => (/\.(glb|hdr|bin|jpe?g|png|webp)$/.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url.startsWith('stub:') ? { format: 'module', source: 'export default "";', shortCircuit: true } : next(url, ctx)),
});
const { sceneLevel, frameAt, sceneProp, SCENE_PROP } = await import('../src/scene_props.js');
const { PROP_GROUPS, PACK_ONLY_PROPS, MAP_PROPS, activePropFiles } = await import('../src/asset_pack_groups.js');

const read = (rel) => fs.readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
const MODULES = { hkcentral: 'src/hk_scene.js', port: 'src/port_scene.js', bridge: 'src/bridge_scene.js', namwai: 'src/namwai_scene.js' };
const SHARED = ['cardboard_box', 'trashbag', 'sc_crate_b', 'sc_handtruck'];   // placed by the helpers of scene_props.js

test('nothing is placed on Low and Medium; the tablet gets level 1, High and Ultra everything', () => {
  assert.deepEqual(['low', 'tablet', 'medium', 'high', 'ultra', undefined].map((q) => sceneLevel(q)), [0, 1, 0, 2, 2, 0]);
  const b = { add() { throw new Error('placed'); } };
  globalThis.__game = { qualityLevel: 'medium' };
  assert.equal(sceneProp(b, 'sc_planter', 0, 0, 0), false);
  globalThis.__game = { qualityLevel: 'tablet' };
  assert.equal(sceneProp(b, 'sc_planter', 0, 0, 0, { level: 2 }), false, 'a level-2 piece is not for the tablet');
  globalThis.__game = { qualityLevel: 'high' };
  assert.equal(sceneProp(b, 'sc_planter', 0, 0, 0), false, 'a model that has not loaded is not placed');
  delete globalThis.__game;
});

test('the local frame turns like the builders do (x forward, turned by ry about the vertical)', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ~ ${b}`);
  const at = frameAt(10, 20, 0);
  assert.deepEqual(at(1, 2), [11, 22]);
  const [x, z] = frameAt(10, 20, Math.PI / 2)(1, 0);       // a quarter turn: local +x points to -z
  near(x, 10); near(z, 19);
  assert.ok(SCENE_PROP.box.h > 0.2 && SCENE_PROP.box.h < 0.5);
});

test('every model a map places is in a pack-only group that map fetches, on disk and credited', () => {
  const credits = read('CREDITS.md'), embedded = new Set(activePropFiles());
  for (const [map, file] of Object.entries(MODULES)) {
    const groups = MAP_PROPS[map].split(' ').filter((g) => PACK_ONLY_PROPS.includes(g));
    const have = new Set(groups.flatMap((g) => PROP_GROUPS[g]));
    const named = new Set([...read(file).matchAll(/'(sc_[a-z_0-9]+|pot_plant|cardboard_box|trashbag)'/g)].map((m) => m[1]).concat(SHARED));
    assert.ok(named.size > SHARED.length, map + ' places models of its own');
    for (const key of named) {
      assert.ok(have.has(key), `${map}: ${key} is in none of ${groups.join(', ')}`);
      assert.ok(fs.existsSync(new URL(`../assets/props/${key}.glb`, import.meta.url)), key + ' on disk');
      assert.ok(credits.includes('`assets/props/' + key + '.glb`'), key + ' credited in CREDITS.md');
      if (key.startsWith('sc_')) assert.equal(embedded.has(`props/${key}.glb`), false, key + ' stays out of the single file');
    }
  }
});

test('every scanned scene file is used by a group, and the modules add no collider call', () => {
  const grouped = new Set(['scenekit', 'scenestreet', 'sceneworks', 'village'].flatMap((g) => PROP_GROUPS[g]));
  for (const f of fs.readdirSync(new URL('../assets/props/', import.meta.url)).filter((n) => n.startsWith('sc_'))) assert.ok(grouped.has(f.replace('.glb', '')), f);
  for (const file of [...Object.values(MODULES), 'src/scene_props.js']) assert.equal(/\.box\(|colliders\.push|addCollider/.test(read(file)), false, file + ' adds no collider');
});
