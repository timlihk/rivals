// Scanned-surface pipeline per map: the registry (src/real_maps.js), pack names per map, the page switch, the
// shared tools (tools/real-assets.mjs, tools/real-shots.mjs) and the per-map CREDITS sections.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { REAL_MAPS, REAL_SURFACES, REAL_SURFACE_KEYS, realMap, mapSurfaceKeys, surfaceSpec, surfaceMean, realExpect, realEnabled, REAL_CODEC } from '../src/real_maps.js';
import { realPackNames, realPackName, parseRealPack, realAsset, realGroupFiles, REAL_TIERS } from '../src/peak_real_packs.js';
import { selectPacks } from '../src/asset_pack_plan.js';
import { ASSET_PACK_CONFIG } from '../src/asset_pack_format.js';
import { metaModule } from '../tools/real-assets.mjs';
import { TOOL_MAPS } from '../tools/real/maps.mjs';
import { REAL_VIEWS } from '../tools/real/views.mjs';
import { readyExpr } from '../tools/real-shots.mjs';
import { REAL_HOOKS } from '../src/real_hooks.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

test('real maps: every registered map is a pack map, with its tool entry, views and a matching folder', () => {
  for (const [map, e] of Object.entries(REAL_MAPS)) {
    assert.ok(ASSET_PACK_CONFIG.maps.includes(map), map);
    assert.equal(TOOL_MAPS[map]?.dir, e.dir, map + ' tool dir');
    assert.ok(REAL_VIEWS[map] && Object.keys(REAL_VIEWS[map]).length >= 6, map + ' views');
    assert.match(e.prefix, /^real(-[a-z]+)?$/);
    assert.equal(e.prefix === 'real', map === 'peak', 'only the pilot keeps the bare prefix');
    for (const keys of Object.values(e.groups)) for (const k of keys) {
      assert.ok(k === 'sky' || k === 'leaves' || Object.hasOwn(e.surfaces, k), `${map}: group key ${k}`);
    }
    for (const k of Object.keys(e.surfaces)) assert.ok(Object.values(e.groups).flat().includes(k), `${map}: ${k} is in a group`);
    if (Object.values(e.groups).flat().includes('sky')) assert.ok(REAL_HOOKS[map]?.sky, map + ' sky hook');
  }
  assert.equal(realMap('nope'), null);
  assert.equal(realMap('toString'), null);
});

test('real maps: surface keys are unique across maps and resolve to their spec and measured mean', () => {
  assert.equal(new Set(REAL_SURFACE_KEYS).size, REAL_SURFACE_KEYS.length);
  for (const key of REAL_SURFACE_KEYS) {
    const { map, spec } = REAL_SURFACES[key];
    assert.equal(surfaceSpec(key), spec);
    assert.ok(mapSurfaceKeys(map).includes(key));
    assert.equal(surfaceMean(key)?.length, 3, key + ' measured mean');
  }
  assert.throws(() => surfaceSpec('marble'));
  assert.deepEqual(mapSurfaceKeys('peak'), ['rock', 'granite', 'masonry', 'concrete', 'asphalt', 'walk', 'litter', 'bark']);
});

test('real maps: the Peak keeps its pilot pack names; other maps carry the map in theirs', () => {
  assert.deepEqual(realPackNames('peak', 'full'), ['real-full-sky', 'real-full-ground', 'real-full-walls', 'real-full-flora']);
  assert.deepEqual(parseRealPack('real-tablet-ground'), { map: 'peak', tier: 'tablet', group: 'ground' });
  for (const map of Object.keys(REAL_MAPS)) for (const tier of REAL_TIERS) for (const name of realPackNames(map, tier)) {
    assert.match(name, ASSET_PACK_CONFIG.packNameRe);
    assert.ok(name.length <= ASSET_PACK_CONFIG.maxPackNameLength);
    const p = parseRealPack(name);
    assert.equal(p.map, map); assert.equal(p.tier, tier);
    assert.equal(realPackName(tier, p.group, map), name);
    assert.notEqual(name, REAL_CODEC);
  }
  assert.equal(parseRealPack('real-mars-full-walls'), null);
  assert.equal(parseRealPack('real-codec'), null);
});

