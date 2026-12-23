// Wading detection, movement drag multipliers, nav path cost, and surface wake cadence.
// Zero per-frame allocations; early-outs in O(1) when above the map's highest water plane.
import { WADE } from './config_move.js';
import { waterDepthClass } from './step_water.js';
import { heightAt as coverHeightAt } from './weather_cover.js';

const _out = { depth: 0, kind: 'none', surfaceY: 0, mul: 1 };

export function wadeSpeedMul(kind) {
  return kind === 'knee' ? WADE.kneeMul : kind === 'ankle' ? WADE.ankleMul : 1;
}

export function wadePathCostMul(kind) {
  return kind === 'knee' ? WADE.kneePathCost : kind === 'ankle' ? WADE.anklePathCost : 1;
}

export function wadeQuery(water, mapKey, grid, x, y, z, out = _out) {
  out.depth = 0; out.kind = 'none'; out.surfaceY = y; out.mul = 1;
  if (!water || !(y <= water.highest + WADE.maxAboveSurface)) return out;
  const hit = water.cast(x, y + WADE.probeUp, z, 0, -1, 0, WADE.probeLen);
  if (!hit || !hit.surface || hit.film) return out;
  const wy = (y + WADE.probeUp) - hit.start;
  if (y > wy + 0.015 || y - wy > WADE.maxAboveSurface) return out;
  if (mapKey === 'hkcentral' && grid && (coverHeightAt(grid, x, z) - wy > WADE.tentClearance)) return out;
  const d = Number.isFinite(hit.depth) ? hit.depth : Math.max(0, wy - y);
  const kind = waterDepthClass(d);
  if (kind !== 'ankle' && kind !== 'knee') return out;
  out.depth = d;
  out.kind = kind;
  out.surfaceY = wy;
  out.mul = wadeSpeedMul(kind);
  return out;
}

export function stepWadeWake(ent, moveDist, vx, vz, wade, fx) {
  if (!wade || (wade.kind !== 'ankle' && wade.kind !== 'knee')) { ent._wadeDist = 0; return false; }
  if (!fx || !fx.wadeRipple || fx.quality === 'low') return false;
  const sp = Math.hypot(vx, vz);
  if (!(moveDist > 0) || sp < WADE.wakeMinSpeed) return false;
  const step = fx.quality === 'tablet' ? WADE.tabletWakeDist : WADE.wakeDist;
  const acc = (ent._wadeDist || 0) + moveDist;
  if (acc < step) { ent._wadeDist = acc; return false; }
  ent._wadeDist = acc % step;
  const b = ent.body;
  fx.wadeRipple(b.x, wade.surfaceY, b.z, wade.kind, vx, vz);
  return true;
}
