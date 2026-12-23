// BUILDDMG on the real maps: the non-structural building parts that break (town shutters, hkcentral condensers):
// per map how many, none of them a collider (nothing stands on them, no route runs through them), ids identical
// across two builds, the map's object total inside DESTRUCT.maxObjects, the twin batches (draw calls) they add,
// and the parts only a blast may break are skipped by bullets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { registryOf } from '../src/destruct_registry.js';
import { DESTRUCT } from '../src/config_world.js';
import { Destructibles } from '../src/destruct.js';

const PARTS = ['shutter', 'acUnit'];
const { MAP_ORDER, build } = await loadMaps();

function census(key) {
  const { physics, wb } = build(key);
  const reg = registryOf(wb);
  const group = wb.build();
  const defs = reg.finalize(physics.solids);
  // twin batches drawn only for building parts: the draw calls they add
  const users = new Map();
  for (const d of defs) {
    const geos = [d.merged, ...(d.extra || [])].filter(Boolean).map((r) => r.geo);
    if (d.mat && reg.meshes && reg.meshes.get(d.mat)) geos.push(reg.meshes.get(d.mat).geometry);
    for (const g of geos) { const u = users.get(g) || users.set(g, new Set()).get(g); u.add(PARTS.includes(d.kind)); }
  }
  let partOnly = 0;
  group.traverse((o) => {
    if (!o.isMesh || !o.material.userData || !o.material.userData.dxTwin) return;
    const u = users.get(o.geometry);
    if (u && u.has(true) && !u.has(false)) partOnly++;
  });
  const kinds = {};
  for (const d of defs) if (PARTS.includes(d.kind)) kinds[d.kind] = (kinds[d.kind] || 0) + 1;
  return { defs, kinds, partOnly };
}

const ROWS = {};
for (const key of MAP_ORDER) {
  test(`${key}: building parts are decor only, stable ids, inside the object budget`, (t) => {
    const a = census(key), b = census(key);
    ROWS[key] = a;
    assert.deepEqual(a.defs.map((d) => d.kind), b.defs.map((d) => d.kind), 'same ids across builds');
    assert.ok(a.defs.length <= DESTRUCT.maxObjects, `${a.defs.length} objects`);
    for (const d of a.defs) if (PARTS.includes(d.kind)) {
      assert.ok(!d.collider && !d.heavy, `${key} ${d.kind}: no collider, not a heavy prop`);
      assert.ok(d.boxHit && d.box.maxY - d.box.minY < 3.5, `${key} ${d.kind}: a small box-hit part`);
    }
    t.diagnostic(`${key}: ${a.defs.length} objects; parts ${JSON.stringify(a.kinds)}; part-only batches ${a.partOnly}`);
  });
}

test('the maps with these parts register them', () => {
  assert.ok(ROWS.town.kinds.shutter > 0, 'town shutters');
  assert.ok(ROWS.hkcentral.kinds.acUnit > 0, 'hkcentral condensers');
  const batches = Object.values(ROWS).reduce((n, r) => Math.max(n, r.partOnly), 0);
  assert.ok(batches <= 1, `at most one extra batch on any map, got ${batches}`);
});

test('bullets skip the parts only a blast breaks', () => {
  const dx = { defs: [{ kind: 'acUnit' }, { kind: 'shutter' }, { kind: 'pot' }] };
  const only = (i) => Destructibles.prototype._blastOnly.call(dx, i);
  assert.deepEqual([0, 1, 2].map(only), [true, false, false]);
});
