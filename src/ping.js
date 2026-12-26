// The team ping's rules (pure: no DOM, no THREE; tests in test/ping.test.mjs). A player marks the point they aim at
// for PING.life seconds, for themselves and the people on their own team; the other team never gets it.
// The page side is src/ping_play.js; the markers are drawn by src/hud_tags.js (PingTags) and the minimap.
//   pingMsg(s, point, matchId)          the wire message { t: 'mark', s, p: [x, y, z], m } (net.send stamps ts)
//   inMap(p, bounds)                    is [x, y, z] finite and inside the map?
//   pingPlayable(d, game, nowMs)        on receipt (src/net_validate_play.js): this match, a team-mate's, inside the
//                                       map, and no more than PING.rate a second from one placer
//   recipients(roster, myId)            the member ids a ping is sent to: the people on my team
//   sendOk(lastMs, nowMs)               may this page place another one yet?
//   addPing(list, { s, x, y, z }, now)  a new list with this marker in it;  livePings(list, now)  those not yet over
//   aimPoint(physics, eye, dir, bounds) the point a view ray marks: { x, y, z } or null
import { takeBudget } from './net_rate.js';

export const PING_KEY = 'KeyV'; // the default key: action 'ping' in src/config_keybind.js (src/ping_play.js reads it)

export const PING = Object.freeze({
  on: true,        // false: no ping at all (no key, no button, nothing sent, nothing shown)
  life: 6,         // s a marker stays
  gapMs: 1000,     // ms between two pings of this page
  rate: 1,         // a second: pings taken from one placer on receipt ...
  burst: 2,        // ... after this many at once (two sent a second apart can arrive together)
  max: 8,          // markers shown at once (a full team)
  range: 150,      // m the view ray reaches
  back: 0.15,      // m a marker sits in front of the wall it was aimed at
  minY: -20, maxY: 150, // m: heights a marker may have on a map that names none
  hintAfter: 1.5,  // s into a match before the key hint may show (it also waits for the match goal's line to go)
  key: PING_KEY,   // the middle mouse button works too while no action is bound to it
});

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

export function pingMsg(s, point, matchId) { return { t: 'mark', s, p: [point.x, point.y, point.z], m: matchId }; }

export function inMap(p, bounds) {
  if (!bounds || !Array.isArray(p) || p.length !== 3 || !p.every(fin)) return false;
  const lo = fin(bounds.minY) ? bounds.minY : PING.minY, hi = fin(bounds.maxY) ? bounds.maxY : PING.maxY;
  return p[0] >= bounds.minX && p[0] <= bounds.maxX && p[2] >= bounds.minZ && p[2] <= bounds.maxZ && p[1] >= lo && p[1] <= hi;
}

// one bucket per placer, for as long as the roster entry lives (a new match has new entries)
const gates = new WeakMap();

export function pingPlayable(d, game, nowMs) {
  const R = game.roster, T = game.tdm;
  if (!PING.on || !T || !R || d.m !== T.id) return false;
  const from = R.get(d.s), me = R.local;
  if (!from || !me || me.team < 0 || from.team !== me.team) return false; // never an enemy's
  if (!inMap(d.p, game.map && game.map.bounds)) return false;
  let gate = gates.get(from);
  if (!gate) { gate = new Map(); gates.set(from, gate); }
  return takeBudget(gate, 0, nowMs, 1, PING.rate, PING.burst);
}

export function recipients(roster, myId) {
  const me = roster && roster.get(myId);
  if (!me || me.team < 0) return [];
  const out = [];
  for (const c of roster.list) if (c.kind === 'remote' && c.team === me.team && c.id !== myId && !out.includes(c.owner)) out.push(c.owner);
  return out;
}

export function sendOk(lastMs, nowMs) { return !(nowMs - lastMs < PING.gapMs); }

export function livePings(list, now) { return list.filter((p) => now < p.until); }

export function addPing(list, ping, now) {
  const rest = livePings(list, now).filter((p) => p.s !== ping.s);
  return [...rest, { s: ping.s, x: ping.x, y: ping.y, z: ping.z, at: now, until: now + PING.life }].slice(-PING.max);
}

// how far a ray from (x, z) runs before it leaves the map
function toEdge(b, x, z, dx, dz, max) {
  let t = max;
  if (dx > 1e-9) t = Math.min(t, (b.maxX - x) / dx); else if (dx < -1e-9) t = Math.min(t, (b.minX - x) / dx);
  if (dz > 1e-9) t = Math.min(t, (b.maxZ - z) / dz); else if (dz < -1e-9) t = Math.min(t, (b.minZ - z) / dz);
  return Math.max(0, t);
}

const _hit = {};
export function aimPoint(physics, eye, dir, bounds) {
  if (!inMap([eye.x, eye.y, eye.z], bounds)) return null;
  const edge = toEdge(bounds, eye.x, eye.z, dir.x, dir.z, PING.range);
  let p;
  if (physics.raycast(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z, PING.range, _hit) && _hit.t <= edge + 1e-6) {
    const t = Math.max(0, _hit.t - PING.back);
    p = { x: eye.x + dir.x * t, y: eye.y + dir.y * t, z: eye.z + dir.z * t };
  } else { // the sky, the sea, the far side of the fence: the ground where the view leaves the map
    const t = Math.max(0, edge - 0.5), x = eye.x + dir.x * t, z = eye.z + dir.z * t;
    p = { x, y: physics.groundY(x, eye.y + 2, z), z };
  }
  return inMap([p.x, p.y, p.z], bounds) ? p : null;
}
