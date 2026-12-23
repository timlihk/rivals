// Headless Hold match on a real map: the real bots (bot_sim.mjs: registered map, colliders, nav, roster,
// squad scheduler), a plain damage model, respawns and dom_rules.step — the way the host runs a match, with
// no browser. Bots shoot through bot_aim.js into game.hit (the same seam the host uses), so their objective
// work is measured against real combat, not against an idle world.
//   playMatch(key, opts) -> { mode, kills, owners, captures, flips, score, phase, win, idle, moves, shots }
// opts: mode 'hold' | 'tdm', seconds, dt, seed (Math.random), limit (Hold score limit).
import { build, simulation, seedRandom } from './bot_sim.mjs';
import { falloff } from '../../src/ballistics_math.js';
import { createState, step, noteKill, PHASE } from '../../src/dom_rules.js';
import { placePoints, navPathLen } from '../../src/dom_points.js';
import { teamSpawnSet } from '../../src/maps.js';
import { assignHoldBots, installHoldGoal } from '../../src/dom_bot_goal.js';
import { TEAM } from '../../src/config_team.js';
import { HOLD } from '../../src/config_hold.js';
import { holdWaveAt } from '../../src/hold_wave.js';
import { DIFFICULTY } from '../../src/config.js';

const noop = () => {};
const _wall = {};
const _point = { x: 0, y: 0, z: 0 };

// Ray against a sphere. Negative when the ray misses or starts inside past the near side.
function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const lx = cx - ox, ly = cy - oy, lz = cz - oz;
  const along = lx * dx + ly * dy + lz * dz;
  if (along < 0) return -1;
  const perp = lx * lx + ly * ly + lz * lz - along * along;
  const rr = r * r;
  if (perp > rr) return -1;
  return along - Math.sqrt(rr - perp);
}

// bot_sim's soldiers have no bone hitboxes, and its ballistics sink drops every round, so a rifle
// never wounded anyone. This is the same shot the aim code already aimed: a wall stops it, a
// head or a chest in front of that wall takes def.dmg with the real falloff.
export function hitscan(g, o) {
  const def = o && o.def, dir = o && o.dir, origin = o && o.origin;
  if (!def || !dir || !origin || !(def.dmg > 0) || def.melee) return;
  const world = g.physics.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, 180, _wall, true);
  let bestT = world ? _wall.t : 180, id = 0, zone = 'body';
  const shooter = g.roster.get(o.owner);
  const team = shooter ? shooter.team : -1;
  for (const c of g.roster.list) {
    const e = c.ent;
    if (!e || !e.alive || c.id === o.owner || c.team === team || !e.body) continue;
    const b = e.body;
    const head = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, b.x, b.y + 1.55, b.z, 0.18);
    const chest = raySphere(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, b.x, b.y + 0.95, b.z, 0.34);
    if (head >= 0 && head < bestT) { bestT = head; id = c.id; zone = 'head'; }
    else if (chest >= 0 && chest < bestT) { bestT = chest; id = c.id; zone = 'body'; }
  }
  if (!id) return;
  const mul = zone === 'head' ? (def.head || 1) : 1;
  _point.x = origin.x + dir.x * bestT;
  _point.y = origin.y + dir.y * bestT;
  _point.z = origin.z + dir.z * bestT;
  g.hit(id, def.dmg * mul * falloff(def, bestT) * (o.dmgMul || 1), zone, _point, def.id, o.owner);
}
const MOVED = 0.5;      // m: a bot that covered this much counts as walking, not idling
const CONTACT_S = 5;    // s after the last sighting / hit that a bot still counts as in contact
// goals that are a fight (or looking for one): a bot holding an angle at a threat is not idling
const COMBAT_GOALS = new Set(['engage', 'cover', 'peek', 'retreat', 'investigate', 'hunt']);
const ASSIGN_EVERY = 0.5;

