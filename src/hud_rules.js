// What the HUD shows under the match's rule preset (src/config_rules.js hud flags). Pure: tests read these.
//   crosshairShown(flags, o)   o: { ads, alive, roundEnd, throwing }
//   ammoShown(flags, o)        o: { now, peekAt, reloading, melee } (peekAt: last reload / switch / manual check)
//   tagRange(flags, base)      farthest teammate name tag, m
import { AMMO_PEEK } from './config_rules.js';

export function crosshairShown(flags, o) {
  if (!o.alive || o.roundEnd) return false;
  if (flags.crosshair === 'throwable') return !!o.throwing;
  return !(o.ads > 0.55);
}

export function ammoShown(flags, o) {
  if (flags.ammo !== 'peek' || o.melee) return true;
  const age = o.now - o.peekAt;
  return !!o.reloading || (Number.isFinite(age) && age >= 0 && age < AMMO_PEEK);
}

export const tagRange = (flags, base) => Math.min(base, flags.tagDist);
