// Headless Capture the Flag match on a real map: the real bots (bot_sim.mjs: registered map, colliders, nav,
// roster, squad scheduler), hitscan damage (hold_sim.mjs), respawn waves and ctf_rules.step through the same
// host glue the game uses (src/ctf_host.js, src/ctf_bot_goal.js). No browser.
//   playCtf(key, opts) -> { key, caps: [b, r], takes, picks, drops, returns: { touch, auto }, kills, firstCap,
//                           carryS: [b, r], dropLeft (share of the way home left at each drop), idle, score, win, phase, seconds }
// opts: seconds (default 600), dt, seed, diff: [blue, red] difficulty keys, count (bots, default 8), caps,
//       swap (blue plays from red's end and red from blue's: tells a map bias from a side bias)
import { build, simulation, seedRandom } from './bot_sim.mjs';
import { hitscan } from './hold_sim.mjs';
import { createState, step, PHASE, FLAG } from '../../src/ctf_rules.js';
import { placeBases } from '../../src/ctf_bases.js';
import { ctfInputs, dropPlace, noteKnown, applyCarriers } from '../../src/ctf_host.js';
import { assignCtfBots, installCtfGoal } from '../../src/ctf_bot_goal.js';
import { teamSpawnSet } from '../../src/maps.js';
import { TEAM } from '../../src/config_team.js';
import { CTF } from '../../src/config_ctf.js';
import { holdWaveAt } from '../../src/hold_wave.js';
import { DIFFICULTY } from '../../src/config.js';

const noop = () => {};
const worlds = new Map();

export function world(key) {
  if (worlds.has(key)) return worlds.get(key);
  const w = build(key);
  const spawns = { A: teamSpawnSet(w.map, 0).points, B: teamSpawnSet(w.map, 1).points };
  const r = placeBases({ spawns, nav: w.nav, los: (a, b, c, d, e, f) => w.physics.los(a, b, c, d, e, f), override: CTF.overrides[key], measure: false });
  const entry = { w, r, spawns };
  worlds.set(key, entry);
  return entry;
}

export function playCtf(key, opts = {}) {
  const dt = opts.dt || 1 / 20, seconds = opts.seconds || 600, steps = Math.round(seconds / dt);
  const diff = opts.diff || ['normal', 'normal'];
  seedRandom(opts.seed || 1221);
  const { w, r, spawns } = world(key);
  if (!r.ok) throw new Error(key + ': no bases ' + r.reason);
  seedRandom(opts.seed || 1221);
  const { g, bots } = simulation(w, opts.count || 8);
  g.roster.remove(1);
  g.ballistics = { fire: (round) => hitscan(g, round), update: noop, pool: [] };
  g.mode = 'ctf';
  const sw = !!opts.swap; // the sides swapped: blue plays from red's spawns and base (a map bias test)
  const st = createState({ bases: sw ? [r.bases[1], r.bases[0]] : r.bases, rules: { caps: opts.caps || 99, dur: seconds + 1 } });
  const D = { st, known: null, inputs: [] };
  g.ctf = D;
  installCtfGoal();
  const place = dropPlace(w.nav);
  for (const b of bots) { b.model.die = noop; b.model.revive = noop; b.model.updateDead = noop; b.model.dead = false; }
  seedRandom(opts.seed || 1221);
  const spawnAt = (bot) => {
    const red = (bot.team === 1) !== sw, list = red ? spawns.B : spawns.A;
    const p = list[Math.floor(Math.random() * list.length)];
    bot.reset(p[0], p[1], p[2], red ? g.map.yawB : g.map.yawA, DIFFICULTY[diff[bot.team]]);
    bot.protectedUntil = g.time + TEAM.protect;
  };
  for (const b of bots) spawnAt(b);
  const out = {
    key, caps: [0, 0], takes: [0, 0], picks: [0, 0], drops: [0, 0], returns: { touch: 0, auto: 0 }, kills: [0, 0],
    firstCap: null, dropLeft: [], carryS: [0, 0], idle: 0, seconds, diff, roles: {},
  };
  const pending = [];
  g.hit = (v, dmg, zone, point, wpn, s, o = {}) => {
    const c = g.roster.get(v), bot = c && c.ent;
    if (!bot || !bot.alive || (bot.protectedUntil || 0) > g.time) return;
    bot.damage(dmg, zone, point, wpn, !!o.lethal, s);
    if (bot.alive) return;
    const killer = g.roster.get(s), kt = killer ? killer.team : -1;
    if (kt >= 0 && kt !== bot.team) out.kills[kt]++;
    pending.push({ bot, at: holdWaveAt(g.time, CTF.wave, TEAM.respawn) });
  };
  let assignT = 0;
  const last = bots.map((b) => ({ x: b.body.x, z: b.body.z, t: 0 })), idle = bots.map(() => 0);
  for (let i = 0; i < steps && st.phase !== PHASE.over; i++) {
    g.time += dt;
    for (let k = pending.length - 1; k >= 0; k--) if (pending[k].at <= g.time) { spawnAt(pending[k].bot); pending.splice(k, 1); }
    g.squad.update(dt);
    ctfInputs(g, D.inputs);
    step(st, D.inputs, dt, place);
    for (let k = 0; k < st.evN; k++) {
      const e = st.ev[k];
      if (e.type === 'capture') { out.caps[e.team]++; if (out.firstCap == null) out.firstCap = +g.time.toFixed(1); }
      else if (e.type === 'take') out.takes[e.team]++;
      else if (e.type === 'pick') out.picks[e.team]++;
      else if (e.type === 'drop') {
        out.drops[e.team]++;
        // how much of the way home the carrier still had: straight distance to its base over base to base
        const f = st.flags[e.flag], h = st.bases[e.team], o = st.bases[e.flag];
        out.dropLeft.push(+(Math.hypot(f.x - h[0], f.z - h[2]) / (Math.hypot(o[0] - h[0], o[2] - h[2]) || 1)).toFixed(2));
      }
      else if (e.type === 'return') { if (e.id) out.returns.touch++; else out.returns.auto++; }
    }
    for (let t = 0; t < 2; t++) if (st.flags[1 - t].s === FLAG.carried) out.carryS[t] += dt;
    noteKnown(D, g.time);
    applyCarriers(g, st);
    assignT -= dt;
    if (assignT <= 0) {
      assignT = 1 / CTF.assignHz;
      assignCtfBots(g);
      for (const b of bots) if (b.ctfRole) out.roles[b.ctfRole.role] = (out.roles[b.ctfRole.role] || 0) + 1;
    }
    for (let k = 0; k < bots.length; k++) {
      const b = bots[k], L = last[k];
      const busy = !b.alive || b.senses.visible || b.brain.goal !== 'patrol' || Math.hypot(b.body.x - L.x, b.body.z - L.z) > 0.5
        || (b.ctfRole && b.ctfRole.role === 'defend');
      if (busy) { L.t = g.time; L.x = b.body.x; L.z = b.body.z; }
      idle[k] = Math.max(idle[k], g.time - L.t);
    }
    if (opts.onTick) opts.onTick({ g, st, bots, out });
  }
  out.idle = +Math.max(...idle).toFixed(1);
  out.score = [...st.score];
  out.win = st.win; out.phase = st.phase;
  out.carryS = out.carryS.map((v) => +v.toFixed(0));
  out.per10 = out.caps.map((c) => +(c * 600 / seconds).toFixed(1));
  return out;
}
