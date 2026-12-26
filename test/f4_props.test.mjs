// Round 4 props pass: model trees, model vehicles, the single-file tree strip and the park's edging.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { treeModelFor, treeQueue, TREE_MODELS, TREE_MODEL_BUDGET, TREE_MODEL_TIERS } from '../src/tree_models.js';
import { PROP_GROUPS, PACK_ONLY_PROPS, SINGLE_ONLY_PROPS, propGroups, activePropGroups, activePropFiles } from '../src/asset_pack_groups.js';
import { VEHICLE_MODEL } from '../src/vehicle_models.js';
import { OP_EDGING, stairLandings, wallFootStrip } from '../src/oceanpark_edging.js';

const root = new URL('..', import.meta.url);
const size = (file) => fs.statSync(new URL('assets/props/' + file + '.glb', root)).size;

test('a tree is a model only when its pack is loaded, and one place always gets one species', () => {
  assert.equal(treeModelFor('broad', 3, 4, () => false), null);
  const all = () => true, seen = new Set();
  for (let i = 0; i < 60; i++) {
    const m = treeModelFor('broad', i * 1.7, i * 0.9, all);
    assert.equal(m, treeModelFor('broad', i * 1.7, i * 0.9, all));
    seen.add(m.key);
  }
  assert.deepEqual([...seen].sort(), TREE_MODELS.broad.map((m) => m.key).sort(), 'both broad-leaved species are used');
  assert.equal(treeModelFor('broad', 1, 1, (k) => k === 'f4_tree_b').key, 'f4_tree_b');
  assert.equal(treeModelFor('shrub', 1, 1, all), null);
  assert.equal(treeModelFor('upright', 4, 9, all).key, 'f4_tree_a', 'a planter by a wall never gets the spreading tree');
});

test('the tree queue takes trees up to its triangle budget, only on the full tiers, and scales each to fit', () => {
  const all = () => true;
  assert.equal(treeQueue(60000, () => false, true).want('palm', 0, 0, 0, 7), false, 'no pack: the map builds its own');
  assert.equal(treeQueue(60000, all, false).want('palm', 0, 0, 0, 7), false, 'tablet and lower tiers keep their own trees');
  const palm = TREE_MODELS.palm[0], q = treeQueue(palm.tris * 2, all, true);
  assert.equal(q.want('palm', 1, 2, 3, 4), true);
  assert.equal(q.want('palm', 5, 0, 5, 7), true);
  assert.equal(q.want('palm', 9, 0, 9, 7), false, 'past the budget the map builds its own tree');
  assert.equal(q.count, 2);
  assert.ok(TREE_MODEL_BUDGET <= 80000, 'the budget that kept the frame time');
  assert.deepEqual([...TREE_MODEL_TIERS], ['high', 'ultra']);
  // a crown held to a reach smaller than the model's: the tree is scaled down to it
  const placed = [], only = treeQueue(60000, (k) => k === 'f4_tree_b', true), m = TREE_MODELS.broad[1];
  only.want('broad', 0, 0, 0, m.h, 0);
  only.want('broad', 9, 0, 9, m.h, 0, m.r / 2);
  only.flush({ add() {} }, placed);
  assert.equal(only.count, 2);
});

test('a model tree stands with its trunk foot in the ground, not with its box on it', () => {
  const a = TREE_MODELS.upright[0], q = treeQueue(60000, (k) => k === a.key, true);
  assert.ok(a.foot > 1, 'leaf cards of this model hang below its roots');
  q.want('upright', 2, 12, 3, a.h);          // scale 1
  q.want('upright', 8, 12, 3, a.h / 2);      // scale 0.5
  const [one, half] = q.placed;
  assert.ok(Math.abs(one.y - (12 - a.foot - a.sink)) < 1e-9);
  assert.ok(Math.abs(half.y - (12 - (a.foot + a.sink) * 0.5)) < 1e-9, 'the offset scales with the tree');
  const palm = treeQueue(60000, () => true, true);
  palm.want('palm', 0, 5, 0, 8);
  assert.equal(palm.placed[0].y, 5, 'a model whose box starts at its foot is placed as before');
});

