import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from 'three';

const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
registerHooks({
  resolve: (spec, ctx, next) => (ASSET.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url.startsWith('stub:')
    ? { format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default ' + JSON.stringify(''), shortCircuit: true }
    : next(url, ctx)),
});
const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

const warn = console.warn;
console.warn = () => {};
const { FX } = await import('../src/fx.js');
const { Roster } = await import('../src/combatants.js');
console.warn = warn;

const PHYS = { solids: [], groundY: () => 0, boxFree: () => true, los: () => true, raycast: () => false };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function mkSetup() {
  const scene = new THREE.Scene();
  const roster = new Roster();
  roster.reset(1);
  const jobs = [];
  const game = {
    qualityLevel: 'high',
    scene,
    physics: PHYS,
    myId: 1,
    roster,
    player: { alive: true, life: 1, body: { vx: 0, vy: 0, vz: 0 } },
    arsenal: { current: 'ar' },
    later: (delay, fn, data) => jobs.push({ delay, fn, data }),
    runJobs: () => { const list = jobs.splice(0); for (const j of list) j.fn(j.data); },
  };
  roster.add({ id: 1, kind: 'local', owner: 1, team: 0, ent: game.player });
  const fx = new FX(scene, {}, {}, PHYS, game);
  return { fx, game, roster, jobs };
}

test('heat smoke does not transfer on weapon switch, and airborne wisps continue drifting', () => {
  const { fx, game } = mkSetup();
  const shots = fx.shots;
  const dir = V(0, 0, -1);

  for (let i = 0; i < 10; i++) shots.fire({ id: 1, weapon: 'ar', muzzle: V(0, 1.4, -1), dir, firstPerson: true });
  assert.equal(shots.hot(1), true);

  // Advance so barrel starts emitting wisps
  shots.update(0.2);
  shots.update(0.2);
  fx.particles.update(1 / 60);
  const airborneBefore = fx.particles.live;
  assert.ok(airborneBefore > 0, 'wisps spawned from hot AR');

  // Switch to revolver: hot() and follow() must reject, and zero new wisps spawn
  game.arsenal.current = 'revolver';
  assert.equal(shots.hot(1), false, 'revolver has no barrel heat from AR');
  assert.equal(shots.follow(1, V(8, 2, 8)), false, 'follow refuses mismatched weapon');
  const arEntry = shots.heat.find((h) => h.id === 1 && h.weapon === 'ar');
  assert.ok(arEntry);
  assert.equal(arEntry.x, 0, 'AR coordinates stay unmoved');

  let spawned = 0;
  const origSpawn = fx.particles.spawn.bind(fx.particles);
  fx.particles.spawn = (o) => { spawned++; return origSpawn(o); };
  shots.update(0.2);
  shots.update(0.2);
  fx.particles.spawn = origSpawn;
  assert.equal(spawned, 0, 'no wisps spawn while stowed AR is unequipped');

  // Existing airborne smoke stays alive and continues updating
  fx.particles.update(1 / 60);
  assert.ok(fx.particles.live >= airborneBefore - 1, 'existing airborne smoke keeps drifting');

  // Switching back to AR while still warm resumes following and emitting
  game.arsenal.current = 'ar';
  assert.equal(shots.hot(1), true);
  assert.equal(shots.follow(1, V(3, 1.5, 4)), true);
  assert.equal(arEntry.x, 3);
});

test('heat smoke clears on death and does not leak across respawn lives', () => {
  const { fx, game } = mkSetup();
  const shots = fx.shots;
  const dir = V(0, 0, -1);

  for (let i = 0; i < 10; i++) shots.fire({ id: 1, weapon: 'ar', muzzle: V(0, 1.4, -1), dir, firstPerson: true });
  assert.equal(shots.hot(1), true);

  game.player.alive = false;
  shots.update(0.2);
  assert.equal(shots.localHeat, null, 'death clears localHeat');
  assert.equal(shots.hot(1), false);

  // Respawn into life 2 with the same weapon
  game.player.alive = true;
  game.player.life = 2;
  shots.update(0.2);
  assert.equal(shots.hot(1), false, 'new life does not inherit dead life barrel heat');
});

test('delayed third-person cycle casing cancels on death, respawn, weapon switch or clear, and uses live pose', () => {
  const makeBot = (roster) => {
    const bot = {
      id: 100, alive: true, life: 1, current: 'shotgun',
      yaw: 0, pitch: 0,
      body: { vx: 0, vy: 0, vz: 0 },
      model: { muzzleWorld: (out) => out.set(10, 2, 10) },
    };
    roster.add({ id: 100, kind: 'bot', owner: 1, team: 1, ent: bot });
    return bot;
  };

  // A: death before cycleAt
  {
    const { fx, game, roster } = mkSetup();
    const bot = makeBot(roster);
    fx.shots.fire({ id: 100, weapon: 'shotgun', muzzle: V(0, 1.4, 0), dir: V(0, 0, -1), vx: 0, vz: 0 });
    bot.alive = false;
    game.runJobs();
    assert.equal(fx.casings.pool.some((c) => c.on), false, 'dead shooter does not eject delayed casing');
  }

  // B: respawn before cycleAt
  {
    const { fx, game, roster } = mkSetup();
    const bot = makeBot(roster);
    fx.shots.fire({ id: 100, weapon: 'shotgun', muzzle: V(0, 1.4, 0), dir: V(0, 0, -1), vx: 0, vz: 0 });
    bot.life = 2;
    game.runJobs();
    assert.equal(fx.casings.pool.some((c) => c.on), false, 'respawned shooter does not eject old-life casing');
  }

  // C: weapon switch before cycleAt
  {
    const { fx, game, roster } = mkSetup();
    const bot = makeBot(roster);
    fx.shots.fire({ id: 100, weapon: 'shotgun', muzzle: V(0, 1.4, 0), dir: V(0, 0, -1), vx: 0, vz: 0 });
    bot.current = 'revolver';
    game.runJobs();
    assert.equal(fx.casings.pool.some((c) => c.on), false, 'switched weapon does not eject old weapon casing');
  }

  // D: shots.clear() before cycleAt
  {
    const { fx, game, roster } = mkSetup();
    makeBot(roster);
    fx.shots.fire({ id: 100, weapon: 'shotgun', muzzle: V(0, 1.4, 0), dir: V(0, 0, -1), vx: 0, vz: 0 });
    fx.shots.clear();
    game.runJobs();
    assert.equal(fx.casings.pool.some((c) => c.on), false, 'clear() cancels pending delayed casing');
  }

  // E: alive, same life & weapon, moved/turned before cycleAt -> ejects from live muzzle & velocity
  {
    const { fx, game, roster } = mkSetup();
    const bot = makeBot(roster);
    fx.shots.fire({ id: 100, weapon: 'shotgun', muzzle: V(0, 1.4, 0), dir: V(0, 0, -1), vx: 0, vz: 0 });
    bot.yaw = Math.PI / 2;
    bot.body.vx = 5;
    bot.body.vz = -3;
    game.runJobs();
    const c = fx.casings.pool.find((k) => k.on);
    assert.ok(c, 'live shooter ejects delayed casing');
    assert.ok(Math.abs(c.x - 10) < 1 && Math.abs(c.y - 2) < 0.5 && Math.abs(c.z - 10) < 1, 'uses live muzzleWorld');
    assert.ok(c.vx > 3, 'uses live shooter velocity');
  }
});
