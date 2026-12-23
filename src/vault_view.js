// Tier P continuous first-person vault / mantle camera trajectory.
// Reads the existing VaultPlan and VaultState without touching simulation, collider, locks, or net state.
// Validates near-plane clearance against Physics and falls back safely if obstructed.
// Zero per-frame allocations.
import { clamp01, lerp } from './mathx.js';
import { GROUND } from './config_move.js';

export const VAULT_VIEW = Object.freeze({
  raiseEnd: 0.38,
  crossEnd: 0.62,
  tuckEye: 1.10,
  abortTau: 0.055,
  abortMaxT: 0.35,
  abortMaxRate: 4.0,
  clearPad: 0.05,
});

const smooth = (t) => t * t * (3 - 2 * t);
const _hit = {};

function evalVert(state, phase, isMantle) {
  const rEnd = VAULT_VIEW.raiseEnd;
  const cEnd = VAULT_VIEW.crossEnd;
  if (phase <= rEnd) return lerp(state.startY, state.crossY, smooth(phase / rEnd));
  if (phase <= cEnd) {
    return isMantle
      ? lerp(state.crossY, state.crossExitY, smooth((phase - rEnd) / (cEnd - rEnd)))
      : state.crossY;
  }
  return lerp(state.crossExitY, state.endY, smooth((phase - cEnd) / (1 - cEnd)));
}

function pointClear(physics, gx, gy, gz, vx, vy, vz, clear) {
  if (!physics) return true;
  if (physics.boxFree && !physics.boxFree(vx, vy - clear, vz, clear, clear * 2)) return false;
  if (physics.raycast) {
    const dx = vx - gx, dy = vy - gy, dz = vz - gz;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 1e-4) {
      const hit = physics.raycast(gx, gy, gz, dx / dist, dy / dist, dz / dist, dist, _hit);
      if (hit && _hit.t < dist - 1e-3) return false;
    }
  }
  return true;
}

function validateClearance(physics, gx, gy, gz, vx, vy, vz, minY, clear, out) {
  if (pointClear(physics, gx, gy, gz, vx, vy, vz, clear)) {
    out.x = vx; out.y = vy; out.z = vz;
    return true;
  }
  // Low ceiling or overhead beam: binary-search visual height downward toward safe floor clearance.
  const lowY = Math.min(vy, Math.max(minY, gy));
  if (lowY < vy - 1e-3 && pointClear(physics, gx, gy, gz, vx, lowY, vz, clear)) {
    let lo = lowY, hi = vy;
    for (let i = 0; i < 6; i++) {
      const mid = (lo + hi) * 0.5;
      if (pointClear(physics, gx, gy, gz, vx, mid, vz, clear)) lo = mid;
      else hi = mid;
    }
    out.x = vx; out.y = lo; out.z = vz;
    return true;
  }
  // Otherwise pull back smoothly along the segment toward the gameplay eye.
  for (let i = 4; i >= 1; i--) {
    const k = i / 5;
    const cx = lerp(gx, vx, k), cy = lerp(gy, vy, k), cz = lerp(gz, vz, k);
    if (pointClear(physics, gx, gy, gz, cx, cy, cz, clear)) {
      out.x = cx; out.y = cy; out.z = cz;
      return true;
    }
  }
  out.x = gx; out.y = gy; out.z = gz;
  return false;
}

export function createVaultView() {
  return {
    active: false,
    plan: null,
    startX: 0,
    startY: 0,
    startZ: 0,
    crossY: 0,
    crossExitY: 0,
    endY: 0,
    obstacleTopY: 0,
    safeFaceDist: 0,
    needFaceHold: false,
    uClear: 0,
    lastVisX: 0,
    lastVisY: 0,
    lastVisZ: 0,
    offX: 0,
    offY: 0,
    offZ: 0,
    blendT: 0,
  };
}

export function resetVaultView(state) {
  if (!state) return state;
  state.active = false;
  state.plan = null;
  state.blendT = 0;
  state.offX = 0;
  state.offY = 0;
  state.offZ = 0;
  return state;
}

