// Pure state machine for holding team-mode respawn while picking a weapon.
// Phases:
//   'auto'       no picker interaction yet; spawns at minAt (normal countdown)
//   'held'       player interacted with the picker; waits until Deploy or maxAt
//   'deploying'  player pressed Deploy early (before minAt); spawns at minAt

/** Create initial respawn-hold state at death or late-join wait. */
export function createRespawnHold(at, delay, maxHold) {
  const safeDelay = Number.isFinite(delay) && delay >= 0 ? delay : 0;
  const safeMax = Number.isFinite(maxHold) ? Math.max(safeDelay, maxHold) : safeDelay;
  return {
    at,
    minAt: at + safeDelay,
    maxAt: at + safeMax,
    held: false,
    deploy: false,
  };
}

/** Latch the respawn hold once the player interacts with the weapon picker. */
export function holdRespawn(state) {
  if (!state || state.held) return state;
  return { ...state, held: true };
}

/** Handle a Deploy button / Enter press while dead; spawns immediately only once minAt has passed. */
export function requestDeploy(state, now) {
  if (!state || !state.held) return { state, spawnNow: false };
  const next = state.deploy ? state : { ...state, deploy: true };
  return { state: next, spawnNow: now >= state.minAt };
}

/** Advance one frame at game time `now`; reports whether to spawn and the UI phase/timers. */
export function stepRespawnHold(state, now) {
  if (!state) return null;
  const minLeft = state.minAt - now;
  const maxLeft = state.maxAt - now;
  if (!state.held) {
    return { spawn: minLeft <= 0, phase: 'auto', minLeft: Math.max(0, minLeft), maxLeft: Math.max(0, maxLeft) };
  }
  if (state.deploy) {
    return { spawn: minLeft <= 0, phase: 'deploying', minLeft: Math.max(0, minLeft), maxLeft: Math.max(0, maxLeft) };
  }
  return { spawn: maxLeft <= 0, phase: 'held', minLeft: Math.max(0, minLeft), maxLeft: Math.max(0, maxLeft) };
}
