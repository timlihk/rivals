// Bots against enemy drones, the runtime. A bot knows of an enemy
// drone only through its own eyes (the soldier vision cone, weather sight, line of sight and smoke) or ears (the
// rotor close by, the drone gun and the grenade's release from further, a round from the drone hitting it).
// Knowing of one, with no enemy soldier in view, it turns, takes its reaction time and fires the gun in its
// hands; at most DRONEHUNT.teamCap bots of a team take one drone. The rounds are the bot's own bullets of the
// shared ballistics, so a hit takes the drone's existing path (combatants.js rayHit zone 'drone' -> hits.js ->
// specials hurtDrone). Rules: src/bot_dronehunt_rules.js; numbers: src/config_bot_dronehunt.js.
//   huntUpdate(bot, dt)   perception and the decision, after the senses (bot.js)
//   huntAim(bot, dt, eye, out)   the view a hunting bot wants ({ y, p }), or false (bot_aim.js)
//   huntFire(gun, st, def)       a round at the drone when on target; true while a drone owns the trigger
//   huntHear / huntHurt / droneCue   the sounds and hits that give a drone away
import * as THREE from 'three';
import { DRONEHUNT as C } from './config_bot_dronehunt.js';
import { DRONE, DRONE_GUN_ID } from './config_specials.js';
import { droneTune } from './drone_rules.js';
import { DRONE_BOMB_ID } from './config_dronebomb.js';
import { AI as A, AI_RANGE, gauss, rand } from './config.js';
import { BOT_TUNING } from './bot_hooks.js';
import { jitterXZ, lightNoticeMul, noticeStep } from './bot_perception.js';
import { smokeBlocks } from './bot_smoke.js';
import { burstSize, leadPoint } from './bot_aim_math.js';
import { laneClear } from './bot_team.js';
import {
  angularSpeed, claimDrone, droneHeard, droneNoticeTime, droneRange, droneSigma, droneWeapon, fireWindow,
  huntOn, soldierFirst, viewAngleDeg,
} from './bot_dronehunt_rules.js';

const _e = new THREE.Vector3(), _f = new THREE.Vector3(), _lp = { x: 0, y: 0, z: 0 }, _j = { x: 0, z: 0 };
const _ray = { end: 0 };
const SOUND = { shot: true, drop: true };

// The game's drones in the air this frame ({ id, x, y, z }, pooled) and the engagement claims per team.
// The switch is the config object itself (cfg.enabled), reachable from a test page as __game._dh.cfg.
export function huntWorld(g) {
  let w = g._dh;
  if (!w) w = g._dh = { cfg: C, t: NaN, n: 0, drones: [], claims: new Map() };
  if (w.t !== g.time) { w.t = g.time; airborne(w, g); }
  return w;
}

function airborne(w, g) {
  const R = g.roster, sp = g.specials;
  w.n = 0;
  if (!R || !sp || !sp.dronePose) return;
  for (let i = 0; i < R.list.length; i++) {
    const c = R.list[i];
    if (!c.ent || !c.ent.alive) continue;
    const p = sp.dronePose(c.id);
    if (!p) continue;
    const o = w.drones[w.n] || (w.drones[w.n] = { id: 0, x: 0, y: 0, z: 0 });
    o.id = c.id; o.x = p.x; o.y = p.y; o.z = p.z;
    w.n++;
  }
}

function droneOf(w, id) {
  for (let i = 0; i < w.n; i++) if (w.drones[i].id === id) return w.drones[i];
  return null;
}

function state(bot) {
  return bot.dh || (bot.dh = {
    known: new Map(), checkT: (bot.id % 7) / (7 * C.checkHz), stamp: 0, engaged: null, react: 0, settleT: 0,
    errY: 0, errP: 0, errYT: 0, errPT: 0, errT: 0, cueX: 0, cueY: 0, cueZ: 0, cueAt: Infinity, cueUntil: -Infinity,
  });
}

// what the bot knows of one drone: noticing progress, last sighting, the velocity it read from its sightings
function knowledge(s, id) {
  let k = s.known.get(id);
  if (!k) {
    k = { id, notice: 0, seen: false, seenT: -1e9, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, firedT: -1e9, stamp: 0 };
    s.known.set(id, k);
  }
  return k;
}

function forgetAll(bot) {
  const s = bot.dh;
  if (!s) return;
  s.known.clear(); s.engaged = null; s.cueUntil = -Infinity;
}

