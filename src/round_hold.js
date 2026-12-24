// A duel's round clock waits while a spy drone is in the air.
// A flight lasts up to 300 s and a round 90 to 150 s, so without this the clock ended every long flight. Each
// combatant has one battery's worth of waiting a round: after that their flights run on the clock again, so nobody
// can hold a round open for ever by landing and launching. A round with no drone in it is exactly as before.
//   stepHold(used, aloft, dt, max) -> { used, held }      pure; used: { [id]: s of waiting spent this round }
//   dronesAloft(game)              -> [id]                everybody whose drone is out, on this page's knowledge
//   roundHold(game, dt)            -> true while the clock waits (keeps game._hold; a new round starts it afresh)
import { droneTune } from './drone_rules.js';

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
  const next = stepHold(h.used, game.state === 'live' ? dronesAloft(game) : [], dt, droneTune(game).drone.batteryMax);
  game._hold = { round: game.round, used: next.used, held: next.held };
  return next.held;
}
