// Headless Co-op Survival on a real map: the mode's own code (src/mode_coop.js mixed into a stub game: waves, arrivals,
// falls, revives, score, end) with the real bots, nav and collision (bot_sim.mjs) and hitscan damage (hold_sim.mjs).
// The human players are played by bots too (blue, `skill`), so the numbers say how a player of that strength fares.
//   playCoop(key, opts) -> { wave, score, seconds, over, won (the mission), chances (second chances used), revives, fell, moved, waves: [{ n, kind, size, secs }], ... }
// opts: seconds (default 600), seed, skill ('easy' | 'normal' | 'hard'), humans (1..4), base (the waves' difficulty),
//       god (players cannot fall), onTick({ g, D })
import { build, simulation, seedRandom } from './bot_sim.mjs';
import { hitscan } from './hold_sim.mjs';
import { mixin } from '../../src/mixin.js';
import { TdmSpawnPart } from '../../src/mode_tdm_spawn.js';
import { TdmLifePart } from '../../src/mode_tdm_life.js';
import { CoopPart } from '../../src/mode_coop.js';
import { DIFFICULTY } from '../../src/config.js';
import { COOP } from '../../src/config_coop.js';
import { PHASE, manOf, riseHp } from '../../src/coop_rules.js';

const noop = () => {};
const worlds = new Map();
const world = (key) => { if (!worlds.has(key)) worlds.set(key, build(key)); return worlds.get(key); };
class SimGame {}
for (const P of [TdmSpawnPart, TdmLifePart, CoopPart]) mixin(SimGame, P);

export function coopGame(key, opts = {}) {
  seedRandom(opts.seed || 77);
  const humans = opts.humans || 1, blue = Math.max(COOP.blueMin, humans);
  const { g: base, bots } = simulation(world(key), 8);
  const g = Object.assign(new SimGame(), base);
  g.squad.game = g; g.botGun = undefined; g.isHost = true; g.mode = 'coop'; g.mp = null; g.net = null;
  g.ballistics = { fire: (round) => hitscan(g, round), update: noop, pool: [] };
  g.arsenal = { root: {}, setLoadout: noop, reset: noop, states: {}, grenades: 0, shots: 0, hits: 0, heads: 0, dealt: 0 };
  g.hud = { banner: noop, setScope: noop, toast: noop }; g.hudTeam = { respawn: noop, feed: noop, end: noop };
  g.spectate = { begin: noop, end: noop, update: noop, active: false }; g.settings = { primary: 'ar' };
  g.later = noop; g._tdmRetiring = () => false; g._statRows = () => []; g._statShot = noop; g._statHit = noop; g._tdmSendSc = noop;
  g._tdmTeamOf = (id) => g.roster.teamOf(id);
  g._tdmKillEvent = (k) => { g._tdmScore(k); return true; };
  g._tdmEnd = () => { g.tdm.over = { win: 0 }; };
  g._coopView = { begin: noop, hide: noop, frame: noop, debug: () => null };
  g.roster.reset(1);
  const list = [];
  for (let i = 0; i < blue + COOP.reds; i++) {
    const b = bots[i], red = i >= blue, human = i < humans, id = human ? i + 1 : 100 + i;
    b.game = g; b.model.die = noop; b.model.revive = noop; b.model.updateDead = noop; b.model.dead = false;
    b.id = id; b.team = red ? 1 : 0; b.diff = DIFFICULTY[human ? opts.skill || 'normal' : COOP.buddy.diff];
    g.roster.add({ id, team: b.team, kind: i === 0 ? 'local' : human ? 'remote' : 'bot', owner: 1, name: 'P' + id, ent: b, diff: red ? opts.base || 'easy' : COOP.buddy.diff });
    list.push({ id, n: 'P' + id, team: b.team, bot: human ? 0 : 1 });
    if (i === 0) g.player = b;
  }
  for (const c of g.roster.list) if (c.kind === 'remote') c.seen = true;
  g.tdm = {
    id: 1, ws: 5, rules: { specials: false }, score: { tab: {}, seen: {}, k: [0, 0], seq: 0 }, spawns: [],
    names: new Map(list.map((r) => [r.id, { n: r.n, team: r.team, bot: !!r.bot }])),
    stats: { shots: 0, hits: 0, heads: 0, dealt: 0 }, dead: null, over: null, scT: 0,
  };
  g._coopBegin({}, false);
  g._tdmStartSpawns(list, 3, false);
  g.hit = (v, dmg, zone, point, wpn, s, o = {}) => {
    const c = g.roster.get(v), e = c && c.ent;
    if (!e || !e.alive || (e.protectedUntil || 0) > g.time || g.roster.teamOf(s) === c.team) return;
    if (opts.god && c.team === 0) return;
    e.damage(dmg, zone, point, wpn, !!o.lethal, s);
  };
  return g;
}

export function playCoop(key, opts = {}) {
  const g = coopGame(key, opts), D = g.coop, dt = 1 / 20, steps = Math.round((opts.seconds || 600) / dt);
  const out = { key, waves: [], maxAlive: 0, moved: 0, fell: 0, nearSpawn: Infinity, seenSpawn: 0, spawns: 0 };
  const spawnAt = g._tdmSpawnAt, move = g._coopMove, down = new Map();
  g._coopMove = function (c, b) { out.moved++; return move.call(this, c, b); };
  g._tdmSpawnAt = function (c, p) {
    const r = spawnAt.call(this, c, p);
    if (c.team === 1 && this.coop.st.wave) {
      out.spawns++;
      if (this.tdm.spawns.at(-1).seen) out.seenSpawn++;
      for (const o of this.roster.list) if (o.team === 0 && o.ent.alive) out.nearSpawn = Math.min(out.nearSpawn, Math.hypot(o.ent.body.x - p[0], o.ent.body.z - p[2]));
    }
    return r;
  };
  let began = 0, wave = 0;
  for (let i = 0; i < steps && !g.tdm.over; i++) {
    g.time += dt;
    for (const c of g.roster.list) {
      if (c.team !== 0 || c.kind !== 'remote' || c.ent.alive || !(D.st.men[c.id]?.wait > 0)) continue;
      g._tdmSpawnAt(c, g._coopRise(c)); // its own page would stand it up
      if (D.st.phase === PHASE.fight) c.ent.hp = riseHp(manOf(D.st, c.id));
    }
    g._tdmLifeFrame(dt);
    g.squad.update(dt);
    if (g.player.alive) g.player.update(dt); // the squad updates everyone but the local player
    g._tdmScoreFrame(dt);
    if (D.st.wave !== wave) { wave = D.st.wave; began = g.time; out.waves.push({ n: wave, kind: D.st.kind, size: D.st.total, secs: null }); }
    if (D.st.phase === PHASE.rest && wave && out.waves.at(-1).secs === null) {
      out.waves.at(-1).secs = Math.round(g.time - began);
      for (const c of g.roster.list) if (c.team === 0 && c.ent.alive) c.ent.hp = 100; // each page refills its own player
    }
    out.maxAlive = Math.max(out.maxAlive, g.roster.list.filter((c) => c.team === 1 && c.ent.alive).length);
    for (const c of g.roster.list) if (c.team === 0) { if (!c.ent.alive && !down.get(c.id)) out.fell++; down.set(c.id, !c.ent.alive); }
    if (opts.onTick) opts.onTick({ g, D });
  }
  return { ...out, wave: D.st.wave, score: D.st.score, revives: D.st.revives, won: !!D.st.won, chances: D.st.chance || 0, over: !!g.tdm.over, seconds: Math.round(g.time), left: D.st.left, phase: D.st.phase, log: D.log };
}
