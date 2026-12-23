// The part of a ricochet a player can see: sparks along the glance, and a short tracer that leaves the face
// and fades. Pooled, no per-shot allocation. Damage stays with the round that hit; this draws nothing that
// can wound. A penetrating sheet (cover tag "sheet metal") gets no leaving tracer.
import * as THREE from 'three';
import { RICOCHET } from './config_gunfeel.js';
import { FX_TABLET, tierCap } from './config_fx_tablet.js';
import { TILE } from './fx_atlas.js';
import { SPARK_LOOK } from './fx_look.js';
import { ricochetSurface } from './ballistics_cover.js';
import { ricochet, ricoRand } from './ricochet_rule.js';

const SPARK = new THREE.Color(7.2, 3.8, 1.15);
const TRACER_COL = new THREE.Color(8, 4.5, 1.6);
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _from = new THREE.Vector3(), _to = new THREE.Vector3();
const O = {
  pos: _p, vel: _v, color: SPARK, life: 0, size0: 0, size1: 0, alpha: 1, additive: true,
  gravity: 0, drag: 0.35, tile: TILE.streak, stretch: 0, frames: 0, rot: 0, rotVel: 0, floor: undefined, wind: 0,
};
const IN = {
  x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, nx: 0, ny: 0, nz: 0,
  surface: '', energy: 1, speed: 0, kind: '', calibre: '', owner: 0, seed: 0,
};
const RULE = {
  ok: false, hit: false, bullet: false, bounce: false, whine: false, probability: 0,
  dx: 0, dy: 1, dz: 0, speed: 0, energy: 0, keep: 0, graze: 0, approach: 0, seed: 1,
};
const RET = { decided: false, whine: false, sparks: false };

function camDist(fx, x, y, z) {
  const cam = fx.game && fx.game.camera && fx.game.camera.position;
  if (!cam) return 0;
  return Math.hypot(cam.x - x, cam.y - y, cam.z - z);
}

function budget(fx, want) {
  if (fx._ricoLeft == null) return want;
  const left = fx._ricoLeft > 0 ? fx._ricoLeft : 0;
  const n = want < left ? want : left;
  fx._ricoLeft = left - n;
  return n;
}

// Cone around the reflection, written into _v. A nudge along the normal keeps sparks off the face.
function fan(rx, ry, rz, ang, phi, speed, nx, ny, nz) {
  let hx = 0, hy = 1, hz = 0;
  if (Math.abs(ry) > 0.9) { hx = 1; hy = 0; }
  let t1x = hy * rz - hz * ry, t1y = hz * rx - hx * rz, t1z = hx * ry - hy * rx;
  const t1l = Math.hypot(t1x, t1y, t1z) || 1;
  t1x /= t1l; t1y /= t1l; t1z /= t1l;
  const t2x = ry * t1z - rz * t1y, t2y = rz * t1x - rx * t1z, t2z = rx * t1y - ry * t1x;
  const ca = Math.cos(ang), sa = Math.sin(ang), cp = Math.cos(phi), sp = Math.sin(phi);
  let lx = rx * ca + (t1x * cp + t2x * sp) * sa;
  let ly = ry * ca + (t1y * cp + t2y * sp) * sa;
  let lz = rz * ca + (t1z * cp + t2z * sp) * sa;
  const od = lx * nx + ly * ny + lz * nz;
  if (od < 0.08) { lx += nx * (0.08 - od); ly += ny * (0.08 - od); lz += nz * (0.08 - od); }
  const ll = Math.hypot(lx, ly, lz) || 1;
  _v.set((lx / ll) * speed, (ly / ll) * speed, (lz / ll) * speed);
}

