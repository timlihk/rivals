// What the HUD shows under the match's rule preset (src/config_rules.js hud flags). Pure: tests read these.
//   crosshairShown(flags, o)   o: { ads, alive, roundEnd, throwing }
//   ammoShown(flags, o)        o: { now, peekAt, reloading, melee } (peekAt: last reload / switch / manual check)
//   tagRange(flags, base)      farthest teammate name tag, m
//   ammoLow(st, def)           the counter turns red: a quarter of the magazine or less, but not during a reload
//   reloadPrompt(prev, f)      the beginner's "RELOAD [R]" cue (RELOAD_HINT)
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

// A tactical reload takes the magazine out and counts it into the reserve, so for a moment the counter reads
// "1 / 146" (the chambered round and every spare): true, and no reason for alarm while the hands are already on
// it. Red is for "reload now", so it waits until the reload is over or broken off.
export function ammoLow(st, def) {
  if (!st || !def || def.melee || st.reloading) return false;
  return st.ammo <= Math.ceil(def.mag * 0.25);
}

// The beginner's reload cue: a new player fights on with two rounds, because the only sign was the
// red number in the corner. With the trigger up and a fifth of the magazine or less left, "RELOAD [R]" shows
// under the crosshair (touch: the RELOAD button glows) for at most `secs`; it comes again after the next burst.
// Not under a preset without screen helpers (Realistic), not for a weapon too small to have a fifth.
export const RELOAD_HINT = Object.freeze({ share: 0.2, secs: 2, minMag: 5 });

/**
 * prev: { key, since } from the last call (or null). f: { now, id, ammo, mag, reserve, reloading, trigger, melee,
 * unlimited, helpers, live }. Returns { key, since, show }.
 */
export function reloadPrompt(prev, f, R = RELOAD_HINT) {
  const due = !!f.live && !!f.helpers && !f.melee && !f.unlimited && !f.reloading && !f.trigger && f.mag >= R.minMag &&
    f.reserve > 0 && f.ammo > 0 && f.ammo <= Math.floor(f.mag * R.share);
  if (!due) return { key: '', since: 0, show: false };
  const key = f.id + ':' + f.ammo;
  const since = prev && prev.key === key ? prev.since : f.now;
  return { key, since, show: f.now - since < R.secs && f.now >= since };
}
