// Drone movement against the world (pure: no THREE, no game state). The reducer in src/special_drone.js asks
// this file to move the body through the sphere sweep, keep it inside its altitude band and link range, and
// place it at launch. Nothing here teleports through a surface: every correction is itself a swept move.
// A contact slides: the speed into the surface goes (a small bounce only off a hard hit), the speed along it
// stays, and the rest of the step continues along the surface.
import { DRONE } from './config_specials.js';

function v3(x, y, z) { return { x, y, z }; }
function add(a, b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
function sub(a, b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
function scale(a, k) { return v3(a.x * k, a.y * k, a.z * k); }
function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function len(a) { return Math.hypot(a.x, a.y, a.z); }
function num(x, f) { return Number.isFinite(x) ? x : f; }

function contact(sweep, p, dir, dist) {
  if (!sweep) return null;
  const hit = sweep(p.x, p.y, p.z, DRONE.radius, dir.x, dir.y, dir.z, dist);
  if (!hit || !Number.isFinite(hit.t) || hit.t < 0 || hit.t > dist + 1e-9) return null;
  return hit;
}

function normalOf(hit, dir) {
  const n = v3(num(hit.nx, 0), num(hit.ny, 0), num(hit.nz, 0));
  const m = len(n);
  return m < DRONE.eps ? v3(-dir.x, -dir.y, -dir.z) : scale(n, 1 / m);
}

/**
 * Move the drone for dt through the world, sub-stepped at DRONE.subStep, sliding along what it touches.
 * @param {{x:number,y:number,z:number}} pos
 * @param {{x:number,y:number,z:number}} vel
 * @param {number} dt
 * @param {Function|null} sweep the sphere sweep (special_drone.js SphereSweep)
 * @param {boolean} stopOnHit a dive stops at the first contact
 * @returns {{pos:object, vel:object, hit:boolean}}
 */
export function moveBody(pos, vel, dt, sweep, stopOnHit) {
  if (!(dt > 0)) return { pos, vel, hit: false };
  const steps = Math.max(1, Math.ceil((len(vel) * dt) / DRONE.subStep));
  const h = dt / steps;
  let p = pos, v = vel, hit = false;
  for (let i = 0; i < steps; i++) {
    let left = h;
    for (let k = 0; k < DRONE.slideIters && left > 0; k++) {
      const speed = len(v), dist = speed * left;
      if (dist < DRONE.eps) break;
      const dir = scale(v, 1 / speed);
      const c = contact(sweep, p, dir, dist);
      if (!c) { p = add(p, scale(dir, dist)); break; }
      const travel = Math.max(0, Math.min(dist, c.t - DRONE.skin));
      p = add(p, scale(dir, travel));
      left *= 1 - travel / dist;
      hit = true;
      if (stopOnHit) return { pos: p, vel: v, hit };
      const n = normalOf(c, dir), vn = dot(v, n);
      if (vn < 0) v = sub(v, scale(n, (1 + (-vn > DRONE.bounceMin ? DRONE.bounce : 0)) * vn));
    }
  }
  return { pos: p, vel: v, hit };
}

/**
 * Swept move straight from one point toward another, stopping DRONE.skin short of a contact.
 * @returns {{pos:object, blocked:boolean}}
 */
export function sweptTo(from, to, sweep) {
  const d = sub(to, from), dist = len(d);
  if (dist < DRONE.eps) return { pos: to, blocked: false };
  const dir = scale(d, 1 / dist);
  const c = contact(sweep, from, dir, dist);
  if (!c) return { pos: to, blocked: false };
  return { pos: add(from, scale(dir, Math.max(0, c.t - DRONE.skin))), blocked: true };
}

/**
 * Keep the body inside [floorY + minAlt, floorY + maxAlt] and within DRONE.maxRange of the pilot. Each
 * correction is a swept move, so a floor probe that is wrong cannot lift the drone through a ceiling and the
 * range shell cannot pull it back through a wall.
 * @returns {{pos:object, vel:object, signal:number, impact:boolean}}
 */
export function keepLimits(pos, vel, inp, diving, signalOf) {
  let p = pos, v = vel, impact = false;
  if (inp.floorY != null) {
    const lo = inp.floorY + DRONE.minAlt, hi = inp.floorY + DRONE.maxAlt;
    if (p.y < lo) { p = sweptTo(p, v3(p.x, lo, p.z), inp.sweep).pos; if (v.y < 0) v = v3(v.x, 0, v.z); impact = diving; }
    if (p.y > hi) { p = sweptTo(p, v3(p.x, hi, p.z), inp.sweep).pos; if (v.y > 0) v = v3(v.x, 0, v.z); impact = diving; }
  }
  let signal = 1;
  // an unlimited drone (inp.rangeLimit false) keeps full signal at any distance; a missing flag is limited
  if (inp.pilot && inp.rangeLimit !== false) {
    const dvec = sub(p, inp.pilot), d = len(dvec);
    if (d > DRONE.maxRange && d > DRONE.eps) {
      p = sweptTo(p, add(inp.pilot, scale(dvec, DRONE.maxRange / d)), inp.sweep).pos;
      const n = scale(dvec, 1 / d), vn = dot(v, n);
      if (vn > 0) v = sub(v, scale(n, vn));
      if (diving) impact = true;
    }
    signal = signalOf(Math.min(len(sub(p, inp.pilot)), DRONE.maxRange));
  }
  return { pos: p, vel: v, signal, impact };
}

/**
 * Where a launch puts the drone: DRONE.deployFwd along the aim and DRONE.deployUp up from the eye, reached by
 * a swept move from the eye, so a pilot pressed against a wall or under a low ceiling launches on their own
 * side of it.
 */
export function launchPoint(eye, aim, sweep, unstick) {
  let start = eye;
  if (typeof unstick === 'function') {
    const free = unstick(eye.x, eye.y, eye.z, DRONE.radius);
    if (free) start = v3(free.x, free.y, free.z);
  }
  const up = sweptTo(start, v3(start.x, start.y + DRONE.deployUp, start.z), sweep).pos;
  const at = freeFrom(sweptTo(up, add(up, scale(aim, DRONE.deployFwd)), sweep).pos, unstick);
  // a spot too tight to free (wedged between two things): launch from the eye, which the pilot stands under
  return typeof unstick === 'function' && unstick(at.x, at.y, at.z, DRONE.radius) ? start : at;
}

/**
 * A drone found overlapping something (a prop that respawned on it, a door, a launch from inside a box) is
 * pushed out along the shortest way before it moves.
 */
export function freeFrom(pos, unstick) {
  if (typeof unstick !== 'function') return pos;
  const free = unstick(pos.x, pos.y, pos.z, DRONE.radius);
  return free && Number.isFinite(free.x) && Number.isFinite(free.y) && Number.isFinite(free.z) ? v3(free.x, free.y, free.z) : pos;
}
