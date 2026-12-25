// Deterministic replay of a duel and a team round through the game logic in Node (no browser). It must run
// unchanged on the release tree too (it imports only modules every build has), so tools/replay-golden.mjs can
// record the golden trace from the release commit and test/replay_standard.test.mjs compares against it.
// What runs for real: the AI bots (bot_sim.mjs: real map colliders, nav, senses, aim, trigger, squad), the
// Ballistics (flight, cover, ricochet, damage), CombatPart.hit, Player (eye, hit volumes, damage), the
// player's shots through Arsenal.prototype.tryFire (spread, cone, recoil pattern, 'fire' messages), the
// AI's network messages ('fire', 'pass', 'hit' to a remote puppet). Sinks: drawing, sound, the HUD.
//   runReplay({ scenario: 'duel' | 'team' | 'duelLong', inputs?, record?, prepare?(g), frames? }) ->
//     { trace: [events], inputs: [frames] }   event: ['shot' | 'hit' | 'death' | 'net', frame, ...]
// record: build the player's inputs with a simple aim-at-nearest-enemy controller (the recording); otherwise
// the given inputs are replayed frame by frame, whatever the world does.
import { build, simulation, seedRandom } from './bot_sim.mjs';
import { Vector3 } from 'three';
// after bot_sim (its map harness stubs the embedded assets these modules pull in)
const { Player } = await import('../../src/player.js');
const { Arsenal, WeaponState } = await import('../../src/weapons.js');
const { Ballistics } = await import('../../src/ballistics.js');
const { CombatPart } = await import('../../src/hits.js');
const { RecoilState } = await import('../../src/recoil.js');
const { FeelState } = await import('../../src/recoil_feel.js');
const { rayAabb } = await import('../../src/ballistics_math.js');
const { crouchEaseStep } = await import('../../src/crouch_view.js');
const { DIFFICULTY, PLAYER, damp } = await import('../../src/config.js');
// The golden was recorded with the bot levels of its release. Veteran and Elite were retuned on 2026-12-25
// (the design notes); the replay keeps the recorded values so that it still pins everything else.
const GOLDEN_LEVELS = {
  hard: { ...DIFFICULTY.hard, reaction: 0.125, aimSigma: 0.31, dmgMul: 0.9 },
  normal: { ...DIFFICULTY.normal, reaction: 0.30, aimSigma: 0.7, dmgMul: 0.53 },
};
const { TEAM } = await import('../../src/config_team.js');

const DT = 1 / 60;
const noop = () => {};
export const SCENES = {
  duel: { map: 'pier', bots: 1, frames: 3000, seed: 4385, mode: 'duel', weapon: 'ar', botGun: 'ak12' },
  team: { map: 'pier', bots: 4, frames: 3600, seed: 9021, mode: 'tdm', weapon: 'm4a1', botGun: 'm4a1' },
  duelLong: { map: 'pier', bots: 1, frames: 2400, seed: 771, mode: 'duel', weapon: 'shotgun', botGun: 'sniper' },
};
const worlds = new Map();
const world = (key) => worlds.get(key) || worlds.set(key, build(key)).get(key);

// a soldier's hit volume without bones (the stub model has none): one box, zones by height as the player's
function boxRaycast(ox, oy, oz, dx, dy, dz, maxT, out) {
  if (!this.alive) return null;
  const b = this.body, r = PLAYER.radius, H = PLAYER.height + (PLAYER.crouchHeight - PLAYER.height) * this.crouchT;
  const t = rayAabb(ox, oy, oz, dx, dy, dz, b.x - r, b.y, b.z - r, b.x + r, b.y + H, b.z + r);
  if (t < 0 || t > maxT) return null;
  const h = oy + dy * t - b.y, hit = out || { point: new Vector3() };
  hit.t = t; hit.zone = h > H - 0.3 ? 'head' : h < H * 0.45 ? 'limb' : 'body';
  hit.point.set(ox + dx * t, oy + dy * t, oz + dz * t);
  return hit;
}

