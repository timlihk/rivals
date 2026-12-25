// Is there direct sun at a place? One ray toward the sun through the collision world, remembered per cell for a
// few seconds, so every puff of smoke and dust can ask where it is made (src/fx_particles.js, src/fx_fireball.js)
// at the cost of a map lookup. Under an overcast or night sky (no sun power) everything counts as lit: the
// shader then ignores the answer.
import { PARTICLES } from './config_gunfeel.js';

const L = PARTICLES.light;
const _hit = {};

export class SunProbe {
  constructor() { this.cells = new Map(); this.time = 0; this.sun = null; this.physics = null; this.rays = 0; }

  // sun: unit vector toward the sun (or null: no test); physics: { raycast(x, y, z, dx, dy, dz, max, out) }
  set(sun, physics) { this.sun = sun; this.physics = physics; }

  tick(dt) { if (dt > 0) this.time += dt; }

  clear() { this.cells.clear(); }

  // up: m above p to ask at (a tall plume made on shaded ground stands in the sun higher up)
  at(p, up = 0) {
    const s = this.sun, ph = this.physics;
    if (!s || !ph || !ph.raycast || !p || !(s.y > 0.02)) return 1;
    const x = p.x, y = p.y + (up > 0 ? up : 0), z = p.z;
    if (!Number.isFinite(x + y + z)) return 1;
    const key = Math.floor(x / L.cell) * 73856093 ^ Math.floor(y / L.cell) * 19349663 ^ Math.floor(z / L.cell) * 83492791;
    const c = this.cells.get(key);
    if (c && this.time - c.t < L.keep) return c.v;
    if (this.cells.size >= L.cap) this.cells.clear();
    this.rays++;
    const v = ph.raycast(x + s.x * L.lift, y + L.lift, z + s.z * L.lift, s.x, s.y, s.z, L.reach, _hit) ? 0 : 1;
    if (c) { c.t = this.time; c.v = v; } else this.cells.set(key, { t: this.time, v });
    return v;
  }
}
