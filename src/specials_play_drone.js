// Drone runtime: the pilot's look and sticks, the dive splash, the mark target and the rotor hum.
// The reducer stays in src/special_drone.js; this file fills its input and applies what comes back.
import { DRONE, DRONE_DIVE_KEY, SPECIALS_FX as FX } from './config_specials.js';
import { droneStep } from './special_drone.js';
import { shrinkAllows } from './specials_logic.js';
import { put } from './specials_play_fx.js';
import { fireDroneRound } from './specials_play_gun.js';
import { DRONE_BOMB_KEY } from './config_dronebomb.js';
import { dropBomb } from './dronebomb_play.js';
import { launchPitch } from './touch_drone.js';
import { DRONE_BOOST_KEY } from './config_drone_sortie.js';
import { droneTune } from './drone_rules.js';
import { autoSide } from './drone_autoside.js';
import { droneNote, sortieHum } from './drone_alerts.js';
import { noteDown } from './drone_down.js';

// The pilot cannot look past the gimbal limit.
export function clampLookPitch(pitch) {
  const lim = DRONE.lookPitch;
  if (pitch > lim) return lim;
  if (pitch < -lim) return -lim;
  return pitch;
}

// The dive's damage at a distance from the blast: full at the centre, nothing at the radius.
export function diveDamage(dist, dmg = DRONE.diveDmg) {
  const fall = 1 - dist / DRONE.diveRadius;
  return dmg * (fall > 0 ? fall : 0);
}

// Distance (m) from a point to a standing body's middle line.
export function bodyDist(b, at) {
  const y = Math.max(b.y + Math.min(b.r || 0.3, b.h / 2), Math.min(b.y + b.h - 0.15, at.y));
  return Math.hypot(b.x - at.x, y - at.y, b.z - at.z);
}

// Is a hostile body within `reach` of the path a diving drone flies this step? (the tune's diveProx; 0: never)
export function diveMeets(sp, ownerId, drone, dt, reach) {
  if (!reach || drone.phase !== 'diving' || !sp.g.roster) return false;
  const steps = Math.max(1, Math.ceil(Math.hypot(drone.vel.x, drone.vel.y, drone.vel.z) * dt / reach));
  for (const c of sp.g.roster.list) {
    if (!c.ent || !c.ent.alive || c.id === ownerId || !sp.g.roster.hostile(ownerId, c.id)) continue;
    for (let i = 0; i <= steps; i++) {
      const k = dt * i / steps;
      if (bodyDist(c.ent.body, { x: drone.pos.x + drone.vel.x * k, y: drone.pos.y + drone.vel.y * k, z: drone.pos.z + drone.vel.z * k }) <= reach) return true;
    }
  }
  return false;
}

// The tone a drone event plays, or null for an event that is silent.
export function droneTone(type) {
  if (type === 'boost') return { f0: 260, f1: 760, dur: 0.3, gain: 0.1, type: 'sawtooth' };
  if (type === 'attack') return { f0: 520, f1: 180, dur: 0.28, gain: 0.16, type: 'sine' };
  if (type === 'deploy') return { f0: 160, f1: 480, dur: 0.18, gain: 0.1, type: 'sawtooth' };
  if (type === 'recall' || type === 'battery') return { f0: 480, f1: 160, dur: 0.16, gain: 0.08, type: 'sine' };
  if (type === 'destroyed') return { f0: 300, f1: 90, dur: 0.22, gain: 0.1, type: 'triangle' };
  if (type === 'marked') return { f0: 880, f1: 1320, dur: 0.08, gain: 0.06, type: 'sine' };
  return null;
}

// Rotor loudness at a distance from the listener: squared falloff, silent past DRONE.humRange (its own audible
// range, not the flight range: an unlimited drone far away is still heard as it comes).
export function humGain(dist) {
  return .55 * Math.max(0, 1 - dist / DRONE.humRange) ** 2;
}

