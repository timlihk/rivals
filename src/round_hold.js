// A duel's round clock waits while a spy drone is in the air.
// A flight lasts up to 300 s and a round 90 to 150 s, so without this the clock ended every long flight. Each
// combatant has ROUND_HOLD_MAX seconds of waiting a round: after that their flights run on the clock again, so
// nobody can hold a round open for ever by landing and launching, nor by flying on with an empty belt (the belt is
// empty after 73 s of held fire; the clock then stood still for the other 227 s of the battery).
// The flight itself is not cut short: the battery still lasts its five minutes, only the clock moves again.
// A round with no drone in it is exactly as before. This is a rule for both players of a duel; both pages count
// with the same constant, and the host alone decides the time-out.
//   ROUND_HOLD_MAX                 s; 300 (a whole battery) restores the rule of 2026-12-24
//   holdMax(tune)                  -> s of waiting a combatant has in a round with this drone
//   stepHold(used, aloft, dt, max) -> { used, held }      pure; used: { [id]: s of waiting spent this round }
//   dronesAloft(game)              -> [id]                everybody whose drone is out, on this page's knowledge
//   roundHold(game, dt)            -> true while the clock waits (keeps game._hold; a new round starts it afresh)
import { droneTune } from './drone_rules.js';

export const ROUND_HOLD_MAX = 90;

export const holdMax = (tune) => Math.min(ROUND_HOLD_MAX, tune.drone.batteryMax);

export function stepHold(used, aloft, dt, max) {
  const paying = aloft.filter((id) => (used[id] || 0) < max);
  if (!paying.length || !(dt > 0)) return { used, held: paying.length > 0 };
  return { used: { ...used, ...Object.fromEntries(paying.map((id) => [id, (used[id] || 0) + dt])) }, held: true };
}

export function dronesAloft(game) {
  const sp = game.specials;
  if (!sp || !sp.slots) return [];
  const out = (id) => { // as dronePose in src/specials_play_net.js: this page's own drones, then the last state of a remote one
    const s = sp.slots.get(id), r = sp.remote.get(id);
    return !!((s && s.drone.present && s.drone.phase !== 'idle') || (r && r.sd && r.sd.phase && r.sd.phase !== 'idle'));
  };
  return [...new Set([...sp.slots.keys(), ...sp.remote.keys()])].filter(out);
}

export function roundHold(game, dt) {
  const h = game._hold && game._hold.round === game.round ? game._hold : { round: game.round, used: {}, held: false };
  const next = stepHold(h.used, game.state === 'live' ? dronesAloft(game) : [], dt, holdMax(droneTune(game)));
  game._hold = { round: game.round, used: next.used, held: next.held };
  return next.held;
}
