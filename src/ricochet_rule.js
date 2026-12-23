// Whether a bullet glances off a surface. Pure: same seed, same answer, no allocation, no damage.
// The angle is the grazing angle between the flight direction and the surface (0 along it, 90 straight in).
// There is no shared shot seed on the wire, so a caller that omits `seed` gets a visual seed from the shooter
// id and quantized contact. The shot owner uses the result for flight and reports any hit.
import { RICOCHET } from './config_gunfeel.js';

const NEVER = new Set(RICOCHET.never);
const NOT_BULLET = new Set(RICOCHET.notBullet);
const HEAVY = new Set(RICOCHET.heavyCalibres);
const PISTOL_C = new Set(RICOCHET.pistolCalibres);
const PISTOL_K = new Set(RICOCHET.pistolKinds);
const PELLET_C = new Set(RICOCHET.pelletCalibres);
const PELLET_K = new Set(RICOCHET.pelletKinds);

let _s = 1;

// Numerical Recipes LCG. Module state, reset from the seed on every call, so a shot allocates no closure.
function rnd() {
  _s = (Math.imul(_s, 1664525) + 1013904223) >>> 0;
  return _s / 4294967296;
}

// Continues the stream of the last ricochet() call. Sparks read it before any other call runs.
export function ricoRand() { return rnd(); }

function mix(h, n) {
  return Math.imul(h ^ (n | 0), 16777619) >>> 0;
}

function ownerBits(owner) {
  if (typeof owner === 'number' && owner === owner) return owner | 0;
  if (typeof owner === 'string') {
    let h = 0;
    for (let i = 0; i < owner.length; i++) h = mix(h, owner.charCodeAt(i));
    return h | 0;
  }
  return 0;
}

// Quantized so a millimetre of frame-time disagreement does not change the bounce.
export function visualSeed(owner, x, y, z, dx, dy, dz) {
  const qp = RICOCHET.seedPos, qd = RICOCHET.seedDir;
  let h = mix(2166136261, ownerBits(owner));
  h = mix(h, Math.round(x / qp));
  h = mix(h, Math.round(y / qp));
  h = mix(h, Math.round(z / qp));
  h = mix(h, Math.round(dx * qd));
  h = mix(h, Math.round(dy * qd));
  h = mix(h, Math.round(dz * qd));
  return h || 1;
}

