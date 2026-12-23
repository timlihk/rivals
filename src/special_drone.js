// Remote-controlled drone (pure: no THREE, no DOM, no game state). The player pilots a small quadcopter
// while their body stays behind. The game draws `cam` / `pos`, plays `events` and shoots the hull; it does
// not happen here. Distances in metres, speeds in m/s, times in seconds. The reducer never writes its
// arguments. Tuning: input.tune, one of DRONE_TUNES in src/config_drone_sortie.js; without one it is the classic
// drone, DRONE in src/config_specials.js. See the design notes.
import { DRONE, DRONE_PHASES, SHRINK } from './config_specials.js';
import { DRONE_TUNES } from './config_drone_sortie.js';
import { numerics, clamp } from './mathx.js';
import { freeFrom, keepLimits, launchPoint, moveBody } from './special_drone_move.js';
import { copyGun, freshGun, gunStep } from './special_drone_gun.js';
import { bombStep, copyBomb, freshBomb } from './special_drone_bomb.js';
import { boostShare, boostStep, copyBoost, freshBoost, speedCap } from './special_drone_boost.js';

const CLASSIC = DRONE_TUNES.classic;

/**
 * Picture quality at a distance from the pilot: 1 inside DRONE.rangeWarn, 0 at DRONE.maxRange.
 * @param {number} distance metres from the pilot to the drone
 * @returns {number} 0..1
 */
export function droneSignal(distance) {
  finite(distance, 'distance');
  if (distance < 0) throw new RangeError('special_drone: distance must be >= 0, got ' + distance);
  if (distance <= DRONE.rangeWarn) return 1;
  if (distance >= DRONE.maxRange) return 0;
  const u = (distance - DRONE.rangeWarn) / (DRONE.maxRange - DRONE.rangeWarn);
  return clamp(1 - u, 0, 1);
}

/**
 * @typedef {'idle'|'deploying'|'flying'|'diving'} DronePhase
 * @typedef {{x:number,y:number,z:number}} Vec3
 * @typedef {{t:number,nx:number,ny:number,nz:number}} SweepHit
 * @typedef {(x:number,y:number,z:number,radius:number,dx:number,dy:number,dz:number,dist:number) => (SweepHit|null)} SphereSweep
 *
 * @typedef {object} DroneInput
 * @property {boolean} [deploy] edge: send the drone up
 * @property {boolean} [recall] edge: come back now; control returns this frame, a dive does not splash
 * @property {boolean} [dive] edge: the one-shot dive (its own binding; the gun's trigger never dives)
 * @property {boolean} [trigger] primary fire held: the gun shoots while the drone is flying
 * @property {boolean} [boost] edge: the speed dash (src/special_drone_boost.js), when the tune has one
 * @property {boolean} [prox] a hostile body is within the tune's diveProx: a dive goes off here
 * @property {object} [tune] the match's drone (src/drone_rules.js droneTune); classic when absent
 * @property {boolean} [drop] edge: let go of the drone's grenade (the frag key; src/special_drone_bomb.js)
 * @property {number} [lookYaw] view yaw, rad (player.aimDir)
 * @property {number} [lookPitch] view pitch, rad, clamped to DRONE.lookPitch
 * @property {number} [stickX] -1..1 strafe
 * @property {number} [stickY] -1..1 forward
 * @property {number} [up] -1..1 climb / descend; 0 hovers
 * @property {Vec3} [aim] deploy direction; defaults to the look direction
 * @property {Vec3} pilot the body the range and the signal are measured from (required while airborne)
 * @property {Vec3} eye the eye the drone launches from (required to deploy)
 * @property {number} [floorY] floor under the drone; the altitude limit is off when this is absent
 * @property {SphereSweep} [sweep] sphere sweep; a miss is null. the normal points out of the solid
 * @property {(x:number,y:number,z:number,r:number)=>({x:number,y:number,z:number}|null)} [unstick] pushes a sphere out
 *   of whatever it overlaps (null when it is free); used before each move and at launch
 * @property {{id:number,ally:boolean,x:number,y:number,z:number,dist?:number}} [target] who the crosshair is on.
 *   only ally === false can be marked
 * @property {number} [damage] hit points taken this frame, >= 0
 * @property {boolean} [small] a shrunk pilot cannot deploy unless SHRINK.allowDrone
 * @property {boolean} [allowDrone] overrides that refusal
 * @property {boolean} [empty] no drone left this match (src/drone_stock.js): the launch is refused
 *
 * @typedef {object} DroneState
 * @property {DronePhase} phase
 * @property {Vec3} pos
 * @property {Vec3} vel
 * @property {number} yaw
 * @property {number} pitch
 * @property {number} roll
 * @property {number} tiltX forward tilt, rad
 * @property {number} tiltZ sideways tilt, rad
 * @property {number} hp
 * @property {number} battery seconds left
 * @property {number} cooldown seconds before the next launch
 * @property {number} t seconds in this phase
 * @property {number} signal 0..1
 * @property {Array<{id:number,life:number,x:number,y:number,z:number}>} marks
 * @property {number} lookId
 * @property {number} lookT
 * @property {boolean} present draw it
 * @property {boolean} pilotLocked the body is crouched, vulnerable, and not driving
 * @property {{x:number,y:number,z:number,yaw:number,pitch:number,roll:number,fov:number}} cam
 * @property {import('./special_drone_gun.js').DroneGun} gun
 * @property {import('./special_drone_bomb.js').DroneBomb} bomb the grenade carried this flight
 * @property {import('./special_drone_boost.js').DroneBoost} boost
 * @property {number} bank rad of camera bank from turning
 * @property {{phase:DronePhase,battery:number,batteryS:number,hp:number,signal:number,cooldown:number,markCount:number,canDeploy:boolean,diving:boolean,ammo:number,mag:number,spread:number}} hud
 * @property {Array<{type:string,reason?:string,id?:number}>} events a 'shot' carries x,y,z (the round's start,
 *   the drone's centre), mx,my,mz (the drawn muzzle), dx,dy,dz (the aim), spread (deg) and n (round index)
 */