test('real maps: a map fetches only its own scan packs, never on low', () => {
  for (const map of ASSET_PACK_CONFIG.maps) {
    const mine = realPackNames(map, 'full');
    const high = selectPacks({ map, quality: 'high' }).filter((n) => n.startsWith('real-'));
    assert.deepEqual(high, mine, map);
    assert.ok(!selectPacks({ map, quality: 'low' }).some((n) => n.startsWith('real-')), map + ' low');
    assert.deepEqual(selectPacks({ map, quality: 'tablet' }).filter((n) => n.startsWith('real-')), realPackNames(map, 'tablet'));
  }
});

test('real maps: asset paths carry the map folder, and a group lists only its keys', () => {
  assert.deepEqual(realAsset('peakreal/full/rock_col.ktx2'), { dir: 'peakreal', tier: 'full', key: 'rock', channel: 'col', ext: 'ktx2', file: 'peakreal/full/rock_col.ktx2' });
  assert.equal(realAsset('../x/full/a.ktx2'), null);
  const listing = ['rock_col.ktx2', 'rock_nor.ktx2', 'sky.ktx2', 'granite_orh.ktx2'];
  assert.deepEqual(realGroupFiles('full', 'ground', listing, 'peak'), ['peakreal/full/granite_orh.ktx2', 'peakreal/full/rock_col.ktx2', 'peakreal/full/rock_nor.ktx2']);
  assert.deepEqual(realGroupFiles('full', 'sky', listing), ['peakreal/full/sky.ktx2']);
});

test('real maps: ?real=0 and the pilot ?peakreal=0 both turn every scan off', () => {
  assert.equal(realEnabled(''), true);
  assert.equal(realEnabled('?q=high'), true);
  assert.equal(realEnabled('?real=0'), false);
  assert.equal(realEnabled('?q=high&peakreal=0'), false);
  assert.equal(realEnabled('?real=1'), true);
});

test('real maps: the shared asset tool writes the Peak meta module byte for byte as before', () => {
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/peakreal/peakreal.json'), 'utf8'));
  assert.equal(metaModule(meta, { map: 'peak', name: 'PEAK_REAL_META' }), fs.readFileSync(path.join(ROOT, 'src/peak_real_meta.js'), 'utf8'));
  for (const [map, t] of Object.entries(TOOL_MAPS)) {
    if (!t.meta) continue; // sky-only maps: assets/real_skies.json, test/photo_sky.test.mjs
    const file = path.join(ROOT, 'assets', t.dir, t.dir + '.json');
    if (!fs.existsSync(file)) continue;
    const m = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(metaModule(m, { map, name: t.metaName }), fs.readFileSync(path.join(ROOT, 'src', t.meta), 'utf8'), map + ' meta module current');
  }
});

test('real maps: the shots tool waits for every scan of the map it opens', () => {
  const e = realExpect('peak');
  assert.deepEqual(e, { surfaces: 8, sky: true, leaves: true });
  const x = readyExpr('peak');
  assert.match(x, /s\.surfaces\.length >= 8/);
  assert.match(x, /s\.sky/);
  assert.match(x, /s\.leaves/);
  assert.match(readyExpr('bridge'), /s\.surfaces\.length >= 5 && s\.sky\)/);
  assert.match(readyExpr('pier'), /s\.surfaces\.length >= 6 && s\.sky\)/);
  assert.equal(readyExpr('nope'), 'true');
});

test('real maps: CREDITS.md has one "Scanned surfaces: <map>" section per map', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'CREDITS.md'), 'utf8');
  const titles = [...doc.matchAll(/^## Scanned surfaces: (.+)$/gm)].map((m) => m[1]);
  assert.equal(titles.length, Object.keys(REAL_MAPS).length);
  assert.ok(titles.includes('The Peak'));
});