export function stepDrone(sp, player, s, input, dt, settings) {
  const g = sp.g, tune = droneTune(g);
  const flying = s.drone.phase !== 'idle';
  if (!flying) { sp._lookYaw = player.yaw; sp._lookPitch = launchPitch(player.pitch, input.touch); }
  else {
    const sens = (settings.sens || 1) * 0.0021 * (player.turnMul || 1);
    sp._lookYaw -= input.mdx * sens;
    sp._lookPitch -= input.mdy * sens * (settings.invertY ? -1 : 1);
    sp._lookPitch = clampLookPitch(sp._lookPitch);
    input.mdx = 0; input.mdy = 0;
  }
  const b = player.body;
  put(sp._pilot, b.x, b.y, b.z);
  player.eyePos(sp._v);
  put(sp._eye, sp._v.x, sp._v.y, sp._v.z);
  player.aimDir(sp._v);
  put(sp._aim, sp._v.x, sp._v.y, sp._v.z);
  let stickX = 0, stickY = 0;
  if (input.touch) { stickX = input.moveX || 0; stickY = input.moveY || 0; }
  else {
    stickY = (input.down('KeyW') || input.down('ArrowUp') ? 1 : 0) - (input.down('KeyS') || input.down('ArrowDown') ? 1 : 0);
    stickX = (input.down('KeyD') || input.down('ArrowRight') ? 1 : 0) - (input.down('KeyA') || input.down('ArrowLeft') ? 1 : 0);
  }
  let up = 0;
  if (input.flyUp || (input.flyMode && input.keys && input.keys.has('Space'))) up += 1;
  if (input.flyDown || (input.flyMode && input.keys && input.keys.has('KeyC'))) up -= 1;
  const recall = flying && (input.btnPressed[2] || input.hit('swap') || (input.keys && input.keys.has('KeyQ') && input.hit('KeyQ')));
  if (recall && input.pressed) input.pressed.delete('swap');
  const live = g.state === 'live' && sp.allowed(player); // a flag carrier cannot launch (src/ctf_carrier.js)
  const din = sp._din;
  din.deploy = !!(live && !flying && g.arsenal.current === 'drone' && input.btnPressed[0]);
  // carrying the flag grounds the drone at once (a take can cross a launch on the wire); ctf_carrier.js tells why
  const grounded = flying && !!player.ctfCarrier;
  if (grounded) s.flagRecall = true;
  din.recall = !!recall || grounded;
  // primary fire is the gun (held); the dive has its own key / touch button, so firing never dives
  din.dive = !!(flying && input.hit(DRONE_DIVE_KEY));
  din.trigger = !!(flying && input.btn[0]);
  din.boost = !!(flying && tune.boost && input.hit(DRONE_BOOST_KEY)); // touch: SWAP, labelled BOOST
  din.tune = tune;
  din.prox = diveMeets(sp, sp._id(player), s.drone, dt, tune.drone.diveProx);
  din.drop = !!(flying && input.hit(DRONE_BOMB_KEY)); // the frag key (touch FRAG, labelled BOMB) drops the drone's grenade
  din.lookYaw = sp._lookYaw;
  din.lookPitch = sp._lookPitch;
  din.stickX = stickX; din.stickY = stickY; din.up = up;
  din.aim = sp._aim; din.pilot = sp._pilot; din.eye = sp._eye;
  din.rangeLimit = DRONE.playerRangeLimit;
  din.floorY = sp._floor(flying ? s.drone.pos.x : sp._eye.x, flying ? s.drone.pos.y : sp._eye.y, flying ? s.drone.pos.z : sp._eye.z);
  din.sweep = sp._sweep;
  din.unstick = sp._unstick;
  din.damage = sp._pendingDmg;
  if (sp._pendingDmg > 0) {
    sp._pilotHurtAt = g.time;
    if (tune.warn) sp._tone({ f0: 240, f1: 120, dur: .12, gain: .16, type: 'square' });
  }
  sp._pendingDmg = 0;
  din.small = s.factors.canDrone === false;
  din.allowDrone = s.factors.canDrone === true;
  din.target = flying && s.drone.phase !== 'diving' ? sp._markTarget(s.drone.pos, sp._lookYaw, sp._lookPitch, sp._id(player)) : null;
  din.empty = !sp.stock.canLaunch(sp._id(player));
  const was = s.drone.phase;
  const out = droneStep(s.drone, din, dt);
  s.drone = out;
  if (out.events.length) sp.stock.spend(sp._id(player), out.events);
  sideArm(sp, player, input, was, out);
  if (out.present) sp._keepPose(sp._id(player), out.pos);
  sp._droneEvents(out.events, sp._id(player));
}

// drone lost or rearming: the sidearm comes up by itself, the controller returns when the drone is ready
// (src/drone_autoside.js). sp._autoSide.st === 'on' also keeps the "DRONE READY IN" line on the HUD.
function sideArm(sp, player, input, was, out) {
  const ars = sp.g.arsenal;
  if (!ars || !ars.slots) return;
  const r = autoSide(sp._autoSide, {
    was, phase: out.phase, cooldown: out.cooldown, canLaunch: sp.stock.canLaunch(sp._id(player)) && sp.allowed(player),
    current: ars.current, pending: ars.pending, side: ars.slots[1], shots: ars.shots,
    busy: !!(input.btn && (input.btn[0] || input.btn[2])),
  });
  sp._autoSide = r.st;
  if (r.select && ars.select) ars.select(r.select);
}

export function droneEvents(sp, events, ownerId) {
  const tune = droneTune(sp.g);
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (e.type === 'shot') { fireDroneRound(sp, ownerId, e); continue; }
    if (e.type === 'drop') { dropBomb(sp, ownerId, e); continue; }
    if (e.type === 'attack') {
      sp._keepPose(ownerId, { x: e.x, y: e.y, z: e.z });
      sp._splash(ownerId, e); sp._pop(e, true);
      const slot = sp.slots.get(ownerId);
      slot.blast = [e.x, e.y, e.z].map(n => Math.round(n * 100) / 100);
      slot.blastUntil = sp.g.time + FX.beamHold;
    }
    if (tune.warn) sortieEvent(sp, e, ownerId, tune);
    const t = droneTone(e.type);
    if (t && !(tune.sound && ownerId !== sp.g.myId && PRIVATE.has(e.type))) toneFor(sp, t, ownerId, tune);
  }
}

