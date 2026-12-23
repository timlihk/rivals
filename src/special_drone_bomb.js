// The drone's grenade (pure: no THREE, no DOM, no game state). The drone reducer (src/special_drone.js) calls
// bombStep once a frame; the game turns a 'drop' event into a real frag (src/dronebomb_play.js). The checks a
// receiver runs on a remote drop and on a drone-grenade hit live here too, so they are unit-tested.
// Tuning: DRONE_BOMB in src/config_dronebomb.js; the grenade itself is GRENADE in src/config.js.
import { DRONE } from './config_specials.js';
import { DRONE_BOMB as B } from './config_dronebomb.js';
import { GRENADE } from './config.js';
import { CONTACT } from './config_contacts.js';

/** @typedef {{left:number}} DroneBomb grenades still carried this flight */

/** The grenade a new flight brings. */
export function freshBomb() {
  return { left: B.perFlight };
}

/** A clean copy from a state that may be partial or older than the grenade. */
export function copyBomb(b) {
  const n = b && Number.isFinite(b.left) ? Math.floor(b.left) : B.perFlight;
  return { left: Math.max(0, Math.min(B.perFlight, n)) };
}

/**
 * One frame of the grenade. Never writes its arguments.
 * @param {DroneBomb} bomb
 * @param {boolean} drop the drop edge (the frag key)
 * @param {boolean} ready the drone may drop now (flying: not deploying, not diving)
 * @param {{x:number,y:number,z:number}} pos the drone's centre
 * @param {{x:number,y:number,z:number}} vel the drone's velocity
 * @param {Function|null} sweep the drone reducer's sphere sweep (special_drone.js SphereSweep)
 * @returns {{bomb:DroneBomb, event:null|{type:'drop',x:number,y:number,z:number,vx:number,vy:number,vz:number}}}
 */
export function bombStep(bomb, drop, ready, pos, vel, sweep) {
  if (!drop || !ready || !(bomb.left > 0)) return { bomb, event: null };
  const at = releasePoint(pos, sweep);
  return {
    bomb: { left: bomb.left - 1 },
    event: {
      type: 'drop', x: at.x, y: at.y, z: at.z,
      vx: vel.x * B.inherit, vy: vel.y * B.inherit - B.push, vz: vel.z * B.inherit,
    },
  };
}

// dropDown under the centre, reached by a swept move with the grenade's radius plus hullPad, so a drone sitting on
// a floor or a roof never lets go of the grenade inside it. The pad matters on a drawn roof: the grenade meets the
// drone hull grown by hullPad (src/dronebomb_play.js), and a grenade let go inside that pad, below the middle of a
// thin hull plane, is pushed out downwards, through the roof.
export function releasePoint(pos, sweep) {
  let down = B.dropDown;
  if (typeof sweep === 'function') {
    const hit = sweep(pos.x, pos.y, pos.z, CONTACT.grenadeRadius + B.hullPad, 0, -1, 0, B.dropDown);
    if (hit && Number.isFinite(hit.t)) down = Math.max(0, Math.min(B.dropDown, hit.t - DRONE.skin));
  }
  return { x: pos.x, y: pos.y - down, z: pos.z };
}

/**
 * Where a grenade released at pos with vel first reaches the floor (no bounce, no walls): the drop aid.
 * floorAt(x, y, z) is the floor under a point. Two passes: the floor under the release, then under the first guess.
 * @returns {null|{x:number,y:number,z:number,t:number}} null when it would fall longer than DRONE_BOMB.aidTime
 */
export function landingPoint(pos, vel, floorAt) {
  let floor = floorAt(pos.x, pos.y, pos.z), out = null;
  for (let pass = 0; pass < 2; pass++) {
    const t = fallTime(pos.y - floor, vel.y, GRENADE.gravity);
    if (!(t >= 0) || t > B.aidTime) return null;
    out = { x: pos.x + vel.x * t, y: floor, z: pos.z + vel.z * t, t };
    if (pass === 0) floor = floorAt(out.x, pos.y, out.z);
  }
  return out;
}

// seconds to fall h metres starting at vertical speed vy (up positive) under gravity g
export function fallTime(h, vy, g) {
  if (!(h >= 0)) return 0;
  return (vy + Math.sqrt(vy * vy + 2 * g * h)) / g;
}

/** The fastest an honest grenade leaves a drone. */
export const maxDropSpeed = (maxSpeed) => Math.hypot(maxSpeed, DRONE.maxVertSpeed + B.push) * B.inherit + B.push + B.speedSlack;
export const MAX_DROP_SPEED = maxDropSpeed(DRONE.maxSpeed);

/**
 * May a remote drop be taken? Every receiver asks this before it flies a copy.
 * @param {object} o
 * @param {string|null} o.phase the sender's drone phase from its last accepted state (null: none)
 * @param {number} o.age s since that state arrived
 * @param {{x:number,y:number,z:number}|null} o.pose the drone's last accepted pose
 * @param {number} o.flight the receiver's count of that drone's flights
 * @param {number} o.lastFlight the flight of the last accepted drop (-1: none)
 * @param {number} o.sinceLast s since the last accepted drop (Infinity: none)
 * @param {number} [o.maxSpeed] m/s, the fastest the match's drone flies (its boost); classic when absent
 * @param {{p:number[], v:number[], fuse?:number, held?:number}} o.msg the 'nade' message
 * @returns {string} '' when accepted, else the reason it is refused
 */
export function dropRefusal(o) {
  const m = o.msg;
  if (o.phase !== 'flying' && o.phase !== 'deploying') return o.phase === 'diving' ? 'diving' : 'noDrone';
  if (!(o.age <= B.stateAge)) return 'stale';
  if (o.lastFlight === o.flight || o.sinceLast < B.dropGap) return 'second';
  if (m.held) return 'held';
  if (!(m.fuse >= GRENADE.fuse - B.fuseSlack && m.fuse <= GRENADE.fuse)) return 'fuse';
  if (!o.pose) return 'noPose';
  const dx = m.p[0] - o.pose.x, dy = m.p[1] - o.pose.y, dz = m.p[2] - o.pose.z;
  if (dx * dx + dy * dy + dz * dz > B.originSlack * B.originSlack) return 'origin';
  if (Math.hypot(m.v[0], m.v[1], m.v[2]) > (o.maxSpeed ? maxDropSpeed(o.maxSpeed) : MAX_DROP_SPEED)) return 'speed';
  return '';
}

/**
 * May a drone-grenade hit land on a victim this client owns? The shooter's drop must have been accepted here
 * and have gone off within DRONE_BOMB.hitWindow, close enough to the victim.
 * @param {{x:number,y:number,z:number}|null} boom where the accepted copy went off (null: no accepted burst)
 * @param {number} since s since that burst
 * @param {{x:number,y:number,z:number}|null} victim the victim's centre (or its drone)
 */
export function bombHitOk(boom, since, victim) {
  if (!boom || !victim || !(since >= 0 && since <= B.hitWindow)) return false;
  const r = GRENADE.radius + B.hitSlack;
  const dx = victim.x - boom.x, dy = victim.y - boom.y, dz = victim.z - boom.z;
  return dx * dx + dy * dy + dz * dz <= r * r;
}

/**
 * The share of the frag's damage a drone takes at a distance from the burst (linear, like the old blast).
 * The soldiers are hurt by the frag's own exposure model (src/blast.js); the drone is a 0.22 m sphere.
 */
export function droneBlastShare(dist) {
  return Math.max(0, 1 - dist / GRENADE.radius);
}