const num = (v) => (typeof v === 'number' ? v : 0);
function stubGame(g, log) {
  const fx = { shot: noop, spawn: noop, S: {}, impact: noop, tracer: () => null, sparks: noop, flash: noop, water: null };
  Object.assign(g.audio, { hit: noop, kill: noop, hurt: noop, whiz: noop, dryFire: noop, gunshot: noop, concussion: noop, ui: noop });
  g.fx = fx; g.trails = null; g.destruct = null; g.looseCones = null; g.specials = null;
  g.hud = { num: noop, hitmarker: noop, flashHurt: noop, damageDir: noop, medals: null };
  g.netSync = { renderTs: () => 0 };
  g.net = { send: (m) => log.push(['net', g.frame, JSON.stringify(m)]), flush: noop, serverNow: () => 0, host: true };
  g.mp = { role: 'host' };
  g.input = { btnPressed: [false, false, false], btn: [false, false, false] };
  g.later = noop; g.endRound = noop; g.onFoeKilled = noop; g.onPlayerHurt = noop; g.onPlayerDeath = noop;
  g.onOwnedDeath = (c, info) => log.push(['death', g.frame, c.id, num(info && info.by)]);
  g._hurtLocal = CombatPart.prototype._hurtLocal; g._hurtBot = CombatPart.prototype._hurtBot;
  g._sumTick = CombatPart.prototype._sumTick; g._statHit = noop;
  Object.defineProperty(g, 'myId', { get: () => g.roster.localId, configurable: true });
  Object.defineProperty(g, 'isHost', { get: () => true, configurable: true });
  const hit = CombatPart.prototype.hit;
  g.hit = (v, dmg, zone, point, w, s, o) => { log.push(['hit', g.frame, v, s, w, zone, dmg]); return hit.call(g, v, dmg, zone, point, w, s, o); };
}

// the player's gun: the shipped trigger path (Arsenal.prototype.tryFire) on a headless arsenal
function headlessArsenal(g, weapon) {
  const ars = Object.create(Arsenal.prototype);
  Object.assign(ars, {
    game: g, states: { [weapon]: new WeaponState(weapon) }, current: weapon, heldFrag: null, readyIn: 0, switchDir: 0,
    throwT: 0, tl: { name: null }, lastShot: Object.create(null), shots: 0, hits: 0, heads: 0, dealt: 0, ads: 0,
    spreadInput: {}, recoil: new RecoilState(), feel: new FeelState(), spin: { ready: true },
  });
  ars.muzzleWorld = (out) => g.player.eyePos(out);
  ars._shotFeel = function (player, st, d) { this._applyRecoil(player, d); st.bloom = Math.min(d.bloomMax, st.bloom + d.bloom); };
  return ars;
}

// the recording controller: aim at the nearest living enemy's chest, fire in bursts, strafe, crouch now and then
function controller(g, p, f) {
  let best = null, bd = Infinity;
  for (const c of g.roster.list) {
    if (c.kind === 'local' || !c.ent?.alive || !g.roster.hostile(p.id, c.id)) continue;
    const d = Math.hypot(c.ent.body.x - p.body.x, c.ent.body.z - p.body.z);
    if (d < bd) { bd = d; best = c.ent; }
  }
  const strafe = Math.sin(f / 70) * 2.4;
  const yaw = best ? Math.atan2(-(best.body.x - p.body.x), -(best.body.z - p.body.z)) + Math.sin(f / 13) * 0.02 : p.yaw;
  const pitch = best ? Math.atan2(best.body.y + 1.25 - (p.body.y + PLAYER.eye), Math.max(0.1, bd)) : 0;
  const fire = !!best && (f % 50) < 14 ? 1 : 0, crouch = (f % 300) > 220 ? 1 : 0, ads = (f % 400) > 250 ? 1 : 0;
  const r = (v) => Math.round(v * 1e4) / 1e4;
  return [r(p.spawn[0] + strafe), r(p.spawn[2]), r(yaw), r(pitch), fire | (crouch << 1) | (ads << 2)];
}

function applyInput(p, input, dt) {
  const [x, z, yaw, pitch, flags] = input, b = p.body;
  b.vx = (x - b.x) / dt; b.vz = (z - b.z) / dt; b.x = x; b.z = z; b.onGround = true;
  p.speed = Math.hypot(b.vx, b.vz); p.yaw = yaw; p.pitch = pitch;
  p.crouching = !!(flags & 2); b.h = p.crouching ? PLAYER.crouchHeight : PLAYER.height;
  p.crouchT = damp(p.crouchT, p.crouching ? 1 : 0, 14, dt);
  p.eyeCrouch = crouchEaseStep(p.crouchEase, p.crouching ? 1 : 0, dt);
  p.ads = damp(p.ads, flags & 4 ? 1 : 0, 12, dt);
  p._sway(dt);
  return !!(flags & 1);
}