export const huntEngaged = (bot) => !!(bot.dh && bot.dh.engaged);

export function huntUpdate(bot, dt) {
  const g = bot.game;
  if (!huntOn(C, bot.diff) || bot.piloting || !g.specials || !g.physics) { forgetAll(bot); return; }
  const w = huntWorld(g), s = state(bot);
  if (!w.n && !s.engaged && !s.known.size) return;
  s.react -= dt; s.settleT += dt;
  if ((s.checkT -= dt) > 0) return;
  const step = 1 / C.checkHz;
  s.checkT += step * Math.max(1, Math.ceil(-s.checkT / step + 1e-9));
  look(bot, s, w, g.time, step);
  decide(bot, s, w, g.time);
}

// one look for every enemy drone in the air: the soldier cone, the weather, line of sight and smoke
function look(bot, s, w, now, dt) {
  const g = bot.game, D = bot.diff, R = g.roster, weather = g.weather, wx = weather ? weather.key : 'clear';
  const alert = now - bot.senses.alertT < A.alertWindow;
  const hearMul = D.hearing * (weather ? weather.hearMul(C.rotorHear) : 1) * (droneTune(g).bot?.rotorMul ?? 1);
  bot.eye(_e);
  s.stamp++;
  for (let i = 0; i < w.n; i++) {
    const d = w.drones[i];
    if (!R.hostile(d.id, bot.id, false)) continue;
    const k = knowledge(s, d.id);
    k.stamp = s.stamp;
    const dx = d.x - _e.x, dy = d.y - _e.y, dz = d.z - _e.z, dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!k.seen && droneHeard(C, 'rotor', dist, hearMul)) cue(bot, s, d.x, d.y, d.z, dist, now);
    const firing = now - k.firedT < BOT_TUNING.flashWindow;
    const speed = Math.sqrt(k.vx * k.vx + k.vy * k.vy + k.vz * k.vz);
    const t = droneNoticeTime(D, A, C, viewAngleDeg(bot.yaw, bot.pitch, dx, dy, dz), dist,
      weather ? weather.visDist(dist) : dist, speed > A.movingSpeed, alert, lightNoticeMul(wx, true, firing, BOT_TUNING));
    const inSight = t !== Infinity && sightLine(g, d, dx, dy, dz, dist);
    k.notice = noticeStep(k.notice, dt, inSight ? t : Infinity, A);
    if (inSight && k.notice >= 1) sighted(k, d, now, D);
    else k.seen = false;
  }
  for (const k of s.known.values()) {
    if (k.stamp !== s.stamp || (!k.seen && k.notice <= 0 && now - k.seenT > C.forget)) {
      if (s.engaged === k) s.engaged = null;
      s.known.delete(k.id);
    }
  }
}

function sightLine(g, d, dx, dy, dz, dist) {
  if (!g.physics.los(_e.x, _e.y, _e.z, d.x, d.y, d.z)) return false;
  if (!g.fx?.particles?.normal) return true;
  const k = dist ? 1 / dist : 0;
  _f.x = dx * k; _f.y = dy * k; _f.z = dz * k; _ray.end = dist;
  return !smokeBlocks(g, _e, _f, _ray);
}

function sighted(k, d, now, D) {
  if (k.seen && now > k.seenT) {
    const h = now - k.seenT, a = 1 - Math.exp(-h / (D.velTau ?? C.velTau));
    k.vx += ((d.x - k.x) / h - k.vx) * a; k.vy += ((d.y - k.y) / h - k.vy) * a; k.vz += ((d.z - k.z) / h - k.vz) * a;
  } else if (!k.seen) { k.vx = k.vy = k.vz = 0; }
  k.seen = true; k.seenT = now; k.x = d.x; k.y = d.y; k.z = d.z;
}

// engage the nearest seen drone in range of the weapon in hand, unless a soldier comes first or the team's
// places on it are taken
function decide(bot, s, w, now) {
  const S = bot.senses, def = bot.weapons[bot.current]?.def;
  let best = null, bd = Infinity;
  if (!soldierFirst(C, S.visible, now - S.focus.fightT) && droneWeapon(def)) {
    for (const k of s.known.values()) {
      if (!k.seen) continue;
      const dist = Math.hypot(k.x - bot.body.x, k.y - bot.body.y - 1.5, k.z - bot.body.z);
      if (dist < bd && droneRange(C, bot.current, dist, AI_RANGE)) { best = k; bd = dist; }
    }
  }
  if (best && !claim(w, bot, best.id, now)) best = null;
  if (best && best !== s.engaged) {
    s.react = bot.diff.reaction * rand(0.85, 1.25) * C.reactMul;
    s.settleT = 0; s.errT = 0;
  }
  s.engaged = best;
}

