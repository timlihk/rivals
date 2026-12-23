// Damage and net side of the specials: the fields a state message carries, the fields read back from one,
// the 'hit' message a special sends and the answer to a remote hit. No new relay message.
import { DRONE, GRAPPLE, SHRINK, SPECIALS_FX as FX } from './config_specials.js';
import { encodeDrone, encodeGrapple, encodeShrink } from './special_net.js';
import { allowedMark, droneInRange, poseAccepted, poseInMap, splashOk } from './specials_logic.js';
import { shrinkFactors } from './special_shrink.js';
import { ONE } from './specials_play_fx.js';
import { flushDrop, noteFlight } from './dronebomb_play.js';
import { droneTune, topSpeed } from './drone_rules.js';
import { readDown } from './drone_down.js';

// A shrink state is worth sending while it differs from a plain body in any way a peer can see.
export function shrinkNetActive(sh) {
  return sh.phase !== 'normal' || sh.scale < 0.999 || sh.meter > 0.01 || sh.immuneLeft > 0;
}

// The beam tip as the wire carries it: two decimals, three numbers.
export function roundTip(tip) {
  return [tip.x, tip.y, tip.z].map(n => Math.round(n * 100) / 100);
}

// The 'hit' message the relay accepts for a special: one decimal of damage, one decimal of shooter position.
export function hitMessage(v, s, l, dmg, w, x, z) {
  return {
    t: 'hit', v, s, l, dmg: Math.round(dmg * 10) / 10, w,
    head: false, lethal: false, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10,
  };
}

export function dealtMul(sp, shooterId) {
  const g = sp.g;
  const ent = shooterId === g.myId ? g.player : (g.roster && g.roster.get(shooterId) && g.roster.get(shooterId).ent);
  if (!ent) return 1;
  const s = sp.slots.get(sp._id(ent));
  return s && s.factors ? s.factors.dmg : 1;
}

// A shot at a drone goes to its pilot as a 'hit' (dk: 1) naming the weapon that fired it, so the pilot's
// cap is that weapon's own maxDamage (net_sync.acceptHit). 'drone' (the dive) is the fallback. shooterId: who
// fired (an AI bot of this client names itself, so the pilot's hostility check and hit budget are the bot's).
export function hurtDrone(sp, pilotId, dmg, weapon = 'drone', shooterId = sp.g.myId) {
  const g = sp.g, R = g.roster, c = R && R.get(pilotId);
  if (!c || !c.ent || !(dmg > 0)) return;
  if (!R.isMine(pilotId) || c.ent.remote) { sp._send(c, dmg, weapon, R.isMine(shooterId) ? shooterId : g.myId, { dk: 1 }); return; }
  const s = sp.slot(c.ent);
  if (s.drone.phase === 'idle') return;
  s.droneHitBy = shooterId; // who gets the credit if it goes down (src/drone_down.js)
  if (c.ent === g.player) sp._pendingDmg += dmg;
  else s.droneDamage = (s.droneDamage || 0) + dmg;
}

export function splashOkFromLastPose(sp, d) {
  const pose = sp._poses.get(d.s);
  const c = sp.g.roster && sp.g.roster.get(d.v);
  if (!pose || !c || !c.ent) return false;
  const b = c.ent.body;
  return splashOk(pose, { x: b.x, y: b.y + b.h * 0.5, z: b.z }, DRONE.diveRadius, 2);
}

export function dronePose(sp, id) {
  const s = sp.slots.get(id);
  if (s && s.drone.present && s.drone.phase !== 'idle') return s.drone.pos;
  const r = sp.remote.get(id);
  if (r && r.sd && r.sd.phase && r.sd.phase !== 'idle') return r.sd.pos;
  return null;
}

export function divingNear(sp, id, body, r) {
  const R = sp.g.roster;
  if (!R) return null;
  for (const c of R.list) {
    if (!c.ent || !c.ent.alive || !R.hostile(c.id, id, false)) continue;
    const phase = sp.slots.get(c.id)?.drone.phase === 'diving' || sp.remote.get(c.id)?.sd?.phase === 'diving';
    const at = phase && dronePose(sp, c.id);
    if (at && Math.hypot(at.x - body.x, at.y - body.y - body.h / 2, at.z - body.z) <= r) return at;
  }
  return null;
}

export function onNetHit(sp, d) {
  const g = sp.g, R = g.roster, c = R && R.get(d.v);
  if (!c || !c.ent || !R.isMine(d.v)) return;
  if (d.w === 'shrink') {
    if (!R.hostile(d.s, d.v, false)) return;
    sp.slot(c.ent).beamUntil = g.time + FX.beamHold;
    return;
  }
  if (d.w === 'grapple') {
    const key = d.s + ':' + d.v + ':' + c.ent.life;
    if (g.time >= (sp._yanked.get(key) ?? -Infinity)) {
      sp._yanked.set(key, g.time + GRAPPLE.cooldown);
      c.ent.stunT = Math.max(c.ent.stunT || 0, GRAPPLE.enemyStun);
      if (d.dmg > 0) g.hit(d.v, d.dmg, 'body', null, 'grapple', d.s, { silent: true });
    }
  }
}

