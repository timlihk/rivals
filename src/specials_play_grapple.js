// Grapple runtime: the player's rope, the bot's rope, the yank of a hooked enemy and the rope tones.
// The reducer stays in src/special_grapple.js; this file feeds it from the game and applies what comes back.
import { GRAPPLE } from './config_specials.js';
import { grappleStep } from './special_grapple.js';
import { adjudicateYank, surfaceTag } from './specials_logic.js';
import { copy3, put } from './specials_play_fx.js';

// The tone a rope event plays, or null for an event that is silent.
export function ropeTone(type) {
  if (type === 'fire' || type === 'fly') return { f0: 220, f1: 140, dur: 0.06, gain: 0.07, type: 'square' };
  if (type === 'attach' || type === 'stick') return { f0: 140, f1: 70, dur: 0.08, gain: 0.1, type: 'triangle' };
  if (type === 'reel') return { f0: 180, f1: 320, dur: 0.12, gain: 0.06, type: 'sawtooth' };
  if (type === 'release') return { f0: 360, f1: 180, dur: 0.08, gain: 0.06, type: 'sine' };
  if (type === 'pull') return { f0: 240, f1: 120, dur: 0.1, gain: 0.08, type: 'triangle' };
  return null;
}

// Where a yanked bot runs to: 2 m sideways from the pull, measured from its own feet.
export function escapeSpot(body, move) {
  const inv = 1 / Math.max(.001, Math.hypot(move.x, move.z));
  return { x: body.x - move.z * inv * 2, z: body.z + move.x * inv * 2 };
}

export function pullRope(sp, player, input, dt) {
  const s = sp.slot(player);
  const cur = sp.g.arsenal && sp.g.arsenal.current;
  const live = sp.g.state === 'live' && sp.allowed();
  const fire = !!(live && cur === 'grapple' && input.btnPressed && input.btnPressed[0] && !player.pilotLocked);
  sp._fillGrapple(sp._gin, player, input, fire, s.factors.canGrapple === false);
  sp._gin.release = cur !== 'grapple';
  sp._gin.dt = dt;
  const out = grappleStep(s.grapple, sp._gin, dt);
  s.grapple = out;
  sp.ropeDv.x = out.dv.x; sp.ropeDv.y = out.dv.y; sp.ropeDv.z = out.dv.z;
  sp._near = !!out.nearLedge;
  if (out.events.some(e => e.type === 'attach')) sp._pop(out.rope.end, false);
  if (out.enemy) sp._yank(player, sp._id(player), out);
  sp._tones(out.events, player.body);
}

export function applyRopeDv(sp, player) {
  if (player.vaulter && player.vaulter.active) { sp.ropeDv.x = sp.ropeDv.y = sp.ropeDv.z = 0; return; }
  player.body.vx += sp.ropeDv.x;
  player.body.vy += sp.ropeDv.y;
  player.body.vz += sp.ropeDv.z;
  sp.ropeDv.x = sp.ropeDv.y = sp.ropeDv.z = 0;
}

export function vaultHint(sp, player) {
  const input = sp.g.input;
  const ledge = sp._near || (player.vaulter && player.vaulter.nearLedge);
  if (ledge && input && input.setVaultHint) input.setVaultHint(true);
}

export function fillGrapple(sp, gin, ent, input, fire, blocked) {
  const aimSrc = ent.aimDir ? ent.aimDir(sp._v) : sp._aimBot(ent);
  put(sp._aim, aimSrc.x, aimSrc.y, aimSrc.z);
  if (ent.eyePos) ent.eyePos(sp._v); else sp._eyeBot(ent);
  put(sp._origin, sp._v.x, sp._v.y, sp._v.z);
  const b = ent.body;
  put(sp._pos, b.x, b.y + 0.9, b.z);
  put(sp._vel, b.vx, b.vy, b.vz);
  gin.fire = fire; gin.jump = !!(input && input.hit && input.hit('Space')); gin.release = false;
  gin.origin = sp._origin; gin.pos = sp._pos; gin.vel = sp._vel; gin.aim = sp._aim;
  gin.small = !!blocked; gin.allowGrapple = !blocked;
  gin.hit = fire ? sp._hookHit(ent) : undefined;
  if (fire) {
    // Converge the rendered muzzle on the eye-ray hit, including a max-range miss.
    const point = gin.hit?.point || sp._hitPt.copy(sp._aim).multiplyScalar(GRAPPLE.range).add(sp._origin);
    sp._muzzle(ent, sp._v);
    sp._v.subVectors(point, sp._v);
    const distance = sp._v.length();
    if (distance > GRAPPLE.eps) {
      copy3(sp._aim, sp._v.multiplyScalar(1 / distance));
      sp._muzzle(ent, sp._v); copy3(sp._origin, sp._v);
      if (gin.hit) gin.hit.t = Math.min(distance, GRAPPLE.range);
    }
  }
  gin.raycast = (x, y, z, dx, dy, dz, max) => {
    const hit = sp._phit;
    if (!sp.g.physics.raycast(x, y, z, dx, dy, dz, max, hit)) return null;
    return { t: hit.t, tag: surfaceTag(hit.solid) };
  };
  const foe = sp._hooked(ent);
  gin.target = foe; gin.lost = !fire && sp.slot(ent).grapple.kind === 'enemy' && !foe;
}

