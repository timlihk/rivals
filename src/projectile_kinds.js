// Round-2 projectile behaviour plugged into projectiles.js: FROSTBITE orbs (slow, glowing, chill on hit),
// RICOCHET discs (mirror off walls def.bounces times, damage drops per bounce, can hit their own shooter
// after the first bounce) and HORNET homing rockets (steer at a limited turn rate towards the target that
// was locked when they were fired; they lose it past LOCK.loseAngle, so a dodge behind cover works).
import * as THREE from 'three';
import { LOCK, SPECIAL_FX } from './config.js';
import { buildDisc, buildHomingRocket } from './models.js';
import { steer, angleBetween } from './homing_math.js';
import { discDamage, reflect } from './beam_math.js';

const _t = new THREE.Vector3(), _v = new THREE.Vector3();
const DEG = Math.PI / 180;
const FROST = new THREE.Color(1.2, 2.6, 3.6), FROST_HIT = [1.2, 2.6, 3.6], DISC_COL = new THREE.Color(3.6, 1.2, 2.4);

export const KIND_LIFE = { frost: 2.5, disc: 3, homing: 6 };
export const isSpecialKind = (k) => k === 'frost' || k === 'disc' || k === 'homing';

export function kindMesh(g, kind) {
  if (kind === 'disc') return buildDisc(g.MM);
  if (kind === 'homing') {
    const m = buildHomingRocket(g.MM);
    m.add(glowSprite(g, new THREE.Color(3.5, 1.8, 0.5), 0.5, 0.25));
    return m;
  }
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.95, 1.4), fog: false })));
  grp.add(glowSprite(g, FROST, 0.75, 0));
  return grp;
}

function glowSprite(g, col, size, z) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: g.S.glow, color: col, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  s.scale.set(size, size, 1); s.position.z = z; s.userData.noAO = true;
  return s;
}

// per-frame extras before the segment cast: homing steering, spin, trails
export function kindUpdate(pr, p, dt) {
  const g = pr.game;
  p.age = (p.age || 0) + dt;
  if (p.kind === 'homing') guide(g, p, dt);
  if (p.kind === 'disc') p.mesh.rotation.y += dt * 22;
  if (p.kind === 'homing') { pr._trail(p, dt); return; } // the motor smoke is laid by distance flown (src/projectiles.js)
  p.trail -= dt;
  if (p.trail > 0) return;
  const fx = g.fx;
  if (p.kind === 'frost') {
    p.trail = SPECIAL_FX.orbTrail;
    fx.spawn({ pos: p.pos, vel: _v.set((Math.random() - 0.5) * 0.3, -0.2, (Math.random() - 0.5) * 0.3), life: 0.45, size0: 0.18, size1: 0.05, color: FROST, additive: true, map: fx.S.glow });
  } else if (p.kind === 'disc') {
    p.trail = SPECIAL_FX.discTrail;
    fx.spawn({ pos: p.pos, life: 0.3, size0: 0.32, size1: 0.04, color: DISC_COL, additive: true, map: fx.S.glow });
  }
}

// the target's chest of a homing rocket (target: combatant id), or null when it has none / lost it
function targetPoint(g, p, out) {
  const c = p.target === null || p.target === undefined ? null : g.roster.get(p.target);
  return c && c.ent && c.ent.alive ? c.ent.chest(out) : null;
}

function guide(g, p, dt) {
  if (!p.target || p.age < p.def.guideDelay) return;
  if (!targetPoint(g, p, _t)) { p.target = null; return; }
  _t.sub(p.pos);
  if (angleBetween(p.vel.x, p.vel.y, p.vel.z, _t.x, _t.y, _t.z) > LOCK.loseAngle * DEG) { p.target = null; return; }
  steer(p.vel, _t.x, _t.y, _t.z, p.def.turn * dt);
}

// A disc meeting a wall: mirror it and keep going (returns true) until it has used its bounces.
export function discBounce(g, p, hit) {
  if (p.kind !== 'disc') return false;
  p.bounces = (p.bounces || 0) + 1;
  g.fx.sparks(_v.set(p.pos.x, p.pos.y, p.pos.z), _t.set(hit.nx, hit.ny, hit.nz), 6, DISC_COL);
  g.audio.special('ping', g.distTo(p.pos.x, p.pos.z), g.panTo(p.pos.x, p.pos.z));
  if (p.bounces > p.def.bounces) return false;
  reflect(p.vel, hit.nx, hit.ny, hit.nz);
  return true;
}

// damage of a direct hit of this projectile (before zone multipliers)
export function kindDamage(p) {
  return p.kind === 'disc' ? discDamage(p.def, p.bounces || 0) : p.def.dmg;
}

// may this projectile hit its own shooter now? (discs after their first bounce)
export const canHitShooter = (p) => p.kind === 'disc' && (p.bounces || 0) > 0;

export function kindHitFx(g, p, at, nx, ny, nz) {
  if (p.kind === 'frost') {
    g.fx.energyHit(at, nx, ny, nz, FROST_HIT);
    for (let i = 0; i < 5; i++) g.fx.spawn({ pos: at, vel: _v.set((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3), life: 0.6, size0: 0.12, size1: 0.02, color: FROST, additive: true, gravity: 4, map: g.fx.S.glow });
    g.audio.special('frost', g.distTo(at.x, at.z), g.panTo(at.x, at.z));
    return;
  }
  g.fx.sparks(at, _v.set(nx, ny, nz), 8, DISC_COL);
}
