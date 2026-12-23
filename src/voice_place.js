// Location words for a callout, relative to the one who hears it (pure; tests in test/voice_place.test.mjs).
// Every word is derived from positions; a word that is not clearly true is left out (null):
//   dir     'ahead' | 'left' | 'right' | 'behind' from the bearing to the listener's facing; the bands between
//           the sectors give no word
//   height  'upstairs' (above the listener's feet by VOICE_PLACE.highM, under a roof), 'high' (above, open sky
//           or unknown), 'below'; within the band no word
//   area    the map's named place nearest the target (src/death_area.js areaLookup), when there is one
//   close   true within VOICE_PLACE.closeM
// listener { x, y, z, yaw } (yaw: forward is (-sin yaw, -cos yaw), the game's convention); target { x, y, z }
// env { indoorAt(x, y, z) -> true | false | null, areaAt(x, z) -> name | null } (either may be missing)
import { VOICE_PLACE } from './config_voice.js';

const DEG = 180 / Math.PI;

// bearing of (dx, dz) in degrees from the facing yaw: 0 ahead, +90 right, -90 left
export function bearingDeg(yaw, dx, dz) {
  const f = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
  const r = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  return Math.atan2(r, f) * DEG;
}

export function dirWord(deg, P = VOICE_PLACE) {
  const a = Math.abs(deg);
  if (a <= P.aheadDeg) return 'ahead';
  if (a >= P.behindDeg) return 'behind';
  if (a >= P.sideLo && a <= P.sideHi) return deg > 0 ? 'right' : 'left';
  return null;
}

export function heightWord(dy, indoor, P = VOICE_PLACE) {
  if (dy >= P.highM) return indoor === true ? 'upstairs' : 'high';
  if (dy <= P.lowM) return 'below';
  return null;
}

const finite = (p) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

export function placeOf(listener, target, env = {}, P = VOICE_PLACE) {
  const out = { dir: null, height: null, area: null, close: false };
  if (!finite(listener) || !finite(target)) return out;
  const dx = target.x - listener.x, dz = target.z - listener.z, dy = target.y - listener.y;
  const flat = Math.hypot(dx, dz);
  if (flat >= P.minDirM && Number.isFinite(listener.yaw)) out.dir = dirWord(bearingDeg(listener.yaw, dx, dz), P);
  const up = dy >= P.highM;
  const indoor = up && env.indoorAt ? env.indoorAt(target.x, target.y, target.z) : null;
  out.height = heightWord(dy, indoor, P);
  out.area = env.areaAt ? env.areaAt(target.x, target.z) || null : null;
  out.close = Math.hypot(flat, dy) < P.closeM;
  return out;
}
