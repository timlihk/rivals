// The sorties' sounds and warnings, once a frame after the drones are drawn (src/specials_play_view.js):
//   sortieHum     the rotor buzz: the loudest drone, panned, muffled behind walls, rising with speed and in a dive
//   stepAlerts    one line on the HUD: a dive coming in, the body hit while piloting, a dying battery, marked by a
//                 drone, a drone close by - or what just happened to a drone. An arrow points at the drone.
// Only one line at a time (pickAlert), the most urgent first. A preset without HUD markers (Realistic) keeps the
// pilot's own instruments and the sounds, not the warnings about others. Numbers: src/config_drone_sortie.js.
import { DRONE } from './config_specials.js';
import { droneTune } from './drone_rules.js';
import { rulesOf } from './rules.js';
import { droneHudHints } from './keybind_hints.js';

/** Loudness of a drone at dist metres (0 past the range). */
export function sortieGain(dist, S) {
  return S.gain * Math.max(0, 1 - dist / S.range) ** S.fall;
}

/** 0..1 rotor pitch from its speed, its dive and how fast it comes closer (m/s). */
export function rotorPitch(speed, diving, closing, S, top) {
  const p = S.pitch + S.pitchSpeed * Math.min(1, speed / top) + (diving ? S.pitchDive : 0) + S.doppler * closing;
  return Math.max(.2, Math.min(1.5, p));
}

function clearLine(sp, d, eye, S) {
  const g = sp.g, seen = sp._droneLos || (sp._droneLos = new Map());
  let k = seen.get(d.id);
  if (!k) { k = { at: -Infinity, ok: true }; seen.set(d.id, k); }
  if (g.time - k.at >= S.losEvery || g.time < k.at) {
    k.at = g.time;
    k.ok = !g.physics?.los || g.physics.los(eye.x, eye.y, eye.z, d.x, d.y, d.z);
  }
  return k.ok;
}

export function sortieHum(sp, player, tune) {
  const g = sp.g, S = tune.sound, top = tune.boost.speed;
  const lv = g.audio.loop('spinDrone');
  const own = player && sp.slots.get(sp._id(player))?.drone;
  const flying = own && own.phase !== 'idle';
  let loud = flying ? S.own : 0, pan = 0;
  let pitch = flying ? rotorPitch(Math.hypot(own.vel.x, own.vel.z), own.phase === 'diving', 0, S, top) : S.pitch;
  if (player) for (const d of sp._drones) {
    if (!d.on) continue;
    const e = sp._ear || (sp._ear = { x: 0, y: 0, z: 0 });
    e.x = player.body.x; e.y = player.body.y + player.eyeY(); e.z = player.body.z;
    const dx = d.x - e.x, dy = d.y - e.y, dz = d.z - e.z, dist = Math.hypot(dx, dy, dz);
    let gain = sortieGain(dist, S);
    if (g.roster && !g.roster.hostile(d.id, g.myId, false)) gain *= S.allyMul;
    if (gain <= loud) continue;
    if (!clearLine(sp, d, e, S)) gain *= S.wallMul;
    if (gain <= loud) continue;
    const v = d.vel || null, closing = v && dist > .01 ? -(v.x * dx + v.y * dy + v.z * dz) / dist : 0;
    loud = gain; pan = g.panTo(d.x, d.z);
    pitch = rotorPitch(v ? Math.hypot(v.x, v.z) : 0, d.phase === 'diving', closing, S, top);
  }
  lv?.set(pitch, pan, loud / pitch);
}

/**
 * The line to show, or null. f: { note, dive, body, left, low, marked, near, piloting, markers }.
 * dive / near: { dist, x, z } of the most urgent hostile drone, or null; left: s of battery; low: 0..2.
 * recallKey: the recall key's name ('' on touch); the two lines that say RECALL carry it as `hint`.
 */
export function pickAlert(f) {
  const own = f.piloting ? 'Body' : '';
  if (f.markers && f.dive) return { key: 'dronesDive' + own, tone: 'red', at: f.piloting ? null : f.dive };
  if (f.piloting && f.body) return { key: 'dronesBodyHit', tone: 'red', at: null, hint: f.recallKey || '' };
  if (f.piloting && f.low === 2) return { key: 'dronesLowNow', tone: 'red', n: Math.ceil(f.left), at: null, hint: f.recallKey || '' };
  if (f.note) return { key: f.note.key, tone: f.note.tone, at: null };
  if (f.piloting && f.low === 1) return { key: 'dronesLow', tone: 'amber', n: Math.ceil(f.left), at: null };
  if (f.markers && f.marked) return { key: 'dronesMarked', tone: 'amber', at: null };
  if (f.markers && f.near) return { key: 'dronesNear' + own, tone: 'amber', n: Math.round(f.near.dist), at: f.piloting ? null : f.near };
  return null;
}

