// The drone gun's rounds in the world: each 'shot' event of the drone reducer (src/special_drone_gun.js) becomes
// one bullet of the shared ballistics (src/ballistics.js) owned by the pilot, so hits, cover, glass, the kill feed
// and the hit validation are the same as any other bullet's. The owner's client (the host for its bots) sends the
// usual 'fire' message; other clients draw it through net_game.js _mpFire as a visual round.
import * as THREE from 'three';
import { DRONE_GUN_ID } from './config_specials.js';
import { WEAPONS } from './config.js';
import { roundAimPoint } from './config_ballistics.js';
import { tracerRound } from './gun_rules.js';
import { sendsFor } from './net_bot.js';
import { droneTune, gunDmgMul } from './drone_rules.js';

const DEG = Math.PI / 180;
const _o = new THREE.Vector3(), _m = new THREE.Vector3(), _d = new THREE.Vector3();
const _shot = { origin: _o, dir: _d, def: null, owner: 0, muzzle: _m, shot: 0, tracer: true, dmgMul: 1 };
const _fx = { id: 0, weapon: DRONE_GUN_ID, muzzle: _m, dir: _d, firstPerson: false, vx: 0, vz: 0 };
const r2 = (n) => Math.round(n * 100) / 100;

/**
 * A direction inside a cone around a unit vector (uniform over the disc), written into out.
 * @param {{x:number,y:number,z:number}} dir unit aim
 * @param {number} spread cone half-angle, rad
 * @param {() => number} rnd 0..1
 * @param {{x:number,y:number,z:number}} out
 */
export function coneDir(dir, spread, rnd, out) {
  const ang = rnd() * Math.PI * 2, rad = Math.sqrt(rnd()) * Math.tan(spread);
  let rx = -dir.z, rz = dir.x;
  const rl = Math.hypot(rx, rz);
  if (rl < 1e-6) { rx = 1; rz = 0; } else { rx /= rl; rz /= rl; }
  // up = right x dir
  const ux = -rz * dir.y, uy = rz * dir.x - rx * dir.z, uz = rx * dir.y;
  const c = Math.cos(ang) * rad, s = Math.sin(ang) * rad;
  const x = dir.x + rx * c + ux * s, y = dir.y + uy * s, z = dir.z + rz * c + uz * s;
  const l = Math.hypot(x, y, z);
  out.x = x / l; out.y = y / l; out.z = z / l;
  return out;
}

/** True when this client sends the 'fire' message of a drone owned by ownerId. */
export function sendsDroneFire(g, ownerId) {
  return ownerId === g.myId ? !!g.mp : sendsFor(g, ownerId);
}

/**
 * Fire one round of a drone's gun. e: a 'shot' event of the reducer.
 * @param {object} sp the Specials runtime
 * @param {number} ownerId the pilot's combatant id
 * @param {{x:number,y:number,z:number,mx:number,my:number,mz:number,dx:number,dy:number,dz:number,spread:number,n:number}} e
 */
export function fireDroneRound(sp, ownerId, e) {
  const g = sp.g, def = WEAPONS[DRONE_GUN_ID];
  if (!g.ballistics || !def) return;
  _o.set(e.x, e.y, e.z); _m.set(e.mx, e.my, e.mz);
  coneDir({ x: e.dx, y: e.dy, z: e.dz }, e.spread * DEG, Math.random, _d);
  _shot.def = def; _shot.owner = ownerId; _shot.shot = -1 - e.n; // negative: never the arsenal's own shot numbers
  _shot.tracer = tracerRound(def, e.n, 0);
  const tune = droneTune(g);
  _shot.dmgMul = (g.roster && g.roster.dmgMul ? g.roster.dmgMul(ownerId) : 1) * gunDmgMul(tune);
  g.ballistics.fire(_shot);
  if (g.noise) g.noise(e.x, e.y, e.z, tune.gun.noise, ownerId);
  _fx.id = ownerId;
  if (g.fx && g.fx.shot) g.fx.shot(_fx);
  if (g.audio && g.audio.gunshot) g.audio.gunshot(DRONE_GUN_ID, 0, 0, ownerId === g.myId ? null : _o);
  if (g.net && sendsDroneFire(g, ownerId)) {
    g.net.send({ t: 'fire', w: DRONE_GUN_ID, m: [r2(e.x), r2(e.y), r2(e.z)], e: [roundAimPoint(_o, _d)], s: ownerId });
  }
}
