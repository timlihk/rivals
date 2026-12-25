// Nam Wai scanned surfaces and village props (src/namwai_real*.js, src/namwai_village.js): packs, which bodies
// sample which scan, the shader text the hook adds, and the fallbacks without the pack.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { selectPacks } from '../src/asset_pack_plan.js';
import { ASSET_PACK_CONFIG } from '../src/asset_pack_format.js';
import { PROP_GROUPS, PACK_ONLY_PROPS, MAP_PROPS } from '../src/asset_pack_groups.js';
import { realGroupFiles, realPackNames, REAL_TIERS } from '../src/peak_real_packs.js';
import { realMap, mapSurfaceKeys } from '../src/real_maps.js';
import { NW_REAL_GROUPS, NW_SURFACES, NW_REAL_KINDS } from '../src/namwai_real_config.js';
import { nwRealKeys, nwRealPatch } from '../src/namwai_real.js';
import { NAMWAI_REAL_META } from '../src/namwai_real_meta.js';
import { bodies } from '../src/namwai_surface.js';
import '../src/namwai_pack.js';
import { villageBike, villageAC, villageBay } from '../src/namwai_village.js';
import { VILLAGE_KEYS } from '../src/scene_props.js';
import { CREDITS } from '../src/credits_data.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const MIB = 1024 * 1024;
const dirFiles = (tier) => fs.readdirSync(path.join(ROOT, 'assets/realnamwai', tier));
const groupBytes = (tier, group) => realGroupFiles(tier, group, dirFiles(tier), 'namwai')
  .reduce((sum, f) => sum + fs.statSync(path.join(ROOT, 'assets', f)).size, 0);

test('namwai real: Nam Wai asks for its scan packs by tier, never on low, and no other map does', () => {
  const high = selectPacks({ map: 'namwai', quality: 'high' });
  const tablet = selectPacks({ map: 'namwai', quality: 'tablet' });
  for (const n of realPackNames('namwai', 'full')) assert.ok(high.includes(n), n);
  for (const n of realPackNames('namwai', 'tablet')) assert.ok(tablet.includes(n), n);
  assert.ok(!selectPacks({ map: 'namwai', quality: 'low' }).some((n) => n.startsWith('real-')));
  for (const map of ASSET_PACK_CONFIG.maps.filter((m) => m !== 'namwai')) {
    assert.ok(!selectPacks({ map, quality: 'high' }).some((n) => n.startsWith('real-namwai-')), map);
  }
});

test('namwai real: every surface has its three maps in both tiers and each pack fits', () => {
  for (const tier of REAL_TIERS) {
    const files = dirFiles(tier);
    for (const key of Object.keys(NW_SURFACES)) for (const ch of ['col', 'nor', 'orh']) assert.ok(files.includes(`${key}_${ch}.ktx2`), `${tier}/${key}_${ch}`);
    for (const group of Object.keys(NW_REAL_GROUPS)) {
      assert.ok(groupBytes(tier, group) > 0, tier + ' ' + group);
      assert.ok(groupBytes(tier, group) < Math.min(25 * MIB, ASSET_PACK_CONFIG.maxPackBytes), tier + ' ' + group);
    }
  }
});

test('namwai real: each scan is a detail over the procedural colour, measured, credited and sampled by a body', () => {
  assert.deepEqual(mapSurfaceKeys('namwai').sort(), Object.keys(NW_SURFACES).sort());
  assert.equal(realMap('namwai').prefix, 'real-namwai');
  assert.ok(realMap('namwai').groups.sky && realMap('namwai').groups.leaves, 'the sky and the leaves stay');
  const credited = JSON.stringify(CREDITS);
  for (const [k, s] of Object.entries(NW_SURFACES)) {
    assert.deepEqual(s.mean, [1, 1, 1], k + ': a ratio, so every finish keeps its mean colour');
    assert.ok(s.detail > 0 && s.detail <= 1 && s.rk >= 0 && s.rk <= 1, k);
    assert.equal(NAMWAI_REAL_META.surfaces[k].meanCol.length, 3, k + ' measured');
    assert.ok(Object.values(NW_REAL_KINDS).flat().includes(k), k + ' is sampled');
    assert.ok(credited.includes(`assets/realnamwai/{full,tablet}/${k}_col.ktx2`), k + ' credited');
  }
  for (const keys of Object.values(NW_REAL_KINDS)) assert.equal(keys.length, 1, 'one scan per body (texture units on tablets)');
});

