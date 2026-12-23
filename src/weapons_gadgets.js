// Player side of the round-2 weapons, called from weapons_special.js / weapons.js: the ARC CASTER's
// lightning ticks, LIMPET charge throws and their alt-fire detonation, and the HORNET pod's locked target.
// LAN: the lightning rides on the state flags (net_special.js) and its damage on 'hit' messages like the
// flamethrower; charges send 'stk' / 'stkb' (stickies.js); homing rockets send 'proj' with tg = the id
// of the locked combatant when they were fired with a lock (every copy chases it).
import * as THREE from 'three';
import { STICKY } from './config.js';
import { arcEnd } from './arc_beam.js';

const _m = new THREE.Vector3(), _v = new THREE.Vector3();
const THROW_UP = 3.2; // m/s added upwards to a charge throw so it flies on a short arc

// one lightning tick: the bolt from the muzzle to the snapped target (or the wall), and its damage
export function fireArc(ars, player, st, d, origin, dir) {
  const g = ars.game, muzzle = ars.muzzleWorld(_m);
  ars.arcT = d.interval * 2.5;
  const { end, c } = arcEnd(g, g.myId, origin, dir, d);
  g.gadgets.arcs.draw(g.myId, muzzle, end, d, !!c);
  if (c) {
    ars.hits++; ars.dealt += d.dmg;
    g.hit(c.id, d.dmg, 'body', end.clone(), d.id, g.myId);
  }
  ars.kick += d.kick;
  ars.kickRoll += (Math.random() - 0.5) * 0.008;
  return true;
}

// at most STICKY.maxOut charges out at once
export function canThrowCharge(ars, d) {
  return d.projectile !== 'charge' || ars.game.gadgets.stickies.count(ars.game.myId) < STICKY.maxOut;
}

export function throwCharge(ars, start, dir, d) {
  const g = ars.game;
  _v.copy(dir).multiplyScalar(d.speed);
  _v.y += THROW_UP;
  g.gadgets.stickies.spawn(start, _v, g.myId, d);
  ars.chargeOut = 0.35;
}

// alt-fire with the charges out: set them all off
export function chargeInput(ars, input) {
  const g = ars.game;
  if (ars.current !== 'sticky' || !input.btnPressed[2]) return;
  ars.detonateT = 0.25;
  g.audio.special('detonate');
  g.gadgets.stickies.detonate(g.myId);
}

// target of a homing rocket fired now: the locked combatant's id if locked (the lock is then spent)
export function homingTarget(ars) {
  const gd = ars.game.gadgets, l = gd.lock, id = gd.lockId;
  if (!l.locked || !id) return null;
  l.reset();
  return id;
}
