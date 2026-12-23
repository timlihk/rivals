// Fixed ticks for cosmetic bodies. A sphere sweeps against expanded map boxes.
// A small per-map cache serves nearby bodies together. Oversized sweeps use all boxes.
import { CONTACT as C } from './config_contacts.js';

export function ticks(body, dt) {
  if (!(dt > 0) || !Number.isFinite(dt)) return 0;
  const time = body.remainder + Math.min(dt, C.step * C.catchUp);
  const n = Math.floor(time / C.step + 1e-9);
  body.remainder = Math.max(0, time - n * C.step);
  return n;
}

export class ContactWorld {
  constructor(solids = []) {
    this.solids = solids;
    this.cells = new Map();
    this.invalidate();
  }
  invalidate() {
    this.cells.clear();
    this.version = (this.version || 0) + 1;
    this.count = this.solids.length;
    if (this.contactSolids) flat.delete(this.contactSolids); // the same array may come back with other boxes in it
    this.contactSolids = this.solids.some(c => c.parts) ? this.solids.flatMap(c => c.parts || c) : this.solids;
  }
  near(p, r, dx, dz) {
    if (this.count !== this.solids.length) this.invalidate();
    if (r + Math.max(Math.abs(dx), Math.abs(dz)) > C.margin) return this.contactSolids;
    const x = Math.floor(p.x / C.cell), z = Math.floor(p.z / C.cell);
    const key = x * 65536 + z;
    let list = this.cells.get(key);
    if (list) return list;
    const x0 = x * C.cell - C.margin, z0 = z * C.cell - C.margin;
    const x1 = (x + 1) * C.cell + C.margin, z1 = (z + 1) * C.cell + C.margin;
    list = this.contactSolids.filter(c => c.dynamic ||
      (c.maxX >= x0 && c.minX <= x1 && c.maxZ >= z0 && c.minZ <= z1));
    if (this.cells.size >= C.cells) this.cells.clear();
    this.cells.set(key, list);
    return list;
  }
}

const hit = { t: 0, axis: '', sign: 0, push: 0, solid: null };
const AXES = ['x', 'y', 'z'];

// Flat copy of a box list's bounds ([minX, minY, minZ, maxX, maxY, maxZ] each), kept per list. The boxes are
// objects of many shapes, and reading their number fields one by one in the sweep made V8 allocate a heap number
// per read (up to 53 KB of garbage a frame with casings and debris in the air). A list is rebuilt when its length
// changes (ContactWorld.invalidate makes new lists); boxes marked dynamic are read again on every sweep.
const flat = new WeakMap();
function boundsOf(list) {
  let f = flat.get(list);
  if (!f || f.n !== list.length) {
    f = { n: list.length, bb: new Float64Array(list.length * 6), moving: [] };
    for (let k = 0; k < list.length; k++) { copyBox(f.bb, k * 6, list[k]); if (list[k].dynamic) f.moving.push(k); }
    flat.set(list, f);
  } else for (let m = 0; m < f.moving.length; m++) copyBox(f.bb, f.moving[m] * 6, list[f.moving[m]]);
  return f.bb;
}
function copyBox(bb, o, c) { bb[o] = c.minX; bb[o + 1] = c.minY; bb[o + 2] = c.minZ; bb[o + 3] = c.maxX; bb[o + 4] = c.maxY; bb[o + 5] = c.maxZ; }

// Segment/slab test. Starting against (or slightly inside) a face still lets a
// piece travel out of it. Resolve a corner in at most three successive sweeps.
function sweep(p, v, dt, r, list) {
  hit.t = 1; hit.solid = null;
  const bb = boundsOf(list), n = list.length;
  const px = p.x, py = p.y, pz = p.z, vx = v.x, vy = v.y, vz = v.z;
  for (let k = 0, o = 0; k < n; k++, o += 6) {
    let enter = -Infinity, leave = hit.t, axis = -1, sign = 0, depth = Infinity, face = -1, outward = 0;
    for (let i = 0; i < 3; i++) {
      const pos = i === 0 ? px : i === 1 ? py : pz, d = (i === 0 ? vx : i === 1 ? vy : vz) * dt;
      const lo = bb[o + i] - r - pos, hi = bb[o + 3 + i] + r - pos;
      if (-lo < depth) { depth = -lo; face = i; outward = -1; }
      if (hi < depth) { depth = hi; face = i; outward = 1; }
      if (!d) {
        if (lo > 0 || hi < 0) { leave = -Infinity; break; }
        continue;
      }
      const t0 = (d > 0 ? lo : hi) / d, t1 = (d > 0 ? hi : lo) / d;
      if (t0 > enter) { enter = t0; axis = i; sign = d > 0 ? -1 : 1; }
      leave = Math.min(leave, t1);
      if (enter > leave) break;
    }
    if (leave < 0 || enter > leave) continue;
    const inside = enter < 0;
    if (inside && (face === 0 ? vx : face === 1 ? vy : vz) * outward >= 0) continue;
    hit.t = Math.max(0, enter); hit.axis = AXES[inside ? face : axis] || '';
    hit.sign = inside ? outward : sign; hit.push = inside ? depth : 0; hit.solid = list[k];
  }
  return hit;
}