/**
 * Fresh drone: in the bag, full battery, nothing marked.
 * @returns {DroneState}
 */
export function createDrone(tune = CLASSIC) {
  return blank(tune);
}

/**
 * One frame. Pure reducer: the arguments are never written, a new state is returned.
 * @param {DroneState|null} state
 * @param {DroneInput} [input]
 * @param {number} dt seconds, >= 0
 * @returns {DroneState}
 */
export function droneStep(state, input, dt) {
  finite(dt, 'dt');
  if (dt < 0) throw new RangeError('special_drone: dt must be >= 0, got ' + dt);
  const inp = readInput(input), T = inp.tune, D = T.drone;
  let s = copyState(state, T);
  s.events = [];
  s.marks = tickMarks(s.marks, dt);

  if (s.phase === 'idle') {
    s.cooldown = Math.max(0, s.cooldown - dt);
    if (inp.deploy && s.cooldown <= 0) {
      if (inp.empty) s.events = [{ type: 'refused', reason: 'empty' }];
      else if (inp.blocked) s.events = [{ type: 'refused', reason: 'small' }];
      else s = launch(s, inp);
    }
    return emit(s, inp);
  }

  if (inp.recall) return emit(end(s, 'recall', recallWait(s, D), { type: 'recall' }), inp);

  if (inp.damage > 0) {
    s = { ...s, hp: Math.max(0, s.hp - inp.damage) };
    if (s.hp <= 0) return emit(end(s, 'shot', D.destroyCooldown, { type: 'destroyed', reason: 'shot' }), inp);
  }

  const wantDive = inp.dive && s.phase !== 'diving';
  if (wantDive && (s.phase === 'flying' || s.phase === 'deploying')) {
    const dir = lookDir(inp.yaw, inp.pitch);
    s = { ...s, phase: 'diving', t: 0, vel: scale(dir, D.diveSpeed), yaw: inp.yaw, pitch: inp.pitch };
  } else {
    s = { ...s, yaw: inp.yaw, pitch: inp.pitch };
  }

  s = { ...s, battery: s.battery - dt, t: s.t + dt };
  s = dash(s, inp, dt);
  if (s.phase === 'diving') s = flyDive(s, inp, dt);
  else s = flyHover(s, inp, dt);

  if (s.phase === 'diving' && (s.impact || inp.prox || s.t >= D.diveTime)) {
    const at = s.pos;
    return emit(end(s, 'dive', D.destroyCooldown,
      { type: 'attack', x: at.x, y: at.y, z: at.z, radius: D.diveRadius, dmg: diveDmgOf(s, D) },
      { type: 'destroyed', reason: 'dive' }), inp);
  }
  if (s.battery <= 0) return emit(end(s, 'battery', D.batteryCooldown, { type: 'battery' }), inp);
  if (s.phase === 'deploying' && s.t >= D.deployTime) s = { ...s, phase: 'flying', t: 0 };
  s = shoot(s, inp, dt);
  s = dropBomb(s, inp);
  if (s.phase !== 'diving') s = watch(s, inp, dt);
  return emit(s, inp);
}

