// Headless host AI with the registered maps' real collision, nav, roster and squad scheduler.
// Render, sound, net and damage delivery are sinks. Bodies stay alive throughout a run.
import { loadMaps } from './map_harness.mjs';
import { soldier } from './bot_stub.mjs';
import { Group, Scene } from 'three';
import { Roster } from '../../src/combatants.js';
import { Squad } from '../../src/bot_squad.js';
import { DIFFICULTY } from '../../src/config.js';
import { registerHooks } from 'node:module';
const drawing = registerHooks({
  load(url, ctx, next) {
    return url.endsWith('/src/soldier_asset.js') ? {format:'module', source:'export function withSoldierAsset() {}', shortCircuit:true} : next(url, ctx);
  },
});
const { Bot } = await import('../../src/bot.js');
drawing.deregister();
export const { MAP_ORDER, build } = await loadMaps();
const noop = () => {}, zero = () => 0, loop = { set: noop };
class SimBot extends Bot {
  _newModel() {
    this.model = { root: new Group(), guns: {}, update: noop, setGun: noop, muzzleWorld: o => this.eye(o) };
  }
  _pose() {}
}

export function seedRandom(seed) {
  Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed + 0.5) / 4294967296; };
}

export function simulation(world, count, difficulty = 'normal') {
  const g = { map: world.map, nav: world.nav, physics: world.physics, time: 0, mode: 'tdm', qualityLevel: 'low',
    state: 'live', scene: new Scene(), S: {glow:null}, botGun: 'm4a1', roster: new Roster(),
    audio: { loop: () => loop, step: noop, gunshot: noop, magOut: noop, magIn: noop, bolt: noop, shellIn: noop, swap: noop, swish: noop, pin: noop },
    later: noop, fx: { shot: noop, spawn: noop, S: {} }, panTo: zero, distTo: zero, hit: noop,
    nades: { list: [], prime: holder => ({ holder, fuse: 0 }), release(n) { n.holder = null; } }, spawnGrenade: noop, gadgets: { stickies: { list: [], armed: () => [] } }, ballistics: { fire: noop, pool: [] } };
  const bots = [];
  g.squad = new Squad(g);
  g.player = soldier(0, 0);
  const spawn = g.map.spawnsA[0];
  Object.assign(g.player.body, { x: spawn[0], y: spawn[1], z: spawn[2] });
  g.roster.add({ id: 1, team: 0, kind: 'local', ent: g.player });
  g.noise = (x, y, z, loud, id) => { for (const bot of bots) bot.hear(x, y, z, loud, id); };
  for (let i = 0; i < count; i++) {
    const team = 1 - i % 2, pts = team ? g.map.spawnsB : g.map.spawnsA;
    const bot = new SimBot(g, { team, id: 100 + i });
    g.roster.add({ id: bot.id, team, kind: 'bot', ent: bot });
    const pt = pts[(i >> 1) % pts.length];
    bot.reset(...pt, team ? g.map.yawB : g.map.yawA, DIFFICULTY[difficulty]);
    bots.push(bot);
  }
  return { g, bots };
}