export function resetContact(body) {
  body.wet = body.splash = false;
  body.remainder = 0; body.still = false; body.support = null;
  body.speed = 0; body.contact = null; body.spinKeep = 1;
}

export function supported(b, world, p, radius) {
  const s = b.support;
  if (!b.still || !s) return false;
  if (world.count !== world.solids.length) world.invalidate();
  if (b.version !== world.version) {
    if (!world.contactSolids.includes(s)) return false;
    b.version = world.version;
  }
  return p.x >= s.minX-radius && p.x <= s.maxX+radius && p.z >= s.minZ-radius && p.z <= s.maxZ+radius &&
    Math.abs(p.y - radius - s.maxY) < C.skin * 2;
}

// Check each travelled leg, including the incoming leg of a bounce. The underside
// enters first. Remember the crossing before a wall or the bed redirects the body.
function wetLeg(b, water, p, v, radius, time) {
  const speed=Math.hypot(v.x,v.y,v.z), len=speed*time;
  if (!len) return 1;
  const dx=v.x/speed, dy=v.y/speed, dz=v.z/speed, y=p.y-radius;
  const distance = water.path(p.x, y, p.z, dx, dy, dz, len);
  const at = water.entry;
  if (at < Infinity && (at > 0 || !b.wet)) {
    b.splash = true;
    b.splashX = p.x + dx * at; b.splashY = y + dy * at; b.splashZ = p.z + dz * at;
    b.deep = water.entryDepth > radius * 2;
  }
  b.wet = water.endsWet;
  return Math.exp(-C.waterDrag * distance / speed);
}

export function contactTick(b, world, p, v, radius, rule) {
  b.splash = false; b.speed = 0; b.contact = null; b.spinKeep = 1;
  if (supported(b, world, p, radius)) return;
  b.still = false; b.support = null;
  v.y -= (rule.gravity ?? C.gravity) * C.step;
  let time = C.step;
  const list = world.near(p, radius, v.x*time, v.z*time);
  for (let i = 0; i < C.iterations && time > 0; i++) {
    const h = sweep(p, v, time, radius, list);
    const t = h.t * time;
    const keep = world.water ? wetLeg(b,world.water,p,v,radius,t) : 1;
    p.x += v.x*t; p.y += v.y*t; p.z += v.z*t;
    v.x *= keep; v.y *= keep; v.z *= keep;
    if (!h.solid) return;
    p[h.axis] += h.sign * (h.push + C.skin);
    const speed = -v[h.axis] * h.sign, soft = C.soft[h.solid.surface] ?? 1;
    if (speed >= b.speed) { b.speed = speed; b.contact = h.solid; }
    const rolling = rule.roll && h.axis === 'y' && h.sign === 1 && speed * rule.bounce < rule.sleep;
    const slide = (rolling ? rule.roll : rule.slide) * Math.sqrt(soft);
    const rebound = speed * rule.bounce * soft;
    v.x *= slide; v.y *= slide; v.z *= slide;
    v[h.axis] = h.sign * rebound;
    b.spinKeep *= slide;
    if (h.axis === 'y' && h.sign === 1 && rebound < rule.sleep) {
      v.y = 0;
      if (Math.hypot(v.x, v.z) < rule.sleep) {
        b.still = true; b.support = h.solid; b.version = world.version;
        v.x = v.z = 0;
        return;
      }
    }
    time -= t;
  }
}
