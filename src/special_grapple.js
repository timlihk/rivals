// Grapple gun (pure: no THREE, no DOM, no game state). A hook flies along the aim ray, sticks to world
// geometry and reels the player in on a rope that can only pull, or yanks an enemy a short way toward the
// shooter. The game integrates `dv` into the player's velocity and draws `rope`; it does not happen here.
// Distances in metres, speeds in m/s, times in seconds. Every function returns a new value; the reducer
// never writes its arguments. Tuning: GRAPPLE in src/config_specials.js. See the design notes.
import { GRAPPLE, GRAPPLE_KINDS, GRAPPLE_PHASES, GRAPPLE_REFUSED, SHRINK } from './config_specials.js';
import { numerics } from './mathx.js';

const REFUSED = new Set([...GRAPPLE_REFUSED, 'sky']);
const WORLD = new Set(['world', 'static', 'geom', 'solid', 'map']);
const ZERO = Object.freeze({ x: 0, y: 0, z: 0 });
const AHEAD = Object.freeze({ x: 0, y: 0, z: -1 }); // yaw 0, player.aimDir

/**
 * @typedef {'idle'|'flying'|'attached'|'reeling'|'released'} GrapplePhase
 * @typedef {''|'world'|'enemy'} GrappleKind
 * @typedef {{x:number,y:number,z:number}} Vec3
 *
 * @typedef {object} GrappleHit
 * @property {number} t metres along the ray to the hit
 * @property {Vec3} [point] world point; computed from the ray when absent
 * @property {string} [tag] 'world' (default when a hit has no tag) | 'enemy' | 'sky' | 'moving' | 'broken'
 * @property {number} [id] combatant id when tag is 'enemy'
 *
 * @typedef {object} GrappleInput
 * @property {boolean} [fire] edge: the fire button went down this frame (a second press releases the rope)
 * @property {boolean} [jump] edge: jump, which releases the rope
 * @property {boolean} [release] edge: a dedicated release
 * @property {Vec3} [origin] the hand / muzzle this frame
 * @property {Vec3} [aim] aim direction (player.aimDir); length is ignored
 * @property {Vec3} [pos] the player's body position (the point the rope constrains)
 * @property {Vec3} [vel] the player's velocity this frame, after gravity and the stick
 * @property {boolean} [small] the player is shrunk (the grapple is refused unless SHRINK.allowGrapple)
 * @property {boolean} [allowGrapple] overrides the shrink refusal for this call
 * @property {GrappleHit|null} [hit] the aim-ray result, used on the frame the hook is fired
 * @property {(x:number,y:number,z:number,dx:number,dy:number,dz:number,maxDist:number) => (GrappleHit|number|null)} [raycast]
 *   line of sight while roped, and the wall test while an enemy is pulled. A number is a hit distance.
 *   Null means the ray reached maxDist. A hit within GRAPPLE.losSlack of the anchor is the anchor itself.
 * @property {Vec3 & {id?: number}} [target] where the hooked enemy is now
 * @property {boolean} [lost] the hooked enemy is gone
 *
 * @typedef {object} GrappleState
 * @property {GrapplePhase} phase
 * @property {GrappleKind} kind
 * @property {number} t seconds in this phase
 * @property {Vec3|null} anchor
 * @property {number} targetId
 * @property {number} length current rope length, m
 * @property {number} hookDist how far the flying hook has travelled, m
 * @property {Vec3} aim unit aim, frozen at the shot
 * @property {Vec3} origin muzzle at the shot; the rope start follows the live hand once stuck
 * @property {number} cooldown seconds before the next shot
 * @property {number} fallGuard seconds of waived landing damage still to run (player.js: landSpeed > 13)
 * @property {number} losTime seconds the line of sight to the anchor has been broken
 * @property {number} pulled metres an enemy hook has already dragged its target
 * @property {boolean} yanked stun and damage were already reported for this hook
 * @property {boolean} nearLedge the anchor is a ledge the vault code may take over
 * @property {Vec3} dv add this to the player's velocity this frame, m/s
 * @property {{start:Vec3,end:Vec3,length:number,taut:boolean}} rope
 * @property {null|{id:number,move:Vec3,stun:number,dmg:number,blocked:boolean}} enemy
 * @property {{phase:GrapplePhase,kind:GrappleKind,cooldown:number,length:number,nearLedge:boolean,fallGuard:number,targetId:number,hint:string}} hud
 * @property {Array<{type:string,reason?:string,kind?:string,id?:number,stun?:number,dmg?:number}>} events
 * @property {null|{miss:boolean,dist:number,tag:string,point:Vec3|null,id:number}} pending
 */