function curveAt(curve, deg) {
  if (!curve || !curve.length) return 0;
  if (deg <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1], b = curve[i];
    if (deg <= b[0]) {
      const span = b[0] - a[0];
      const t = span > 0 ? (deg - a[0]) / span : 0;
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return curve[curve.length - 1][1];
}

function familyOf(surface) {
  if (!surface || NEVER.has(surface)) return '';
  return RICOCHET.family[surface] || '';
}

function roundMul(kind, calibre) {
  if (PELLET_C.has(calibre) || PELLET_K.has(kind)) return RICOCHET.pellet;
  if (PISTOL_C.has(calibre) || PISTOL_K.has(kind)) return RICOCHET.pistol;
  return null;
}

// Chance at full handling, before the random roll. Degrees, energy 0..1, calibre / kind as the round table.
export function ricoChance(surface, grazeDeg, energy = 1, calibre = '5.56', kind = 'ar') {
  const fam = familyOf(surface);
  if (!fam) return 0;
  const deg = grazeDeg > 0 ? (grazeDeg < 90 ? grazeDeg : 90) : 0;
  let p = curveAt(RICOCHET.curve[fam], deg);
  const e = energy > 0 ? energy : 0;
  const floor = RICOCHET.energyFloor, full = RICOCHET.energyFull;
  const scale = e <= floor ? 0 : e >= full ? 1 : (e - floor) / (full - floor);
  p *= scale;
  const mul = roundMul(kind, calibre);
  if (mul) p *= mul.p;
  else if (HEAVY.has(calibre)) p *= (deg < RICOCHET.heavy.digIn ? RICOCHET.heavy.pLow : RICOCHET.heavy.pHigh);
  if (!(p > 0)) return 0;
  return p > RICOCHET.pCap ? RICOCHET.pCap : p;
}

export function ricoKeep(surface, grazeDeg, calibre = '5.56', kind = 'ar') {
  const fam = familyOf(surface);
  const span = fam && RICOCHET.keep[fam];
  if (!span) return 0;
  const deg = grazeDeg > 0 ? grazeDeg : 0;
  const t = deg >= 30 ? 1 : deg / 30;
  let k = span[0] + (span[1] - span[0]) * t;
  const mul = roundMul(kind, calibre);
  if (mul) k *= mul.keep;
  if (!(k > 0)) return 0;
  return k > RICOCHET.keepCap ? RICOCHET.keepCap : k;
}

function safe(o) {
  o.ok = false; o.hit = false; o.bullet = false; o.bounce = false; o.whine = false; o.probability = 0;
  o.dx = 0; o.dy = 1; o.dz = 0; o.speed = 0; o.energy = 0; o.keep = 0; o.graze = 0; o.approach = 0; o.seed = 1;
  return o;
}

function unit(x, y, z) {
  const l = Math.hypot(x, y, z);
  return l > 1e-8 && l < 1e6 ? l : 0;
}

const OUT = {
  ok: false, hit: false, bullet: false, bounce: false, whine: false, probability: 0,
  dx: 0, dy: 1, dz: 0, speed: 0, energy: 0, keep: 0, graze: 0, approach: 0, seed: 1,
};
const DIR = { x: 0, y: 1, z: 0 };

// Writes `out` (or the shared OUT) and returns that same object.
// input: { x,y,z, dx,dy,dz, nx,ny,nz, surface, energy, speed, kind, calibre, owner, seed }
export function ricochet(input, out) {
  const o = out || OUT;
  if (!input) return safe(o);
  const dl = unit(input.dx, input.dy, input.dz);
  const nl = unit(input.nx, input.ny, input.nz);
  if (!dl || !nl) return safe(o);
  const dx = input.dx / dl, dy = input.dy / dl, dz = input.dz / dl;
  const nx = input.nx / nl, ny = input.ny / nl, nz = input.nz / nl;
  const dot = dx * nx + dy * ny + dz * nz;
  const graze = Math.asin(Math.min(1, Math.abs(dot))) * 180 / Math.PI;
  const surface = typeof input.surface === 'string' ? input.surface : '';
  const kind = typeof input.kind === 'string' ? input.kind : '';
  const calibre = typeof input.calibre === 'string' && input.calibre ? input.calibre : kind;
  const energy = input.energy === input.energy && input.energy > 0 ? (input.energy < 8 ? input.energy : 8) : 0;
  const speed = input.speed === input.speed && input.speed > 0 ? input.speed : 0;
  let seed = input.seed;
  if (!(typeof seed === 'number' && seed > 0 && seed < 4294967296)) {
    seed = visualSeed(input.owner, input.x || 0, input.y || 0, input.z || 0, dx, dy, dz);
  }
  _s = seed >>> 0;
  if (_s === 0) _s = 1;

  const known = !!(surface && (NEVER.has(surface) || RICOCHET.family[surface]));
  const bullet = !NOT_BULLET.has(kind) && !NOT_BULLET.has(calibre);
  const hit = dot <= 0.02; // parallel or into the face; a leaving round (exit hole) is not a bounce
  const p = bullet && hit && known ? ricoChance(surface, graze, energy > 0 ? energy : 0, calibre, kind) : 0;
  const keep = p > 0 ? ricoKeep(surface, graze, calibre, kind) : 0;
  const roll = rnd();
  const fam = familyOf(surface);
  const half = fam && RICOCHET.spread[fam] ? RICOCHET.spread[fam][0] + RICOCHET.spread[fam][1] * graze : 0.05;
  const ang = half * Math.sqrt(rnd());
  const phi = rnd() * Math.PI * 2;
  steer(dx, dy, dz, nx, ny, nz, dot, ang, phi, hit);

  o.ok = !!(known || !bullet);
  if (!surface) o.ok = false;
  o.hit = hit;
  o.bullet = bullet;
  o.bounce = !!(o.ok && bullet && hit && roll < p && keep > 0);
  o.whine = !!(o.bounce && fam && RICOCHET.whine[fam]);
  o.probability = p;
  o.dx = DIR.x; o.dy = DIR.y; o.dz = DIR.z;
  o.keep = o.bounce ? keep : 0;
  o.speed = o.bounce ? speed * keep : 0;
  o.energy = o.bounce ? energy * keep * keep : 0;
  o.graze = graze;
  o.approach = -dot;
  o.seed = _s;
  return o;
}

// Mirror, then a cone of `ang` radians, written into DIR. `hit` pushes a result that would re-enter the face back out.
function steer(dx, dy, dz, nx, ny, nz, dot, ang, phi, hit) {
  let rx = dx - 2 * dot * nx, ry = dy - 2 * dot * ny, rz = dz - 2 * dot * nz;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; ry /= rl; rz /= rl;
  let hx = 0, hy = 1, hz = 0;
  if (Math.abs(ry) > 0.9) { hx = 1; hy = 0; hz = 0; }
  let t1x = hy * rz - hz * ry, t1y = hz * rx - hx * rz, t1z = hx * ry - hy * rx;
  const t1l = Math.hypot(t1x, t1y, t1z) || 1;
  t1x /= t1l; t1y /= t1l; t1z /= t1l;
  const t2x = ry * t1z - rz * t1y, t2y = rz * t1x - rx * t1z, t2z = rx * t1y - ry * t1x;
  const ca = Math.cos(ang), sa = Math.sin(ang), cp = Math.cos(phi), sp = Math.sin(phi);
  let lx = rx * ca + (t1x * cp + t2x * sp) * sa;
  let ly = ry * ca + (t1y * cp + t2y * sp) * sa;
  let lz = rz * ca + (t1z * cp + t2z * sp) * sa;
  if (hit) {
    const od = lx * nx + ly * ny + lz * nz;
    if (od < 0.02) { lx += nx * (0.02 - od); ly += ny * (0.02 - od); lz += nz * (0.02 - od); }
  }
  const ll = Math.hypot(lx, ly, lz) || 1;
  DIR.x = lx / ll; DIR.y = ly / ll; DIR.z = lz / ll;
}