const pointsCache = new Map();
export function points(key) {
  if (pointsCache.has(key)) return pointsCache.get(key);
  const world = build(key);
  const r = placePoints({
    bounds: world.map.bounds,
    spawns: { A: teamSpawnSet(world.map, 0).points, B: teamSpawnSet(world.map, 1).points },
    colliders: world.physics.solids,
    nodeAt: (x, y, z, c) => world.nav.nodeAt(x, y, z, c),
    pathLen: navPathLen(world.nav),
  });
  const entry = { world, r };
  pointsCache.set(key, entry);
  return entry;
}

export function playMatch(key, opts = {}) {
  const mode = opts.mode === 'tdm' ? 'tdm' : 'hold';
  const dt = opts.dt || 1 / 20;
  const seconds = opts.seconds || 240;
  const steps = Math.round(seconds / dt);
  seedRandom(opts.seed || 1207);
  const { world, r } = points(key);
  const pts = r.ok ? r.points : null;
  seedRandom(opts.seed || 1207);
  const { g, bots } = simulation(world, 8);
  g.roster.remove(1); // the idle dummy player is not part of the match: exactly 8 combatants
  g.ballistics = { fire: (round) => hitscan(g, round), update: noop, pool: [] };
  g.mode = mode;
  const out = {
    mode, key, kills: [0, 0], owners: [0, 0, 0], captures: 0, flips: 0, changes: 0,
    score: [0, 0], phase: -1, win: -1, idle: 0, shots: 0, pts: 0,
    contest: [0, 0, 0], freeze: [0, 0, 0], leadChanges: 0, firstContact: null, endedAt: null,
  };
  let st = null;
  if (mode === 'hold') {
    // the score limit is small on purpose: four minutes must produce a verdict either way
    st = createState({ points: pts.map((p) => [p.x, p.y, p.z]), rules: { limit: opts.limit || 30, dur: seconds } });
    g.dom = { st, inputs: [] };
    installHoldGoal();
  }
  for (const b of bots) {
    // the soldier model is a stub here: only the corpse animation is missing, so it is a no-op
    b.model.die = noop; b.model.revive = noop; b.model.updateDead = noop; b.model.dead = false;
    b.resetReason = null;
  }
  // Mesh and material uuids draw from Math.random while the bots are built, and the first match
  // creates a few materials that the next match reuses. That shifted every think timer. The match
  // itself is drawn again from the seed once those objects already exist.
  seedRandom(opts.seed || 1207);
  for (const b of bots) b.reset(b.body.x, b.body.y, b.body.z, b.yaw, b.diff);
  const spawnAt = (bot) => {
    const list = bot.team === 1 ? g.map.spawnsB : g.map.spawnsA;
    const p = list[Math.floor(Math.random() * list.length)];
    bot.reset(p[0], p[1], p[2], bot.team === 1 ? g.map.yawB : g.map.yawA, DIFFICULTY.normal);
  };
  const pending = [];
  g.hit = (v, dmg, zone, point, w, s, o = {}) => {
    const c = g.roster.get(v), bot = c && c.ent;
    if (!bot || !bot.alive || typeof bot.damage !== 'function') return;
    const killer = g.roster.get(s);
    out.shots += 0;
    bot.damage(dmg, zone, point, w, !!o.lethal, s);
    if (bot.hp > 0 || bot.alive) return;
    const kt = killer ? killer.team : -1;
    if (kt >= 0 && kt !== bot.team) out.kills[kt]++;
    if (st) noteKill(st, kt, bot.team);
    const period = opts.wave === undefined ? HOLD.wave : opts.wave;
    const minDelay = opts.waveMin === undefined ? TEAM.respawn : opts.waveMin;
    const at = mode === 'hold' && period > 0 ? holdWaveAt(g.time, period, minDelay, opts.wavePhase || 0) : g.time + TEAM.respawn;
    pending.push({ bot, at });
  };
  const inputs = g.dom ? g.dom.inputs : null;
  const own = [-1, -1, -1];
  let leader = 0;
  const idle = bots.map(() => 0), idleGoal = bots.map(() => ''), last = bots.map((b) => ({ x: b.body.x, z: b.body.z, t: 0, combat: 0 }));
  let assignT = 0;
  for (let i = 0; i < steps; i++) {
    g.time += dt;
    for (let k = pending.length - 1; k >= 0; k--) {
      if (pending[k].at <= g.time) { spawnAt(pending[k].bot); pending.splice(k, 1); }
    }
    g.squad.update(dt);
    if (st) {
      let n = 0;
      for (const c of g.roster.list) {
        const e = c.ent, p = inputs[n] || (inputs[n] = { id: 0, team: -1, alive: false, x: 0, z: 0 });
        p.id = c.id; p.team = c.team; p.alive = !!(e && e.alive);
        p.x = e && e.body ? e.body.x : 0; p.z = e && e.body ? e.body.z : 0;
        n++;
      }
      inputs.length = n;
      step(st, inputs, dt);
      for (let k = 0; k < st.evN; k++) {
        const e = st.ev[k];
        if (e.type === 'captured') out.captures++;
        else if (e.type === 'neutralise') out.flips++;
      }
      for (let k = 0; k < 3; k++) {
        if (st.owner[k] !== own[k]) { own[k] = st.owner[k]; out.changes++; }
        const blue = st.count[k][0], red = st.count[k][1];
        if (blue > 0 && red > 0) {
          out.contest[k] += dt;
          if (blue === red) out.freeze[k] += dt;
        }
      }
      if (st.score[0] !== st.score[1]) {
        const nowLead = st.score[0] > st.score[1] ? 1 : 2;
        if (leader && nowLead !== leader) out.leadChanges++;
        leader = nowLead;
      }
      if (out.endedAt == null && st.phase === PHASE.over) out.endedAt = +g.time.toFixed(1);
      assignT -= dt;
      if (assignT <= 0) { assignT = ASSIGN_EVERY; assignHoldBots(g); }
    }
    // idle accounting: a bot that is not in contact and not covering ground is idle. Contact is a visible
    // enemy, being hurt, firing, or a memory this fresh; movement resets the clock anyway.
    for (let k = 0; k < bots.length; k++) {
      const b = bots[k], L = last[k];
      if (!b.alive) { L.t = g.time; L.x = b.body.x; L.z = b.body.z; continue; }
      const S = b.senses, fought = g.time - Math.max(b.spawnT || 0, S.focus ? S.focus.fightT : -Infinity, S.hurtT || -Infinity);
      // in contact: an enemy in sight, a sighting / hit this recent, a burst on the way, or a combat goal
      const contact = S.visible || fought < CONTACT_S || (b.gun && b.gun.burstLeft > 0) || COMBAT_GOALS.has(b.brain.goal);
      if (contact) { L.t = g.time; L.contact = g.time; }
      const seen = S.visible || (b.gun && b.gun.burstLeft > 0);
      if (seen && out.firstContact == null) out.firstContact = +g.time.toFixed(1);
      if (Math.hypot(b.body.x - L.x, b.body.z - L.z) > MOVED) { L.t = g.time; L.x = b.body.x; L.z = b.body.z; }
      const id = g.time - Math.max(L.t, b.spawnT || 0);
      if (!contact && id > idle[k]) { idle[k] = id; idleGoal[k] = b.brain.goal; }
    }
    if (opts.onTick) opts.onTick({ g, st, dt, bots, out });
  }
  out.idle = Math.max(...idle);
  out.idleEach = idle.map((v, k) => [bots[k].id, +v.toFixed(1), idleGoal[k], +bots[k].body.x.toFixed(1), +bots[k].body.y.toFixed(1), +bots[k].body.z.toFixed(1)]);
  out.pending = pending.length;
  if (st) {
    for (let i = 0; i < 3; i++) out.owners[i] = st.owner[i];
    out.score = [...st.score];
    out.kills = [...st.kills];
    out.domKills = [...st.kills];
    out.phase = st.phase;
    out.win = st.win;
    out.us = st.us;
    out.over = st.phase === PHASE.over;
  }
  out.bots = bots.length;
  return out;
}