function initPlan(state, player, plan) {
  state.plan = plan;
  const eyeH = player.eyeY ? player.eyeY() : 1.64;
  state.startX = plan.start.x;
  state.startZ = plan.start.z;
  state.startY = player._clearEye
    ? player._clearEye(plan.start.x, plan.start.y + eyeH, plan.start.z)
    : plan.start.y + eyeH;
  state.endY = player._clearEye
    ? player._clearEye(plan.end.x, plan.end.y + eyeH, plan.end.z)
    : plan.end.y + eyeH;

  const tuck = VAULT_VIEW.tuckEye * (player.shrinkEye || 1);
  state.obstacleTopY = plan.start.y + plan.top;
  if (plan.kind === 'mantle') {
    state.crossY = Math.max(state.startY, Math.min(state.endY, plan.apex.y + tuck));
    state.crossExitY = lerp(state.crossY, state.endY, 0.25);
  } else {
    state.crossY = Math.max(state.startY, plan.apex.y + tuck);
    state.crossExitY = state.crossY;
  }

  const dFrontEst = plan.riseEnd * plan.length + plan.radius;
  state.safeFaceDist = Math.max(0, dFrontEst - GROUND.eyeClear - VAULT_VIEW.clearPad);
  const clearTop = state.obstacleTopY + GROUND.eyeClear + 0.02;
  state.needFaceHold = state.startY <= clearTop;
  state.uClear = 0;
  if (state.needFaceHold) {
    let found = VAULT_VIEW.crossEnd;
    for (let i = 1; i <= 16; i++) {
      const u = (i / 16) * VAULT_VIEW.crossEnd;
      if (evalVert(state, u, plan.kind === 'mantle') >= clearTop) {
        found = u;
        break;
      }
    }
    state.uClear = Math.max(0.08, Math.min(VAULT_VIEW.crossEnd, found));
  }
  state.blendT = 0;
  state.offX = 0;
  state.offY = 0;
  state.offZ = 0;
}

export function evalVaultView(state, player, physics, gx, gy, gz, dt, out) {
  if (!state || !player) return false;
  const V = player.vaulter && player.vaulter.state;
  const plan = V && V.plan;

  if (V && V.active && plan) {
    if (!state.active || state.plan !== plan) initPlan(state, player, plan);
    const p = clamp01(V.phase);
    const isMantle = plan.kind === 'mantle';
    const visY = evalVert(state, p, isMantle);

    let hDist;
    if (!state.needFaceHold) {
      hDist = smooth(p) * plan.length;
    } else if (p <= state.uClear) {
      hDist = smooth(p / state.uClear) * state.safeFaceDist;
    } else {
      hDist = lerp(state.safeFaceDist, plan.length, smooth((p - state.uClear) / Math.max(0.05, 1 - state.uClear)));
    }

    const visX = state.startX + plan.dirX * hDist;
    const visZ = state.startZ + plan.dirZ * hDist;
    const minY = plan.apex.y + GROUND.eyeClear;
    validateClearance(physics, gx, gy, gz, visX, visY, visZ, minY, GROUND.eyeClear, out);
    state.lastVisX = out.x;
    state.lastVisY = out.y;
    state.lastVisZ = out.z;
    state.active = true;
    return true;
  }

  if (state.active) {
    state.offX = state.lastVisX - gx;
    state.offY = state.lastVisY - gy;
    state.offZ = state.lastVisZ - gz;
    state.active = false;
    state.plan = null;
    if (Math.hypot(state.offX, state.offY, state.offZ) > 1e-4 && (player.ads || 0) < 0.05) {
      state.blendT = VAULT_VIEW.abortMaxT;
    } else {
      state.blendT = 0;
      state.offX = state.offY = state.offZ = 0;
    }
  }

  if (state.blendT > 0) {
    if ((player.ads || 0) >= 0.05 || !player.alive || !(dt > 0)) {
      state.blendT = 0;
      state.offX = state.offY = state.offZ = 0;
      return false;
    }
    const k = Math.exp(-dt / VAULT_VIEW.abortTau);
    let nx = state.offX * k, ny = state.offY * k, nz = state.offZ * k;
    const stepX = nx - state.offX, stepY = ny - state.offY, stepZ = nz - state.offZ;
    const stepLen = Math.hypot(stepX, stepY, stepZ);
    const maxStep = VAULT_VIEW.abortMaxRate * dt;
    if (stepLen > maxStep && stepLen > 1e-6) {
      const s = maxStep / stepLen;
      nx = state.offX + stepX * s;
      ny = state.offY + stepY * s;
      nz = state.offZ + stepZ * s;
    }
    state.offX = nx;
    state.offY = ny;
    state.offZ = nz;
    state.blendT -= dt;
    if (state.blendT <= 0 || Math.hypot(state.offX, state.offY, state.offZ) < 1e-4) {
      state.blendT = 0;
      state.offX = state.offY = state.offZ = 0;
      return false;
    }
    validateClearance(physics, gx, gy, gz, gx + state.offX, gy + state.offY, gz + state.offZ, gy - 0.5, GROUND.eyeClear, out);
    return true;
  }

  return false;
}
