// Spawn facing tuning (src/spawn_facing.js): no life starts looking at a wall. Every spawn facing is
// measured by rays across a cone at eye height.
export const SPAWN_FACE = {
  cone: Math.PI / 3,              // rad: 60 deg wide view a fresh life must have clear ahead
  rays: 9,                        // rays across that cone; odd, so one goes straight down the facing
  maxFree: 90,                    // m: a ray that runs this far without meeting a solid counts as clear
  minFree: 8,                     // m: median free distance a spawn facing has to reach
  step: Math.PI / 18,             // rad: candidate facing spacing (10 deg)
  maxTurn: (100 * Math.PI) / 180, // rad: a candidate facing stays this close to the direction of the enemy side
  gain: 0.25,                     // m: a new facing must beat the current one by this much
};

// Spawns whose facing cone cannot reach minFree because the point itself sits in a nook the 100 deg rule
// cannot leave. Keep this list short and give every entry a reason; test/spawn_facing.test.mjs and
// tools/spawn-facing-audit.mjs both read it. Key: 'map:set:index' (set = duelA/duelB/zoneA/zoneB/teamA/
// teamB/flexA/flexB/fwd).
export const SPAWN_FACE_ALLOW = {};
