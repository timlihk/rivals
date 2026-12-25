// Routes after structural damage on a map with marked water (src/nav.js findPath, src/destruct_nav.js): the nodes
// NavPatcher adds for rubble and breaches had no wading-cost entry, their path cost was NaN, the search heap lost
// its order and more than half of the routes across a damaged map ran out of expansions (bots stood still).
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, seedRandom } from './helpers/bot_sim.mjs';
import { Structures } from '../src/struct.js';
import { NavPatcher } from '../src/destruct_nav.js';

function routes(nav, pts) {
  let ok = 0, bad = 0;
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const a = pts[i], b = pts[i + 1];
    const P = nav.findPath(a.x, a.h, a.z, b.x, b.h, b.z);
    if (P && P.length) ok++; else bad++;
  }
  return { ok, bad };
}

test('town: with every block down, routes are found as before although the map has a wading-cost table', () => {
  const w = build('town'), nav = w.nav, ph = w.physics;
  seedRandom(5);
  const B = w.map.bounds, pts = [];
  for (let i = 0; i < 3000 && pts.length < 80; i++) {
    const n = nav.nodeAt(B.minX + Math.random() * (B.maxX - B.minX), 0, B.minZ + Math.random() * (B.maxZ - B.minZ), 2);
    if (n && nav.main[n.id]) pts.push({ x: n.x, h: n.h, z: n.z });
  }
  assert.ok(pts.length >= 60);
  // a wading-cost table as markWater() leaves it on a map with shallow water: one entry per node of the build
  nav.nodeCostMul = new Float32Array(nav.count).fill(1);
  const before = routes(nav, pts);
  const dx = { solids: ph.solids.slice(), nav: new NavPatcher(nav), epoch: 0, defs: null, state: null };
  const st = new Structures({ physics: ph, nav, map: w.map, mp: false, fx: null, roster: null }, dx, null);
  st.onMap();
  for (const b of st.blocks) {
    const c = b.c, at = { x: c.minX - 0.2, y: c.minY + Math.min(1, b.H * 0.6), z: (c.minZ + c.maxZ) / 2 };
    for (let i = 0; i < 2 && b.stage < 2; i++) { st.burst(at, { weapon: 'bazooka' }); st.flush(); }
  }
  assert.ok(nav.nodeCostMul.length >= nav.count, 'the table covers the new nodes');
  for (let i = 0; i < nav.count; i++) assert.ok(nav.nodeCostMul[i] >= 1, 'no empty entry');
  const after = routes(nav, pts);
  assert.ok(after.bad <= before.bad + 2, `routes lost to damage: ${before.bad} failed before, ${after.bad} after (of ${pts.length / 2})`);
});
