// REALTOWN: Old Town's scanned surfaces (src/town_real_config.js, src/town_real_glsl.js, assets/realtown). The
// brightness each scan is matched to is the mean of the procedural plate it replaces, the packs stay inside the
// download budget, every plate program takes its scans at the plate read (and none on low), and the brick scan's
// grid stays in register with the procedural bond.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import './helpers/map_harness.mjs';
import { TOWN_SURFACES, TOWN_REAL_GROUPS, PLATE_SCAN, PLATE_MIX, BRICK_SCAN } from '../src/town_real_config.js';
import { scanKeys, townRealMap, townRealNormal } from '../src/town_real_glsl.js';
import { realPackNames, realGroupFiles, REAL_TIERS } from '../src/peak_real_packs.js';
import { REAL_MAPS, mapSurfaceKeys } from '../src/real_maps.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const MB = 1e6, MIB = 1024 * 1024;
// download budget (bytes) per tier for the Town scans, and the cap for one pack
const BUDGET = { full: 30 * MB, tablet: 10 * MB };
const PACK_CAP = 25 * MIB;

const { townMaterials } = await import('../src/town_surface.js');
const { makeMaterials } = await import('../src/materials.js');

function townSet() {
  const tex = () => { const t = new THREE.Texture(); t.clone = () => tex(); return t; };
  const T = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (t[k] = { map: tex(), normalMap: tex(), orm: tex() })) });
  return townMaterials(makeMaterials(T));
}
const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
function plateMean(m) {
  const d = m.map.image.data, n = d.length / 4, s = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) s[c] += lin(d[i * 4 + c]);
  return s.map((v) => v / n);
}
const compile = (m) => {
  const lib = THREE.ShaderLib.physical;
  const shader = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, defines: {} };
  m.onBeforeCompile(shader, null);
  return shader;
};

test('town real: Old Town is registered with its own groups, and every scan is in one group', () => {
  const e = REAL_MAPS.town;
  assert.equal(e.dir, 'realtown');
  assert.equal(e.prefix, 'real-town');
  assert.deepEqual(e.groups, { sky: ['sky'], ...TOWN_REAL_GROUPS, leaves: ['leaves'] }); // the market trees' scanned leaves (src/town_trees.js)
  assert.deepEqual([...mapSurfaceKeys('town')].sort(), Object.keys(TOWN_SURFACES).sort());
  for (const key of Object.values(PLATE_SCAN)) assert.ok(TOWN_SURFACES[key], key);
});

test('town real: each scan is matched to the mean of the procedural plate it replaces', () => {
  const M = townSet();
  for (const [plate, key] of Object.entries(PLATE_SCAN)) {
    if (plate === 'joinery') continue; // the boards scan at paint colour, by PLATE_MIX.joinery.ratio
    if (plate === 'flags') continue; // the ashlar stone as detail, at the flag plate's own tone (PLATE_MIX.flags.plate)
    const got = plateMean(M.surface(plate));
    TOWN_SURFACES[key].mean.forEach((v, c) => assert.ok(Math.abs(v - got[c]) < 0.01, `${plate} -> ${key} channel ${c}: ${v} vs ${got[c].toFixed(4)}`));
  }
  const j = plateMean(M.surface('joinery')), t = TOWN_SURFACES.ttimber.mean;
  PLATE_MIX.joinery.ratio.forEach((r, c) => assert.ok(Math.abs(r - j[c] / t[c]) < 0.05, `joinery ratio ${c}`));
});

test('town real: packs stay inside the download budget per tier, each under the pack cap', () => {
  for (const tier of REAL_TIERS) {
    const files = fs.readdirSync(path.join(ROOT, 'assets/realtown', tier));
    let total = 0;
    for (const name of realPackNames('town', tier)) {
      const group = name.split('-').pop();
      const bytes = realGroupFiles(tier, group, files, 'town').reduce((s, f) => s + fs.statSync(path.join(ROOT, 'assets', f)).size, 0);
      assert.ok(bytes > 0, name + ' has files');
      assert.ok(bytes < PACK_CAP, `${name} ${bytes}`);
      total += bytes;
    }
    assert.ok(total <= BUDGET[tier], `${tier} ${total}`);
  }
});

test('town real: every plate program samples its scans at the plate read, in register with the plate normal', () => {
  const M = townSet();
  for (const plate of Object.keys(PLATE_SCAN)) {
    const m = M.surface(plate);
    const fs_ = compile(m).fragmentShader;
    for (const k of scanKeys(plate)) {
      assert.ok(fs_.includes(`uniform sampler2D pk${k}_c`), `${plate}: ${k} declared`);
      assert.ok(new RegExp(`\\bpk${k}_on\\b`).test(fs_), `${plate}: ${k} fades by its shared switch`);
    }
    assert.ok(fs_.indexOf(townRealMap(plate, 1).trim().slice(0, 12)) >= 0, plate + ' map hook');
    const nIdx = fs_.indexOf(townRealNormal(plate).trim());
    assert.ok(nIdx > fs_.indexOf('vec3 mapN ='), plate + ': scan normal after the plate normal');
    assert.ok(fs_.indexOf('diffuseColor *= sampledDiffuseColor;') > fs_.indexOf('sampledDiffuseColor=vec4(mix('), plate + ': scan before the colour multiply');
  }
  assert.deepEqual(scanKeys('limewash'), ['tplaster', 'tbrick']);
  assert.deepEqual(scanKeys('timber'), ['ttimber', 'tbark']);
});

test('town real: the brick scan grid is a whole bond inside the tile, joints inside the first brick', () => {
  assert.ok(Number.isInteger(BRICK_SCAN.courses) && Number.isInteger(BRICK_SCAN.bricks));
  assert.ok(Math.abs(BRICK_SCAN.v0) < 0.5 / BRICK_SCAN.courses);
  for (const u of BRICK_SCAN.u0) assert.ok(u >= 0 && u < 1 / BRICK_SCAN.bricks);
  // the two course offsets differ by half a brick (stretcher bond)
  const d = Math.abs(BRICK_SCAN.u0[0] - BRICK_SCAN.u0[1]) * BRICK_SCAN.bricks;
  assert.ok(Math.abs(d - 0.5) < 0.05, 'half bond ' + d.toFixed(3));
});
