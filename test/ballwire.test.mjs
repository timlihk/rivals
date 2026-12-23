// Full flight/cover integration in a level-shot fixture. All numbers are arena balance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Ballistics } from '../src/ballistics.js';
import { dropAtRange, timeOfFlight } from '../src/ballistics_flight.js';
import { WEAPONS } from '../src/config.js';
import { ROUNDS } from '../src/config_ballistics.js';
import { Destructibles } from '../src/destruct.js';
import { DestructState } from '../src/destruct_state.js';
import { PaneGrid } from '../src/destruct_panes.js';
import { Physics } from '../src/physics.js';
import { Roster } from '../src/combatants.js';

const slab = (x, w, surface) => ({ minX: x, maxX: x + w, minY: -15, maxY: 15, minZ: -6, maxZ: 6, surface });
const origin = { x: 0, y: 2, z: 0 }, dir = { x: 1, y: 0, z: 0 };
function range(id, solids = [], { owner = 1, panes = [], target = 0 } = {}) {
  const impacts = [], hits = [], breaks = [], sounds = [];
  const roster = new Roster();
  const game = { myId: 1, state: 'live', arsenal: {}, roster, physics: new Physics(solids),
    fx: { impact(p, nx, ny, nz, surface) { impacts.push([p.x, p.y, surface, nx]); }, tracer() {} },
    audio: { whiz(...args) { sounds.push(args); } }, hit(id, dmg) { hits.push(dmg); } };
  roster.add({ id: 1, kind: 'local', ent: { alive: true, head(p) { p.set(6, 3, 0); } } });
  roster.add({ id: 3, kind: 'bot', ent: { alive: true } });
  roster.add({ id: 4, kind: 'remote', owner: 4, ent: { alive: true, raycast(x, y, z, dx, dy, dz, max) {
    const t = (target - x) / dx;
    return target && t >= 0 && t <= max ? { t, point: { x: target, y: y + dy*t, z: z + dz*t }, zone: 'body' } : null;
  } } });
  const defs = panes.map(box => ({ kind: 'glass', axis: 'x', box }));
  game.destruct = Object.assign(Object.create(Destructibles.prototype), {
    game, defs, panes: new PaneGrid(defs), state: new DestructState(defs),
    damage(i, dmg) { breaks.push(i); this.state.damage(i, dmg); },
    worldHit(b, c) { breaks.push(c.surface); },
  });
  const sim = new Ballistics(game), def = WEAPONS[id] || { id, ...ROUNDS[id], dmg: 100, head: 1, limb: 1, falloffStart: 400, falloffEnd: 401, falloffMin: 1 };
  const b = sim.fire({ origin, dir, def, owner, tracer: false });
  return { impacts, hits, sounds, breaks, b, sim, def };
}
function finish(r, hz = 60) {
  let ticks = 0;
  while (r.b.on && ticks++ < 2000) r.sim.update(1/hz);
  assert.equal(r.b.on, false);
  return ticks / hz;
}

test('every bullet loadout contacts walls on its own curve at 10/50/100/200, across frame rates', () => {
  for (const [id, p] of Object.entries(ROUNDS)) {
    assert.equal(WEAPONS[id]?.calibre, p.calibre, id);
    for (const x of [10, 50, 100, 200]) for (const hz of [20, 30, 60, 120]) {
      const r = range(id, [slab(x, 1, 'concrete')]), time = finish(r, hz);
      const expected = timeOfFlight(x, p.muzzleVel, p.dragRate);
      assert.ok(time >= expected - 1e-8 && time <= expected + 1/hz, id);
      assert.ok(Math.abs(origin.y - r.impacts[0][1] - dropAtRange(x, p.muzzleVel, p.dragRate, p.gravity)) < 0.003, id);
    }
  }
});

test('all classes lose health damage through light cover, hard cover stops even a clipped corner', () => {
  const materials = ['wood', 'metal', 'drywall', 'glass', 'concrete', 'dirt', 'stone', 'steel plate'];
  for (const surface of materials) {
    const damage = {};
    for (const id of Object.keys(ROUNDS)) {
      const r = range(id, [slab(3, 0.22, surface)], { target: 8 });
      finish(r); damage[id] = (r.hits[0] || 0) / r.def.dmg;
      if (materials.indexOf(surface) < 4) {
        assert.ok(damage[id] > 0 && damage[id] < 1);
        assert.deepEqual(r.impacts.slice(0, 2).map(row => row[3]), [-1, 1]);
      } else assert.equal(damage[id], 0);
    }
    if (damage.ar) assert.ok(damage.m82 > damage.sniper && damage.sniper > damage.ar);
  }
  const r = range('m82', [slab(3, 2.4, 'metal')], { target: 8 });
  finish(r); assert.equal(r.hits.length, 0);
});

test('entry and exit consume separate time, the next wall can touch the exit', () => {
  const r = range('ar', [slab(8.7, 1, 'wood'), slab(9.7, 0.1, 'concrete')], { target: 15 });
  r.sim.update(0.01);
  assert.equal(r.impacts.length, 1);
  assert.ok(r.b.x < 9.7 && r.b.cover);
  finish(r);
  assert.deepEqual(r.impacts.map(v => v[2]), ['wood', 'wood', 'concrete']);
  assert.deepEqual(r.hits, []);
});

test('pane grid and props share one two-layer budget, a body in front takes the first hit', () => {
  const panes = [slab(2, 0.05, 'glass'), slab(6, 0.05, 'glass')];
  const r = range('m82', [slab(4, 0.3, 'wood')], { target: 7, panes });
  finish(r); assert.equal(r.b.pens, 2); assert.deepEqual(r.breaks, [0, 'wood', 1]); assert.deepEqual(r.hits, []);
  const front = range('ar', [], { target: 1, panes }); finish(front);
  assert.equal(front.hits.length, 1); assert.deepEqual(front.breaks, []);
  const shattered = range('ar', [], { target: 7, panes });
  shattered.sim.game.destruct.state.level.fill(2);
  finish(shattered); assert.equal(shattered.b.pens, 0); assert.equal(shattered.hits.length, 1);
});

test('remote and host-bot near misses use the listener once, blocked and friendly shots stay quiet', () => {
  for (const owner of [3, 4]) {
    const r = range('ar', [slab(10, 0.1, 'concrete')], { owner }); finish(r);
    assert.equal(r.sounds.length, 1); assert.ok(r.sounds[0][1] <= 1.5 && r.sounds[0][5] > 343);
    const blocked = range('ar', [slab(5, 0.01, 'concrete')], { owner }); finish(blocked); assert.equal(blocked.sounds.length, 0);
    const friendly = range('ar', [], { owner }); friendly.sim.game.roster.get(owner).team = friendly.sim.game.roster.local.team = 1;
    finish(friendly); assert.equal(friendly.sounds.length, 0);
  }
  const bot = range('ar', [slab(2, 0.2, 'wood')], { owner: 3, target: 8 }); finish(bot);
  assert.equal(bot.b.pens, 1); assert.deepEqual(bot.hits, []);
});

test('the last near-wall tracer joins the impact even with an offset muzzle', () => {
  const r = range('ar', [slab(2, 1, 'concrete')]);
  let end;
  r.sim.game.fx.tracer = (a, b) => { end = b.clone(); };
  r.sim.reset();
  r.sim.fire({ origin, dir, def: WEAPONS.ar, muzzle: { x: 0, y: 1.4, z: 0.4 }, owner: 1 });
  r.sim.update(1/30);
  assert.equal(end.x, r.impacts[0][0]); assert.equal(end.y, r.impacts[0][1]); assert.equal(end.z, 0);
});
