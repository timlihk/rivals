// Realistic ballistics (the design notes items 1, 4, 5; tables in src/config_rules.js). Pure: no THREE / DOM.
//   realDamage(def)                 the realistic damage table of a bullet weapon, or def itself
//   realProfile(calibre)            { calibre, muzzleVel, k (1/m), zero (m), zeroAngle (rad), budget } or null
//   sampleQuad(state, t, out)       one RK4 step of a = -g y - k |v - w| (v - w); state { x..vz, k, gravity,
//                                   windX, windZ, v0 }; out may be state; out.pace = |v| / v0
//   trajectory(profile, range, o)   { t, drop } at a horizontal range: drop below the sight line (m), launched at
//                                   the zero angle (o.angle overrides, o.dt the step), no wind unless o.wind [x, z]
//   realCoverTag(solid, surface)    the penetration class of a collider (REAL_PEN.factor keys)
//   penetrateReal(cal, tag, thicknessM, speedFrac, out)  { pass, ratio (energy kept), cost, budget }
import { REAL_DAMAGE, REAL_FLIGHT, REAL_PEN } from './config_rules.js';
import { materialOf } from './impact_material.js';
import { SHOT } from './config_ballistics.js';

export const realDamage = (def) => (def && REAL_DAMAGE[def.id] ? REAL_DAMAGE[def.id] : def);

function accel(s, vx, vy, vz, out) {
  const rx = vx - s.windX, rz = vz - s.windZ, k = s.k * Math.hypot(rx, vy, rz);
  out[0] = -k * rx; out[1] = -s.gravity - k * vy; out[2] = -k * rz;
  return out;
}
const k1 = [0, 0, 0], k2 = [0, 0, 0], k3 = [0, 0, 0], k4 = [0, 0, 0];
const _sub = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, k: 0, gravity: 0, windX: 0, windZ: 0, v0: 0, pace: 0 };

function stepRK4(s, h, out) {
  const x = s.x, y = s.y, z = s.z, vx = s.vx, vy = s.vy, vz = s.vz;
  accel(s, vx, vy, vz, k1);
  const ax = vx + k1[0] * h / 2, ay = vy + k1[1] * h / 2, az = vz + k1[2] * h / 2;
  accel(s, ax, ay, az, k2);
  const bx = vx + k2[0] * h / 2, by = vy + k2[1] * h / 2, bz = vz + k2[2] * h / 2;
  accel(s, bx, by, bz, k3);
  const cx = vx + k3[0] * h, cy = vy + k3[1] * h, cz = vz + k3[2] * h;
  accel(s, cx, cy, cz, k4);
  out.x = x + h * (vx + 2 * ax + 2 * bx + cx) / 6;
  out.y = y + h * (vy + 2 * ay + 2 * by + cy) / 6;
  out.z = z + h * (vz + 2 * az + 2 * bz + cz) / 6;
  out.vx = vx + h * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]) / 6;
  out.vy = vy + h * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]) / 6;
  out.vz = vz + h * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]) / 6;
  out.pace = s.v0 > 0 ? Math.hypot(out.vx, out.vy, out.vz) / s.v0 : 0;
  return out;
}

export function sampleQuad(s, t, out) {
  const total = Number.isFinite(t) && t > 0 ? t : 0;
  if (total === 0) {
    out.x = s.x; out.y = s.y; out.z = s.z;
    out.vx = s.vx; out.vy = s.vy; out.vz = s.vz;
    out.pace = s.v0 > 0 ? Math.hypot(out.vx, out.vy, out.vz) / s.v0 : 0;
    return out;
  }
  if (total <= SHOT.maxStepTime) return stepRK4(s, total, out);
  _sub.x = s.x; _sub.y = s.y; _sub.z = s.z;
  _sub.vx = s.vx; _sub.vy = s.vy; _sub.vz = s.vz;
  _sub.k = s.k; _sub.gravity = s.gravity; _sub.windX = s.windX; _sub.windZ = s.windZ; _sub.v0 = s.v0;
  let left = Math.min(total, REAL_FLIGHT.life * 4);
  while (left > 1e-9) {
    const h = Math.min(left, SHOT.maxStepTime);
    stepRK4(_sub, h, _sub);
    left -= h;
  }
  out.x = _sub.x; out.y = _sub.y; out.z = _sub.z;
  out.vx = _sub.vx; out.vy = _sub.vy; out.vz = _sub.vz;
  out.pace = _sub.pace;
  return out;
}

