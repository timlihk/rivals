// A bot drone's grenade (src/bot_drone.js flyScout calls botBomb once a drone tick). Simple rule: a target the drone
// camera has seen for a tick that stands still or is bunched up with another enemy, the drone above it and the
// predicted landing point close, no team-mate in the frag's radius, then a coin toss each tick. The fuse still
// leaves the people below a second or so on the ground, so it is never a sure kill. Tuning: DRONE_BOMB.bot*.
import { DRONE_BOMB as B } from './config_dronebomb.js';
import { landingPoint, releasePoint } from './special_drone_bomb.js';
import { fragSafe } from './bot_team.js';

const fall = { x: 0, y: 0, z: 0 };

/**
 * The decision once the facts are known (pure).
 * @param {{carry:boolean, seen:boolean, still:boolean, bunched:boolean, height:number, miss:number, safe:boolean, roll:number}} o
 *   height: drone above the target's feet (m); miss: predicted landing to the target, horizontally (m); roll: 0..1
 */
export function botDropWanted(o) {
  return !!(o.carry && o.seen && (o.still || o.bunched) && o.height >= B.botMinHeight &&
    o.miss <= B.botAim && o.safe && o.roll < B.botChance);
}

/** Forward stick that brings the drone over a point hd metres ahead while it moves at fwd m/s toward it. */
export function botLeanStick(hd, fwd) {
  const want = (hd - fwd * 0.6) / B.botLean;
  return want > 1 ? 1 : want < -1 ? -1 : want;
}

function bunched(R, owner, c) {
  const b = c.ent.body;
  for (const o of R.list) {
    if (o === c || !o.ent || !o.ent.alive || !R.hostile(owner, o.id)) continue;
    if (Math.hypot(o.ent.body.x - b.x, o.ent.body.z - b.z) <= B.botBunch) return true;
  }
  return false;
}

/**
 * Fill input.drop (and the forward stick for a bombing run) for a bot drone. hit: the mark ray's target, seen:
 * the drone has had it in sight for a tick.
 */
export function botBomb(bot, drone, hit, seen, input) {
  input.drop = false;
  if (!seen || !hit || drone.phase !== 'flying' || !(drone.bomb && drone.bomb.left > 0)) return;
  const g = bot.game, sp = g.specials, R = g.roster, c = R && R.get(hit.id);
  if (!c || !c.ent || !c.ent.alive) return;
  const b = c.ent.body, still = Math.hypot(b.vx || 0, b.vz || 0) < B.botStill, group = bunched(R, bot.id, c);
  if (!still && !group) return;
  const dx = b.x - drone.pos.x, dz = b.z - drone.pos.z, hd = Math.hypot(dx, dz);
  const fwd = hd > 1e-6 ? (drone.vel.x * dx + drone.vel.z * dz) / hd : 0;
  input.stickY = botLeanStick(hd, fwd);
  const from = releasePoint(drone.pos, sp._sweep);
  fall.x = drone.vel.x * B.inherit; fall.y = drone.vel.y * B.inherit - B.push; fall.z = drone.vel.z * B.inherit;
  const at = landingPoint(from, fall, (x, y, z) => sp._floor(x, y, z));
  if (!at) return;
  input.drop = botDropWanted({
    carry: true, seen: true, still, bunched: group, height: drone.pos.y - b.y,
    miss: Math.hypot(at.x - b.x, at.z - b.z), safe: fragSafe(bot, at.x, at.y, at.z), roll: Math.random(),
  });
}