// Writes the active special fields into out (the net tick's message) instead of returning a fresh object.
export function netFields(sp, ent, out) {
  const s = sp.slots.get(sp._id(ent));
  if (!s) return false;
  try { if (s.grapple.phase !== 'idle' && (s.grapple.phase !== 'released' || s.grapple.t < GRAPPLE.retractTime)) {
    const g = s.grapple;
    out.sg = encodeGrapple(g.phase === 'flying' || g.phase === 'released' ? { ...g, anchor: g.rope.end, length: g.rope.length } : g);
  } } catch (e) { /* skip */ }
  try { if (s.drone.phase !== 'idle') out.sd = encodeDrone(s.drone); } catch (e) { /* skip */ }
  if (s.beamFrame === sp.g.time) out.sb = roundTip(s.beamTip);
  if (s.blastUntil > sp.g.time) out.se = s.blast;
  if (s.downUntil > sp.g.time) out.sx = s.down;
  const sh = s.shrink;
  try { if (shrinkNetActive(sh)) out.ss = encodeShrink(sh); } catch (e) { /* skip */ }
  return true;
}

export function readState(sp, ent, d) {
  const id = ent.id, tune = droneTune(sp.g);
  let rec = sp.remote.get(id);
  if (!rec) { rec = { sg: null, sd: null, ss: null }; sp.remote.set(id, rec); }
  const previous = rec.sg;
  rec.sg = d.sg || null;
  if (rec.sg?.anchor && ['attached', 'reeling'].includes(rec.sg.phase) && !['attached', 'reeling'].includes(previous?.phase))
    sp._pop(rec.sg.anchor, false);
  rec.sb = d.a && d.w === 'shrink' && d.sb && Math.hypot(d.sb[0] - d.x, d.sb[1] - d.y, d.sb[2] - d.z) <= SHRINK.range + 2 ? d.sb : null;
  if (d.se && !rec.blast && rec.sd && droneInRange(rec.sd.pos, sp._v.fromArray(d.se), tune.drone.diveSpeed * FX.beamHold, DRONE.radius))
    sp._pop(sp._v, true);
  rec.blast = !!d.se;
  readDown(sp, id, rec, d.sx);
  rec.at = sp.g.time;

  const had = !!rec.sd;
  if (!d.sd || !d.sd.pos || ent.ctfCarrier) rec.sd = null; // a flag carrier has no drone (src/ctf_carrier.js)
  else if (droneMessageOk(sp, d)) {
    rec.sd = { ...d.sd, marks: d.sd.marks.filter(m => allowedMark(sp.g.roster, id, m, d.sd.pos, topSpeed(tune))) };
    sp._keepPose(id, d.sd.pos);
  } // a refused pose keeps the last accepted one: the drone is not drawn or credited where the sender claims
  noteFlight(rec, had);
  if (rec.sd) flushDrop(sp, id);
  if (d.ss?.phase === 'small' && rec.ss?.phase !== 'small') sp._pop(sp._point(ent), false, true);
  rec.ss = d.ss || null;
  const sc = rec.ss ? rec.ss.scale : 1;
  const f = sc === 1 ? ONE : shrinkFactors(sc);
  ent.shrinkEye = f.eye; ent.shrinkBody = f.capsule; ent.shrinkSpeed = f.speed; ent.shrinkPitch = f.pitch; ent.shrinkJump = f.jump;
}

// A remote drone pose is taken only inside the pilot's range sphere (a limited drone) and inside the map: the
// bounds plus the pad the honest client is walled in by, and the height limit over the floor under it.
export function droneMessageOk(sp, d) {
  const p = d.sd.pos;
  if (!poseAccepted({ x: d.x, y: d.y, z: d.z }, p)) return false;
  return poseInMap(p, sp.g.map && sp.g.map.bounds, sp._floor(p.x, p.y, p.z));
}

export function sendHit(sp, c, dmg, weapon, shooterId, extra) {
  const g = sp.g;
  if (!g.net || !g.net.send) return;
  const ent = c.ent;
  const sc = g.roster.get(shooterId);
  const pb = sc && sc.ent ? sc.ent.body : g.player.body;
  const msg = hitMessage(c.id, shooterId, ent.life, dmg, weapon, pb.x, pb.z);
  if (g.netSync && g.netSync.renderTs) msg.vt = g.netSync.renderTs(ent);
  if (g.mode === 'duel') msg.r = g.round;
  if (extra && extra.dk) msg.dk = 1;
  g.net.send(msg);
}
