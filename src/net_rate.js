// Rate gates for network events a sender cannot honestly produce faster than the game allows (pure: no DOM).
//   gapOk(map, key, now, gapMs)   true when the last accepted event for key was at least gapMs ago (and records it)
//   shotCost(w, dmg, lethal, rules)   seconds of shooting one hit of dmg with weapon w stands for
//   takeBudget(map, key, now, cost, rate, burst)   a token bucket
import { WEAPONS } from './config.js';
import { NET_LIMITS as L } from './config_net.js';
import { maxDamage } from './net_validate.js';
import { STREAK_WEAPONS as KSW, STRIKE, SENTRY } from './config_streaks.js';

// the kill-streak rewards are not WEAPONS: an air-strike shell reaches a victim once per shell gap, a sentry fires
// one round per its interval (src/config_streaks.js)
const REWARD_SHOT_S = { [KSW.strike]: STRIKE.gap, [KSW.sentry]: SENTRY.interval };
// Keys are combatant ids (or 'shooter:victim'); maps live as long as the match that owns them.

export function gapOk(map, key, now, gapMs) {
  const last = map.get(key);
  if (last !== undefined && now - last < gapMs) return false;
  map.set(key, now);
  return true;
}

// A token budget: tokens refill at rate per second up to burst; take cost or refuse (nothing taken)
//   takeBudget(map, key, now, cost, rate, burst)   now in ms
export function takeBudget(map, key, now, cost, rate, burst) {
  const b = map.get(key);
  const tokens = b ? Math.min(burst, b.tokens + (now - b.t) * rate / 1000) : burst;
  if (tokens < cost) { map.set(key, { tokens, t: now }); return false; }
  map.set(key, { tokens: tokens - cost, t: now });
  return true;
}

// A hit's share of the weapon's best single hit (net_validate.js maxDamage) times the weapon's interval: a
// shotgun pellet costs a ninth of a shot, a body hit less than a head hit, and any hit (even one for nothing,
// which still gets a receipt or a flinch) at least L.hitMinShare of a pellet. A thrown grenade has no interval.
export function shotCost(w, dmg, lethal = false, rules = null) {
  const interval = w === 'grenade' ? L.grenadeShotS : Object.hasOwn(REWARD_SHOT_S, w) ? REWARD_SHOT_S[w] : (Object.hasOwn(WEAPONS, w) && WEAPONS[w].interval) || 0;
  if (!interval) return 0;
  const best = maxDamage(w, lethal, rules), pellets = Object.hasOwn(WEAPONS, w) ? WEAPONS[w].pellets || 1 : 1;
  const share = dmg > 0 && best > 0 ? Math.min(1, dmg / best) : 0;
  return Math.max(share, L.hitMinShare / pellets) * interval;
}
