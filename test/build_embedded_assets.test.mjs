// Guard embedded and packed assets: every asset referenced by any map in MAP_ORDER must be present
// in both single-file and --packs builds; unused prop GLBs and unused photographed skies stay on disk
// in assets/ but are omitted from build output, and procedural-sky maps never schedule sky decodes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { registerHooks } from 'node:module';
import { embeddedAssetFiles, packAssetPlan } from '../build.mjs';
import {
  MAP_PHOTOS, MAP_PROPS, PHOTO_CHANNELS, PROCEDURAL_SKY_MAPS, PROP_GROUPS, activePropFiles, activeSkyKeys, propGroups, skyOf,
  PACK_ONLY_PROPS,
} from '../src/asset_pack_groups.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// (the rubbish bag left this list on 2026-12-24: the scene pass packs it in `props-scenekit`, still not embedded)
const UNUSED_PROPS = ['buoy', 'lifebuoy', 'rock', 'shrub', 'weed', 'wine_barrel'];
const UNUSED_SKIES = ['freight', 'pier', 'bridge'];

registerHooks({
  resolve: (spec, ctx, next) => (/\.(glb|hdr|bin|jpe?g|png|webp)$/.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => {
    if (url.startsWith('stub:')) return { format: 'module', source: 'export default "";', shortCircuit: true };
    if (url.endsWith('.json')) {
      const text = fs.readFileSync(new URL(url), 'utf8');
      return { format: 'module', source: 'export default ' + text + ';', shortCircuit: true };
    }
    return next(url, ctx);
  },
});

test('every asset referenced by MAP_ORDER is present in single-file and packs build outputs and on disk', async () => {
  const { MAPS, MAP_ORDER } = await import('../src/maps.js');
  const { DAYLIGHT } = await import('../src/pier_sky.js');
  const { PLATE_LOOKS } = await import('../src/sky.js');
  const skySrc = fs.readFileSync(path.join(root, 'src/sky.js'), 'utf8');
  const procSkyMatch = skySrc.match(/const PROC_SKY = \{([^}]+)\}/);
  const procSkyKeys = new Set((procSkyMatch ? procSkyMatch[1] : '').match(/[a-z0-9_]+(?=:)/g) || []);

  const single = new Set(embeddedAssetFiles(true));
  const packs = new Map(packAssetPlan().map(p => [p.name, new Set(p.files)]));

  for (const rel of single) {
    assert.equal(fs.existsSync(path.join(root, 'assets', rel)), true, `missing embedded asset on disk: ${rel}`);
  }
  for (const spec of packAssetPlan()) {
    for (const rel of spec.files) {
      assert.equal(fs.existsSync(path.join(root, 'assets', spec.subdir, rel)), true, `missing pack asset on disk: ${spec.subdir}/${rel}`);
    }
  }

  for (const map of MAP_ORDER) {
    // 1. Photos
    for (const key of (MAP_PHOTOS[map] || '').split(' ').filter(Boolean)) {
      for (const ch of Object.keys(PHOTO_CHANNELS)) {
        const f = `tex/${key}_${ch}.webp`;
        assert.ok(single.has(f), `${map} needs ${f} in single-file build`);
      }
      assert.ok(single.has(`tablet/tex/${key}_nor.webp`), `${map} needs tablet/tex/${key}_nor.webp`);
    }
    // 2. Props
    const embeddedProps = new Set(Object.keys(PROP_GROUPS).filter((k) => !PACK_ONLY_PROPS.includes(k) && Object.values(MAP_PROPS).some((s) => s.split(' ').includes(k)))
      .flatMap((k) => PROP_GROUPS[k].map((f) => `props/${f}.glb`)));
    for (const g of propGroups(map)) {
      assert.ok(packs.has(g.name), `${map} needs pack ${g.name}`);
      for (const p of g.paths) {
        // a pack-only group (Old Town's scanned dressing) must stay out of the single file, which is near its budget
        // (a file an embedded group also lists, such as the cardboard box, is in the single file through that group)
        if (PACK_ONLY_PROPS.includes(g.name.slice('props-'.length))) assert.equal(single.has(p), embeddedProps.has(p), `${p} is pack only`);
        else assert.ok(single.has(p), `${map} needs ${p} in single-file build`);
        assert.ok(packs.get(g.name).has(p), `${map} needs ${p} in pack ${g.name}`);
      }
    }
    // 3. Sky: procedural maps must truly hit DAYLIGHT / PROC_SKY / PLATE_LOOKS; non-procedural maps must ship sky assets
    const env = MAPS[map].env;
    const isProcedural = !!(DAYLIGHT[map] || procSkyKeys.has(env) || PLATE_LOOKS[env]);
    if (PROCEDURAL_SKY_MAPS.includes(map)) {
      assert.equal(isProcedural, true, `${map} is in PROCEDURAL_SKY_MAPS but sky.js does not have a procedural sky for it`);
    } else {
      const k = skyOf(map);
      assert.ok(single.has(`sky/${k}.webp`), `${map} needs sky/${k}.webp in single-file build`);
      assert.ok(single.has(`tablet/sky/${k}.webp`), `${map} needs tablet/sky/${k}.webp in single-file build`);
      assert.ok(packs.has(`sky-full-${k}`), `${map} needs pack sky-full-${k}`);
      assert.ok(packs.has(`sky-tablet-${k}`), `${map} needs pack sky-tablet-${k}`);
    }
  }
});