test('model trees and vehicles travel as packs; the single-file page embeds only the small tree strip', () => {
  for (const g of ['f4near', 'f4peak', 'f4taxi', 'f4bus', 'f4school', 'f4trees']) assert.ok(PACK_ONLY_PROPS.includes(g), g);
  assert.deepEqual([...SINGLE_ONLY_PROPS], ['f4lite']);
  assert.equal(activePropGroups().includes('f4lite'), false, 'no pack is built for the single-file copy');
  assert.ok(activePropFiles().includes('props/f4_canopy_lite.glb'));
  for (const key of [...PROP_GROUPS.f4near, ...PROP_GROUPS.f4peak, ...PROP_GROUPS.f4taxi, ...PROP_GROUPS.f4bus, ...PROP_GROUPS.f4school]) {
    assert.equal(activePropFiles().includes('props/' + key + '.glb'), false, key);
    assert.ok(size(key) < 1_400_000, key + ' stays a small download');
  }
  for (const m of TREE_MODELS.broad.concat(TREE_MODELS.palm)) {
    assert.ok(m.tris <= 9000 && m.h > 0 && m.r > 0, m.key + ' stays light');
  }
  assert.ok(size('f4_canopy_lite') < 120_000, 'the embedded strip stays light');
  for (const map of ['school', 'oceanpark']) assert.ok(propGroups(map).some((g) => g.name === 'props-f4near'), map);
  assert.ok(propGroups('peak').some((g) => g.name === 'props-f4near'), 'the Peak plaza planters take the model tree');
  for (const m of TREE_MODELS.broad.concat(TREE_MODELS.palm)) assert.ok(PROP_GROUPS.f4near.includes(m.key));
  for (const key of Object.keys(VEHICLE_MODEL)) assert.ok([...PROP_GROUPS.f4peak, ...PROP_GROUPS.f4taxi, ...PROP_GROUPS.f4bus, ...PROP_GROUPS.f4school, ...PROP_GROUPS.f4town].includes(key), key);
});

// a builder that records what is drawn and would record colliders
function recorder() {
  const boxes = [], colliders = [];
  return { boxes, colliders, box(mat, x, y, z, w, h, d, o) { boxes.push({ mat, x, y, z, w, h, d, o }); }, collider(...c) { colliders.push(c); } };
}
const P = { slab: 'slab', kerb: 'kerb' };

test('a stair that lands on a lawn gets a paved landing with a border, drawn only', () => {
  const lawnAt = new Set(['0']), g = {
    stairs: [{ alongX: true, edge: 10, dir: 1, run: 3, w: 2.4, c: 5, yLo: 1 }],
    closed: [0, 0], cellOf: (x) => (x < 7 ? 0 : 1),
  };
  const b = recorder();
  stairLandings(b, P, g, [1, 0]); // cell 0 (the foot's side) is lawn, cell 1 (the head's side) is paved
  assert.equal(lawnAt.size, 1);
  assert.equal(b.colliders.length, 0);
  assert.equal(b.boxes.filter((q) => q.mat === 'slab').length, 1, 'one landing, at the foot');
  assert.equal(b.boxes.filter((q) => q.mat === 'kerb').length, 3, 'bordered on the three sides away from the stair');
  const slab = b.boxes.find((q) => q.mat === 'slab');
  assert.ok(Math.abs(slab.x - (7 - OP_EDGING.landing.run / 2)) < 1e-9 && slab.z === 5);
  assert.ok(b.boxes.every((q) => q.o.collide === false && q.h <= 0.06 + 1e-9 && q.y < 1.05));
});

test('a mowing strip lies on the lawn side of a wall foot and skips slivers', () => {
  const b = recorder();
  wallFootStrip(b, P, 'x', 20, -1, 0, 0.4, 2);
  assert.equal(b.boxes.length, 0);
  wallFootStrip(b, P, 'x', 20, -1, 0, 6, 2);
  wallFootStrip(b, P, 'z', 8, 1, 2, 5, 2);
  assert.equal(b.boxes.length, 2);
  assert.ok(b.boxes[0].z < 20 && b.boxes[0].w === 6 && b.boxes[1].x > 8 && b.boxes[1].d === 3);
  assert.ok(b.boxes.every((q) => q.o.collide === false));
});
