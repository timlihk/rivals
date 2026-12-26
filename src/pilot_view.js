// What helps the pilot find things in the drone's picture (numbers: PILOT_VIEW in
// src/config_drone_sortie.js). Nothing here goes on the wire: it is drawn from what this page already has.
//   the pilot's own body   a marker with its distance: on the body when the camera has it in view, else on the
//                          screen edge in its direction, so the way home is always known. It is the pilot's own
//                          position, so walls do not hide it.
//   spotting brackets      thin corners around an enemy soldier the camera has IN VIEW and IN LINE OF SIGHT, inside
//                          spotRange and the weather's range. A soldier at 25 m is about 15 px tall in the picture.
//                          Nothing is shown through a wall, behind the camera or under a preset without screen
//                          helpers (Realistic); the line is checked every spotEvery seconds a target.
// The minimap in the pilot view (centre: the drone, with a marker for the body) is src/hud_minimap.js.
import { PILOT_VIEW } from './config_drone_sortie.js';
import { rulesOf } from './rules.js';

/**
 * Where a marker for a point goes on a w x h screen. ndc: the point projected (x, y in -1..1, only meaningful
 * when it is in front); cam: the point in camera space (x right, y up, z < 0 in front).
 * Returns out = { x, y, edge, angle }: on the point when it is in view inside the pads, else on the padded edge
 * in its direction, with angle (rad, clockwise from straight up) for an arrow.
 */
export function screenMarker(ndc, cam, w, h, padX, padY, out = {}) {
  const hw = Math.max(1, w / 2 - padX), hh = Math.max(1, h / 2 - padY);
  const front = cam.z < 0;
  const sx = ndc.x * w / 2, sy = ndc.y * h / 2; // px from the centre, y up
  if (front && Math.abs(sx) <= hw && Math.abs(sy) <= hh) {
    out.x = w / 2 + sx; out.y = h / 2 - sy; out.edge = false; out.angle = 0;
    return out;
  }
  let dx = front ? sx : cam.x, dy = front ? sy : cam.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) { dx = 0; dy = -1; } else { dx /= len; dy /= len; } // straight behind: it points down
  const k = Math.min(hw / Math.max(Math.abs(dx), 1e-6), hh / Math.max(Math.abs(dy), 1e-6));
  out.x = w / 2 + dx * k; out.y = h / 2 - dy * k; out.edge = true; out.angle = Math.atan2(dx, dy);
  return out;
}

/** Height in px of something bodyH metres tall, dist metres away, on a viewH px screen with a vertical fov. */
export function shownHeight(bodyH, dist, fovDeg, viewH) {
  if (!(dist > 0) || !(fovDeg > 0)) return 0;
  return bodyH / (2 * dist * Math.tan(fovDeg * Math.PI / 360)) * viewH;
}

/** The bracket around a soldier: { w, h } px, never smaller than P.spotMin so a far one can still be found. */
export function spotBox(bodyH, dist, fovDeg, viewH, P = PILOT_VIEW) {
  const h = Math.max(P.spotMin, shownHeight(bodyH, dist, fovDeg, viewH) * P.spotGrow);
  return { w: Math.max(P.spotMin * 0.7, h * 0.55), h };
}

/**
 * May this target get a bracket now? f: { helpers, alive, hostile, known, dist, range, ndc: {x, y, z} }.
 * (The line of sight is the caller's last test: it costs a ray.)
 */
export function spotCandidate(f, P = PILOT_VIEW) {
  if (!P.spot || !f.helpers || !f.alive || !f.hostile || !f.known) return false;
  if (!(f.dist <= Math.min(P.spotRange, f.range)) || f.dist < P.spotNear) return false;
  return Math.abs(f.ndc.x) <= 1 && Math.abs(f.ndc.y) <= 1 && Math.abs(f.ndc.z) <= 1;
}

