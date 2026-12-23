import { length2, length3 } from './bot_math.js';
// Pure teammate rules for the AI. Teammates come as plain records
//   mate { id, x, y, z, cy (chest height), vx, vz, human, hasDest, dx, dz }
// in an array with `n` used entries (the squad reuses them every frame). Tunables: AI_TEAM (config_bot_team.js).

// is a teammate's chest within r of the line of fire from o along unit u, nearer than len (the target)?
export function laneBlocked(ox, oy, oz, ux, uy, uz, len, mates, n, selfId, r) {
  const r2 = r * r;
  for (let i = 0; i < n; i++) {
    const m = mates[i];
    if (m.id === selfId) continue;
    const rx = m.x - ox, ry = m.cy - oy, rz = m.z - oz;
    const t = rx * ux + ry * uy + rz * uz;
    if (t <= 0 || t >= len) continue;
    if (rx * rx + ry * ry + rz * rz - t * t <= r2) return true;
  }
  return false;
}

// is a teammate within `radius` of a blast at (x, y, z)? (body centre ~ chest height)
export function blastNear(x, y, z, mates, n, selfId, radius) {
  for (let i = 0; i < n; i++) {
    const m = mates[i];
    if (m.id !== selfId && length3(m.x - x, m.cy - y, m.z - z) < radius) return true;
  }
  return false;
}

// score for a destination at (x, z): -A.spacePenalty when it is within A.spaceDist of a teammate or of the
// place a teammate is heading for, else 0
export function spacingPenalty(x, z, mates, n, selfId, A) {
  const d = A.spaceDist;
  for (let i = 0; i < n; i++) {
    const m = mates[i];
    if (m.id === selfId) continue;
    if (length2(m.x - x, m.z - z) < d || (m.hasDest && length2(m.dx - x, m.dz - z) < d)) return -A.spacePenalty;
  }
  return 0;
}

// sideways push (m/s, into out {x, z}) away from teammates closer than A.separateDist; two bodies on the
// same spot part along a direction set by their ids
export function separation(x, z, mates, n, selfId, A, out) {
  out.x = 0; out.z = 0;
  const R = A.separateDist;
  for (let i = 0; i < n; i++) {
    const m = mates[i];
    if (m.id === selfId) continue;
    let dx = x - m.x, dz = z - m.z, d = length2(dx, dz);
    if (d >= R) continue;
    if (d < 1e-4) { const a = (selfId - m.id) * 2.39996; dx = Math.cos(a); dz = Math.sin(a); d = 1e-4; } else { dx /= d; dz /= d; }
    const k = (1 - d / R) * A.separateGain;
    out.x += dx * k; out.z += dz * k;
  }
  return out;
}

// should an idle body at (x, z) step aside for this moving teammate? true when the teammate is near and
// the next ~1.2 s of its motion passes within A.yieldLine of it
export function inTheWay(x, z, m, A) {
  const sp = length2(m.vx, m.vz);
  if (sp < 1 || length2(m.x - x, m.z - z) > A.yieldDist) return false;
  const ax = m.x, az = m.z, bx = m.x + m.vx * 1.2, bz = m.z + m.vz * 1.2;
  const lx = bx - ax, lz = bz - az, l2 = lx * lx + lz * lz;
  const t = Math.max(0, Math.min(1, ((x - ax) * lx + (z - az) * lz) / l2));
  return length2(ax + lx * t - x, az + lz * t - z) < A.yieldLine;
}

// callout confidence and error for a listener of difficulty label `label`
export function calloutQuality(label, A, out = {}) {
  const k = A.calloutDiff[label] || 1;
  out.conf = Math.min(1, A.calloutConf * k); out.err = A.calloutErr / k;
  return out;
}

// Nearest living teammate within maxDist that is currently reloading (null when none).
export function reloadingMateNear(x, z, mates, n, selfId, maxDist) {
  let best = null, bd = maxDist;
  for (let i = 0; i < n; i++) {
    const m = mates[i];
    if (m.id === selfId || !m.reloading) continue;
    const d = length2(m.x - x, m.z - z);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

// True when another living teammate is already actively engaging targetId (encourages flanking).
export function mateEngaging(mates, n, selfId, targetId) {
  if (!targetId) return false;
  for (let i = 0; i < n; i++) {
    const m = mates[i];
    if (m.id !== selfId && m.focusId === targetId) return true;
  }
  return false;
}
