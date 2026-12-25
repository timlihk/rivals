// Verlet ragdoll solver for the soldier's corpse (soldier_death.js): point masses joined by distance
// constraints (equal / at-least / at-most), colliding as spheres with the map's axis-aligned boxes, with
// contact friction, air drag and a sleep test. Pure numbers (typed arrays, no three.js, no DOM), so it runs
// under `node --test`. Nothing here allocates after construction.
//   solids: array of { minX, minY, minZ, maxX, maxY, maxZ } near the body (the caller gathers them)

export const EQ = 0, MIN = 1, MAX = 2;

// Slots in ragdoll.lim, the joint-limit scratch. The hinge and capsule calls happen inside every solver
// iteration; a double argument or a double return is boxed into a heap number on each of them, so the
// numbers go through this array instead.
export const LIM = Object.freeze({
  DX: 0, DY: 1, DZ: 2,   // unit direction of the hinge axis
  MIN: 3, K: 4,          // minimum offset along it, and the share of the push the hinge applies
  R: 5,                  // capsule radius (capsuleOut)
  PUSH: 6,               // out: how far the last hingeSide() moved the joint (0 = inside its limit)
});

export class Ragdoll {
  // n particles; cfg: { gravity, drag (1/s), friction (0..1 tangential speed lost per contact), restFriction,
  // iterations, maxStep (s), sleepSpeed (m/s), sleepTime (s) }
  constructor(n, cfg) {
    this.n = n; this.cfg = cfg;
    this.pos = new Float32Array(n * 3); this.prev = new Float32Array(n * 3);
    this.rad = new Float32Array(n); this.inv = new Float32Array(n).fill(1);
    this.touch = new Uint8Array(n); // 1 while the particle rests on something this step
    this.lim = new Float64Array(8); // joint-limit scratch (LIM slots)
    this.sticks = []; // { a, b, len, k, mode }
    this.maxSpeed = 0.1; this.still = 0.1; this.asleep = false; this.impact = 0.1;
    this.h = 0.1; // length of the last sub-step (s)
    this.maxSpeed = 0; this.still = 0; this.impact = 0; this.h = 0;
    this.busy = 0;
    this.lying = 0; // s the whole body has been slower than cfg.lieSpeed (down, but not yet asleep)
  }

  stick(a, b, len, k = 1, mode = EQ) {
    const s = { a, b, len, k, mode };
    this.sticks.push(s);
    return s;
  }

  dist(a, b) {
    const p = this.pos;
    return Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
  }

  // velocity (m/s) -> previous positions, for a step of dt (all particles must be given the same dt)
  setVelocity(i, vx, vy, vz, dt) {
    const p = this.pos, q = this.prev, o = i * 3;
    this.h = dt;
    q[o] = p[o] - vx * dt; q[o + 1] = p[o + 1] - vy * dt; q[o + 2] = p[o + 2] - vz * dt;
  }

  wake() { this.asleep = false; this.still = 0; this.lying = 0; }

  // Advance by dt (split into steps of at most cfg.maxStep; faster bodies get shorter steps so they do not
  // tunnel). limits(): optional extra joint limits run inside every iteration.
  step(dt, solids, limits) {
    if (this.asleep || dt <= 0) return;
    const C = this.cfg;
    const fast = this.maxSpeed * C.maxStep > C.tunnel ? 2 : 1;
    const n = Math.min(C.maxSubsteps, Math.max(1, Math.ceil(dt / C.maxStep)) * fast), h = dt / n;
    this.impact = 0.0;
    // position Verlet carries velocity as (pos - prev) per step: rescale it when the step length changes
    if (this.h > 0 && Math.abs(h - this.h) > 1e-9) this._rescale(h / this.h);
    this.h = h;
    for (let i = 0; i < n; i++) this._sub(solids, limits);
    if (this.maxSpeed < C.sleepSpeed) { this.still += dt; if (this.still > C.sleepTime) this.asleep = true; } else this.still = 0;
    // A body that is down but kept creeping (filmed in the real game turning flat on a rubble heap at 1 m/s for
    // more than two seconds, and passed along the heap's boxes) is braked to rest: once it has been slower than
    // lieSpeed with at least lieShare of its particles resting on something for lieTime, its speed eases to
    // nothing over lieEase, then it sleeps.
    if (!(C.lieTime > 0)) return;
    let down = 0;
    for (let i = 0; i < this.n; i++) down += this.touch[i];
    if (this.maxSpeed < C.lieSpeed && down >= this.n * C.lieShare) this.lying += dt; else this.lying = 0;
    if (this.lying > C.lieTime) {
      const k = Math.max(0, 1 - (this.lying - C.lieTime) / C.lieEase);
      this._rescale(k);
      if (k <= 0) this.asleep = true;
    }
  }

