// Air-strike geometry and timing (pure: no THREE, no DOM). Every client computes the same shells from the host's
// record { x, z, yaw, t0 } (t0: ms of the call on the match clock), so only those four numbers travel.
// The line runs along the caller's facing (forward = (-sin yaw, -cos yaw), as src/player.js) and is centred on the
// marked spot.
import { STRIKE } from './config_streaks.js';

// shell i's ground point { x, z }
export function shellPoint(s, i) {
  const off = (i - (STRIKE.shells - 1) / 2) * STRIKE.spacing;
  return { x: s.x - Math.sin(s.yaw) * off, z: s.z - Math.cos(s.yaw) * off };
}

export function shellPoints(s) {
  return Array.from({ length: STRIKE.shells }, (_, i) => shellPoint(s, i));
}

// ms on the match clock when shell i bursts
export const shellAt = (s, i) => s.t0 + (STRIKE.warn + i * STRIKE.gap) * 1000;
export const lastShellAt = (s) => shellAt(s, STRIKE.shells - 1);
// a strike is over (and forgotten) STRIKE.sendWindow s after its last shell
export const strikeOver = (s, now) => now > lastShellAt(s) + STRIKE.sendWindow * 1000;
export const warning = (s, now) => now >= s.t0 && now < lastShellAt(s);

// the fall direction of the shells: mostly down, a little slant from the caller's side (unit vector)
export function fallDir(s) {
  const k = STRIKE.slant, fx = -Math.sin(s.yaw) * k, fz = -Math.cos(s.yaw) * k, len = Math.hypot(fx, 1, fz);
  return { x: fx / len, y: -1 / len, z: fz / len };
}

// horizontal distance from (px, pz) to the strike's line segment
export function lineDist(s, px, pz) {
  const a = shellPoint(s, 0), b = shellPoint(s, STRIKE.shells - 1);
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
  const k = L2 > 0 ? Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / L2)) : 0;
  return Math.hypot(px - (a.x + dx * k), pz - (a.z + dz * k));
}

// inside the area a shell can reach (plus a pad)
export const inDanger = (s, px, pz, pad = STRIKE.dangerPad) => lineDist(s, px, pz) < STRIKE.radius + pad;

// the nearest point out of the danger area, sideways from the line (where a bot runs)
export function fleePoint(s, px, pz, margin = 1) {
  const a = shellPoint(s, 0), b = shellPoint(s, STRIKE.shells - 1);
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
  const nx = -dz / L, nz = dx / L; // the line's normal
  const side = (px - s.x) * nx + (pz - s.z) * nz >= 0 ? 1 : -1;
  const want = STRIKE.radius + STRIKE.dangerPad + margin, now = Math.abs((px - s.x) * nx + (pz - s.z) * nz);
  const push = Math.max(0, want - now);
  return { x: px + nx * side * push, z: pz + nz * side * push };
}

// a caller's mark: within range of the eye ({x, y, z} each)
export function callInRange(eye, p, range = STRIKE.range) {
  const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
  return Number.isFinite(d) && d >= STRIKE.minRange && d <= range;
}

// can a hit of the strike reach (vx, vz)? (the victim's check of a remote caller's 'hit')
export function hitPlausible(s, vx, vz, now) {
  if (!(now >= shellAt(s, 0) - 1000 && now <= lastShellAt(s) + STRIKE.sendWindow * 1000)) return false;
  return lineDist(s, vx, vz) <= STRIKE.radius + STRIKE.hitSlack;
}