const STEP = 1 / 240; // s, reference step for the zero and the tables (one RK4 step per game sub-step in flight)

export function trajectory(p, range, o = {}) {
  if (!p || !Number.isFinite(range) || range < 0) return null;
  if (range === 0) return { t: 0, drop: 0, drift: 0, speed: p.muzzleVel };
  const angle = o.angle ?? p.zeroAngle, dt = o.dt || STEP, w = o.wind || [0, 0];
  const s = { x: 0, y: 0, z: 0, vx: p.muzzleVel * Math.cos(angle), vy: p.muzzleVel * Math.sin(angle), vz: 0,
    k: p.k, gravity: REAL_FLIGHT.gravity, windX: w[0], windZ: w[1], v0: p.muzzleVel, pace: 1 };
  let t = 0;
  for (let i = 0; i < 1e6 && s.x < range; i++) {
    const px = s.x, py = s.y, pz = s.z;
    sampleQuad(s, dt, s);
    t += dt;
    if (!Number.isFinite(s.x)) break;
    if (s.x >= range) {
      const dx = s.x - px;
      const f = dx > 0 ? (range - px) / dx : 0;
      return { t: t - dt * (1 - f), drop: -(py + (s.y - py) * f), drift: pz + (s.z - pz) * f, speed: s.pace * p.muzzleVel };
    }
    if ((s.vx <= 1e-6 && w[0] <= 0) || s.pace < 0.05) break;
  }
  return null;
}

// the low elevation whose path crosses the sight line (launch height) again at `zero` m: bisection
function zeroAngle(p) {
  let lo = 0, hi = 0.05;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2, r = trajectory(p, p.zero, { angle: mid });
    if (r && r.drop > 0) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

const profiles = new Map();
export function realProfile(calibre) {
  if (profiles.has(calibre)) return profiles.get(calibre);
  const c = REAL_FLIGHT.calibres[calibre];
  if (!c) { profiles.set(calibre, null); return null; }
  const p = { calibre, muzzleVel: c.muzzleVel, bc: c.bc, k: REAL_FLIGHT.rho / (2 * c.bc), zero: c.zero, zeroAngle: 0, budget: REAL_PEN.budget[calibre] || 0 };
  p.zeroAngle = zeroAngle(p);
  const frozen = Object.freeze(p);
  profiles.set(calibre, frozen);
  return frozen;
}

const DIRT = new Set(['dirt', 'grass']);
export function realCoverTag(c, surface = c.surface) {
  const mat = materialOf(surface, c);
  const thin = Math.min(c.maxX - c.minX, c.maxY - c.minY, c.maxZ - c.minZ);
  if (surface === 'water' || mat === 'water') return 'water';
  if (thin >= REAL_PEN.groundDepth) return 'ground';
  if (mat === 'glass') return 'glass';
  if (c.cover === 'plasterboard' || surface === 'plasterboard' || surface === 'drywall' || surface === 'plaster') return 'plasterboard';
  if (surface === 'sheet metal') return 'sheet metal';
  if (surface === 'steel plate') return 'steel plate';
  if (mat === 'metal') return thin <= SHOT.sheetWidth ? 'sheet metal' : 'steel plate';
  if (mat === 'wood') return 'thin wood';
  if (mat === 'rubber') return 'rubber';
  if (DIRT.has(mat)) return 'sandbag/dirt';
  if (surface === 'brick' || c.wallFinish === 'brick' || mat === 'brick') return 'brick';
  if (surface === 'stone') return 'stone';
  return 'concrete';
}

// speedFrac: the round's speed / its muzzle velocity (the budget scales with the kinetic energy left)
export function penetrateReal(calibre, tag, thickness, speedFrac, out = {}) {
  const f = REAL_PEN.factor[tag] ?? REAL_PEN.factor.concrete;
  const budget = (REAL_PEN.budget[calibre] || 0) * speedFrac * speedFrac;
  const cost = Number.isFinite(f) ? Math.max(0, thickness) * 1000 * f : Infinity;
  const left = budget - cost;
  out.budget = budget; out.cost = cost;
  out.pass = left > 0;
  out.ratio = out.pass ? left / budget : 0;
  return out;
}
