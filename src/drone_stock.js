// Drones per match (pure: no THREE, no DOM). Each combatant starts a match with DRONE.perMatch drones. A drone is
// used up when it is lost: shot down, blown up in its dive (the reducer's 'destroyed' events), battery run out
// ('battery'), or its pilot killed at the controls. A recalled drone goes back into the stock. At 0 the drone
// cannot be launched. 0, a negative or a non-finite DRONE.perMatch means unlimited. The owner's page keeps the
// count (the pilot's page owns its drone, the host owns its bots): nothing of it goes on the wire.
// Design: the design notes "Drones per match".
import { DRONE } from './config_specials.js';

/** @param {number} [perMatch] @returns {number} whole drones, or Infinity for unlimited */
export function stockFull(perMatch = DRONE.perMatch) {
  return Number.isFinite(perMatch) && perMatch > 0 ? Math.floor(perMatch) : Infinity;
}

/** drones lost in one reducer step's events */
export function lostIn(events) {
  let n = 0;
  for (let i = 0; i < events.length; i++) {
    const t = events[i].type;
    if (t === 'destroyed' || t === 'battery') n++;
  }
  return n;
}

export function spendStock(stock, events) {
  const n = lostIn(events);
  return n > 0 ? Math.max(0, stock - n) : stock;
}

/** the pilot died with the drone out (phase other than idle): it drops and is lost */
export function spendOnDeath(stock, phase) {
  return phase && phase !== 'idle' ? Math.max(0, stock - 1) : stock;
}

export function canLaunch(stock) { return stock > 0; }

/** the count the HUD shows: null while unlimited */
export function stockShown(stock) { return Number.isFinite(stock) ? stock : null; }

/**
 * One page's stocks by combatant id (its own player and the bots it owns).
 * @param {() => number} full the stock at match start (stockFull, read each time so a config switch applies)
 */
export function createStock(full = () => stockFull()) {
  const left = new Map();
  const get = (id) => (left.has(id) ? left.get(id) : full());
  return {
    left: get,
    canLaunch: (id) => canLaunch(get(id)),
    spend(id, events) { const n = spendStock(get(id), events); if (n !== get(id)) left.set(id, n); },
    death(id, phase) { const n = spendOnDeath(get(id), phase); if (n !== get(id)) left.set(id, n); },
    // test hook and nothing else: never above full
    set(id, n) { left.set(id, Math.max(0, Math.min(full(), Math.floor(n)))); },
    forget(id) { left.delete(id); },
    reset() { left.clear(); },
  };
}
