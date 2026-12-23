// Radial blasts (frag, 40 mm, rocket): full damage at the centre, linear falloff, reduced behind cover.
// owner: the combatant id of the thrower / shooter (src/combatants.js). Only the client that owns it
// applies damage (roster.isMine); everyone else just sees and hears it (their client decides the damage).
//   every hostile combatant in the radius is hurt through game.hit (a remote human's puppet tells its
//   owner), scaled by the owner's difficulty if it is an AI bot (roster.dmgMul); with friendly fire off,
//   teammates are skipped;
//   a frag also checks its holder or thrower. Other blast types retain their human self-hit share.
import * as THREE from 'three';
import { BLAST } from './config_combat.js';
import { bigExplosion } from './fx_heavy.js';
import { blastActorImpulse, blastCameraShake, blastRagdolls } from './blast_impulse.js';

import { sampleBurst } from './frag_exposure.js';

const burst = {};
const _v = new THREE.Vector3(), _o = new THREE.Vector3();

// o: { radius, dmg, owner, weapon, selfMul, big, normal ({x,y,z} of the surface hit, optional) }
export function blast(game, pos, o) {
  const R = game.roster;
  const scale = o.big ? BLAST.bigScale : 1;
  // Push existing nearby smoke, resting casings, debris and cones BEFORE spawning the new burst's own FX
  game.fx.particles?.blast?.(pos, o.radius, scale, game.physics);
  game.fx.casings?.blast?.(pos, o.radius, scale, game.physics);
  game.fx.blastDebris?.(pos, o.radius, scale);
  game.looseCones?.blast?.(pos, game.physics, o.radius, scale);
  game.fx.emit?.('blast', { pos, owner: o.owner, big: !!o.big }); // the kill replay records it (src/killcam_record.js)
  if (o.big) bigExplosion(game.fx, pos, o.normal);
  else game.fx.explosion(pos);
  // A submerged burst throws spray at the free surface above it. Cover can cap the column.
  const water = game.fx.water?.cast(pos.x,pos.y,pos.z,0,1,0,o.radius);
  if (water && water.start === 0 && water.end < o.radius &&
      game.physics.los(pos.x,pos.y,pos.z,pos.x,pos.y+water.end,pos.z))
    game.fx.impact(_v.set(pos.x,pos.y+water.end,pos.z),0,1,0,'water',true);
  const dist = game.distTo(pos.x, pos.z);
  game.audio.explosion(dist, game.panTo(pos.x, pos.z), pos, o.frag ? false : true);
  if (o.big) game.audio.special('rumble', dist, game.panTo(pos.x, pos.z));
  blastCameraShake(game, pos, o);
  // Push owned living actors (owner-authoritative: local player on each client, AI bots on host)
  // and wake/push dead ragdolls (+ record blast origin for imminent lethal deaths across clients)
  blastRagdolls(game, pos, o);
  blastActorImpulse(game, pos, o);
  if (!o.frag && game.destruct) game.destruct.blast(pos, o.radius, o.dmg, o.owner, o); // breakable glass / props / cars (owner only; a heavy weapon's blast does more: src/destruct_heavy.js)
  if (game.destruct && game.destruct.surface) game.destruct.surface(pos, o); // craters, scorch and rubble on walls and floors, every explosive (owner only: src/damage.js)
  if (!R.isMine(o.owner) || game.state !== 'live') return;
  game.streaks?.blast(pos, o); // enemy sentries in the blast (src/streaks_play.js)
  const oy = pos.y + BLAST.originLift, mul = R.dmgMul(o.owner);
  const origin = _o.set(pos.x, oy, pos.z);
  const legacy = o.legacyCover ?? BLAST.legacyCover;
  const pending = o.frag ? [] : null;
  // the roster's order (the local player first), so a self-kill ends the round before the opponent is hit
  for (const c of R.list) {
    const self = c.id === o.owner, e = c.ent;
    if (!e || !e.alive || (!self && !R.hostile(o.owner, c.id))) continue;
    const share = self ? (o.frag ? o.selfMul : selfShare(c, o.selfMul)) : mul;
    if (share <= 0) continue;
    if (o.frag) {
      sampleBurst(game.physics, pos, e.chest(_v), e.body, o.radius, burst, game.fx.water);
      const damage = Math.round(o.dmg * burst.damage * share * 10) / 10;
      if (damage > 0) pending.push({ id:c.id, damage, point:_v.clone(), pressure:Math.round(burst.pressure * 100) / 100 });
      continue;
    }
    const chest = e.chest(_v);
    let exp, pressure = 0;
    if (legacy) exp = legacyExposure(game, origin.x, origin.y, origin.z, chest, o.radius);
    else { sampleBurst(game.physics, origin, chest, e.body, o.radius, burst, game.fx.water, 0); exp = burst.damage; pressure = Math.round(burst.pressure * 100) / 100; }
    const k = o.dmg * exp * share;
    if (k > BLAST.minDamage) game.hit(c.id, k, 'body', c.kind === 'local' ? null : _v.clone(), o.weapon, o.owner,
      pressure > 0 ? { from: pos, pressure } : { from: pos });
  }
  if (pending) {
    game.destruct?.blast(pos, o.radius, o.dmg, o.owner, o);
    for (const hit of pending) game.hit(hit.id, hit.damage, 'body', hit.point, o.weapon, o.owner,
      { from:pos, pressure:hit.pressure });
  }
}

// the share of its own blast an owner takes: a human (the local player) selfMul; an AI bot none
//. Teammates are never hurt with friendly fire off (R.hostile above).
export function selfShare(c, selfMul) { return c.kind === 'bot' ? 0 : selfMul; }

// Legacy 0..1 exposure (flat coverLeak through cover), kept behind BLAST.legacyCover.
function legacyExposure(game, x, y, z, t, radius) {
  const d = Math.hypot(t.x - x, t.y - y, t.z - z);
  if (d >= radius) return 0;
  return (1 - d / radius) * (game.physics.los(x, y, z, t.x, t.y, t.z) ? 1 : BLAST.coverLeak);
}