export function hookHit(sp, ent) {
  const o = sp._origin, d = sp._aim;
  const hit = sp._phit;
  let best = null;
  if (sp.g.physics.raycast(o.x, o.y, o.z, d.x, d.y, d.z, GRAPPLE.range, hit)) {
    best = { t: hit.t, tag: surfaceTag(hit.solid), point: { x: o.x + d.x * hit.t, y: o.y + d.y * hit.t, z: o.z + d.z * hit.t } };
  }
  const R = sp.g.roster;
  if (!R) return best;
  const body = R.rayHit(sp._id(ent), o.x, o.y, o.z, d.x, d.y, d.z, best ? best.t : GRAPPLE.range, false);
  if (body?.c && body.zone !== 'drone' && (!best || body.t < best.t)) {
    return { t: body.t, tag: 'enemy', id: body.c.id, point: { x: body.point.x, y: body.point.y, z: body.point.z } };
  }
  return best;
}

export function hooked(sp, ent) {
  const s = sp.slots.get(sp._id(ent));
  if (!s || s.grapple.kind !== 'enemy' || !(s.grapple.targetId > 0)) return null;
  const c = sp.g.roster && sp.g.roster.get(s.grapple.targetId);
  if (!c || !c.ent || !c.ent.alive) return null;
  const b = c.ent.body;
  return { id: c.id, x: b.x, y: b.y + b.h * 0.5, z: b.z };
}

export function yank(sp, shooter, shooterId, out) {
  const e = out.enemy;
  const R = sp.g.roster;
  if (!e || !R) return;
  const c = R.get(e.id);
  if (!c || !c.ent) return;
  if (e.dmg > 0) {
    c.ent.stunT = Math.max(c.ent.stunT || 0, e.stun || GRAPPLE.enemyStun);
    if (R.isMine(e.id) && !c.ent.remote) sp.g.hit(e.id, e.dmg, 'body', sp._point(c.ent), 'grapple', shooterId);
    else sp._send(c, e.dmg, 'grapple', shooterId, {});
  }
  if ((out.phase === 'attached' || out.phase === 'reeling') && out.kind === 'enemy' && R.isMine(e.id) && !c.ent.remote) {
    sp._moveYank(c.ent, shooter, sp._gin.dt);
    sp._did.add(e.id);
  }
}

export function moveYank(sp, victim, shooter, dt) {
  const b = shooter.body;
  const eye = shooter.eyeY ? shooter.eyeY() : 1.45 * (shooter.shrinkEye || 1);
  const res = adjudicateYank(
    { x: victim.body.x, y: victim.body.y + victim.body.h * 0.5, z: victim.body.z },
    { x: b.x, y: b.y + eye, z: b.z },
    sp._ray, { dt },
  );
  if (victim.brain && res.dist > 0) {
    const spot = escapeSpot(victim.body, res.move);
    victim.escapeX = spot.x; victim.escapeZ = spot.z;
    victim.escapeUntil = sp.g.time + GRAPPLE.enemyStun;
  }
  victim.body.x += res.move.x; victim.body.y += res.move.y; victim.body.z += res.move.z;
}

export function botGrapple(sp, bot, s, dt) {
  const fire = bot.current === 'grapple' && !!bot._hookArm && s.grapple.phase === 'idle';
  bot._hookArm = false;
  const jump = !!(s.grapple.nearLedge);
  sp._fillGrapple(sp._gin, bot, null, fire, (bot.shrinkBody || 1) < 0.75);
  sp._gin.jump = jump;
  sp._gin.release = bot.current !== 'grapple';
  sp._gin.dt = dt;
  const out = grappleStep(s.grapple, sp._gin, dt);
  s.grapple = out;
  if (!bot.vaulter || !bot.vaulter.active) {
    bot.body.vx += out.dv.x; bot.body.vy += out.dv.y; bot.body.vz += out.dv.z;
  }
  if (out.events.some(e => e.type === 'attach')) sp._pop(out.rope.end, false);
  if (out.enemy) sp._yank(bot, bot.id, out);
  if (out.nearLedge) bot._hookArm = false;
}

export function remoteYanks(sp, dt) {
  const R = sp.g.roster;
  if (!R) return;
  for (const [id, rec] of sp.remote) {
    const sg = rec.sg;
    if (!sg || sg.kind !== 'enemy' || (sg.phase !== 'attached' && sg.phase !== 'reeling')) continue;
    if (sp._did.has(sg.targetId) || !R.isMine(sg.targetId)) continue;
    const victim = R.get(sg.targetId), shooter = R.get(id);
    if (!victim || !victim.ent || !shooter || !shooter.ent) continue;
    sp._moveYank(victim.ent, shooter.ent, dt);
    sp._did.add(sg.targetId);
  }
}

export function playRopeTones(sp, events, body) {
  if (!events) return;
  for (let i = 0; i < events.length; i++) {
    const t = ropeTone(events[i].type);
    if (t) sp._tone(t);
  }
  void body;
}