// ------------------------------------------------------------------------- helpers

const { finite } = numerics('special_drone');
function v3(x, y, z) { return { x, y, z }; }
function add(a, b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
function sub(a, b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
function scale(a, k) { return v3(a.x * k, a.y * k, a.z * k); }
function len(a) { return Math.hypot(a.x, a.y, a.z); }
function num(x, fallback) { return Number.isFinite(x) ? x : fallback; }

function vecOf(p, name) {
  if (!p || typeof p !== 'object') throw new TypeError('special_drone: ' + name + ' must be a vector');
  return v3(finite(p.x, name + '.x'), finite(p.y, name + '.y'), finite(p.z, name + '.z'));
}

function stick(input, key) {
  const v = input && input[key];
  if (v === undefined || v === null) return 0;
  return clamp(finite(v, key), -1, 1);
}

function lookDir(yaw, pitch) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  return v3(-Math.sin(yaw) * cp, sp, -Math.cos(yaw) * cp);
}

// a recall with the strike spent (the grenade gone or the belt empty) has to rearm, when the tune says so
function recallWait(s, D) {
  return D.rearmCooldown && (!(s.bomb.left > 0) || !(s.gun.ammo > 0)) ? D.rearmCooldown : D.recallCooldown;
}

// the grenade still aboard goes off with the dive, when the tune tells the two apart
function diveDmgOf(s, D) {
  return Number.isFinite(D.diveDmgSpent) && !(s.bomb.left > 0) ? D.diveDmgSpent : D.diveDmg;
}

function dash(s, inp, dt) {
  const { boost, started, on } = boostStep(s.boost, inp.boost, s.phase === 'flying', dt, inp.tune.boost);
  return { ...s, boost, dashing: on, events: started ? [...s.events, { type: 'boost' }] : s.events };
}

function blank(T) {
  const D = T.drone;
  return {
    phase: 'idle', pos: v3(0, 0, 0), vel: v3(0, 0, 0), yaw: 0, pitch: 0, roll: 0,
    tiltX: 0, tiltZ: 0, hp: D.hp, battery: D.batteryMax, cooldown: 0, t: 0, signal: 1,
    marks: [], lookId: 0, lookT: 0, present: false, pilotLocked: false, impact: false,
    cam: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 0 }, gun: freshGun(T.gun), bomb: freshBomb(), boost: freshBoost(), bank: 0,
    hud: hudOf('idle', 1, D.batteryMax, D.hp, 1, 0, 0, true, false, freshGun(T.gun), freshBomb(), freshBoost(), T),
    events: [],
  };
}

function hudOf(phase, batteryShare, batteryS, hp, signal, cooldown, markCount, canDeploy, diving, gun, bomb, boost, T) {
  return { phase, battery: batteryShare, batteryS, hp, signal, cooldown, markCount, canDeploy, diving,
    ammo: gun.ammo, mag: T.gun.mag, spread: T.gun.spread + gun.bloom, bomb: bomb.left,
    boost: boostShare(boost, T.boost), boosting: boost.t > 0, low: lowLevel(T.low, phase, batteryS) };
}

// 0 fine, 1 low, 2 critical; always 0 without a low-battery table (classic)
function lowLevel(low, phase, left) {
  if (!low || phase === 'idle') return 0;
  return left <= low.critical ? 2 : left <= low.at ? 1 : 0;
}

function copyMark(m) {
  if (!m || !Number.isInteger(m.id) || m.id <= 0) return null;
  if (!Number.isFinite(m.x) || !Number.isFinite(m.y) || !Number.isFinite(m.z) || !Number.isFinite(m.life)) return null;
  return { id: m.id, life: m.life, x: m.x, y: m.y, z: m.z };
}

