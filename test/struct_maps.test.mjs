// Structural destruction on the real maps (src/struct.js over the map harness, no scene): every map yields the
// same candidates twice; on Town, School and The Peak a rocket opens a wall that the AI then walks through, a
// block comes down, and a reset leaves the colliders and the nav grid as built.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadMaps } from './helpers/map_harness.mjs';
import { Structures } from '../src/struct.js';
import { NavPatcher } from '../src/destruct_nav.js';
import { findWalls, findBlocks, blockLayout } from '../src/struct_plan.js';
import { STRUCT as S } from '../src/config_struct.js';
import { buildFootprint } from '../src/hud_minimap_draw.js';

const { MAP_ORDER, build } = await loadMaps();
const walk = (path) => (path ? path.slice(1).reduce((d, q, i) => d + Math.hypot(q.x - path[i].x, q.z - path[i].z), 0) : Infinity);
function setup(key) {
  const w = build(key);
  const game = { physics: w.physics, nav: w.nav, map: w.map, mp: false, fx: null, roster: null };
  const dx = { solids: w.physics.solids.slice(), nav: new NavPatcher(w.nav), epoch: 0, defs: null, state: null };
  const st = new Structures(game, dx, null);
  st.onMap();
  return { w, game, dx, st };
}

test('every map: the candidates are the same on every build, masonry only, within the caps', () => {
  for (const key of MAP_ORDER) {
    const a = build(key), b = build(key);
    const wa = findWalls(a.physics.solids, a.physics, a.nav, a.map.bounds), wb = findWalls(b.physics.solids, b.physics, b.nav, b.map.bounds);
    const ba = findBlocks(a.physics.solids, a.physics, a.nav, a.map.bounds), bb = findBlocks(b.physics.solids, b.physics, b.nav, b.map.bounds);
    assert.deepEqual(wa.map((x) => x.id), wb.map((x) => x.id), key + ' walls');
    assert.deepEqual(ba.map((x) => x.id), bb.map((x) => x.id), key + ' blocks');
    assert.ok(ba.length - Math.max(0, ba.filter((x) => x.house).length - S.block.house.capShare) <= S.block.maxPerMap && ba.filter((x) => x.house).length <= S.block.house.max, key); // (houses past capShare have an allowance of their own)
    for (const x of wa) { assert.ok(S.wall.classes.includes(x.cls), `${key}: wall class ${x.cls}`); assert.ok(x.t <= S.wall.thin[1] + 1e-9 && x.L >= S.wall.minLen - 1e-9); }
    for (const x of ba) assert.ok((x.hollow ? S.block.hollow.classes : S.block.classes).includes(x.cls), `${key}: block class ${x.cls}`);
  }
});

