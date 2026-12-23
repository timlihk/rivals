// What the Capture the Flag HUD shows (pure: no DOM, no three.js).
//   badgeOf(st, team, myId)      one flag's badge: { state: 'home' | 'taken' | 'dropped', secs, you }
//   markersOf(o)                 the world markers this player may see now, as [{ key, x, y, z, label, kind }]:
//     the enemy flag: its base, where it lies, or (carried by us) our carrier: always
//     our flag: at home and where it lies; carried by the enemy only while a ping shows it (Standard rules),
//     never through walls otherwise: the enemy sees the flag itself on the carrier's back, not a marker
//   placeMarker(ndc, behind, view, inset, out, band) -> { onScreen, x, y, angle }   a projected point, clamped to the
//     edge and kept out of the HUD bands at the top and bottom (band: { top, bottom } in px;
//     a screen too short for both gets the middle of the two)
import { CTF } from './config_ctf.js';
import { FLAG, returnLeft } from './ctf_rules.js';

export function badgeOf(st, team, myId) {
  const f = st.flags[team];
  if (f.s === FLAG.carried) return { state: 'taken', secs: 0, you: f.by === myId };
  if (f.s === FLAG.dropped) return { state: 'dropped', secs: Math.ceil(returnLeft(st, team)), you: false };
  return { state: 'home', secs: 0, you: false };
}

// o: { st, myTeam, myId, known (ctf_host noteKnown), now, ping (bool: the ping is on), posOf(id) -> {x,y,z}|null }
export function markersOf(o) {
  const { st, myTeam, myId } = o, out = [];
  if (!st || (myTeam !== 0 && myTeam !== 1)) return out;
  const foe = st.flags[1 - myTeam], own = st.flags[myTeam], foeBase = st.bases[1 - myTeam], myBase = st.bases[myTeam];
  if (foe.s === FLAG.home) out.push({ key: 'foe', x: foeBase[0], y: foeBase[1], z: foeBase[2], label: 'ctfMkAttack', kind: 'attack' });
  else if (foe.s === FLAG.dropped) out.push({ key: 'foe', x: foe.x, y: foe.y, z: foe.z, label: 'ctfMkAttack', kind: 'dropped' });
  else if (foe.by !== myId) {
    const p = o.posOf ? o.posOf(foe.by) : null;
    if (p) out.push({ key: 'foe', x: p.x, y: p.y, z: p.z, label: 'ctfMkCarrier', kind: 'carrier' });
  } else out.push({ key: 'home', x: myBase[0], y: myBase[1], z: myBase[2], label: 'ctfMkBase', kind: 'base' });
  if (own.s === FLAG.home && foe.by !== myId) out.push({ key: 'own', x: myBase[0], y: myBase[1], z: myBase[2], label: 'ctfMkDefend', kind: 'defend' });
  else if (own.s === FLAG.dropped) out.push({ key: 'own', x: own.x, y: own.y, z: own.z, label: 'ctfMkReturn', kind: 'return' });
  else if (own.s === FLAG.carried && o.ping) {
    const k = o.known && o.known[myTeam];
    if (k && o.now - k.t <= CTF.pingShow) out.push({ key: 'own', x: k.x, y: k.y, z: k.z, label: 'ctfMkDefend', kind: 'ping' });
  }
  return out;
}

const NO_BAND = { top: 0, bottom: 0 };

// ndc: { x, y } in -1..1 (y up), behind: the point is behind the camera; view: { w, h }; inset px from the edge
export function placeMarker(ndc, behind, view, inset = 40, out = {}, band = NO_BAND) {
  placeRaw(ndc, behind, view, inset, out);
  const lo = band.top, hi = Math.max(1, view.h) - band.bottom;
  out.y = lo > hi ? (lo + hi) / 2 : Math.min(Math.max(out.y, lo), hi);
  return out;
}

function placeRaw(ndc, behind, view, inset, out) {
  const w = Math.max(1, view.w), h = Math.max(1, view.h);
  let x = ndc.x, y = ndc.y;
  if (!behind && Math.abs(x) <= 0.94 && Math.abs(y) <= 0.9) {
    out.onScreen = true; out.x = (x + 1) / 2 * w; out.y = (1 - y) / 2 * h; out.angle = 0;
    return out;
  }
  if (behind) { x = -x; y = -y; if (Math.abs(x) < 1e-4 && Math.abs(y) < 1e-4) y = -1; }
  const hw = w / 2 - inset, hh = h / 2 - inset;
  const sx = x * w / 2, sy = -y * h / 2, s = Math.max(Math.abs(sx) / hw, Math.abs(sy) / hh) || 1;
  out.onScreen = false; out.x = w / 2 + sx / s; out.y = h / 2 + sy / s; out.angle = Math.atan2(sx, -sy);
  return out;
}