const NOTES = {
  down: { key: 'dronesDown', tone: 'good' },      // the local player shot one down
  shot: { key: 'dronesLostShot', tone: 'red' },   // the local player's drone was shot down
  battery: { key: 'dronesLostBattery', tone: 'red' },
};

/** Keep a line about a drone that was just lost or shot down. */
export function droneNote(sp, kind) {
  const warn = droneTune(sp.g).warn;
  if (warn && NOTES[kind]) sp._note = { ...NOTES[kind], until: sp.g.time + warn.note };
}

// the nearest hostile drone that dives close by, and the nearest one close enough to warn about
function threats(sp, player, tune) {
  const g = sp.g, W = tune.warn, b = player.body, out = { dive: null, near: null };
  const eye = { x: b.x, y: b.y + player.eyeY(), z: b.z };
  for (const d of sp._drones) {
    if (!d.on || !g.roster.hostile(d.id, g.myId, false)) continue;
    const dist = Math.hypot(d.x - eye.x, d.y - eye.y, d.z - eye.z);
    if (dist > W.near) continue;
    const at = { dist, x: d.x, z: d.z };
    if (d.phase === 'diving' && dist <= W.dive && (!out.dive || dist < out.dive.dist)) out.dive = at;
    if ((!out.near || dist < out.near.dist) && (dist <= W.nearBlind || clearLine(sp, d, eye, tune.sound))) out.near = at;
  }
  return out;
}

const freshOn = (marks, id, W) => !!marks && marks.some((m) => m.id === id && m.life > DRONE.markLife - W.markFresh);

// has a hostile drone just marked the local player? (its marks ride on its pilot's state; a bot's are here)
export function markedMe(sp, W) {
  const g = sp.g;
  for (const [id, rec] of sp.remote) if (rec.sd && freshOn(rec.sd.marks, g.myId, W) && g.roster.hostile(id, g.myId, false)) return true;
  for (const [id, s] of sp.slots) if (id !== g.myId && s.drone.phase !== 'idle' && freshOn(s.drone.marks, g.myId, W) && g.roster.hostile(id, g.myId, false)) return true;
  return false;
}

// the pilot's instruments: beeps while the battery runs out, and the moment the parked body was hurt
function pilotWatch(sp, player, drone, tune) {
  const g = sp.g, piloting = drone.phase !== 'idle';
  if (piloting && sp._bodyHp != null && player.hp < sp._bodyHp - .5) sp._bodyHitAt = g.time;
  sp._bodyHp = piloting ? player.hp : null;
  if (!piloting) { sp._beepLeft = null; return false; }
  const left = drone.battery, before = sp._beepLeft == null ? left : sp._beepLeft;
  sp._beepLeft = left;
  if (tune.low.beeps.some((n) => before > n && left <= n)) sp._tone({ f0: left <= tune.low.critical ? 1500 : 1050, dur: .09, gain: .09, type: 'square' });
  return g.time - (sp._bodyHitAt ?? -Infinity) < tune.warn.bodyHit;
}

/** Work out this frame's line and hand it to the HUD (sp.alert, src/drone_alert_hud.js). */
export function stepAlerts(sp, player) {
  const g = sp.g, tune = droneTune(g), W = tune.warn;
  if (!W || !player || g.state !== 'live' || !player.alive) {
    sp._bodyHp = null; sp._beepLeft = null; sp._alertKey = '';
    sp.alert?.sync(null);
    return null;
  }
  const drone = sp.slot(player).drone, body = pilotWatch(sp, player, drone, tune);
  const note = sp._note && g.time < sp._note.until && g.time > sp._note.until - W.note - 1 ? sp._note : null;
  const { dive, near } = threats(sp, player, tune);
  const a = pickAlert({
    note, dive, near, body, low: drone.hud.low, left: drone.battery, marked: markedMe(sp, W),
    piloting: drone.phase !== 'idle', markers: rulesOf(g).hud.markers,
    recallKey: droneHudHints(g.keybinds || g.input?.bindings, !!(g.input && g.input.touch)).recallKey,
  });
  const key = a ? a.key : '';
  if (key !== sp._alertKey) {
    if (key.startsWith('dronesDive')) sp._tone({ f0: 700, f1: 1500, dur: .22, gain: .13, type: 'sawtooth' });
    else if (key === 'dronesMarked') sp._tone({ f0: 1250, f1: 820, dur: .12, gain: .08, type: 'triangle' });
    sp._alertKey = key;
  }
  sp.alert?.sync(a, a && a.at ? bearing(player, a.at) : null);
  return a;
}

/** Clockwise angle (rad) from where the player looks to a point: 0 ahead, PI / 2 to the right. */
export function bearing(player, at) {
  const dx = at.x - player.body.x, dz = at.z - player.body.z;
  const ahead = -Math.sin(player.yaw) * dx - Math.cos(player.yaw) * dz;
  const right = Math.cos(player.yaw) * dx - Math.sin(player.yaw) * dz;
  return Math.atan2(right, ahead);
}
