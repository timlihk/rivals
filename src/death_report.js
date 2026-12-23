// What killed the local player, frozen at the moment of death. Pure: no DOM, no THREE.
// Everything comes from what the victim's own client already has at that moment: the fatal hit's source
// point (Player.damage fromX / fromZ: the shooter's position the hit message carries, or a blast centre),
// the victim's position and facing, game.lastHurtInfo (weapon, head, shooter id) and the shooter's
// replicated avatar position. Nothing is tracked after death.
import { DEATH } from './config_death.js';

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const point = (p) => (p && finite(p.x) && finite(p.z) ? { x: p.x, z: p.z } : null);

// angle in degrees of a point seen from (x, z) facing yaw: 0 = straight ahead, positive = to the right,
// in (-180, 180]. Facing convention of src/player.js: forward (-sin yaw, -cos yaw), right (cos yaw, -sin yaw).
export function bearingDeg(x, z, yaw, px, pz) {
  const dx = px - x, dz = pz - z;
  if (!finite(dx) || !finite(dz) || (dx === 0 && dz === 0)) return null;
  const f = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
  const r = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  const a = Math.atan2(r, f) * 180 / Math.PI;
  return a === -180 ? 180 : a;
}

// angle -> one of DEATH.sectors (eight 45-degree sectors, clockwise from 'front')
export function sectorOf(angle) {
  if (!finite(angle)) return null;
  const n = DEATH.sectors.length, step = 360 / n;
  const a = ((angle % 360) + 360 + DEATH.sectorHalf) % 360;
  return DEATH.sectors[Math.floor(a / step) % n];
}

// metres, rounded to the nearest whole metre, never below DEATH.minDistM
export function roundDist(d) {
  if (!finite(d) || d < 0) return null;
  return Math.max(DEATH.minDistM, Math.round(d));
}

// the kind of death: 'fall' | 'self' (own grenade or blast) | 'blast' | 'melee' | 'shot'
export function deathKind(info, victimId) {
  const i = info || {};
  if (i.weapon === 'fall') return 'fall';
  if (i.self || (i.by && victimId && i.by === victimId)) return 'self';
  if (DEATH.blastIds.includes(i.weapon)) return 'blast';
  if (DEATH.meleeIds.includes(i.weapon)) return 'melee';
  return 'shot';
}

// o: { victim: { x, z, yaw, id }, from: { x, z } (the fatal hit's source point), shooter: { x, z } (the
//      shooter's avatar, may be null), info: lastHurtInfo, areaAt: (x, z) => name | null }
// -> { kind, weapon, by, head, angle, sector, dist, area } (angle / sector / dist / area null when unknown)
export function deathReport(o = {}) {
  const v = o.victim || {}, info = o.info || {};
  const kind = deathKind(info, v.id);
  const base = { kind, weapon: info.weapon || null, by: info.by || 0, head: false, angle: null, sector: null, dist: null, area: null };
  if (kind === 'fall' || kind === 'self' || !finite(v.x) || !finite(v.z)) return base;
  const shooter = point(o.shooter);
  // a blast is measured to the burst; a shot to the point the hit says it came from, else the avatar
  const src = point(o.from) || (kind === 'blast' ? null : shooter);
  const angle = src && finite(v.yaw) ? bearingDeg(v.x, v.z, v.yaw, src.x, src.z) : null;
  const dist = src ? roundDist(Math.hypot(src.x - v.x, src.z - v.z)) : null;
  const where = shooter || (kind === 'blast' ? null : src);
  const area = where && typeof o.areaAt === 'function' ? o.areaAt(where.x, where.z) || null : null;
  return {
    ...base,
    head: kind === 'shot' && !!info.head,
    angle: angle === null ? null : Math.round(angle),
    sector: sectorOf(angle),
    dist,
    area,
  };
}
