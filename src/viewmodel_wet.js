// First-person glove and sleeve moisture memory: collects rain while exposed and dries under shelter.
// Pure logic + shared uniform (no DOM, zero per-frame allocations).
import { clamp } from './config.js';
import { FP_WET } from './viewmodel_config.js';

export const uGearWet = { value: 0 };

export function gearWetTarget(weather) {
  if (!weather || !weather.p) return 0;
  const pr = weather.p.precip;
  if (!pr) return 0;
  const shelter = clamp(Number.isFinite(weather.shelter) ? weather.shelter : 0, 0, 1);
  const exposed = 1 - shelter;
  if (exposed <= 0) return 0;
  const density = clamp(Number.isFinite(pr.density) ? pr.density : 0, 0, 1);
  const drive = pr.kind === 'rain'
    ? Math.pow(density, FP_WET.rainGamma)
    : pr.kind === 'snow' ? density * FP_WET.snowScale : 0;
  return clamp(drive * exposed, 0, 1);
}

export function stepGearWet(current, target, dt) {
  const cur = clamp(Number.isFinite(current) ? current : 0, 0, 1);
  const tgt = clamp(Number.isFinite(target) ? target : 0, 0, 1);
  if (!(dt > 0) || !Number.isFinite(dt)) return cur;
  const tau = tgt > cur ? FP_WET.wetTau : FP_WET.dryTau;
  const next = cur + (tgt - cur) * (1 - Math.exp(-dt / tau));
  if (tgt === 0 && next < 1e-4) return 0;
  return clamp(next, 0, 1);
}