function claim(w, bot, id, now) {
  let team = w.claims.get(bot.team);
  if (!team) { team = new Map(); w.claims.set(bot.team, team); }
  const r = claimDrone(team.get(id) || [], bot.id, now, C.teamCap, C.claimHold);
  if (r.ok) team.set(id, r.list);
  return r.ok;
}

// a sound or a hit from a drone: the eyes go there after a share of the reaction time (never a firing solution)
function cue(bot, s, x, y, z, dist, now) {
  if (now >= s.cueAt && now < s.cueUntil) return;
  jitterXZ(_j, x, z, C.cueErr * dist, Math.random);
  s.cueX = _j.x; s.cueY = y; s.cueZ = _j.z;
  s.cueAt = now + bot.diff.reaction * C.cueDelayMul;
  s.cueUntil = s.cueAt + C.cueHold;
  bot.senses.alertT = now;
}

// ---------------------------------------------------------------------------------------------- aim and fire
export function huntAim(bot, dt, eye, out) {
  const s = bot.dh, now = bot.game.time;
  if (!s) return false;
  const k = s.engaged;
  if (k) {
    const def = bot.weapons[bot.current].def, D = bot.diff;
    const dx = k.x - eye.x, dz = k.z - eye.z, flat = Math.hypot(dx, dz);
    const t = leadPoint(_lp, k.x, k.y, k.z, k.vx, k.vz, flat, def, D.lead, 0);
    _lp.y += k.vy * t * D.lead;
    error(bot, s, k, dt, Math.hypot(flat, k.y - eye.y));
    out.y = Math.atan2(-(_lp.x - eye.x), -(_lp.z - eye.z)) + s.errY;
    out.p = Math.atan2(_lp.y - eye.y, Math.hypot(_lp.x - eye.x, _lp.z - eye.z)) + s.errP;
    return true;
  }
  if (now < s.cueAt || now >= s.cueUntil || now - bot.senses.focus.fightT < C.soldierGrace) return false;
  out.y = Math.atan2(-(s.cueX - eye.x), -(s.cueZ - eye.z));
  out.p = Math.atan2(s.cueY - eye.y, Math.hypot(s.cueX - eye.x, s.cueZ - eye.z));
  return true;
}

// the wandering aim error of src/bot_aim.js _error, sized by droneSigma
function error(bot, s, k, dt, dist) {
  s.errT -= dt;
  if (s.errT <= 0) {
    s.errT = rand(C.errRefresh[0], C.errRefresh[1]);
    const b = bot.body;
    const sig = droneSigma(bot.diff, A, C, {
      dist, angSpeed: angularSpeed(k.vx, k.vy, k.vz, k.x - b.x, k.y - b.y - 1.5, k.z - b.z),
      ownSpeed: Math.hypot(b.vx, b.vz), settleT: s.settleT, suppression: bot.senses.suppression,
    });
    s.errYT = gauss() * sig; s.errPT = gauss() * sig;
  }
  const a = 1 - Math.exp(-6 * dt);
  s.errY += (s.errYT - s.errY) * a; s.errP += (s.errPT - s.errP) * a;
}

// gun: the bot's Gunner. True while a drone owns the trigger (the soldier logic is skipped), false otherwise.
export function huntFire(gun, st, def) {
  const bot = gun.bot, s = bot.dh, k = s && s.engaged;
  if (!k) return false;
  if (!droneWeapon(def) || s.react > 0 || !k.seen || (def.spinUp && !bot.spin?.ready)) return true;
  bot.eye(_e);
  const dist = Math.hypot(k.x - _e.x, k.y - _e.y, k.z - _e.z);
  const dy = angleWrap(bot.yaw - gun.wantY), dp = gun.wantP - bot.pitch;
  if (Math.hypot(dy, dp) > fireWindow(C, DRONE.radius, dist)) return true;
  const g = bot.game;
  if (!g.physics.los(_e.x, _e.y, _e.z, k.x, k.y, k.z)) return true;
  const cp = Math.cos(bot.pitch);
  _f.x = -Math.sin(bot.yaw) * cp; _f.y = Math.sin(bot.pitch); _f.z = -Math.cos(bot.yaw) * cp;
  if (!laneClear(bot, _e, _f, dist, def)) return true;
  if (def.auto && !def.arc) {
    if (gun.burstLeft <= 0) {
      if (gun.pauseT > 0) return true;
      gun.burstLeft = Math.min(C.burstMax, burstSize(dist, def, bot.diff, Math.random));
      gun.burstShot = 0;
    }
  } else gun.burstShot = 0;
  gun._shoot(st, def, false, dist);
  return true;
}

function angleWrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

// ---------------------------------------------------------------------------------------------- sounds, hits
// Bot.hear: a gunshot that came from the shooter's drone (within soundMatch of it) gives the drone away.
export function huntHear(bot, x, y, z, srcId) {
  const g = bot.game;
  if (!huntOn(C, bot.diff) || bot.piloting || srcId == null || !g.roster?.hostile(srcId, bot.id, false)) return;
  const d = droneOf(huntWorld(g), srcId);
  if (!d || Math.hypot(d.x - x, d.y - y, d.z - z) > C.soundMatch) return;
  heard(bot, d, 'shot');
}

function heard(bot, d, kind) {
  const g = bot.game, b = bot.body, s = state(bot), now = g.time;
  const dist = Math.hypot(d.x - b.x, d.y - b.y - 1.5, d.z - b.z);
  const hearMul = bot.diff.hearing * (g.weather ? g.weather.hearMul(C[kind + 'Hear']) : 1);
  if (!SOUND[kind] || !droneHeard(C, kind, dist, hearMul)) return;
  knowledge(s, d.id).firedT = now;
  if (!knowledge(s, d.id).seen) cue(bot, s, d.x, d.y, d.z, dist, now);
}

// A drone grenade's release (src/dronebomb_play.js, the owner's and a remote copy): every bot owned here hears it.
export function droneCue(g, ownerId, x, y, z) {
  const R = g.roster;
  if (!R || !C.enabled) return;
  const d = { id: ownerId, x, y, z };
  for (let i = 0; i < R.list.length; i++) {
    const bot = R.list[i].ent;
    if (R.list[i].kind !== 'bot' || !bot || bot.remote || !bot.alive || bot.piloting || !huntOn(C, bot.diff) ||
        !R.hostile(ownerId, bot.id, false)) continue;
    heard(bot, d, 'drop');
  }
}

// Bot.damage: a round of the drone gun or the drone's grenade. The bot feels where it came from (the soldier
// rule's bearing cone), looks up there, half-notices the drone, and its memory of the shooter is the drone's
// estimated place (so cover is sought from above, src/bot_brain.js _cover), not the pilot's hidden body.
export function huntHurt(bot, shooterId, weaponId) {
  if (weaponId !== DRONE_GUN_ID && weaponId !== DRONE_BOMB_ID) return;
  const g = bot.game;
  if (!huntOn(C, bot.diff) || bot.piloting) return;
  const d = droneOf(huntWorld(g), shooterId);
  if (!d) return;
  const s = state(bot), b = bot.body, now = g.time, k = knowledge(s, d.id);
  k.notice = Math.max(k.notice, A.hurtNotice);
  k.firedT = now;
  if (k.seen) return;
  const dist = Math.hypot(d.x - b.x, d.y - b.y - 1.5, d.z - b.z);
  const cone = (bot.diff.unseenConeDeg ?? 20) * Math.PI / 180;
  const bearing = Math.atan2(d.z - b.z, d.x - b.x) + (Math.random() * 2 - 1) * cone;
  const flat = Math.hypot(d.x - b.x, d.z - b.z) * rand(0.7, 1.3);
  const ex = b.x + Math.cos(bearing) * flat, ez = b.z + Math.sin(bearing) * flat, err = Math.max(3, dist * Math.sin(cone));
  s.cueAt = Infinity; cue(bot, s, ex, d.y, ez, 0, now);
  const tr = bot.senses.tracks.get(shooterId);
  if (tr && !tr.visible) tr.mem.sense(ex, d.y - 1.5, ez, now, false, A.unseenHitConf, err, A);
  bot.senses.unseenYaw = Math.atan2(-(ex - b.x), -(ez - b.z));
}
