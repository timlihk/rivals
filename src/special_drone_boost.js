// The drone's speed boost (pure). The reducer in src/special_drone.js calls boostStep once a frame; classic has no
// boost (B null) and the state stays at rest. Tuning: boost in src/config_drone_sortie.js.

/** @typedef {{t:number, cd:number}} DroneBoost t s left of the dash, cd s until the next one */

export const freshBoost = () => ({ t: 0, cd: 0 });

const pos = (x) => (Number.isFinite(x) && x > 0 ? x : 0);
export const copyBoost = (b) => ({ t: pos(b && b.t), cd: pos(b && b.cd) });

/**
 * One frame. Never writes its arguments.
 * @param {DroneBoost} boost
 * @param {boolean} want the boost edge
 * @param {boolean} ready flying (not deploying, not diving)
 * @param {number} dt s
 * @param {{time:number, cooldown:number}|null} B
 * @returns {{boost:DroneBoost, started:boolean, on:boolean}} on: this frame flies boosted
 */
export function boostStep(boost, want, ready, dt, B) {
  if (!B || !ready) return { boost: { t: 0, cd: Math.max(0, boost.cd - dt) }, started: false, on: false };
  if (boost.t > 0) {
    const t = boost.t - dt;
    return { boost: t > 0 ? { t, cd: 0 } : { t: 0, cd: Math.max(0, B.cooldown + t) }, started: false, on: true };
  }
  const cd = Math.max(0, boost.cd - dt);
  if (want && cd <= 0) return { boost: { t: B.time, cd: 0 }, started: true, on: true };
  return { boost: { t: 0, cd }, started: false, on: false };
}

/**
 * The horizontal speed limit of this frame. While boosting it is the boost's; after it the drone keeps the speed it
 * has and drag brings it down, instead of a jolt back to the ordinary limit.
 */
export function speedCap(speed, prev, on, maxSpeed, B) {
  if (!B) return maxSpeed;
  return on ? B.speed : Math.max(maxSpeed, Math.min(prev, B.speed));
}

/** 0..1 for the HUD: how ready the next dash is. */
export const boostShare = (boost, B) => (!B ? 0 : boost.t > 0 ? 0 : 1 - Math.min(1, boost.cd / B.cooldown));