test('unused prop GLBs and unused photographed skies stay on disk but are excluded from builds', () => {
  const single = new Set(embeddedAssetFiles(true));
  const packNames = new Set(packAssetPlan().map(p => p.name));
  const packFiles = new Set(packAssetPlan().flatMap(p => p.files));

  for (const prop of UNUSED_PROPS) {
    const rel = `props/${prop}.glb`;
    assert.equal(fs.existsSync(path.join(root, 'assets', rel)), true, `source file must stay in repo: assets/${rel}`);
    assert.equal(single.has(rel), false, `unused prop must not be embedded: ${rel}`);
    assert.equal(packFiles.has(rel), false, `unused prop must not be packed: ${rel}`);
  }
  assert.equal(single.has('props/trashbag.glb'), false, 'the rubbish bag is packed only');
  for (const group of ['dock', 'wine', 'weed', 'clutter']) {
    assert.equal(packNames.has('props-' + group), false, `unused prop pack must not be built: props-${group}`);
  }
  assert.deepEqual(activeSkyKeys(), []);
  for (const sky of UNUSED_SKIES) {
    assert.equal(fs.existsSync(path.join(root, 'assets', 'sky', `${sky}.webp`)), true, `source sky must stay in repo: sky/${sky}.webp`);
    assert.equal(fs.existsSync(path.join(root, 'assets', 'tablet', 'sky', `${sky}.webp`)), true, `source tablet sky must stay in repo: tablet/sky/${sky}.webp`);
    assert.equal(single.has(`sky/${sky}.webp`), false, `unused sky must not be embedded: sky/${sky}.webp`);
    assert.equal(single.has(`tablet/sky/${sky}.webp`), false, `unused tablet sky must not be embedded: tablet/sky/${sky}.webp`);
    assert.equal(packNames.has(`sky-full-${sky}`), false);
    assert.equal(packNames.has(`sky-tablet-${sky}`), false);
  }
  // Active prop files match the exact union of MAP_PROPS groups.
  const expectedProps = new Set(Object.values(MAP_PROPS).flatMap(s => s.split(' ').filter(Boolean)).filter(g => !PACK_ONLY_PROPS.includes(g)).flatMap(g => PROP_GROUPS[g].map(k => `props/${k}.glb`)));
  assert.deepEqual(activePropFiles(), [...expectedProps].sort());
});

test('assets_env.planGroups schedules no sky decode on procedural-sky maps', async () => {
  const ctx2d = { fillStyle: '', fillRect() {} };
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
  try {
    const { createEnvironment } = await import('../src/assets_env.js');
    const env = createEnvironment({ capabilities: { getMaxAnisotropy: () => 4, maxTextureSize: 8192 } }, 'high');
    for (const map of PROCEDURAL_SKY_MAPS) {
      for (const tier of ['full', 'tablet']) {
        const plan = env.planGroups(map, tier);
        const skyGroups = plan.groups.filter(g => g.name.startsWith('sky-'));
        assert.deepEqual(skyGroups, [], `${map} (${tier}) must not schedule unused sky decode`);
      }
    }
  } finally {
    globalThis.document = prevDoc;
  }
});
