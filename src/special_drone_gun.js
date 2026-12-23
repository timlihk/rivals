// The drone's light automatic gun (pure: no THREE, no DOM, no game state). The reducer in src/special_drone.js
// calls gunStep once a frame; the game turns each released round into a real bullet (src/specials_play_gun.js),
// so damage, cover, glass and replication are the shared ballistics. Tuning: DRONE_GUN in src/config_specials.js.
import { DRONE_GUN } from './config_specials.js';

/**
 * @typedef {{ammo:number, cd:number, bloom:number, armed:boolean, n:number, left:number}} DroneGun
 *   ammo rounds left for this flight; cd s until the next round may leave; bloom deg of extra spread;
 *   armed false until the trigger has been up once since the launch (the launch press never fires); n rounds fired;
 *   left rounds still to come of the burst that has begun (a gun with G.burst)
 * Every function takes the gun's tuning as G (default DRONE_GUN; a match's own: src/config_drone_sortie.js).
 */

/** A full belt for a new flight; the trigger must come up once before it fires. */
export function freshGun(G = DRONE_GUN) {
  return { ammo: G.mag, cd: 0, bloom: 0, armed: false, n: 0, ...(G.burst ? { left: 0 } : null) };
}

const num = (x, fb) => (Number.isFinite(x) ? x : fb);

/** A clean copy of a gun from a state that may be partial or come from an older save. */
export function copyGun(g, G = DRONE_GUN) {
  if (!g || typeof g !== 'object') return freshGun(G);
  return {
    ammo: Math.max(0, Math.min(G.mag, Math.floor(num(g.ammo, G.mag)))),
    cd: Math.max(0, num(g.cd, 0)),
    bloom: Math.max(0, Math.min(G.bloomMax, num(g.bloom, 0))),
    armed: g.armed === true,
    n: Math.max(0, Math.floor(num(g.n, 0))),
    ...(G.burst ? { left: Math.max(0, Math.min(G.burst, Math.floor(num(g.left, 0)))) } : null),
  };
}

/**
 * One frame of the gun. Never writes its arguments. With G.burst a pull fires that many rounds even when the
 * trigger comes up again, and a held trigger goes on burst by burst with G.burstGap between them.
 * @param {DroneGun} gun
 * @param {boolean} trigger primary fire held
 * @param {boolean} ready the drone is in a phase that may shoot (flying, not diving or deploying)
 * @param {number} dt seconds, >= 0
 * @returns {{gun: DroneGun, shots: Array<{spread:number, n:number}>}} spread: cone half-angle in degrees
 */
export function gunStep(gun, trigger, ready, dt, G = DRONE_GUN) {
  let { ammo, cd, bloom, n } = gun, left = ready && G.burst ? gun.left || 0 : 0;
  const armed = gun.armed || !trigger;
  const shots = [];
  cd -= dt;
  while (ready && armed && (trigger || left > 0) && cd <= 0 && ammo > 0 && shots.length < G.maxShotsPerStep) {
    shots.push({ spread: G.spread + bloom, n });
    n += 1; ammo -= 1;
    bloom = Math.min(G.bloomMax, bloom + G.bloom);
    if (G.burst) left = (left > 0 ? left : G.burst) - 1;
    cd += G.burst && !left ? G.burstGap : G.interval; // the leftover carries, so the cadence does not depend on the frame rate
  }
  if (cd < 0) cd = 0;
  if (!shots.length && !(trigger && ready && ammo > 0)) bloom = Math.max(0, bloom - G.bloomRecover * dt);
  return { gun: { ammo, cd, bloom, armed, n, ...(G.burst ? { left: ammo > 0 ? left : 0 } : null) }, shots };
}