function copyState(state, T) {
  const D = T.drone;
  if (state == null || typeof state !== 'object') return blank(T);
  const phase = DRONE_PHASES.includes(state.phase) ? state.phase : 'idle';
  const marks = [];
  if (Array.isArray(state.marks)) {
    for (const m of state.marks) { const c = copyMark(m); if (c && c.life > 0) marks.push(c); }
  }
  return {
    phase,
    pos: state.pos && Number.isFinite(state.pos.x) ? v3(state.pos.x, num(state.pos.y, 0), num(state.pos.z, 0)) : v3(0, 0, 0),
    vel: state.vel && Number.isFinite(state.vel.x) ? v3(state.vel.x, num(state.vel.y, 0), num(state.vel.z, 0)) : v3(0, 0, 0),
    yaw: num(state.yaw, 0), pitch: clamp(num(state.pitch, 0), -D.lookPitch, D.lookPitch),
    roll: num(state.roll, 0), tiltX: num(state.tiltX, 0), tiltZ: num(state.tiltZ, 0),
    hp: Math.max(0, num(state.hp, D.hp)), battery: Math.max(0, num(state.battery, D.batteryMax)),
    cooldown: Math.max(0, num(state.cooldown, 0)), t: Math.max(0, num(state.t, 0)),
    signal: clamp(num(state.signal, 1), 0, 1), marks, lookId: Number.isInteger(state.lookId) ? state.lookId : 0,
    lookT: Math.max(0, num(state.lookT, 0)), present: phase !== 'idle', pilotLocked: phase !== 'idle',
    impact: false, cam: null, hud: null, events: [], gun: copyGun(state.gun, T.gun), bomb: copyBomb(state.bomb),
    boost: copyBoost(state.boost), bank: num(state.bank, 0), lookYaw0: num(state.yaw, 0),
  };
}

function readInput(input) {
  if (input == null) input = {};
  if (typeof input !== 'object') throw new TypeError('special_drone: input must be an object');
  const damage = input.damage === undefined || input.damage === null ? 0 : finite(input.damage, 'damage');
  if (damage < 0) throw new RangeError('special_drone: damage must be >= 0, got ' + damage);
  const yaw = input.lookYaw === undefined || input.lookYaw === null ? null : finite(input.lookYaw, 'lookYaw');
  const pitchIn = input.lookPitch === undefined || input.lookPitch === null ? null : finite(input.lookPitch, 'lookPitch');
  const floorY = input.floorY === undefined || input.floorY === null ? null : finite(input.floorY, 'floorY');
  let target = null;
  if (input.target != null) {
    if (typeof input.target !== 'object') throw new TypeError('special_drone: target must be an object');
    target = {
      id: Number.isInteger(input.target.id) ? input.target.id : 0,
      ally: input.target.ally === false ? false : input.target.ally === true ? true : null,
      x: finite(input.target.x, 'target.x'), y: finite(input.target.y, 'target.y'), z: finite(input.target.z, 'target.z'),
      dist: input.target.dist === undefined || input.target.dist === null ? null : finite(input.target.dist, 'target.dist'),
    };
  }
  return {
    deploy: input.deploy === true, recall: input.recall === true, dive: input.dive === true, trigger: input.trigger === true,
    drop: input.drop === true, boost: input.boost === true, prox: input.prox === true, tune: input.tune || CLASSIC,
    yaw, pitch: pitchIn, stickX: stick(input, 'stickX'), stickY: stick(input, 'stickY'), up: stick(input, 'up'),
    aim: input.aim == null ? null : vecOf(input.aim, 'aim'),
    pilot: input.pilot == null ? null : vecOf(input.pilot, 'pilot'),
    eye: input.eye == null ? null : vecOf(input.eye, 'eye'),
    floorY, sweep: typeof input.sweep === 'function' ? input.sweep : null, target, damage,
    rangeLimit: input.rangeLimit !== false,
    unstick: typeof input.unstick === 'function' ? input.unstick : null,
    blocked: input.small === true && input.allowDrone !== true && !SHRINK.allowDrone,
    empty: input.empty === true,
  };
}

function tickMarks(marks, dt) {
  const out = [];
  for (const m of marks) {
    const life = m.life - dt;
    if (life > 0) out.push({ id: m.id, life, x: m.x, y: m.y, z: m.z });
  }
  return out;
}

function launch(s, inp) {
  if (!inp.eye) throw new TypeError('special_drone: deploy needs eye');
  if (!inp.pilot) throw new TypeError('special_drone: deploy needs pilot');
  const T = inp.tune, D = T.drone;
  const yaw = inp.yaw == null ? 0 : inp.yaw;
  const pitch = clamp(inp.pitch == null ? 0 : inp.pitch, -D.lookPitch, D.lookPitch);
  const aim = inp.aim ? unit(inp.aim) : lookDir(yaw, pitch);
  const pos = launchPoint(inp.eye, aim, inp.sweep, inp.unstick);
  return {
    ...s, phase: 'deploying', t: 0, pos, vel: v3(0, D.deployRise, 0), yaw, pitch, roll: 0,
    tiltX: 0, tiltZ: 0, hp: D.hp, battery: D.batteryMax, present: true, pilotLocked: true, gun: freshGun(T.gun), bomb: freshBomb(),
    boost: freshBoost(), bank: 0,
    events: [{ type: 'deploy' }],
  };
}