test('namwai real: the snippets are guarded, so an unhooked body compiles what it compiled before', () => {
  for (const [kind, keys] of Object.entries(NW_REAL_KINDS)) {
    assert.deepEqual(nwRealKeys(kind), keys);
    for (const k of keys) {
      const body = bodies[kind];
      assert.ok(body.includes('#ifdef PK_REAL_' + k), kind + ' carries ' + k);
      // every use of the scan sits between its #ifdef and #endif
      const outside = body.replace(new RegExp('#ifdef PK_REAL_' + k + '[\\s\\S]*?#endif', 'g'), '');
      assert.ok(!outside.includes('pk' + k) && !outside.includes('NR_AT_'), kind + ': ' + k + ' used outside its guard');
      assert.ok(!outside.includes('nrLay') && !outside.includes('nrNrm'), kind);
    }
  }
  assert.deepEqual(nwRealKeys('roof'), []);
  assert.deepEqual(nwRealKeys('constructor'), []);
});

test('namwai real: the hook defines the guard, declares the samplers and adds the relief once', () => {
  const fs0 = '#include <common>\nvoid main(){vec2 nwStPert=V2(0.);\n#include <emissivemap_fragment>\n}';
  const out = nwRealPatch(fs0, ['nwgrass']);
  assert.ok(out.includes('#define PK_REAL_nwgrass'));
  assert.ok(out.includes('pknwgrassHex'));
  assert.ok(out.includes('uniform float pknwgrass_on') || /pknwgrass_on/.test(out));
  assert.equal(out.split('nrRv').length - 1, 2);
  assert.throws(() => nwRealPatch('void main(){}', ['nwgrass']), /changed shape/);
  // the tablet's program fetches the albedo only and leaves the body's roughness alone
  const lite = nwRealPatch(fs0, ['nwgrass'], true);
  assert.ok(lite.includes('#define NR_AT_nwgrass nrLitenwgrass') && lite.includes('pknwgrassRk=0.0'));
  assert.ok(out.includes('#define NR_AT_nwgrass pknwgrassAt'));
});

test('namwai village: the scanned props ride in their own pack-only group and fall back without it', () => {
  assert.ok(PACK_ONLY_PROPS.includes('village'));
  assert.ok(MAP_PROPS.namwai.split(' ').includes('village'));
  for (const f of PROP_GROUPS.village) assert.ok(fs.existsSync(path.join(ROOT, 'assets/props', f + '.glb')), f);
  assert.deepEqual([...PROP_GROUPS.village], ['sc_village'], 'one file, one material: the village merges into one mesh a square');
  for (const k of VILLAGE_KEYS) assert.ok(k.startsWith('sc_'), k + ' is flagged as a scene prop');
  for (const [map, groups] of Object.entries(MAP_PROPS)) if (map !== 'namwai') assert.ok(!groups.split(' ').includes('village'), map);
  // no pack (node: nothing is loaded): each helper says so and the caller draws what it drew before
  const b = { add() { throw new Error('nothing may be placed'); } };
  const F = { ox: 0, oz: 0, tx: 1, tz: 0, nx: 0, nz: 1, len: 6 };
  assert.equal(villageBike(b, 0, 0, 0, 0, 1), false);
  assert.equal(villageAC(b, F, 1, 3, { w: 0.8, h: 0.5, d: 0.3, out: 0 }, 1, { n: 0 }), false);
  for (const kind of ['shelf', 'bench', 'gas', 'sacks', 'crates']) assert.equal(villageBay(b, F, kind, 1, 1, 0, [0.4, 0.8]), false, kind);
});

test('nam wai village: without the pack the condenser hooks decline, so the drawn boxes stay', async () => {
  const { villageSplit, villageAC, VILLAGE } = await import('../src/namwai_village.js');
  const F = { x: 0, z: 0, dx: 1, dz: 0, nx: 0, nz: 1, len: 5, i: 0 };
  assert.equal(villageSplit({}, F, 2, 3, { w: 0.8, h: 0.55, d: 0.3, out: 0.02 }, 7), false);
  assert.equal(villageAC({}, F, 2, 3, { w: 0.7, h: 0.45, d: 0.4, out: 0.02 }, 7, { n: 0 }), false);
  assert.ok(VILLAGE.ac.high >= 60 && VILLAGE.ac.tablet <= 20, 'High: every window unit (60 on the map) may be a scan; the tablet keeps a few');
});
