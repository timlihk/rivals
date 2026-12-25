// Player side of the special weapons, called from Arsenal (weapons.js): minigun barrel spin (spins while
// fire or aim is held, fires only at full speed, slows the player), the flamethrower stream, and every
// projectile launch (rocket with back-blast, plasma bolt, crossbow bolt, 40 mm grenade). LAN: rockets,
// plasma and crossbow bolts send 'proj', grenades send 'nade' (+ 'boom' from grenades.js); the minigun
// spin and the flame ride on the state message as flags (net_special.js).
import * as THREE from 'three';
import { NOISE, WEAPONS } from './config.js';
import { SpinState } from './spin_math.js';
import { emitFlame, flameDamage, pilotFlame } from './flame.js';
import { backBlast } from './fx_heavy.js';
import { canThrowCharge, throwCharge, chargeInput, homingTarget } from './weapons_gadgets.js';

const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _p = new THREE.Vector3(), _w = new THREE.Vector3();
const _hit = {};
const r2 = (v) => Math.round(v * 100) / 100;
const v2 = (v) => [r2(v.x), r2(v.y), r2(v.z)];
// launch point offset from the eye (right, down) per projectile kind
const START = { rocket: [0.2, -0.12], bolt: [0.13, -0.1], arrow: [0.1, -0.07], nade40: [0.15, -0.11], homing: [0.18, -0.12], charge: [0.2, -0.15] };
const SHAKE = { rocket: 0.9, bolt: 0.06, arrow: 0.1, nade40: 0.45, homing: 0.5, disc: 0.12, frost: 0.05 };
const FLAME_AIM = 8;      // m: the stream converges on the crosshair at this distance
const SPIN_NOISE_GAP = 0.5; // s between spin-whine noise events for AI hearing
const PILOT_GAP = 0.05;     // s between pilot-flame puffs at the flamethrower nozzle

export function initSpecial(ars) {
  ars.spin = new SpinState(WEAPONS.minigun);
  resetSpecial(ars);
}

export function resetSpecial(ars) {
  ars.spin.reset();
  ars.drumAngle = 0; ars.drumTarget = 0;
  ars.flameT = 0; ars.spinNoiseT = 0; ars.arcT = 0; ars.chargeOut = 0; ars.detonateT = 0;
}

// per frame: barrel spin, carry speed and the looping spin / flame sounds
export function updateSpecial(ars, dt, input, player, canAct, busy) {
  const g = ars.game, d = ars.states[ars.current].def;
  const spinGun = !!d.spinUp && ars.switchDir === 0;
  const want = spinGun && canAct && !busy && !player.sprinting && (input.btn[0] || input.btn[2]);
  ars.spin.update(dt, want);
  // the weapon's own weight, the spinning barrels (minigun) and the gadgets' slow-down all stack
  player.moveMul = (d.moveMul ?? 1) * (spinGun ? ars.spin.moveMul() : 1) * g.gadgets.playerMoveMul() * (player.ctfSlow || 1); // ctfSlow: a flag carrier (src/ctf_host.js)
  if (spinGun && ars.spin.spin > 0) player.sprintBlock = Math.max(player.sprintBlock, 0.1);
  if (ars.spin.spin > 0.3) {
    ars.spinNoiseT -= dt;
    if (ars.spinNoiseT <= 0) { ars.spinNoiseT = SPIN_NOISE_GAP; g.noise(player.body.x, player.body.y, player.body.z, NOISE.spin, g.myId); }
  }
  if (ars.flameT > 0) { ars.flameT -= dt; g.fx?.jets?.follow(ars.muzzleWorld(_p)); }
  else if (d.flame && ars.switchDir === 0 && player.alive) {
    ars.pilotT = (ars.pilotT || 0) - dt;
    if (ars.pilotT <= 0) { ars.pilotT = PILOT_GAP; pilotFlame(g, ars.muzzleWorld(_p)); }
  }
  if (ars.arcT > 0) ars.arcT -= dt;
  if (ars.chargeOut > 0) ars.chargeOut -= dt;
  if (ars.detonateT > 0) ars.detonateT -= dt;
  if (canAct) chargeInput(ars, input);
  if (input.setAdsMode && input.adsMode !== 'recall') input.setAdsMode(d.projectile === 'charge' ? 'detonate' : (d.noAds || d.melee) ? 'none' : 'aim'); // touch AIM button label & desktop toggle mode
  // att = 1: these are the owner's own loops, so they are heard at full level (att 0 kept them silent)
  g.audio.loop('spin').set(d.spinUp ? ars.spin.spin : 0, 0, 1);
  g.audio.loop('flame').set(ars.flameT > 0 ? 1 : 0, 0, 1);
  g.audio.loop('arc').set(ars.arcT > 0 ? 1 : 0, 0, 1);
}

