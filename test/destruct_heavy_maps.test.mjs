// ROCKETDMG on the real maps: what a rocket can break per map (and what stays solid, with the reason), the
// object budget (DESTRUCT.heavy.maxObjects), ids identical across two builds, and no more than
// DESTRUCT.heavy.maxNewBatches extra batches (draw calls) per map for the heavy props.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { registryOf } from '../src/destruct_registry.js';
import { HeavyBlasts, isHeavyKind } from '../src/destruct_heavy.js';
import { NavPatcher } from '../src/destruct_nav.js';
import { DESTRUCT } from '../src/config_world.js';

const { MAP_ORDER, build } = await loadMaps();

// a map built as the game builds it, its objects as Destructibles lists them (without cars: none in node)
function census(key) {
  const { physics, nav, wb } = build(key);
  const reg = registryOf(wb);
  const group = wb.build();
  const defs = reg.finalize(physics.solids);
  // twin batches (draw calls) that only heavy props use: what the heavy tier adds
  const users = new Map();
  for (const d of defs) {
    const geos = [d.merged, ...(d.extra || [])].filter(Boolean).map((r) => r.geo);
    if (d.mat && reg.meshes && reg.meshes.get(d.mat)) geos.push(reg.meshes.get(d.mat).geometry);
    for (const g of geos) { const u = users.get(g) || users.set(g, new Set()).get(g); u.add(isHeavyKind(d.kind)); }
  }
  let heavyOnly = 0;
  const twins = [];
  group.traverse((o) => { if (o.isMesh && o.material.userData && o.material.userData.dxTwin) twins.push(o); });
  for (const o of twins) { const u = users.get(o.geometry); if (u && u.has(true) && !u.has(false)) heavyOnly++; }
  const dx = { defs, byCollider: new Map(), game: { physics, mapKey: key }, nav: new NavPatcher(nav), fx: null };
  defs.forEach((d, i) => { if (d.collider) dx.byCollider.set(d.collider, i); });
  const t0 = performance.now();
  const hb = new HeavyBlasts(dx);
  hb.onMap();
  const ms = performance.now() - t0;
  const kinds = {};
  for (const d of defs) if (d.heavy) {
    const k = kinds[d.kind] || (kinds[d.kind] = { breaks: 0, load: 0, cargo: 0, route: 0 });
    if (d.pinned) k[d.pinned]++; else k.breaks++;
  }
  return { defs, kinds, heavyOnly, ms, solids: physics.solids.length };
}

const ROWS = {};
for (const key of MAP_ORDER) {
  test(`${key}: heavy props within budget, ids stable across builds`, (t) => {
    const a = census(key), b = census(key);
    ROWS[key] = a;
    assert.deepEqual(a.defs.map((d) => d.kind + (d.pinned || '')), b.defs.map((d) => d.kind + (d.pinned || '')), 'same ids, same pins');
    assert.ok(a.defs.length <= DESTRUCT.heavy.maxObjects, `${a.defs.length} objects`);
    assert.ok(a.heavyOnly <= DESTRUCT.heavy.maxNewBatches, `${a.heavyOnly} batches for heavy props only`);
    t.diagnostic(`${key}: ${a.defs.length} objects; heavy ${JSON.stringify(a.kinds)}; heavy-only batches ${a.heavyOnly}; pin check ${a.ms.toFixed(0)} ms`);
  });
}

test('every map that has heavy props has some a rocket can break', () => {
  for (const [key, r] of Object.entries(ROWS)) for (const [kind, k] of Object.entries(r.kinds)) {
    assert.ok(k.breaks + k.load + k.cargo + k.route > 0, `${key} ${kind}`);
  }
  const breaks = Object.values(ROWS).reduce((s, r) => s + Object.values(r.kinds).reduce((u, k) => u + k.breaks, 0), 0);
  assert.ok(breaks > 0);
});
