// Scanned furniture of Hillside School (src/school_models.js): without the model files (plain Node, a failed
// pack) every placer reports false and draws nothing, so its caller's box-built fallback is what stands there;
// the prop group it loads exists on disk and is credited.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PROP_GROUPS, MAP_PROPS } from '../src/asset_pack_groups.js';
import { SC_MODEL, scModel, scHasModel, scDeskModels, scChairModel, buildSchoolModels } from '../src/school_models.js';
import { schoolBlocks } from '../src/school_blocks.js';

const root = new URL('..', import.meta.url);
const counter = () => { const b = { n: 0, add() { b.n++; }, collider() { b.n++; } }; return b; };

test('school models: nothing is drawn and false is returned while a model is not loaded', () => {
  const b = counter();
  for (const key of PROP_GROUPS.school) assert.equal(scHasModel(key), false, key);
  assert.equal(scModel(b, 'school_desk', 0, 0, 0), false);
  assert.equal(scChairModel(b, 0, 0, 0, 1), false);
  assert.equal(scDeskModels(b, -34, 8, -23, 3), false);
  buildSchoolModels(b, schoolBlocks());
  assert.equal(b.n, 0, 'no geometry and no collider without the models');
});

test('school models: the placements fit the desk collider and the rooms', () => {
  const D = SC_MODEL.desk, deskW = 0.71 * D.s;   // 0.71 m: the model's width (tools/fetch-props.mjs output)
  assert.ok(D.gap * 2 + deskW <= 1.2 + 0.08, 'two desks span the 1.2 m collider');
  assert.ok(D.gap * 2 >= deskW, 'and do not overlap each other');
  assert.ok(Math.abs(0.882 * D.s - D.top) < 0.02, 'the desk top is where the collider top is');
  assert.ok(SC_MODEL.fan.drop > 0.516 * SC_MODEL.fan.s - 0.02, 'a fan hangs wholly below the ceiling');
  for (const k of schoolBlocks()) for (const v of k.voids) if (v[6] === 'class' || v[6] === 'lab') assert.ok(v[3] - v[2] - SC_MODEL.fan.drop > 2.6, 'head room under a fan');
});

test('school models: the school prop group is on disk, credited, and the only embedded one the map asks for', () => {
  // 'school' is its embedded furniture; the round 4 coach and model trees are packs only (test/f4_props.test.mjs)
  assert.equal(MAP_PROPS.school, 'school f4school f4near');
  const credits = fs.readFileSync(new URL('CREDITS.md', root), 'utf8');
  for (const key of PROP_GROUPS.school) {
    assert.ok(fs.statSync(new URL(`assets/props/${key}.glb`, root)).size > 1000, key);
    assert.ok(credits.includes('`assets/props/' + key + '.glb`'), key + ' is in CREDITS.md');
  }
  const bytes = PROP_GROUPS.school.reduce((n, key) => n + fs.statSync(new URL(`assets/props/${key}.glb`, root)).size, 0);
  assert.ok(bytes < 900000, 'the pack stays under 0.9 MB (' + bytes + ')');
});
