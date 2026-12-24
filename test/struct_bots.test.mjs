// Bots and rubble (src/struct.js over the headless bot simulation): after every collapsible block of a map is
// down to rubble, a bot put on each heap walks off it, and a bot sent from one side of a ruin to the other gets
// there. School, The Peak and Town have the tall blocks; Port has the rows of low barriers; Pier has the huts
// (hollow: a bot inside the ruin walks out of it), Bridge two low blocks, Nam Wai blocks on terrain.
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, simulation, seedRandom } from './helpers/bot_sim.mjs';
import { Structures } from '../src/struct.js';
import { NavPatcher } from '../src/destruct_nav.js';
import { floorNear } from '../src/struct_plan.js';

const { setPath, moveBot, unstick } = await import('../src/bot_move.js');

function drive(bot, g, target, secs) {
  const b = bot.body, dt = 1 / 30;
  for (let t = 0; t < secs; t += dt) {
    g.time += dt; g.squad._paths = 0;
    if (Math.hypot(b.x - target.x, b.z - target.z) < 1 && Math.abs(b.y - target.h) < 0.6) return t;
    if (!bot.path || bot.pi >= bot.path.length) setPath(bot, target);
    moveBot(bot, dt); unstick(bot, dt);
  }
  return Infinity;
}
const put = (bot, x, y, z) => { Object.assign(bot.body, { x, y, z, vx: 0, vy: 0, vz: 0, onGround: true }); bot.path = null; bot.pi = 0; bot.brain.speed = 5; };

for (const key of ['school', 'peak', 'town', 'port', 'pier', 'bridge', 'namwai']) {
  test(`${key}: bots walk off every heap of rubble and past every ruin`, () => {
    const w = build(key);
    seedRandom(11);
    const { g, bots } = simulation(w, 1), bot = bots[0], ph = w.physics, nav = w.nav;
    const dx = { solids: ph.solids.slice(), nav: new NavPatcher(nav), epoch: 0, defs: null, state: null };
    const st = new Structures({ physics: ph, nav, map: w.map, mp: false, fx: null, roster: null }, dx, null);
    st.onMap();
    assert.ok(st.blocks.length > 0, `${key} has blocks`);
    let down = 0, off = 0, past = 0;
    for (const b of st.blocks) {
      const c = b.c, at = { x: c.minX - 0.2, y: c.minY + Math.min(1, b.H * 0.6), z: (c.minZ + c.maxZ) / 2 };
      for (let i = 0; i < 2 && b.stage < 2; i++) { st.burst(at, { weapon: 'bazooka' }); st.flush(); }
      if (b.stage === 2) down++;
    }
    assert.ok(down >= Math.min(st.blocks.length, 2), `${key}: ${down} of ${st.blocks.length} blocks down`);
    for (const b of st.blocks) {
      if (b.stage < 2) continue;
      const c = b.c, cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
      // walkable ground 1.5 m off each side
      const round = [[c.minX - 1.5, cz], [c.maxX + 1.5, cz], [cx, c.minZ - 1.5], [cx, c.maxZ + 1.5]]
        .map(([x, z]) => (floorNear(nav, x, c.minY, z) !== null ? nav.nodeAt(x, c.minY, z, 2) : null)).filter(Boolean);
      if (!round.length) continue;
      // on the heap: wherever a body can stand on the ruin
      const top = ph.groundY(cx, c.minY + 2, cz);
      if (top - c.minY < 1.2 && ph.boxFree(cx, top + 0.02, cz, 0.3, 1.8)) {
        put(bot, cx, top, cz);
        const t = drive(bot, g, round[0], 12);
        assert.ok(t < 10, `${key} block ${b.id}: off the heap after ${t.toFixed(1)} s`);
        off++;
      }
      if (round.length > 1) {
        const a = round[0], z = round[round.length - 1];
        put(bot, a.x, a.h, a.z);
        const t = drive(bot, g, z, 20);
        assert.ok(t < 15, `${key} block ${b.id}: round or over the ruin after ${t.toFixed(1)} s`);
        past++;
      }
    }
    assert.ok(off + past >= 2, `${key}: ${off} heaps left, ${past} ruins passed`);
  });
}
