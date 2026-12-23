// Shrink runtime: the beam from a held trigger, the ping that tells a remote victim, and the room to grow back.
// The reducer stays in src/special_shrink.js; this file decides who the beam reaches and plays the result.
import { PLAYER } from './config.js';
import { SHRINK, SPECIALS_FX as FX } from './config_specials.js';
import { shrinkStep } from './special_shrink.js';
import { shrinkAllows } from './specials_logic.js';
import { ONE } from './specials_play_fx.js';

// The beam's unit direction from the shooter's aim; a bot's aim wobbles by a degree or so around it.
export function beamDirection(aim, wobble) {
  const err = (wobble ? Math.sin(wobble) : 0) * (Math.PI / 180);
  const yaw = Math.atan2(-aim.x, -aim.z) + err;
  const pitch = Math.asin(Math.max(-1, Math.min(1, aim.y)));
  const cp = Math.cos(pitch);
  return { dx: -Math.sin(yaw) * cp, dy: Math.sin(pitch), dz: -Math.cos(yaw) * cp };
}

// Where a body can stand at full size: ok where it is, else the nearest spot to the side, else nowhere.
export function roomToGrow(phys, b, radius, height) {
  if (phys.boxFree(b.x, b.y, b.z, radius, height)) return { ok: true };
  const offs = [1.2, -1.2];
  for (let i = 0; i < offs.length; i++) {
    if (phys.boxFree(b.x + offs[i], b.y, b.z, radius, height)) return { ok: false, spot: { x: b.x + offs[i], y: b.y, z: b.z } };
    if (phys.boxFree(b.x, b.y, b.z + offs[i], radius, height)) return { ok: false, spot: { x: b.x, y: b.y, z: b.z + offs[i] } };
  }
  return false;
}

// The tone a size change plays, or null for anything else.
export function shrinkTone(type) {
  if (type === 'shrink') return { f0: 700, f1: 1400, dur: 0.2, gain: 0.08, type: 'sine' };
  if (type === 'grow') return { f0: 1400, f1: 500, dur: 0.22, gain: 0.08, type: 'sine' };
  return null;
}

export function roomFor(sp, ent) {
  const phys = sp.g.physics, b = ent.body;
  if (!phys || !phys.boxFree) return { ok: true };
  return roomToGrow(phys, b, PLAYER.radius, PLAYER.height);
}

export function stepShrink(sp, ent, dt) {
  const s = sp.slot(ent);
  const id = sp._id(ent);
  const sin = sp._sin;
  sin.beam = sp._beam.has(id) || s.beamUntil > sp.g.time;
  if (!sin.beam && s.shrink.phase === 'normal' && !s.shrink.meter && !s.shrink.immuneLeft) {
    sp._applyF(ent, ONE);
    return;
  }
  sin.ally = false; sin.friendly = false; sin.self = false;
  sin.roomToGrow = () => sp._room(ent);
  const out = shrinkStep(s.shrink, sin, dt);
  s.shrink = out;
  s.factors = out.factors;
  sp._applyF(ent, out.factors);
  if (out.nudge) { ent.body.x = out.nudge.x; ent.body.y = out.nudge.y; ent.body.z = out.nudge.z; }
  if (out.events) {
    for (let i = 0; i < out.events.length; i++) {
      const t = out.events[i].type;
      if (t === 'shrink') sp._pop(sp._point(ent), false, true);
      const tone = shrinkTone(t);
      if (tone) sp._tone(tone);
    }
  }
}

export function beamFrom(sp, ent, id, wobble) {
  if (ent.eyePos) ent.eyePos(sp._v); else sp._eyeBot(ent);
  const ox = sp._v.x, oy = sp._v.y, oz = sp._v.z;
  const aim = ent.aimDir ? ent.aimDir(sp._v) : sp._aimBot(ent);
  const { dx, dy, dz } = beamDirection(aim, wobble);
  const R = sp.g.roster, hit = sp._phit;
  const reach = sp.g.physics.raycast(ox, oy, oz, dx, dy, dz, SHRINK.range, hit) ? hit.t : SHRINK.range;
  let endX = ox + dx * reach, endY = oy + dy * reach, endZ = oz + dz * reach;
  if (R) {
    const h = R.rayHit(id, ox, oy, oz, dx, dy, dz, reach, false);
    if (h && h.c && h.t <= SHRINK.range && R.hostile(id, h.c.id) && shrinkAllows({ ally: false, self: h.c.id === id })) {
      endX = h.point.x; endY = h.point.y; endZ = h.point.z;
      if (h.zone !== 'drone') {
        if (R.isMine(h.c.id) && h.c.ent && !h.c.ent.remote) sp._beam.add(h.c.id);
        else sp._pingBeam(h.c, id);
      }
    }
  }
  const slot = sp.slot(ent);
  slot.beamFrame = sp.g.time;
  slot.beamTip.set(endX, endY, endZ);
  sp._muzzle(ent, sp._v);
  const index = sp._noteBeam(sp._v.x, sp._v.y, sp._v.z, endX, endY, endZ);
  if (ent === sp.g.player) sp._fpBeam = index;
}

export function pingBeam(sp, c, shooterId) {
  const now = sp.g.time || 0;
  const prev = sp._beamAt.get(c.id) || 0;
  if (now - prev < FX.beamSend) return;
  sp._beamAt.set(c.id, now);
  sp._send(c, 0, 'shrink', shooterId, {});
}