for (const key of ['town', 'school', 'peak']) {
  test(`${key}: a rocket opens a wall the AI then walks through; a block comes down; a reset restores the map`, () => {
    const { w, dx, st } = setup(key), ph = w.physics, asBuilt = ph.solids.slice();
    const nodes = w.nav.count;
    let done = 0;
    for (const wall of st.walls) {
      if (wall.H < 2.3 || done >= 3) continue;
      const c = wall.c, u = wall.L / 2, y = c.minY + 1.1;
      if (!st.openAt(wall, u, y)) continue;
      const P = (d) => (wall.ax === 0 ? [(c.minX + c.maxX) / 2 + d, wall.lo + u] : [wall.lo + u, (c.minZ + c.maxZ) / 2 + d]);
      const [ax, az] = P(1.3), [bx, bz] = P(-1.3), ya = ph.groundY(ax, y, az), yb = ph.groundY(bx, y, bz);
      if (Math.abs(ya - yb) > 0.45) continue; // no floor in common: the hole would be a window
      const before = walk(w.nav.findPath(ax, ya, az, bx, yb, bz));
      assert.ok(!ph.los(ax, ya + 1.2, az, bx, yb + 1.2, bz), `${key} wall ${wall.id}: no sight through the whole wall`);
      const [px, pz] = P(wall.t / 2 + 0.15);
      st.burst({ x: px, y, z: pz }, { weapon: 'bazooka' }); st.flush();
      if (!wall.holes.length) continue;
      assert.ok(ph.los(ax, ya + 1.2, az, bx, yb + 1.2, bz), `${key} wall ${wall.id}: sight through the hole`);
      const after = walk(w.nav.findPath(ax, ya, az, bx, yb, bz));
      assert.ok(after < 4.5 && after <= before, `${key} wall ${wall.id}: the AI walks ${after.toFixed(1)} m through the hole (was ${before.toFixed(1)})`);
      done++;
    }
    assert.ok(done >= 2, `${key}: ${done} walls breached and checked`);
    const b = st.blocks[0];
    if (b) {
      const c = b.c, at = { x: c.minX - 0.2, y: c.minY + 1, z: (c.minZ + c.maxZ) / 2 };
      st.burst(at, { weapon: 'bazooka' }); st.flush();
      assert.equal(b.stage, 1);
      st.burst(at, { weapon: 'bazooka' }); st.flush();
      assert.equal(b.stage, 2);
      assert.ok(ph.los(c.minX - 1, c.minY + 1.6, (c.minZ + c.maxZ) / 2, c.maxX + 1, c.minY + 1.6, (c.minZ + c.maxZ) / 2), 'sight over the heap');
      // (a large block's heap has a core one step higher: src/struct_plan.js blockLayout)
      const lay = blockLayout(b, 2), top = S.block.fill[1] + (lay.core ? lay.core.rise : 0);
      assert.ok(top - S.block.fill[1] <= 0.42, 'the core is one step up');
      assert.ok(ph.boxFree((c.minX + c.maxX) / 2, c.minY + top + 0.02, (c.minZ + c.maxZ) / 2, 0.3, 1.8), 'a body stands on the heap');
    }
    // what src/destruct.js reset does for the colliders and the nav grid, then the module's own reset
    ph.solids.length = 0; for (const s of dx.solids) ph.solids.push(s);
    dx.nav.restore(); st.reset();
    assert.ok(ph.solids.length === asBuilt.length && ph.solids.every((s, i) => s === asBuilt[i]));
    assert.equal(w.nav.count, nodes);
    assert.equal(st.holes, 0);
  });
}

// The minimap's plan is drawn from the colliders (src/hud_minimap.js onSolids after a change): a walk-through
// breach opens the wall's line where the plan's grid can show it, a block in rubble leaves the plan.
for (const key of ['town', 'school']) {
  test(`${key}: the minimap plan follows a breach and a collapse`, () => {
    const { w, st } = setup(key), ph = w.physics;
    const drawn = (x, z) => buildFootprint(ph.solids, w.map.bounds, st.gaps()).rects.some((r) => x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d);
    let walls = 0, opened = 0, tried = 0; const why = [];
    for (const wall of st.walls) {
      if (wall.H < 2.3 || walls >= 4) continue;
      tried++;
      const c = wall.c, u = wall.L / 2, y = c.minY + 1.1;
      if (!st.openAt(wall, u, y)) continue;
      const at = (d) => (wall.ax === 0 ? [(c.minX + c.maxX) / 2, wall.lo + u + d] : [wall.lo + u + d, (c.minZ + c.maxZ) / 2]);
      if (!drawn(...at(0))) { why.push('not drawn'); continue; }
      const [px, pz] = wall.ax === 0 ? [c.maxX + 0.15, wall.lo + u] : [wall.lo + u, c.maxZ + 0.15];
      st.burst({ x: px, y, z: pz }, { weapon: 'bazooka' }); st.flush();
      if (!wall.holes.length || wall.holes[0].rect[2] > 0) { why.push(wall.holes.length ? 'window' : 'shut: ' + st.stats.why); continue; }
      walls++;
      assert.ok(wall.boxes.some((b) => b.overhead) || wall.H * 100 - wall.holes[0].rect[3] < 5, 'what is left over the breach is marked overhead');
      assert.ok(!drawn(...at(0)), `${key} wall ${wall.id}: the plan is open at the breach`);
      opened++;
    }
    assert.ok(walls >= 2 && opened === walls, `${key}: ${opened} of ${walls} breaches show on the plan (${tried} tried: ${why.join(', ')})`);
    const b = st.blocks.find((q) => q.H > 1.4 && Math.min(q.c.maxX - q.c.minX, q.c.maxZ - q.c.minZ) > 2);
    assert.ok(b, 'a tall block');
    const c = b.c, mid = [(c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2];
    assert.ok(drawn(...mid), 'the block is on the plan');
    const hit = { x: c.minX - 0.2, y: c.minY + 1, z: mid[1] };
    st.burst(hit, { weapon: 'bazooka' }); st.flush(); st.burst(hit, { weapon: 'bazooka' }); st.flush();
    assert.equal(b.stage, 2);
    assert.ok(!drawn(...mid), 'rubble is not on the plan');
  });
}
