import { visualSeed } from './ricochet_rule.js';
import { materialOf } from './impact_material.js';
import { boxExit } from './ballistics_math.js';
import { resolveImpact } from './penetration.js';
import { SHOT } from './config_ballistics.js';
import { REAL_PEN } from './config_rules.js';
import { realCoverTag, penetrateReal } from './ballistics_real.js';

const impact = { calibre: '', material: '', seed: 0, thickness: 0, incidence: 0, energyFraction: 1 };
const result = {}, exit = {}, real = {};

export function coverTag(c, surface = c.surface) {
  if (c.cover === 'plasterboard' || surface === 'plasterboard' || surface === 'drywall' || surface === 'plaster') return 'plasterboard';
  if (surface === 'sheet metal' || surface === 'steel plate') return surface;
  const mat = materialOf(surface, c);
  if (mat === 'glass') return 'glass';
  if (mat === 'wood') return 'thin wood';
  if (mat === 'metal') {
    const width = Math.min(c.maxX - c.minX, c.maxY - c.minY, c.maxZ - c.minZ);
    return width <= SHOT.sheetWidth ? 'sheet metal' : 'steel plate';
  }
  return 'concrete';
}

export function ricochetSurface(surface, solid) {
  if (solid && (surface === 'metal' || surface === 'steel')) {
    if (coverTag(solid, surface) === 'sheet metal') return 'sheet metal';
  }
  return surface || '';
}

// Start a timed, straight traversal. The exit event waits until the round actually reaches it.
export function enterCover(b, c, surface, hit, dx, dy, dz) {
  if (b.quad) return enterReal(b, c, surface, dx, dy, dz);
  if (b.pens >= SHOT.maxPens) return false;
  impact.material = coverTag(c, surface);
  if (impact.material === 'concrete' || impact.material === 'steel plate') return false;
  boxExit(c, b.x, b.y, b.z, dx, dy, dz, exit);
  impact.calibre = b.profile.calibre;
  impact.seed = visualSeed(b.owner, b.x, b.y, b.z, dx, dy, dz);
  impact.energyFraction = b.frac * b.pace * b.pace;
  impact.thickness = exit.t;
  impact.incidence = Math.acos(Math.min(1, Math.abs(dx * hit.nx + dy * hit.ny + dz * hit.nz)));
  resolveImpact(impact, result);
  if (!result.penetrates) return false;

  b.cover = c; b.coverSurface = surface; b.pens++;
  b.frac = result.damageMultiplier;
  b.exitX = b.x + dx * exit.t; b.exitY = b.y + dy * exit.t; b.exitZ = b.z + dz * exit.t;
  b.nx = exit.nx; b.ny = exit.ny; b.nz = exit.nz;
  // Snap the exit to its plane so a flush neighbouring box can be entered at t = 0.
  if (exit.nx) b.exitX = exit.nx > 0 ? c.maxX : c.minX;
  if (exit.ny) b.exitY = exit.ny > 0 ? c.maxY : c.minY;
  if (exit.nz) b.exitZ = exit.nz > 0 ? c.maxZ : c.minZ;
  const speed = Math.hypot(b.vx, b.vy, b.vz) * result.exitSpeedFraction / Math.sqrt(impact.energyFraction);
  b.vx = dx * speed; b.vy = dy * speed; b.vz = dz * speed;
  b.coverTime = exit.t / speed;
  b.bend = result.deflectionRad * SHOT.deflectionScale;
  b.turn = result.deflectionTurn * Math.PI * 2;
  return true;
}

// Realistic: a budget in mm of steel that scales with the energy left, the material's
// cost along the path through the box, energy (damage and speed) kept in proportion, a deflection on exit and no
// limit on the number of surfaces. Thick masonry and steel plate stop every round.
function enterReal(b, c, surface, dx, dy, dz) {
  boxExit(c, b.x, b.y, b.z, dx, dy, dz, exit);
  const speed = Math.hypot(b.vx, b.vy, b.vz);
  if (!(exit.t > 1e-6) || !(speed > 0)) return false;
  penetrateReal(b.profile.calibre, realCoverTag(c, surface), exit.t, speed / b.v0, real);
  if (!real.pass) return false;
  b.cover = c; b.coverSurface = surface; b.pens++;
  b.frac *= real.ratio;
  b.exitX = b.x + dx * exit.t; b.exitY = b.y + dy * exit.t; b.exitZ = b.z + dz * exit.t;
  b.nx = exit.nx; b.ny = exit.ny; b.nz = exit.nz;
  if (exit.nx) b.exitX = exit.nx > 0 ? c.maxX : c.minX;
  if (exit.ny) b.exitY = exit.ny > 0 ? c.maxY : c.minY;
  if (exit.nz) b.exitZ = exit.nz > 0 ? c.maxZ : c.minZ;
  const out = speed * Math.sqrt(real.ratio);
  b.vx = dx * out; b.vy = dy * out; b.vz = dz * out; b.pace = out / b.v0;
  b.coverTime = exit.t / out;
  b.bend = REAL_PEN.bend * (1 - real.ratio);
  b.turn = (((Math.imul(visualSeed(b.owner, b.x, b.y, b.z, dx, dy, dz), 1664525) + 1013904223) >>> 0) / 2 ** 32) * Math.PI * 2;
  return true;
}

export function leaveCover(b) {
  const h = Math.hypot(b.vx, b.vz), speed = Math.hypot(h, b.vy);
  const rx = h ? -b.vz / h : 1, rz = h ? b.vx / h : 0;
  const ca = Math.cos(b.bend), k = Math.sin(b.bend);
  const side = speed * k * Math.cos(b.turn), up = k * Math.sin(b.turn);
  const vx = b.vx, vy = b.vy, vz = b.vz;
  b.vx = vx * ca + rx * side - rz * vy * up;
  b.vy = vy * ca + (rz * vx - rx * vz) * up;
  b.vz = vz * ca + rz * side + rx * vy * up;
  if (b.quad && b.vx * b.nx + b.vy * b.ny + b.vz * b.nz <= 1e-4 * speed) { b.vx = vx; b.vy = vy; b.vz = vz; }
  b.pace = b.quad ? Math.hypot(b.vx, b.vy, b.vz) / b.v0 : 1; b.cover = null;
}