  _rescale(k) {
    const p = this.pos, q = this.prev;
    for (let i = 0; i < this.n * 3; i++) q[i] = p[i] - (p[i] - q[i]) * k;
  }

  _sub(solids, limits) {
    const C = this.cfg, p = this.pos, q = this.prev, n = this.n, h = this.h;
    const keep = Math.max(0, 1 - C.drag * h), g = C.gravity * h * h;
    for (let i = 0; i < n; i++) {
      const o = i * 3, k = this.touch[i] ? keep * C.restKeep : keep;
      const vx = (p[o] - q[o]) * k, vy = (p[o + 1] - q[o + 1]) * k, vz = (p[o + 2] - q[o + 2]) * k;
      q[o] = p[o]; q[o + 1] = p[o + 1]; q[o + 2] = p[o + 2];
      p[o] += vx; p[o + 1] += vy - g; p[o + 2] += vz;
      this.touch[i] = 0;
    }
    for (let it = 0; it < C.iterations; it++) {
      this._sticks();
      if (limits) limits();
      this._collide(solids);
    }
    let m = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 3, s = Math.hypot(p[o] - q[o], p[o + 1] - q[o + 1], p[o + 2] - q[o + 2]) / h;
      if (s > m) m = s;
    }
    this.maxSpeed = m;
  }

  _sticks() {
    const p = this.pos, inv = this.inv, S = this.sticks;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      if (s.k <= 0) continue;
      const a = s.a * 3, b = s.b * 3;
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 1e-7) continue;
      if ((s.mode === MIN && d >= s.len) || (s.mode === MAX && d <= s.len)) continue;
      const wa = inv[s.a], wb = inv[s.b], w = wa + wb;
      if (w <= 0) continue;
      const f = ((d - s.len) / d) * s.k / w;
      p[a] += dx * f * wa; p[a + 1] += dy * f * wa; p[a + 2] += dz * f * wa;
      p[b] -= dx * f * wb; p[b + 1] -= dy * f * wb; p[b + 2] -= dz * f * wb;
    }
  }

  // Spheres vs boxes: push out along the contact normal, lose tangential speed to friction, keep no inward speed.
  _collide(solids) {
    const p = this.pos, q = this.prev, C = this.cfg, n = this.n, h = this.h;
    for (let i = 0; i < n; i++) {
      const o = i * 3, r = this.rad[i];
      for (let j = 0; j < solids.length; j++) {
        const c = solids[j], x = p[o], y = p[o + 1], z = p[o + 2];
        if (x + r <= c.minX || x - r >= c.maxX || y + r <= c.minY || y - r >= c.maxY || z + r <= c.minZ || z - r >= c.maxZ) continue;
        const cx = x < c.minX ? c.minX : x > c.maxX ? c.maxX : x;
        const cy = y < c.minY ? c.minY : y > c.maxY ? c.maxY : y;
        const cz = z < c.minZ ? c.minZ : z > c.maxZ ? c.maxZ : z;
        let nx = x - cx, ny = y - cy, nz = z - cz, pen;
        const d2 = nx * nx + ny * ny + nz * nz;
        if (d2 > 1e-10) {
          if (d2 >= r * r) continue;
          const d = Math.sqrt(d2);
          nx /= d; ny /= d; nz /= d; pen = r - d;
        } else {
          // centre inside the box: leave through the nearest face (the way it came in when that is clear)
          const ex = Math.min(x - c.minX, c.maxX - x), ey = Math.min(y - c.minY, c.maxY - y), ez = Math.min(z - c.minZ, c.maxZ - z);
          nx = ny = nz = 0;
          // ... but a centre just under the top of a low box (a step, a piece of a rubble heap) goes up onto it:
          // sent out sideways it lands inside the next box of the heap and is passed along it for ever
          const up = c.maxY - y;
          if (ey <= ex && ey <= ez) { ny = y - c.minY < c.maxY - y ? -1 : 1; pen = ey + r; }
          else if (up <= C.stepUp) { ny = 1; pen = up + r; }
          else if (ex <= ez) { nx = x - c.minX < c.maxX - x ? -1 : 1; pen = ex + r; }
          else { nz = z - c.minZ < c.maxZ - z ? -1 : 1; pen = ez + r; }
        }
        let vx = x - q[o], vy = y - q[o + 1], vz = z - q[o + 2];
        const vn = vx * nx + vy * ny + vz * nz;
        p[o] += nx * pen; p[o + 1] += ny * pen; p[o + 2] += nz * pen;
        if (vn < 0) {
          if (-vn / h > this.impact && ny > 0.5) this.impact = -vn / h;
          vx -= vn * nx; vy -= vn * ny; vz -= vn * nz;
        }
        const f = 1 - C.friction;
        if (vn < 0) { vx *= f; vy *= f; vz *= f; }
        q[o] = p[o] - vx; q[o + 1] = p[o + 1] - vy; q[o + 2] = p[o + 2] - vz;
        if (ny > 0.5) this.touch[i] = 1;
      }
    }
  }
}