/**
 * Is the "MARK" label of a marked enemy drawn for this viewer now? A mark lasts 8 s and used to follow its soldier
 * behind cover for all of it, on the pilot's screen and on his team-mates'. With P.markSight it is drawn only while
 * the viewer's own camera has a clear line to the soldier, and not at all without screen helpers (Realistic).
 * The mark itself (its 8 s, the warning the marked player gets) is unchanged: this is what is drawn, nothing else.
 */
export function markShown(sp, id, cam, body, P = PILOT_VIEW) {
  if (!P.markSight) return true;
  if (!rulesOf(sp.g).hud.markers) return false;
  return seen(sp, id, cam, body, sp.g.time, P);
}

// a clear line from the camera to the target's chest or head, looked at again every P.spotEvery seconds
function seen(sp, id, cam, b, now, P) {
  const memo = sp._spotLos || (sp._spotLos = new Map());
  let k = memo.get(id);
  if (!k) { k = { at: -Infinity, ok: false }; memo.set(id, k); }
  if (now - k.at >= P.spotEvery || now < k.at) {
    const los = sp.g.physics && sp.g.physics.los, e = cam.position;
    k.at = now;
    k.ok = !!los && (sp.g.physics.los(e.x, e.y, e.z, b.x, b.y + b.h * 0.7, b.z) || sp.g.physics.los(e.x, e.y, e.z, b.x, b.y + b.h * 0.95, b.z));
  }
  return k.ok;
}

/**
 * Fill info.body ({ x, y, edge, angle, dist } or null) and info.spots (a list of { x, y, w, h }, reused) for the
 * pilot's HUD (src/specials_hud.js). mine: the local slot; cam: the game camera, already on the drone.
 */
export function pilotAids(sp, mine, cam, info, P = PILOT_VIEW) {
  const g = sp.g, d = mine && mine.drone, spots = info.spots || (info.spots = []);
  let n = 0;
  info.body = null;
  const flying = !!cam && !!d && (d.phase === 'flying' || d.phase === 'diving') && !!g.player && !!g.player.body;
  if (flying) {
    const el = g.renderer.domElement, w = el.clientWidth, h = el.clientHeight, v = sp._v, b = g.player.body;
    const dist = Math.hypot(b.x - cam.position.x, b.y + b.h / 2 - cam.position.y, b.z - cam.position.z);
    if (P.body && dist >= P.bodyNear) {
      const c = (sp._pvCam || (sp._pvCam = v.clone())).set(b.x, b.y + b.h, b.z).applyMatrix4(cam.matrixWorldInverse);
      v.set(b.x, b.y + b.h, b.z).project(cam);
      const m = screenMarker(v, c, w, h, w * P.padX + P.padPx, h * (g.input && g.input.touch ? P.padYTouch : P.padY), sp._pvBody || (sp._pvBody = {}));
      m.dist = dist;
      info.body = m;
    }
    const helpers = !!rulesOf(g).hud.markers, range = g.weather && Number.isFinite(g.weather.range) ? g.weather.range : Infinity;
    const list = (g.roster && g.roster.list) || [];
    for (let i = 0; i < list.length && n < P.spotMax; i++) {
      const c = list[i], ent = c && c.ent, tb = ent && ent.body;
      if (!tb || c.id === g.myId) continue;
      const td = Math.hypot(tb.x - cam.position.x, tb.y + tb.h / 2 - cam.position.y, tb.z - cam.position.z);
      v.set(tb.x, tb.y + tb.h / 2, tb.z).project(cam);
      if (!spotCandidate({ helpers, alive: !!ent.alive, hostile: g.roster.hostile(g.myId, c.id, false), known: !(ent.remote && c.seen === false), dist: td, range, ndc: v }, P)) continue;
      const x = (v.x * .5 + .5) * w, y = (.5 - v.y * .5) * h;
      if (!seen(sp, c.id, cam, tb, g.time, P)) continue;
      const box = spotBox(tb.h, td, cam.fov, h, P), s = spots[n] || (spots[n] = {});
      s.x = x; s.y = y; s.w = box.w; s.h = box.h;
      n++;
    }
  }
  spots.length = n;
}