function unit(v) {
  const m = len(v);
  return m < DRONE.eps ? v3(0, 0, -1) : v3(v.x / m, v.y / m, v.z / m);
}

function end(s, _reason, cooldown, ...events) {
  return {
    ...s, phase: 'idle', vel: v3(0, 0, 0), cooldown, t: 0, present: false, pilotLocked: false,
    impact: false, hp: events.some((e) => e.type === 'destroyed') ? 0 : s.hp,
    events: [...s.events, ...events],
  };
}

function damp(a, b, k, dt) { return b + (a - b) * Math.exp(-k * dt); }

function flyHover(s, inp, dt) {
  const T = inp.tune, D = T.drone, on = !!(T.boost && s.dashing);
  const yaw = inp.yaw == null ? s.yaw : inp.yaw;
  const pitch = clamp(inp.pitch == null ? s.pitch : inp.pitch, -D.lookPitch, D.lookPitch);
  const spool = s.phase === 'deploying' ? clamp(s.t / D.spoolTime, 0, 1) : 1;
  const tiltX = damp(s.tiltX, (on && !inp.stickX && !inp.stickY ? 1 : inp.stickY) * D.maxTilt, D.tiltRate, dt);
  const tiltZ = damp(s.tiltZ, inp.stickX * D.maxTilt, D.tiltRate, dt);
  const fwd = lookDir(yaw, 0);
  const right = v3(Math.cos(yaw), 0, -Math.sin(yaw));
  const accel = ((on ? T.boost.accel : D.maxAccel) * spool) / D.maxTilt;
  let vx = s.vel.x + (fwd.x * tiltX + right.x * tiltZ) * accel * dt;
  let vz = s.vel.z + (fwd.z * tiltX + right.z * tiltZ) * accel * dt;
  const drag = Math.exp(-D.drag * dt);
  vx *= drag; vz *= drag;
  const h = Math.hypot(vx, vz);
  const cap = speedCap(h, Math.hypot(s.vel.x, s.vel.z), on, D.maxSpeed, T.boost);
  if (h > cap) { const k = cap / h; vx *= k; vz *= k; }
  let vy = s.vel.y + inp.up * D.vertAccel * spool * dt;
  vy *= Math.exp(-D.vertDrag * dt);
  if (inp.up === 0) vy *= Math.exp(-D.hoverGain * dt);
  if (s.phase === 'deploying') vy = Math.max(vy, D.deployRise * (1 - spool));
  vy = clamp(vy, -D.maxVertSpeed, D.maxVertSpeed);
  const moved = moveBody(freeFrom(s.pos, inp.unstick), v3(vx, vy, vz), dt, inp.sweep, false);
  const limited = keepLimits(moved.pos, moved.vel, inp, false, droneSignal);
  const bank = turnBank(s, yaw, dt, D);
  return { ...s, ...limited, yaw, pitch, tiltX, tiltZ, bank, roll: tiltZ * D.rollFromTilt + bank };
}

// a turn banks the camera into it (yaw grows to the left, and so does the roll); 0 when the tune has none
function turnBank(s, yaw, dt, D) {
  if (!D.turnBank || !(dt > 0)) return 0;
  const rate = Math.atan2(Math.sin(yaw - s.lookYaw0), Math.cos(yaw - s.lookYaw0)) / dt;
  return damp(s.bank, clamp(rate * D.turnBank, -D.turnBankMax, D.turnBankMax), D.bankRate, dt);
}

function flyDive(s, inp, dt) {
  const moved = moveBody(freeFrom(s.pos, inp.unstick), s.vel, dt, inp.sweep, true);
  const limited = keepLimits(moved.pos, moved.vel, inp, true, droneSignal);
  const impact = moved.hit || limited.impact;
  return { ...s, pos: limited.pos, vel: limited.vel, signal: limited.signal, impact, roll: 0, tiltX: 0, tiltZ: 0 };
}