/**
 * Fresh grapple: on the hip, nothing in the air.
 * @returns {GrappleState}
 */
export function createGrapple() {
  return blank();
}

/**
 * One frame. Pure reducer: the arguments are never written, a new state is returned.
 *
 * idle --fire--> flying (the hook travels at GRAPPLE.hookSpeed) --hit--> attached --autoReelDelay-->
 * reeling --> released (jump, a second fire press, arriving, a broken line of sight, or the enemy pull
 * ending) --> idle after the cooldown. A world rope constrains distance and changes only the radial
 * velocity, so a swing keeps its tangential speed. An enemy hook never moves the shooter; it reports a
 * displacement for the target that stops short of walls.
 * @param {GrappleState|null} state previous state (null starts from createGrapple())
 * @param {GrappleInput} [input]
 * @param {number} dt frame time, s, >= 0
 * @returns {GrappleState}
 */
export function grappleStep(state, input, dt) {
  finite(dt, 'dt');
  if (dt < 0) throw new RangeError('special_grapple: dt must be >= 0, got ' + dt);
  const inp = readInput(input);
  let s = copyState(state);
  s.fallGuard = Math.max(0, s.fallGuard - dt);
  s.cooldown = Math.max(0, s.cooldown - dt);
  s.events = [];
  s.dv = v3(0, 0, 0);
  s.enemy = null;
  s.nearLedge = false;
  let justFired = false;

  if (s.phase === 'released') s = advanceReleased(s, inp, dt);
  if (s.phase === 'idle') {
    if (inp.fire && s.cooldown <= 0) {
      if (inp.blocked) s.events = [...s.events, { type: 'refused', reason: 'small' }];
      else { s = beginFlying(s, inp); justFired = true; }
    }
  }
  // a hook that lands this frame already ran the rope for the leftover time; do not run it again
  if (s.phase === 'flying') s = advanceFlying(s, inp, dt);
  else if (s.phase === 'attached' || s.phase === 'reeling') s = advanceRope(s, inp, dt, !justFired);
  return emit(s, inp);
}

// ------------------------------------------------------------------------- helpers

const { finite } = numerics('special_grapple');