function sparks(fx, pos, nx, ny, nz, res, big, dist) {
  let want = tierCap(RICOCHET.sparks, fx.quality || 'high', FX_TABLET.ricoSparks);
  if (big) want = Math.round(want * RICOCHET.bigSparks);
  if (dist > RICOCHET.thinAt) want = Math.max(RICOCHET.thinMin, Math.round(want * RICOCHET.thin));
  const n = budget(fx, want);
  const floor = fx.physics?.groundY(pos.x+nx*.05,pos.y+.05,pos.z+nz*.05);
  const speed = RICOCHET.sparkSpeed, cone = RICOCHET.sparkCone * (1 + res.approach*.72);
  const size = RICOCHET.sparkSize, life = RICOCHET.sparkLife;
  for (let i = 0; i < n; i++) {
    const ang = cone * Math.pow(ricoRand(), SPARK_LOOK.cone);
    const phi = ricoRand() * 6.283185307179586;
    const sp = speed[1] * (SPARK_LOOK.speed[0] + SPARK_LOOK.speed[1] * ricoRand() ** SPARK_LOOK.skew);
    fan(res.dx, res.dy, res.dz, ang, phi, sp, nx, ny, nz);
    _p.set(pos.x + nx * 0.03, pos.y + ny * 0.03, pos.z + nz * 0.03);
    O.color = SPARK; O.tile = TILE.streak; O.additive = true; O.gravity = RICOCHET.sparkGrav;
    O.drag = 0.35; O.alpha = 1; O.wind = 0; O.frames = 0; O.floor = floor; O.hot = true;
    O.rot = ricoRand() * 6.28; O.rotVel = 0;
    O.life = life * (SPARK_LOOK.life[0] + SPARK_LOOK.life[1] * ricoRand() ** SPARK_LOOK.lifeSkew);
    O.size0 = size * (SPARK_LOOK.size[0] + SPARK_LOOK.size[1] * ricoRand()); O.size1 = O.size0 * 0.35;
    O.stretch = -RICOCHET.sparkStretch; // negative: the particle shader clamps this spark in screen pixels
    fx.particles.spawn(O);
  }
}

function tracerWidth(fx, dist) {
  const floor = RICOCHET.tracerWidth;
  const cam = fx.game && fx.game.camera;
  const el = fx.game && fx.game.renderer && fx.game.renderer.domElement;
  const h = el && el.height;
  if (!(dist > 0.4) || !(h > 1) || !cam || !(cam.fov > 1)) return floor;
  const pxPerM = (h * 0.5) / (dist * Math.tan(cam.fov * Math.PI / 360));
  if (!(pxPerM > 0)) return floor;
  let w = floor;
  const minW = RICOCHET.tracerPx[0] / pxPerM, maxW = RICOCHET.tracerPx[1] / pxPerM;
  if (w < minW) w = minW;
  if (w > maxW) w = maxW;
  return w;
}

const secondHit = {};
function tracer(fx, pos, nx, ny, nz, res, dist) {
  const span = RICOCHET.tracerLen;
  let len = span[0] + (span[1] - span[0]) * (res.keep > 1 ? 1 : res.keep);
  if (!(len > 0.5)) return;
  _from.set(pos.x + nx * 0.05, pos.y + ny * 0.05, pos.z + nz * 0.05);
  if (fx.physics?.raycast?.(_from.x, _from.y, _from.z, res.dx, res.dy, res.dz, len, secondHit))
    len = secondHit.t;
  if (len < 0.5) return;
  _to.set(_from.x + res.dx * len, _from.y + res.dy * len, _from.z + res.dz * len);
  fx.tracer(_from, _to, tracerWidth(fx, dist > 0 ? dist : 2), RICOCHET.tracerLife, TRACER_COL);
}

// Returns the shared RET. decided: the rule answered; whine: play rico_*; sparks: metal cone sparks were replaced.
export function applyRicochet(fx, pos, nx, ny, nz, material, surface, flight, solid, big, skin=pos) {
  RET.decided = false; RET.whine = false; RET.sparks = false;
  if (!flight || flight.dx !== flight.dx || flight.dy !== flight.dy || flight.dz !== flight.dz) return RET;
  IN.x = pos.x; IN.y = pos.y; IN.z = pos.z;
  IN.dx = flight.dx; IN.dy = flight.dy; IN.dz = flight.dz;
  IN.nx = nx; IN.ny = ny; IN.nz = nz;
  IN.surface = ricochetSurface(surface, solid);
  IN.energy = flight.energy > 0 ? flight.energy : 0;
  IN.speed = flight.speed > 0 ? flight.speed : 0;
  IN.kind = flight.kind || '';
  IN.calibre = flight.calibre || IN.kind;
  IN.owner = flight.owner;
  IN.seed = flight.seed > 0 ? flight.seed : 0;
  const res = ricochet(IN, RULE);
  if (!res.ok) return RET;
  RET.decided = true;
  RET.whine = !!res.whine && !flight.glanced;
  const dist = camDist(fx, pos.x, pos.y, pos.z);
  if ((material === 'metal' || (res.bounce && !flight.glanced && (material === 'brick' || material === 'concrete'))) && res.bullet && res.hit) {
    RET.sparks = true;
    if (!(dist > RICOCHET.cullSpark)) sparks(fx, skin, nx, ny, nz, res, !!big, dist);
  }
  if (res.bounce && !flight.tracked && !(dist > RICOCHET.cullTracer)) tracer(fx, pos, nx, ny, nz, res, dist);
  return RET;
}
