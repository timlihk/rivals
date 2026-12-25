// Round 6: the glass of the modelled vehicles is an embedded pane list (src/vehicle_model_panes.js), added to the
// map as breakable glass wherever a model is placed, and reached by a shot that stops on the vehicle's box.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { MODEL_PANES, modelBox, modelPaneGeometry } from '../src/vehicle_model_panes.js';
import { VEHICLE_MODEL } from '../src/vehicle_models.js';
import { glassPieces, isGlassMat } from '../src/destruct_glass.js';
import { registryOf } from '../src/destruct_registry.js';
import { selectPropFiles } from '../src/assets_props.js';
import { PROP_GROUPS } from '../src/asset_pack_groups.js';

test('every modelled vehicle has a pane list, and each pane is a separate breakable piece', () => {
  assert.deepEqual(Object.keys(MODEL_PANES).sort(), Object.keys(VEHICLE_MODEL).sort());
  for (const key of Object.keys(MODEL_PANES)) {
    const pieces = glassPieces(modelPaneGeometry(key, 3, 1, -2, 0.7, [1.1, 0.9, 1]));
    assert.equal(pieces.length, MODEL_PANES[key].panes.length, key + ': one piece per pane');
    assert.ok(pieces.length >= 6, key + ': at least screens and side windows');
    for (const p of pieces) assert.ok(p && p.runs, key + ': a piece the registry can break');
    const box = modelBox(key);
    assert.ok(Math.abs(box.size[0] - VEHICLE_MODEL[key].length) < 0.05, key + ': the listed length is the model\'s');
  }
});

test('panes follow the placement: turned, scaled and moved with the model', () => {
  const at = (g, i) => [g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)];
  const a = modelPaneGeometry('f4_taxi', 0, 0, 0), b = modelPaneGeometry('f4_taxi', 10, 2, 5, Math.PI / 2, [2, 1, 1]);
  const p = at(a, 0), q = at(b, 0);
  // a quarter turn about y takes model +x to world -z and model +z to world +x
  assert.ok(Math.abs(q[0] - (10 + p[2])) < 1e-4 && Math.abs(q[1] - (2 + p[1])) < 1e-4 && Math.abs(q[2] - (5 - 2 * p[0])) < 1e-4);
  const n = a.attributes.normal;
  for (let i = 0; i < n.count; i += 3) assert.ok(n.getX(i) * p[0] !== undefined && Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 1e-3);
});

test('where the models are placed (the page with packs) each map registers their panes inside a marked box', async () => {
  const { build } = await loadMaps();
  const files = [...PROP_GROUPS.f4peak, ...PROP_GROUPS.f4taxi, ...PROP_GROUPS.f4bus, ...PROP_GROUPS.f4school, ...PROP_GROUPS.f4town].map((k) => 'props/' + k + '.glb');
  const hatches = Array(10).fill('f4_hatch'); // five parked hatchbacks a half, any paint (one pane list)
  const want = { peak: ['f4_bus', 'f4_minibus', 'f4_taxi', 'f4_taxi'], school: ['f4_coach'], hkcentral: ['f4_bus', 'f4_bus', 'f4_bus', 'f4_taxi', 'f4_taxi'], town: hatches };
  try {
    selectPropFiles(files);
    for (const [map, keys] of Object.entries(want)) {
      const { wb, physics } = build(map), reg = registryOf(wb);
      const model = [...wb.batches.keys()].find((m) => m.name === 'Model vehicle glass');
      assert.ok(model && isGlassMat(model), map + ': the model glass is breakable glass');
      const defs = reg.finalize(physics.solids), panes = defs.filter((d) => d.mat === model);
      const expect = keys.reduce((s, k) => s + MODEL_PANES[k].panes.length, 0);
      assert.equal(panes.length, expect, `${map}: ${panes.length} model panes registered of ${expect}`);
      const shells = physics.solids.filter((c) => c.paneShell > 0);
      assert.equal(shells.length, keys.length, map + ': each modelled vehicle marks its box');
      for (const d of panes) {
        const [x, y, z] = d.c || [(d.box.minX + d.box.maxX) / 2, (d.box.minY + d.box.maxY) / 2, (d.box.minZ + d.box.maxZ) / 2];
        // a level shot from any side that stops on the box must reach the pane: it lies within the shell's reach of a face
        const ok = shells.some((c) => {
          if (y < c.minY - 0.3 || y > c.maxY + 0.3) return false;
          const dx = Math.min(x - c.minX, c.maxX - x), dz = Math.min(z - c.minZ, c.maxZ - z);
          return Math.min(dx, dz) <= c.paneShell - 0.05 && Math.min(dx, dz) > -0.4;
        });
        assert.ok(ok, `${map}: a pane at ${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)} is out of a shot's reach`);
      }
    }
  } finally { selectPropFiles([]); }
});

test('without the models (the single-file page) the Peak builds its own vehicles with breakable glass', async () => {
  const { build } = await loadMaps();
  const { wb } = build('peak');
  assert.equal([...wb.batches.keys()].some((m) => m.name === 'Model vehicle glass'), false);
  const own = [...wb.batches.keys()].find((m) => m.name === 'Peak Vehicle Glass');
  assert.ok(own && isGlassMat(own));
});

test('a shot that stops on a marked box damages the nearest whole pane within the shell, and no pane on a plain box', async () => {
  const { Destructibles } = await import('../src/destruct.js');
  const hits = [];
  const mk = (levels) => {
    const d = Object.create(Destructibles.prototype);
    Object.assign(d, {
      byCollider: new Map(), defs: [{ kind: 'pane' }, { kind: 'pane' }, { kind: 'pane' }], marks: null, struct: null, cars: { partAt: () => null },
      state: { level: levels, maxLevel: () => 2 },
      // three panes on the line at 0.9, 0.3 and 0.6 m; the cast reports those within reach
      panes: { ids: [], ts: [], cast(px, py, pz, dx, dy, dz, reach) { const all = [[0, 0.9], [1, 0.3], [2, 0.6]].filter(([, t]) => t <= reach); this.ids = all.map((a) => a[0]); this.ts = all.map((a) => a[1]); return all.length; } },
      damage: (i, dmg, p) => hits.push([i, dmg, +p.x.toFixed(2)]),
    });
    return d;
  };
  const V = (x, y, z) => ({ x, y, z });
  mk([0, 0, 0])._hitSolid({ paneShell: 0.8 }, V(1, 1, 0), V(1, 0, 0), 30);
  assert.deepEqual(hits.pop(), [1, 30, 1.3], 'the nearest pane, at its place on the line');
  mk([0, 2, 0])._hitSolid({ paneShell: 0.8 }, V(1, 1, 0), V(1, 0, 0), 30);
  assert.deepEqual(hits.pop(), [2, 30, 1.6], 'a pane already out is passed: the next one within reach');
  mk([0, 2, 2])._hitSolid({ paneShell: 0.8 }, V(1, 1, 0), V(1, 0, 0), 30);
  assert.equal(hits.length, 0, 'the pane beyond the shell is not reached');
  mk([0, 0, 0])._hitSolid({}, V(1, 1, 0), V(1, 0, 0), 30);
  assert.equal(hits.length, 0, 'an unmarked box breaks no glass behind it');
});