// what only a sortie does on an event: the launch is heard at the pilot's body, a lost drone is told to its pilot
// and, shot down, to everyone (src/drone_down.js)
function sortieEvent(sp, e, ownerId, tune) {
  const g = sp.g, mine = ownerId === g.myId, slot = sp.slots.get(ownerId);
  if (e.type === 'deploy') {
    const b = g.roster?.get?.(ownerId)?.ent?.body;
    if (slot) slot.droneHitBy = 0;
    if (b) g.noise?.(b.x, b.y + b.h / 2, b.z, tune.sound.launch, ownerId);
  } else if (e.type === 'battery' && mine) droneNote(sp, 'battery');
  else if (e.type === 'destroyed' && e.reason === 'shot' && slot) {
    noteDown(sp, ownerId, slot.drone.pos);
    if (mine) droneNote(sp, 'shot');
  }
}

// Another combatant's drone (a bot of this page) is heard from where it is, and its private sounds are not heard.
const PRIVATE = new Set(['marked', 'recall', 'battery']);
function toneFor(sp, t, ownerId, tune) {
  const g = sp.g, at = tune.sound && ownerId !== g.myId ? sp.dronePose?.(ownerId) || sp._poses?.get(ownerId) : null;
  if (!at) { sp._tone(t); return; }
  const near = Math.max(0, 1 - g.distTo(at.x, at.z) / tune.sound.range);
  if (near > 0) sp._tone({ ...t, gain: t.gain * near * near, pan: g.panTo(at.x, at.z) });
}

export function splash(sp, ownerId, at) {
  const R = sp.g.roster, D = droneTune(sp.g).drone;
  if (!R) return;
  for (let i = 0; i < R.list.length; i++) {
    const c = R.list[i];
    if (!c.ent || !c.ent.alive || c.id === ownerId || !R.hostile(ownerId, c.id)) continue;
    const b = c.ent.body;
    const dx = b.x - at.x, dy = (b.y + b.h * 0.5) - at.y, dz = b.z - at.z;
    const dist = D.diveProx ? bodyDist(b, at) : Math.hypot(dx, dy, dz);
    if (dist > DRONE.diveRadius + 0.75) continue;
    const dmg = diveDamage(dist, D.diveProx ? at.dmg : D.diveDmg);
    if (dmg <= 0) continue;
    if (D.diveLos && sp.g.physics.los && !clearBlast(sp.g, at, b)) continue;
    sp.g.hit(c.id, dmg, 'body', sp._hitPt.set(b.x, b.y + b.h * 0.5, b.z), 'drone', ownerId, { from: { x: at.x, z: at.z } });
  }
}

// the blast reaches a body when its head or its middle is in the open to it
const clearBlast = (g, at, b) => g.physics.los(at.x, at.y + 0.1, at.z, b.x, b.y + b.h * 0.5, b.z) ||
  g.physics.los(at.x, at.y + 0.1, at.z, b.x, b.y + b.h * 0.9, b.z);

export function markTarget(sp, pos, yaw, pitch, ownerId) {
  const cp = Math.cos(pitch);
  const dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
  const R = sp.g.roster;
  if (!R) return null;
  const wall = sp._phit;
  const reach = sp.g.physics.raycast(pos.x, pos.y, pos.z, dx, dy, dz, DRONE.markRange, wall) ? wall.t : DRONE.markRange;
  const h = R.rayHit(ownerId, pos.x, pos.y, pos.z, dx, dy, dz, reach, false);
  if (!h?.c || h.zone === 'drone') return null;
  if (!shrinkAllows({ ally: false, self: h.c.id === ownerId }) || !R.hostile(ownerId, h.c.id, false)) return null;
  const t = sp._tgt;
  t.id = h.c.id; t.ally = false; t.x = h.point.x; t.y = h.point.y; t.z = h.point.z; t.dist = h.t;
  return t;
}

export function droneHum(sp, player) {
  const audio = sp.g.audio;
  if (!audio || !audio.loop) return;
  const tune = droneTune(sp.g);
  if (tune.sound) { sortieHum(sp, player, tune); return; }
  const s = player && sp.slots.get(sp._id(player));
  const on = s && s.drone.phase !== 'idle';
  const lv = audio.loop('spinDrone');
  let volume = on ? .42 : 0, pan = 0;
  for (const d of sp._drones) if (d.on && player) {
    const b = player.body, dist = Math.hypot(d.x - b.x, d.y - b.y - player.eyeY(), d.z - b.z);
    const gain = humGain(dist);
    if (gain > volume) { volume = gain; pan = sp.g.panTo(d.x, d.z); }
  }
  lv?.set(volume, pan, .48);
}
