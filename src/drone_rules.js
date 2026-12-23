// Which drone a match flies: the host's switch (src/config_drone_sortie.js). It travels with the match options as
// `drone` (duel 'start', team lobby and 'start' rules) and only when it is not the default, so a match with the
// default adds no field and a record without one plays the default. Anything unknown is the default.
//   cleanDroneId(v)      a known id, else the default
//   wireDrone(o)         the field to add to an outgoing message / rules object ({} for the default)
//   withDrone(rules, v)  the lobby setter's new rules (null: no change)
//   droneTune(game)      what the match flies (set by setMatchRules in src/rules.js)
//   droneCapMul(game, w) how much of weapon w's damage cap a drone hit may use in this match
import { DRONE_DEFAULT, DRONE_TUNES } from './config_drone_sortie.js';
import { DRONE, DRONE_GUN, DRONE_GUN_ID } from './config_specials.js';

const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

export const cleanDroneId = (v) => (own(DRONE_TUNES, v) ? v : DRONE_DEFAULT);

export function wireDrone(o) {
  const id = cleanDroneId(o && o.drone);
  return id === DRONE_DEFAULT ? {} : { drone: id };
}

export function withDrone(rules, v) {
  if (!own(DRONE_TUNES, v) || cleanDroneId(rules.drone) === v) return null;
  const { drone, ...rest } = rules;
  return { ...rest, ...wireDrone({ drone: v }) };
}

export const droneTune = (game) => DRONE_TUNES[cleanDroneId(game && game.droneId)];

// m/s, the fastest the match's drone flies
export const topSpeed = (tune) => (tune.boost ? tune.boost.speed : tune.drone.maxSpeed);

export const gunDmgMul = (tune) => tune.gun.dmg / DRONE_GUN.dmg;

export function droneCapMul(game, w) {
  if (w === DRONE_GUN_ID) return gunDmgMul(droneTune(game));
  if (w === 'drone') return droneTune(game).drone.diveDmg / DRONE.diveDmg;
  return 1;
}