export function runReplay({ scenario = 'duel', inputs = null, record = false, prepare = null, frames } = {}) {
  const S = SCENES[scenario], W = world(S.map), log = [], rec = [];
  seedRandom(S.seed);
  const { g, bots } = simulation(W, S.bots, 'hard');
  g.frame = 0; g.mode = S.mode; g.state = 'live'; g.qualityLevel = 'low'; g.botGun = S.botGun;
  stubGame(g, log);
  const p = new Player(g), sp = g.map.spawnsA[0];
  const me = g.roster.get(1);
  me.ent = p; g.player = p; me.team = S.mode === 'duel' ? -1 : 0; p.id = 1;
  p.spawn = sp;
  for (const b of bots) {
    b.raycast = boxRaycast;
    b.model.die = noop; b.model.revive = noop; b.model.updateDead = noop; b.model.dead = false;
  }
  let puppet = null;
  if (S.mode !== 'duel') { // a remote human's puppet on red: shots at it become 'hit' messages to its owner
    const Bot = bots[0].constructor;
    puppet = new Bot(g, { team: 1, id: 2 });
    g.roster.add({ id: 2, team: 1, kind: 'remote', owner: 2, ent: puppet });
    puppet.remote = true; puppet.update = noop; puppet.raycast = boxRaycast;
    puppet.model.die = noop;
  }
  if (prepare) prepare(g);
  // mesh / material ids drew from Math.random while the soldiers were built: the round draws from the seed again
  seedRandom(S.seed);
  p.reset(sp[0], sp[1], sp[2], g.map.yawA);
  for (const b of bots) b.reset(b.body.x, b.body.y, b.body.z, b.yaw, GOLDEN_LEVELS.hard);
  if (puppet) { const q = g.map.spawnsB[1] || g.map.spawnsB[0]; puppet.reset(q[0], q[1], q[2], g.map.yawB, GOLDEN_LEVELS.normal); puppet.alive = true; }
  g.ballistics = new Ballistics(g);
  const fire = g.ballistics.fire.bind(g.ballistics);
  g.ballistics.fire = (o) => {
    log.push(['shot', g.frame, o.owner, o.def.id, o.origin.x, o.origin.y, o.origin.z, o.dir.x, o.dir.y, o.dir.z]);
    return fire(o);
  };
  const ars = headlessArsenal(g, S.weapon), pending = [];
  g.arsenal = ars;
  const n = frames || S.frames;
  for (let f = 0; f < n; f++) {
    g.frame = f; g.time += DT;
    for (let k = pending.length - 1; k >= 0; k--) {
      if (pending[k].at > g.time) continue;
      const bot = pending[k].bot, pts = bot.team === 1 ? g.map.spawnsB : g.map.spawnsA, q = pts[f % pts.length];
      bot.reset(q[0], q[1], q[2], bot.team === 1 ? g.map.yawB : g.map.yawA, GOLDEN_LEVELS.hard);
      pending.splice(k, 1);
    }
    for (const b of bots) if (!b.alive && !pending.some((x) => x.bot === b)) pending.push({ bot: b, at: g.time + TEAM.respawn });
    if (!p.alive && p.deadT === 0) { p.deadT = DT; pending.push({ bot: { reset: () => p.reset(sp[0], sp[1], sp[2], g.map.yawA), team: 0, get alive() { return p.alive; } }, at: g.time + TEAM.respawn }); }
    const input = record ? controller(g, p, f) : inputs[f];
    if (record) rec.push(input);
    if (p.alive) {
      const st = ars.states[ars.current];
      st.update(DT);
      if (st.ammo <= 0 && !st.reloading) st.startReload();
      const shoot = applyInput(p, input, DT);
      ars.ads = p.ads;
      if (shoot) ars.tryFire(p);
    }
    g.squad.update(DT);
    g.ballistics.update(DT);
  }
  return { trace: log, inputs: rec };
}