function v3(x, y, z) { return { x, y, z }; }
function add(a, b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
function sub(a, b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
function scale(a, k) { return v3(a.x * k, a.y * k, a.z * k); }
function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function len(a) { return Math.hypot(a.x, a.y, a.z); }
function lerp(a, b, t) { return add(scale(a, 1 - t), scale(b, t)); }

function num(x, fallback) { return Number.isFinite(x) ? x : fallback; }

function vecOf(p, name, fallback) {
  if (p == null) return fallback ? v3(fallback.x, fallback.y, fallback.z) : null;
  if (typeof p !== 'object') throw new TypeError('special_grapple: ' + name + ' must be a vector');
  return v3(finite(p.x, name + '.x'), finite(p.y, name + '.y'), finite(p.z, name + '.z'));
}

function unit(v) {
  const m = len(v);
  return m < GRAPPLE.minDir ? v3(AHEAD.x, AHEAD.y, AHEAD.z) : v3(v.x / m, v.y / m, v.z / m);
}

function blank() {
  return {
    phase: 'idle', kind: '', t: 0, anchor: null, targetId: 0, length: 0, hookDist: 0,
    aim: v3(AHEAD.x, AHEAD.y, AHEAD.z), origin: v3(0, 0, 0),
    cooldown: 0, fallGuard: 0, losTime: 0, pulled: 0, yanked: false, nearLedge: false,
    dv: v3(0, 0, 0), rope: { start: v3(0, 0, 0), end: v3(0, 0, 0), length: 0, taut: false },
    enemy: null, hud: hudOf('idle', '', 0, 0, false, 0, 0), events: [], pending: null,
  };
}

function hudOf(phase, kind, cooldown, length, nearLedge, fallGuard, targetId) {
  let hint = 'ready';
  if (phase === 'flying') hint = 'flying';
  else if (phase === 'attached' || phase === 'reeling') {
    if (kind === 'enemy') hint = 'pull';
    else hint = nearLedge ? 'ledge' : (phase === 'reeling' ? 'reel' : 'rope');
  } else if (phase === 'released') hint = 'cooldown';
  return { phase, kind, cooldown, length, nearLedge, fallGuard, targetId, hint };
}

function copyState(state) {
  if (state == null) return blank();
  if (typeof state !== 'object') return blank();
  const phase = GRAPPLE_PHASES.includes(state.phase) ? state.phase : 'idle';
  const kind = GRAPPLE_KINDS.includes(state.kind) ? state.kind : '';
  const anchor = state.anchor && Number.isFinite(state.anchor.x) && Number.isFinite(state.anchor.y) && Number.isFinite(state.anchor.z)
    ? v3(state.anchor.x, state.anchor.y, state.anchor.z) : null;
  const pending = copyPending(state.pending);
  return {
    phase, kind, t: Math.max(0, num(state.t, 0)), anchor,
    targetId: Number.isInteger(state.targetId) && state.targetId > 0 ? state.targetId : 0,
    length: Math.max(0, num(state.length, 0)),
    hookDist: Math.max(0, num(state.hookDist, 0)),
    aim: state.aim && Number.isFinite(state.aim.x) ? unit(v3(state.aim.x, num(state.aim.y, 0), num(state.aim.z, 0))) : v3(AHEAD.x, AHEAD.y, AHEAD.z),
    origin: state.origin && Number.isFinite(state.origin.x) ? v3(state.origin.x, num(state.origin.y, 0), num(state.origin.z, 0)) : v3(0, 0, 0),
    cooldown: Math.max(0, num(state.cooldown, 0)),
    fallGuard: Math.max(0, num(state.fallGuard, 0)),
    losTime: Math.max(0, num(state.losTime, 0)),
    pulled: Math.max(0, num(state.pulled, 0)),
    yanked: !!state.yanked,
    nearLedge: false, dv: v3(0, 0, 0),
    rope: { start: v3(0, 0, 0), end: v3(0, 0, 0), length: 0, taut: false },
    enemy: null, hud: hudOf(phase, kind, 0, 0, false, 0, 0), events: [], pending,
  };
}

function copyPending(p) {
  if (!p || typeof p !== 'object') return null;
  const dist = num(p.dist, NaN);
  if (!Number.isFinite(dist)) return null;
  const point = p.point && Number.isFinite(p.point.x) && Number.isFinite(p.point.y) && Number.isFinite(p.point.z)
    ? v3(p.point.x, p.point.y, p.point.z) : null;
  return {
    miss: !!p.miss, dist: Math.max(0, dist), tag: typeof p.tag === 'string' ? p.tag : '',
    point, id: Number.isInteger(p.id) ? p.id : 0,
  };
}

function readInput(input) {
  if (input == null) input = {};
  if (typeof input !== 'object') throw new TypeError('special_grapple: input must be an object');
  const origin = vecOf(input.origin, 'origin', ZERO);
  const pos = vecOf(input.pos, 'pos', origin);
  const vel = vecOf(input.vel, 'vel', ZERO);
  const aim = unit(vecOf(input.aim, 'aim', AHEAD));
  const target = input.target == null ? null : vecOf(input.target, 'target');
  const blocked = input.small === true && input.allowGrapple !== true && !SHRINK.allowGrapple;
  return {
    fire: input.fire === true, jump: input.jump === true, release: input.release === true,
    origin, pos, vel, aim, target, blocked,
    targetId: target && Number.isInteger(input.target.id) ? input.target.id : 0,
    lost: input.lost === true,
    hit: input.hit === undefined ? undefined : input.hit,
    raycast: typeof input.raycast === 'function' ? input.raycast : null,
  };
}

function hitT(raw) {
  if (raw == null) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== 'object') return null;
  const t = Number.isFinite(raw.t) ? raw.t : (Number.isFinite(raw.dist) ? raw.dist : null);
  return t;
}

// the aim ray, frozen at the moment of the shot. A null result flies the hook out to max range and misses.
function snapshot(inp) {
  const raw = inp.hit !== undefined ? inp.hit : (inp.raycast ? inp.raycast(inp.origin.x, inp.origin.y, inp.origin.z, inp.aim.x, inp.aim.y, inp.aim.z, GRAPPLE.range) : undefined);
  if (raw === undefined) throw new TypeError('special_grapple: fire needs input.hit or input.raycast');
  if (raw == null) return { miss: true, dist: GRAPPLE.range, tag: '', point: null, id: 0 };
  const t = hitT(raw);
  if (t == null || t < 0 || t > GRAPPLE.range) return { miss: true, dist: GRAPPLE.range, tag: '', point: null, id: 0 };
  const tag = typeof raw.tag === 'string' ? raw.tag : 'world';
  let point = null;
  if (raw.point) point = vecOf(raw.point, 'hit.point');
  else if (Number.isFinite(raw.x) && Number.isFinite(raw.y) && Number.isFinite(raw.z)) point = v3(raw.x, raw.y, raw.z);
  else point = add(inp.origin, scale(inp.aim, t));
  const id = Number.isInteger(raw.id) ? raw.id : 0;
  return { miss: false, dist: t, tag, point, id };
}

function beginFlying(s, inp) {
  const pending = snapshot(inp);
  return {
    ...s, phase: 'flying', kind: '', t: 0, anchor: null, targetId: 0, length: 0, hookDist: 0,
    aim: v3(inp.aim.x, inp.aim.y, inp.aim.z), origin: v3(inp.origin.x, inp.origin.y, inp.origin.z),
    pulled: 0, yanked: false, losTime: 0, pending,
    events: [...s.events, { type: 'fire' }],
  };
}

function miss(s, reason) {
  return {
    ...s, phase: 'released', kind: '', t: 0, anchor: null, targetId: 0, pending: null,
    cooldown: Math.max(s.cooldown, GRAPPLE.missCooldown), yanked: false, pulled: 0, losTime: 0,
    events: [...s.events, { type: 'miss', reason }],
  };
}

function resolveHit(s, inp) {
  const p = s.pending;
  if (!p || p.miss) return miss(s, 'range');
  if (REFUSED.has(p.tag)) return miss(s, p.tag === 'sky' || p.tag === 'moving' || p.tag === 'broken' ? p.tag : 'refused');
  if (p.tag === 'enemy') {
    if (!(p.id > 0) || !p.point) return miss(s, 'refused');
    return {
      ...s, phase: 'attached', kind: 'enemy', t: 0, anchor: v3(p.point.x, p.point.y, p.point.z),
      targetId: p.id, length: p.dist, pending: null, pulled: 0, yanked: false, losTime: 0,
      events: [...s.events, { type: 'attach', kind: 'enemy', id: p.id }],
    };
  }
  if (!WORLD.has(p.tag) || !p.point) return miss(s, 'refused');
  // pay out enough rope to reach the body, so the attach frame does not start stretched
  const reach = len(sub(p.point, inp.pos));
  const length = Math.min(GRAPPLE.range, Math.max(p.dist, reach));
  return {
    ...s, phase: 'attached', kind: 'world', t: 0, anchor: v3(p.point.x, p.point.y, p.point.z),
    targetId: 0, length, pending: null, pulled: 0, yanked: false, losTime: 0,
    events: [...s.events, { type: 'attach', kind: 'world' }],
  };
}

function advanceFlying(s, inp, dt) {
  const pending = s.pending || { miss: true, dist: GRAPPLE.range, tag: '', point: null, id: 0 };
  const left = pending.dist - s.hookDist;
  const fly = dt <= 0 ? 0 : Math.min(dt, left / Math.max(GRAPPLE.hookSpeed, GRAPPLE.eps));
  const hookDist = s.hookDist + GRAPPLE.hookSpeed * fly;
  const flown = { ...s, hookDist, t: s.t + fly, pending };
  if (hookDist < pending.dist - GRAPPLE.eps) return flown;
  const stuck = resolveHit(flown, inp);
  const rest = dt - fly;
  if (stuck.phase === 'released') return advanceReleased(stuck, inp, rest);
  return advanceRope(stuck, inp, rest, false);
}

function release(s, reason, waive) {
  return {
    ...s, phase: 'released', t: 0, pending: null, losTime: 0,
    cooldown: Math.max(s.cooldown, GRAPPLE.cooldown),
    fallGuard: waive ? Math.max(s.fallGuard, GRAPPLE.fallGuard) : s.fallGuard,
    events: [...s.events, { type: 'release', reason }],
  };
}

function lineBlocked(raycast, from, to) {
  if (!raycast) return false;
  const d = sub(to, from);
  const dist = len(d);
  if (dist < GRAPPLE.eps) return false;
  const raw = raycast(from.x, from.y, from.z, d.x / dist, d.y / dist, d.z / dist, dist);
  const t = hitT(raw);
  if (t == null || t < 0) return false;
  return t < dist - GRAPPLE.losSlack;
}

// radial-only velocity change. Under GRAPPLE.maxSpeed the tangential part of `vel` is unchanged.
function ropeDv(pos, vel, anchor, length, dt) {
  const to = sub(anchor, pos);
  const dist = len(to);
  if (dist < GRAPPLE.eps || !(dt > 0)) return { dv: v3(0, 0, 0), dist, taut: false };
  const n = scale(to, 1 / dist);
  const vr = dot(vel, n); // + is toward the anchor
  const stretch = dist - length;
  const leaving = vr < 0 && dist >= length - 0.02;
  if (stretch <= GRAPPLE.eps && !leaving) return { dv: v3(0, 0, 0), dist, taut: false };
  const wantVr = stretch > 0 ? stretch / dt : 0;
  let a = GRAPPLE.springK * Math.max(0, stretch) + GRAPPLE.damper * (Math.min(GRAPPLE.reelSpeed, wantVr) - vr);
  if (a < 0) a = 0;
  if (a > GRAPPLE.maxAccel) a = GRAPPLE.maxAccel;
  let dvr = a * dt;
  if (vr + dvr < 0 && dist >= length - 0.02) dvr = -vr;
  const pred = dist - (vr + dvr) * dt - length;
  if (pred > 0.005) dvr += pred / dt;
  let dv = scale(n, dvr);
  const vx = vel.x + dv.x, vy = vel.y + dv.y, vz = vel.z + dv.z;
  const sp = Math.hypot(vx, vy, vz);
  if (sp > GRAPPLE.maxSpeed) {
    const vr2 = vx * n.x + vy * n.y + vz * n.z;
    const tx = vx - n.x * vr2, ty = vy - n.y * vr2, tz = vz - n.z * vr2;
    const tSp = Math.hypot(tx, ty, tz);
    const room = Math.sqrt(Math.max(0, GRAPPLE.maxSpeed * GRAPPLE.maxSpeed - Math.min(GRAPPLE.maxSpeed * GRAPPLE.maxSpeed, vr2 * vr2)));
    const k = tSp > GRAPPLE.eps ? Math.min(1, room / tSp) : 0;
    let cx = n.x * vr2 + tx * k, cy = n.y * vr2 + ty * k, cz = n.z * vr2 + tz * k;
    const sp2 = Math.hypot(cx, cy, cz);
    if (sp2 > GRAPPLE.maxSpeed) { const s = GRAPPLE.maxSpeed / sp2; cx *= s; cy *= s; cz *= s; }
    dv = v3(cx - vel.x, cy - vel.y, cz - vel.z);
  }
  return { dv, dist, taut: true };
}

function capRelease(vel) {
  const sp = len(vel);
  if (sp <= GRAPPLE.releaseMaxSpeed || sp < GRAPPLE.eps) return v3(0, 0, 0);
  const k = GRAPPLE.releaseMaxSpeed / sp;
  return v3(vel.x * k - vel.x, vel.y * k - vel.y, vel.z * k - vel.z);
}

function advanceReleased(s, inp, dt) {
  const t = s.t + dt;
  const done = t >= GRAPPLE.retractTime && s.cooldown <= 0;
  if (!done) return { ...s, phase: 'released', t, pending: null };
  return {
    ...s, phase: 'idle', kind: '', t: 0, anchor: null, targetId: 0, length: 0, hookDist: 0,
    pending: null, pulled: 0, yanked: false, losTime: 0,
  };
}

function enemyPull(s, inp, dt) {
  const foe = inp.target && (inp.targetId === 0 || inp.targetId === s.targetId)
    ? inp.target : s.anchor;
  if (!foe || inp.lost) return release(s, 'lost', false);
  const to = sub(inp.pos, foe);
  const dist = len(to);
  const room = dist - GRAPPLE.enemyGap;
  let want = dt > 0 ? Math.min(GRAPPLE.enemyPullSpeed * dt, Math.max(0, GRAPPLE.enemyPullMax - s.pulled), Math.max(0, room)) : 0;
  let blocked = false;
  if (want > GRAPPLE.eps && inp.raycast) {
    const dir = scale(to, 1 / dist);
    const raw = inp.raycast(foe.x, foe.y, foe.z, dir.x, dir.y, dir.z, want + GRAPPLE.enemyPullMargin);
    const t = hitT(raw);
    if (t != null && t >= 0 && t < want + GRAPPLE.enemyPullMargin - GRAPPLE.eps) {
      const allowed = Math.max(0, Math.min(want, t - GRAPPLE.enemyPullMargin));
      blocked = allowed + GRAPPLE.eps < want;
      want = allowed;
    }
  }
  const move = dist > GRAPPLE.eps ? scale(to, want / dist) : v3(0, 0, 0);
  const pulled = s.pulled + want;
  const stun = s.yanked ? 0 : GRAPPLE.enemyStun;
  const dmg = s.yanked ? 0 : GRAPPLE.enemyDmg;
  const done = pulled >= GRAPPLE.enemyPullMax - GRAPPLE.eps || room <= GRAPPLE.eps || (blocked && want <= GRAPPLE.eps);
  const anchor = add(foe, move);
  let next = {
    ...s, anchor, pulled, yanked: true, targetId: s.targetId,
    enemy: { id: s.targetId, move, stun, dmg, blocked },
    events: [...s.events, { type: 'pull', id: s.targetId, stun, dmg }],
  };
  if (done) next = release(next, 'pull', false);
  return next;
}

function advanceRope(s, inp, dt, allowRelease) {
  let phase = s.phase;
  let t = s.t + Math.max(0, dt);
  let length = s.length;
  let events = s.events;
  if (phase === 'attached' && GRAPPLE.autoReel && t >= GRAPPLE.autoReelDelay) {
    phase = 'reeling';
    t = 0;
    events = [...events, { type: 'reel' }];
  }
  if (phase === 'reeling' && dt > 0 && s.kind !== 'enemy') length = Math.max(GRAPPLE.minLength, length - GRAPPLE.reelSpeed * dt);
  const cur = { ...s, phase, t, length, events };

  if (cur.kind === 'enemy') return enemyPull(cur, inp, dt);

  const anchor = cur.anchor;
  if (!anchor) return release(cur, 'lost', false);
  const pos = inp.pos;
  const dist = len(sub(anchor, pos));
  const rise = anchor.y - pos.y;
  const nearLedge = dist <= GRAPPLE.ledgeDist && rise >= GRAPPLE.ledgeMinRise;
  const pressed = allowRelease && (inp.jump || inp.release || inp.fire);
  if (pressed) return { ...release(cur, inp.jump ? 'jump' : (inp.fire ? 'fire' : 'release'), true), nearLedge };
  if (dist <= GRAPPLE.arriveDist) return { ...release(cur, 'arrive', true), nearLedge };

  const blocked = lineBlocked(inp.raycast, pos, anchor);
  const losTime = blocked ? cur.losTime + dt : 0;
  if (blocked && losTime >= GRAPPLE.losGrace) return { ...release({ ...cur, losTime }, 'los', true), nearLedge };

  const rope = ropeDv(pos, inp.vel, anchor, length, dt);
  return { ...cur, losTime, nearLedge, length, dv: rope.dv };
}

function ropeEnds(s, inp) {
  const hand = s.phase === 'flying' ? s.origin : inp.origin;
  if (s.phase === 'flying') {
    const end = add(s.origin, scale(s.aim, s.hookDist));
    return { start: v3(s.origin.x, s.origin.y, s.origin.z), end, length: s.hookDist, taut: false };
  }
  if ((s.phase === 'attached' || s.phase === 'reeling') && s.anchor) {
    return { start: v3(hand.x, hand.y, hand.z), end: v3(s.anchor.x, s.anchor.y, s.anchor.z), length: s.length, taut: true };
  }
  if (s.phase === 'released' && s.anchor) {
    const u = GRAPPLE.retractTime > 0 ? Math.min(1, s.t / GRAPPLE.retractTime) : 1;
    const end = lerp(s.anchor, hand, u);
    return { start: v3(hand.x, hand.y, hand.z), end, length: len(sub(end, hand)), taut: false };
  }
  return { start: v3(hand.x, hand.y, hand.z), end: v3(hand.x, hand.y, hand.z), length: 0, taut: false };
}

function emit(s, inp) {
  const rope = ropeEnds(s, inp);
  // the speed cap is the world-rope letting go (a swing). an enemy yank never shoves the shooter
  const worldRelease = s.events.some((e) => e.type === 'release' && e.reason !== 'pull' && e.reason !== 'lost');
  const dvOut = worldRelease ? capRelease(inp.vel) : v3(s.dv.x, s.dv.y, s.dv.z);
  return {
    phase: s.phase, kind: s.kind, t: s.t,
    anchor: s.anchor ? v3(s.anchor.x, s.anchor.y, s.anchor.z) : null,
    targetId: s.targetId, length: s.length, hookDist: s.hookDist,
    aim: v3(s.aim.x, s.aim.y, s.aim.z), origin: v3(s.origin.x, s.origin.y, s.origin.z),
    cooldown: s.cooldown, fallGuard: s.fallGuard, losTime: s.losTime,
    pulled: s.pulled, yanked: s.yanked, nearLedge: !!s.nearLedge,
    dv: dvOut, rope, enemy: s.enemy ? {
      id: s.enemy.id, move: v3(s.enemy.move.x, s.enemy.move.y, s.enemy.move.z),
      stun: s.enemy.stun, dmg: s.enemy.dmg, blocked: !!s.enemy.blocked,
    } : null,
    hud: hudOf(s.phase, s.kind, s.cooldown, s.kind === 'world' || s.kind === 'enemy' ? s.length : rope.length, !!s.nearLedge, s.fallGuard, s.targetId),
    events: s.events.slice(),
    pending: copyPending(s.pending),
  };
}