// a rotary gun only fires at full speed
export function canFireSpecial(ars, d) {
  return (!d.spinUp || ars.spin.ready) && canThrowCharge(ars, d);
}

// one flamethrower tick: the stream from the nozzle onto the crosshair, and its damage
export function fireFlame(ars, player, st, d, origin, dir) {
  const g = ars.game, muzzle = ars.muzzleWorld(_p);
  ars.flameT = d.interval * 2.5;
  _w.copy(origin).addScaledVector(dir, FLAME_AIM).sub(muzzle).normalize();
  emitFlame(g, muzzle, _w, d);
  flameDamage(g, g.myId, origin, dir, d);
  ars.kick += d.kick;
  ars.kickRoll += (Math.random() - 0.5) * 0.01;
  return true;
}

// rockets, plasma bolts, crossbow bolts and 40 mm grenades leave the muzzle and converge on the crosshair
export function fireProjectile(ars, player, st, d, origin, dir, spread) {
  const g = ars.game, kind = d.projectile;
  let maxT = 300;
  if (g.physics.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxT, _hit)) maxT = _hit.t;
  const bh = g.roster.rayHit(g.myId, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxT);
  if (bh) maxT = bh.t;
  const aim = new THREE.Vector3().copy(origin).addScaledVector(dir, Math.max(3, maxT));
  _r.set(-dir.z, 0, dir.x);
  if (_r.lengthSq() < 1e-6) _r.set(1, 0, 0);
  _r.normalize();
  _u.crossVectors(_r, dir);
  const ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * Math.tan(spread), off = START[kind] || START.bolt;
  const start = new THREE.Vector3().copy(origin).addScaledVector(_r, off[0]).addScaledVector(_u, off[1]).addScaledVector(dir, 0.55);
  const vel = new THREE.Vector3().subVectors(aim, start).normalize().addScaledVector(_r, Math.cos(ang) * rad).addScaledVector(_u, Math.sin(ang) * rad).normalize().multiplyScalar(d.speed);
  if (kind === 'charge') {
    throwCharge(ars, start, dir, d);
  } else if (kind === 'nade40') {
    const n = g.spawnGrenade(start, vel, g.myId, d);
    if (g.mp) g.net.send({ t: 'nade', p: v2(start), v: v2(vel), k: d.id, id: n.id, s: g.myId });
    ars.drumTarget += Math.PI / 3;
  } else {
    const target = kind === 'homing' ? homingTarget(ars) : null;
    const pr = g.spawnProjectile(kind, start, vel, d, g.myId, target);
    // tg: the locked combatant's id (every copy chases it)
    if (g.mp) g.net.send({ t: 'proj', k: kind, w: d.id, p: v2(start), v: v2(vel), tg: target !== null ? target : undefined, id: pr.id, s: g.myId });
  }
  launchFeel(ars, player, d, kind, origin, dir);
  return true;
}

function launchFeel(ars, player, d, kind, origin, dir) {
  const g = ars.game;
  ars._applyRecoil(player, d); // aim pattern + visual springs and shake (src/recoil_feel.js)
  player.shake = Math.min(2, player.shake + (SHAKE[kind] || 0) * 0.3);
  const muzzle = ars.muzzleWorld(_p);
  ars.muzzleFlash.fire(d.id);
  g.fx.shot({ id: g.myId, weapon: d.id, muzzle, dir, firstPerson: true }); // light, smoke, barrel heat
  if (kind === 'rocket' || kind === 'homing') {
    for (let i = 0; i < (kind === 'rocket' ? 2 : 0); i++) g.fx.muzzleSmoke(muzzle, dir);
    if (kind === 'rocket') backBlast(g.fx, _w.copy(origin).addScaledVector(dir, -0.3), dir);
  } else if (kind === 'nade40') g.fx.muzzleSmoke(muzzle, dir);
  g.audio.gunshot(d.id, 0, 0);
}
