// Refresh-rate independent first-person look sway and critically damped shoulder follow-through.
// Pure math (no THREE / DOM, zero per-frame allocations).
import { clamp, damp } from './config.js';
import { FP_SWAY, FP_SHOULDER } from './viewmodel_config.js';

export function stepLookSway(ars, mdx, mdy, dt, active = true) {
  if (!Number.isFinite(ars.swayX)) ars.swayX = 0;
  if (!Number.isFinite(ars.swayY)) ars.swayY = 0;
  if (!(dt > 0) || !Number.isFinite(dt)) return;
  const dx = active && Number.isFinite(mdx) ? mdx : 0;
  const dy = active && Number.isFinite(mdy) ? mdy : 0;
  const normDt = clamp(dt, FP_SWAY.dtMin, FP_SWAY.dtMax);
  const scale = 1 / (FP_SWAY.refHz * normDt);
  const tx = clamp(-dx * scale * FP_SWAY.gain, -FP_SWAY.maxX, FP_SWAY.maxX);
  const ty = clamp(dy * scale * FP_SWAY.gain, -FP_SWAY.maxY, FP_SWAY.maxY);
  ars.swayX = damp(ars.swayX, tx, FP_SWAY.rate, dt);
  ars.swayY = damp(ars.swayY, ty, FP_SWAY.rate, dt);
  if (tx === 0 && Math.abs(ars.swayX) < 1e-6) ars.swayX = 0;
  if (ty === 0 && Math.abs(ars.swayY) < 1e-6) ars.swayY = 0;
}

export function createShoulderFollow() {
  return { y: 0, vy: 0, z: 0, vz: 0 };
}

export function resetShoulderFollow(s) {
  if (!s) return;
  s.y = 0; s.vy = 0; s.z = 0; s.vz = 0;
}

// Advance critically damped shoulder follow-through for visual recoil setback and landing dip.
// Writes capped offsets into `out` without allocating.
export function stepShoulderFollow(state, recoilZ, landDip, dt, out) {
  if (!Number.isFinite(state.y)) state.y = 0;
  if (!Number.isFinite(state.vy)) state.vy = 0;
  if (!Number.isFinite(state.z)) state.z = 0;
  if (!Number.isFinite(state.vz)) state.vz = 0;
  const rz = Number.isFinite(recoilZ) ? recoilZ : 0;
  const ld = Number.isFinite(landDip) ? landDip : 0;
  const cap = FP_SHOULDER.maxOffset;
  const tz = clamp(rz * FP_SHOULDER.recoilGain, -cap, cap);
  const ty = clamp(-ld * FP_SHOULDER.landGain, -cap, cap);
  if (dt > 0 && Number.isFinite(dt)) {
    const w = 1 / FP_SHOULDER.tau;
    const decay = Math.exp(-w * dt);
    const oy = state.y - ty, ry = state.vy + w * oy;
    state.y = ty + (oy + ry * dt) * decay;
    state.vy = (state.vy - w * ry * dt) * decay;
    const oz = state.z - tz, rzRate = state.vz + w * oz;
    state.z = tz + (oz + rzRate * dt) * decay;
    state.vz = (state.vz - w * rzRate * dt) * decay;
    if (ty === 0 && Math.abs(state.y) < 1e-6 && Math.abs(state.vy) < 1e-5) { state.y = 0; state.vy = 0; }
    if (tz === 0 && Math.abs(state.z) < 1e-6 && Math.abs(state.vz) < 1e-5) { state.z = 0; state.vz = 0; }
  }
  let sy = state.y, sz = state.z;
  const len = Math.hypot(sy, sz);
  if (len > cap && len > 0) {
    const s = cap / len;
    sy *= s;
    sz *= s;
  }
  out.x = 0;
  out.y = sy;
  out.z = sz;
  return out;
}