// the gun: rounds leave along the look line while flying; each one pushes the drone back a little
function shoot(s, inp, dt) {
  const G = inp.tune.gun, { gun, shots } = gunStep(s.gun, inp.trigger, s.phase === 'flying', dt, G);
  if (!shots.length) return { ...s, gun };
  const dir = lookDir(s.yaw, s.pitch);
  const m = add(s.pos, v3(dir.x * G.muzzleFwd, dir.y * G.muzzleFwd - G.muzzleDown, dir.z * G.muzzleFwd));
  const events = shots.map((r) => ({
    type: 'shot', x: s.pos.x, y: s.pos.y, z: s.pos.z, mx: m.x, my: m.y, mz: m.z,
    dx: dir.x, dy: dir.y, dz: dir.z, spread: r.spread, n: r.n,
  }));
  const vel = sub(s.vel, scale(dir, G.recoil * shots.length));
  return { ...s, gun, vel, events: [...s.events, ...events] };
}

// the grenade leaves from under the drone with its velocity (src/special_drone_bomb.js); flying only, so never
// on the launch frame, while deploying or in a dive
function dropBomb(s, inp) {
  const { bomb, event } = bombStep(s.bomb, inp.drop, s.phase === 'flying', s.pos, s.vel, inp.sweep);
  if (!event) return s;
  return { ...s, bomb, events: [...s.events, event] };
}

// an enemy under the crosshair fills a mark after DRONE.markTime. allies and unknown contacts never mark.
function watch(s, inp, dt) {
  const tgt = inp.target;
  if (!tgt || tgt.ally !== false || !(tgt.id > 0)) return { ...s, lookId: 0, lookT: 0 };
  const at = v3(tgt.x, tgt.y, tgt.z);
  const dist = tgt.dist == null ? len(sub(at, s.pos)) : tgt.dist;
  if (!(dist >= 0) || dist > DRONE.markRange) return { ...s, lookId: 0, lookT: 0 };
  const lookT = (s.lookId === tgt.id ? s.lookT : 0) + dt;
  if (lookT < DRONE.markTime) return { ...s, lookId: tgt.id, lookT };
  const idx = s.marks.findIndex((m) => m.id === tgt.id);
  if (idx < 0) {
    let marks = [...s.marks, { id: tgt.id, life: DRONE.markLife, x: at.x, y: at.y, z: at.z }];
    if (marks.length > DRONE.maxMarks) marks = marks.slice(marks.length - DRONE.maxMarks);
    return { ...s, lookId: tgt.id, lookT: 0, marks, events: [...s.events, { type: 'marked', id: tgt.id }] };
  }
  const marks = s.marks.map((m, i) => (i === idx ? { id: m.id, life: DRONE.markLife, x: at.x, y: at.y, z: at.z } : m));
  return { ...s, lookId: tgt.id, lookT: 0, marks };
}

function emit(s, inp) {
  const T = inp.tune, D = T.drone;
  const share = D.batteryMax > 0 ? clamp(s.battery / D.batteryMax, 0, 1) : 0;
  const h = Math.hypot(s.vel.x, s.vel.z);
  const diving = s.phase === 'diving';
  const present = s.phase !== 'idle';
  return {
    phase: s.phase, pos: v3(s.pos.x, s.pos.y, s.pos.z), vel: v3(s.vel.x, s.vel.y, s.vel.z),
    yaw: s.yaw, pitch: s.pitch, roll: s.roll, tiltX: s.tiltX, tiltZ: s.tiltZ,
    hp: s.hp, battery: s.battery, cooldown: s.cooldown, t: s.t, signal: clamp(s.signal, 0, 1),
    marks: s.marks.map((m) => ({ id: m.id, life: m.life, x: m.x, y: m.y, z: m.z })),
    lookId: s.lookId, lookT: s.lookT, present, pilotLocked: present, impact: false, gun: { ...s.gun }, bomb: { ...s.bomb }, boost: { ...s.boost }, bank: s.bank,
    cam: {
      x: s.pos.x, y: s.pos.y + D.camUp, z: s.pos.z,
      yaw: s.yaw, pitch: s.pitch, roll: s.roll,
      fov: D.fovKick * clamp(h / (D.fovSpeed || D.maxSpeed), 0, 1),
    },
    hud: hudOf(s.phase, share, Math.max(0, s.battery), s.hp, clamp(s.signal, 0, 1), s.cooldown,
      s.marks.length, s.phase === 'idle' && s.cooldown <= 0 && !inp.blocked && !inp.empty, diving, s.gun, s.bomb, s.boost, T),
    events: s.events.slice(),
  };
}
