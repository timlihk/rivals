// One integer on active reloads. The upper part carries the local stage, the
// lower part carries normalized elapsed time including resumed and empty reloads.
import { HANDLING as H } from './config_handling.js';
export const RELOAD_BIT = 512;
const STEPS = 1000;
const stages = ['seated','out','unchambered','ready','shell'];
export const MAX_RELOAD = stages.length * STEPS - 1;
export const reloadFlag = fx => Number.isInteger(fx) && fx >= 0 && (fx & RELOAD_BIT) !== 0;

export function encodeReload(ws) {
  const f = ws.reloadT / ws.reloadDur;
  const stage = ws.def.shellReload ? 'shell' : ws.def.chamber ? ws.magStage :
    f < H.magOut ? 'seated' : f < H.magIn ? 'out' : 'ready';
  return stages.indexOf(stage) * STEPS + Math.min(STEPS - 1, Math.floor(f * STEPS));
}

export function validReload(state, def) {
  const n = state.rl;
  if (n === undefined) return !reloadFlag(state.fx);
  if (!reloadFlag(state.fx) || !Number.isInteger(n) || n < 0 || n > MAX_RELOAD || !def.reload || def.melee) return false;
  const stage = stages[Math.floor(n / STEPS)], f = (n % STEPS) / STEPS;
  if (def.shellReload) return stage === 'shell';
  if (f < H.magOut) return stage === 'seated';
  if (f < H.magIn) return stage === 'out';
  return stage === 'ready' || (stage === 'unchambered' && !!def.chamber && f < H.chamber);
}

export function applyReload(puppet, n) {
  const active = Number.isInteger(n) && n >= 0 && n <= MAX_RELOAD;
  puppet.reloading = active;
  puppet.reloadStage = active ? stages[Math.floor(n / STEPS)] : null;
  puppet.reloadF = active ? (n % STEPS) / STEPS : -1;
}
