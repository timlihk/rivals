// Hillside School scanned surfaces (src/school_real*.js): packs, budgets, credits, which bodies sample which
// scan, and the shader text the hook adds.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { selectPacks } from '../src/asset_pack_plan.js';
import { ASSET_PACK_CONFIG } from '../src/asset_pack_format.js';
import { realGroupFiles, realPackNames, REAL_TIERS } from '../src/peak_real_packs.js';
import { realMap, mapSurfaceKeys } from '../src/real_maps.js';
import { SC_REAL_GROUPS, SC_SURFACES, SC_REAL_KINDS } from '../src/school_real_config.js';
import { scRealKeys, scRealPatch } from '../src/school_real.js';
import { SCHOOL_REAL_META } from '../src/school_real_meta.js';
import { CREDITS } from '../src/credits_data.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const MIB = 1024 * 1024;
const dirFiles = (tier) => fs.readdirSync(path.join(ROOT, 'assets/realschool', tier));
const groupBytes = (tier, group) => realGroupFiles(tier, group, dirFiles(tier), 'school')
  .reduce((sum, f) => sum + fs.statSync(path.join(ROOT, 'assets', f)).size, 0);

test('school real: the School asks for its own scan packs by tier, never on low, and no other map does', () => {
  const high = selectPacks({ map: 'school', quality: 'high' });
  const tablet = selectPacks({ map: 'school', quality: 'tablet' });
  for (const n of realPackNames('school', 'full')) assert.ok(high.includes(n), n);
  for (const n of realPackNames('school', 'tablet')) assert.ok(tablet.includes(n), n);
  assert.ok(!high.some((n) => n.startsWith('real-full-') || n.startsWith('real-tablet-')), 'no Peak packs on the School');
  assert.ok(!selectPacks({ map: 'school', quality: 'low' }).some((n) => n.startsWith('real-')));
  for (const map of ASSET_PACK_CONFIG.maps.filter((m) => m !== 'school')) {
    assert.ok(!selectPacks({ map, quality: 'high' }).some((n) => n.startsWith('real-school-')), map);
  }
});

test('school real: every surface has its three maps in both tiers, each pack fits, the budgets hold', () => {
  for (const tier of REAL_TIERS) {
    const files = dirFiles(tier);
    for (const key of Object.keys(SC_SURFACES)) for (const ch of ['col', 'nor', 'orh']) assert.ok(files.includes(`${key}_${ch}.ktx2`), `${tier}/${key}_${ch}`);
    for (const group of Object.keys(SC_REAL_GROUPS)) {
      assert.ok(groupBytes(tier, group) > 0, tier + ' ' + group);
      assert.ok(groupBytes(tier, group) < Math.min(25 * MIB, ASSET_PACK_CONFIG.maxPackBytes), tier + ' ' + group);
    }
  }
  const total = (tier) => Object.keys(SC_REAL_GROUPS).reduce((s, g) => s + groupBytes(tier, g), 1 * MIB);
  assert.ok(total('full') <= 30e6, 'full ' + total('full'));
  assert.ok(total('tablet') <= 10e6, 'tablet ' + total('tablet'));
});

test('school real: each scan is a detail over the procedural colour, measured, and sampled by a body', () => {
  assert.deepEqual(mapSurfaceKeys('school').sort(), Object.keys(SC_SURFACES).sort());
  assert.equal(realMap('school').prefix, 'real-school');
  for (const [k, s] of Object.entries(SC_SURFACES)) {
    assert.deepEqual(s.mean, [1, 1, 1], k + ': a ratio, so every finish keeps its mean colour');
    assert.ok(s.detail > 0 && s.detail <= 1 && s.rk >= 0 && s.rk <= 1, k);
    assert.equal(SCHOOL_REAL_META.surfaces[k].meanCol.length, 3, k + ' measured');
    assert.ok(Object.values(SC_REAL_KINDS).flat().includes(k), k + ' is sampled');
  }
  // round 5: the walls carry the scan's patches and grime, but never more of it than the floors carry of theirs
  assert.ok(SC_SURFACES.scpaint.detail <= 0.6 && SC_SURFACES.scpaint.detail <= SC_SURFACES.sclino.detail);
  for (const keys of Object.values(SC_REAL_KINDS)) assert.ok(keys.length <= 2, 'at most two scans per body');
});

test('school real: packed copies take their body kind\'s scans; unscanned kinds take none', () => {
  assert.deepEqual(scRealKeys('scprop'), ['sclino', 'scoak']);
  assert.deepEqual(scRealKeys('scpropm'), ['sclino', 'scoak']);
  assert.deepEqual(scRealKeys('scpaveinm'), ['sctile']);
  assert.deepEqual(scRealKeys('sccourt'), ['scrub']);
  assert.deepEqual(scRealKeys('scmulch'), ['scsoil']);
  assert.deepEqual(scRealKeys('schedge'), []);
  assert.deepEqual(scRealKeys('m'), []);
  assert.deepEqual(scRealKeys('toString'), []);
});

test('school real: the hook declares the bound scans, takes the gradients and adds the relief', () => {
  const fs0 = '#include <common>\nvoid main(){ vec2 nwStPert=V2(0.);\n#include <emissivemap_fragment>\n}';
  const out = scRealPatch(fs0, ['scpaint']);
  assert.match(out, /#define PK_REAL_scpaint/);
  assert.match(out, /uniform sampler2D pkscpaint_c/);
  assert.match(out, /scGx=dFdx\(nwSt\)/);
  assert.ok(out.indexOf('scRv') < out.indexOf('#include <emissivemap_fragment>'));
  assert.ok(!out.includes('PK_REAL_sclino'));
  assert.throws(() => scRealPatch('void main(){}', ['scpaint']));
});

test('school real: CREDITS lists each School scan with its authors and licence', () => {
  const sec = CREDITS.find((s) => /Hillside School/.test(s.title) && /Scanned/.test(s.title));
  assert.ok(sec, 'section');
  const text = JSON.stringify(sec);
  for (const id of ['white_plaster_02', 'terrazzo_tiles', 'granite_tile', 'oak_veneer_01', 'concrete_wall_006', 'concrete_floor_01']) {
    assert.ok(text.includes(id), id);
  }
  for (const a of ['Rob Tuytel', 'Amal Kumar', 'Charlotte Baglioni', 'Jenelle van Heerden', 'Dario Barresi']) assert.ok(text.includes(a), a);
});
