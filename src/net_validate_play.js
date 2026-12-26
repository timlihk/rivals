// Checks that need the receiving game's map and live object counts.
import { NET, STICKY, WEAPONS } from './config.js';
import { NET_LIMITS as L } from './config_net.js';
import { resolveMap } from './maps.js';
import { PRESETS } from './weather_presets.js';
import { validChange } from './weather_change_plan.js';
import { pingPlayable } from './ping.js';

const effects = new WeakMap(), starts = new WeakMap();

// count a stale-timestamp drop on the game's net stats (src/net_sync.js NetSync.stale)
function noteStale(game, kind, reason) {
  const s = game.netSync;
  if (s && typeof s.noteStale === 'function') s.noteStale(kind, reason);
}

function allowEffect(game, shooter) {
  const member = game.roster?.get(shooter);
  if (!member) return false;
  const now = performance.now(), last = effects.get(member);
  const tokens = last ? Math.min(L.effectBurst, last.tokens + (now - last.time) * L.effectRate / 1000) : L.effectBurst;
  if (tokens < 1) return false;
  effects.set(member, { time: now, tokens: tokens - 1 });
  return true;
}

export function playable(d, game) {
  if (game.net?.clock?.offset != null && Number.isFinite(d.ts)) {
    const now = game.net.serverNow();
    // a message stamped past the clock-guard window is corruption, whatever its kind (hit acceptance is
    // governed by hitWindow below; the slow-link failure is a hit that is too OLD, not one in the future)
    if (d.ts > now + NET.maxRewind) { noteStale(game, d.t, 'futureTs'); return false; }
    if ((d.t === 'hit' || d.t === 'pass') && (d.ts < now - NET.hitWindow || d.vt > now + NET.hitWindow)) {
      noteStale(game, d.t, d.ts < now - NET.hitWindow ? 'staleTs' : 'futureVt');
      return false;
    }
  }
  if ((d.t === 'boom' || d.t === 'nade') && d.m !== undefined &&
      (d.m !== (game.tdm?.id ?? game.mpId) || (game.mode === 'duel' && d.r !== game.round))) return false;
  switch (d.t) {
    case 'start': {
      // a map id from an older build (freight) resolves to its replacement; an unknown one is refused
      if (!resolveMap(d.map) || (d.wx !== undefined && !Object.hasOwn(PRESETS, d.wx)) || !validChange(d)) return false;
      if (!game.net?.ws) return true;
      const now = performance.now();
      if (now - (starts.get(game.net.ws) ?? -Infinity) < L.matchStartGapMs || game._tdmLoading) return false;
      starts.set(game.net.ws, now);
      return true;
    }
    case 'sc': case 'ros': case 'end':
      return !game._tdmLoading || (game._tdmQueue?.length || 0) < L.deferred;
    case 'fire':
      return d.e.length <= (WEAPONS[d.w].pellets || 1) && allowEffect(game, d.s);
    case 'round': {
      const map = game.map;
      return !!map && !!(d.flip ? map.spawnsB : map.spawnsA)?.[d.ia] &&
        !!(d.flip ? map.spawnsA : map.spawnsB)?.[d.ib];
    }
    case 'proj':
      return WEAPONS[d.w].projectile === d.k && game.proj.list.length < L.remoteObjects && allowEffect(game, d.s);
    case 'nade':
      return (!d.k || WEAPONS[d.k].projectile === 'nade40') && game.nades.list.length < L.remoteObjects && allowEffect(game, d.s);
    case 'mark': // a team ping (src/ping.js): this match, a team-mate's, inside the map, rate-limited per placer
      return pingPlayable(d, game, performance.now());
    case 'stk':
      return game.gadgets.stickies.count(d.s) < STICKY.maxOut && allowEffect(game, d.s);
    default:
      return true;
  }
}