// Keep point b on the +dir side of the line a-c by at least min (a hinge that only bends one way):
// moves b (share k) and gives the opposite push to a and c. The axis, the minimum offset and the share are
// in rd.lim (LIM.DX/DY/DZ, LIM.MIN, LIM.K); the push applied is left in LIM.PUSH. Returns true when it moved.
export function hingeSide(rd, a, b, c) {
  const p = rd.pos, lim = rd.lim, A = a * 3, B = b * 3, Cc = c * 3;
  const dx = lim[LIM.DX], dy = lim[LIM.DY], dz = lim[LIM.DZ], min = lim[LIM.MIN];
  const mx = (p[A] + p[Cc]) * 0.5, my = (p[A + 1] + p[Cc + 1]) * 0.5, mz = (p[A + 2] + p[Cc + 2]) * 0.5;
  const s = (p[B] - mx) * dx + (p[B + 1] - my) * dy + (p[B + 2] - mz) * dz;
  if (s >= min) { lim[LIM.PUSH] = 0; return false; }
  const e = (min - s) * lim[LIM.K];
  p[B] += dx * e * 0.66; p[B + 1] += dy * e * 0.66; p[B + 2] += dz * e * 0.66;
  p[A] -= dx * e * 0.33; p[A + 1] -= dy * e * 0.33; p[A + 2] -= dz * e * 0.33;
  p[Cc] -= dx * e * 0.33; p[Cc + 1] -= dy * e * 0.33; p[Cc + 2] -= dz * e * 0.33;
  lim[LIM.PUSH] = e;
  return true;
}

// Push particle i out of the capsule a-b of radius r (limbs against the torso). Only i moves. The radius is
// in rd.lim[LIM.R].
export function capsuleOut(rd, i, a, b) {
  const p = rd.pos, I = i * 3, A = a * 3, B = b * 3, r = rd.lim[LIM.R];
  const ax = p[B] - p[A], ay = p[B + 1] - p[A + 1], az = p[B + 2] - p[A + 2];
  const l2 = ax * ax + ay * ay + az * az;
  let t = l2 > 1e-9 ? ((p[I] - p[A]) * ax + (p[I + 1] - p[A + 1]) * ay + (p[I + 2] - p[A + 2]) * az) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = p[I] - (p[A] + ax * t), dy = p[I + 1] - (p[A + 1] + ay * t), dz = p[I + 2] - (p[A + 2] + az * t);
  const d2 = dx * dx + dy * dy + dz * dz, rr = r + rd.rad[i];
  if (d2 >= rr * rr || d2 < 1e-10) return false;
  const d = Math.sqrt(d2), f = (rr - d) / d;
  p[I] += dx * f; p[I + 1] += dy * f; p[I + 2] += dz * f;
  return true;
}

const POOL = [];

function wakePrime(rd) {
  rd.asleep = false;
  rd.lying = 0;
  rd.still = 0.1;
  rd.impact = 0.1;
  rd.maxSpeed = 0.1;
  rd.h = 0.1;
  rd.still = 0;
  rd.impact = 0;
  rd.maxSpeed = 0;
}

// One ragdoll body per simultaneous corpse. fill() runs only the first time a body is created
// (stick list, radii). Later deaths reuse the same typed arrays and stick objects.
export function acquireRagdoll(n, cfg, fill) {
  for (let i = 0; i < POOL.length; i++) {
    const rd = POOL[i];
    if (rd.busy !== 1 && rd.n === n) {
      rd.busy = 1;
      wakePrime(rd);
      return rd;
    }
  }
  const rd = new Ragdoll(n, cfg);
  if (fill) fill(rd);
  rd.busy = 1;
  wakePrime(rd);
  POOL.push(rd);
  return rd;
}

export function releaseRagdoll(rd) {
  if (!rd) return;
  rd.busy = 0;
}
