// Spatial index of the breakable glass for bullet segments: panes and glassware bucketed into CELL-metre
// columns, and a segment cast that reports each one the segment passes through (a slab test on the pane's
// oriented box, src/destruct_glass.js paneSlab; on glassware's axis-aligned box). Glass that collides
// (def.glassCol) is not indexed: physics.solids stops bullets at it as before, and src/destruct.js turns
// the hit into damage through the collider.
import { paneFrame, paneSlab } from './destruct_glass.js';

const CELL = 4;
export const gridKind = (d) => ((d.kind === 'glass' || d.kind === 'glassware') && !d.glassCol) || !!d.boxHit;

export class PaneGrid {
  // defs: destruct objects; glass panes and glassware are indexed (by their id)
  constructor(defs) {
    this.defs = defs;
    this.map = new Map();
    this.count = 0;
    this.stamp = new Int32Array(defs.length);
    this.tick = 0;
    this.ids = new Int32Array(defs.length); this.ts = new Float64Array(defs.length); // results of the last cast
    defs.forEach((d, i) => {
      if (!gridKind(d)) return;
      if (d.kind === 'glass') paneFrame(d);
      this.count++;
      const b = d.box;
      for (let gx = Math.floor(b.minX / CELL); gx <= Math.floor(b.maxX / CELL); gx++) {
        for (let gz = Math.floor(b.minZ / CELL); gz <= Math.floor(b.maxZ / CELL); gz++) {
          const k = gx * 65536 + gz;
          if (!this.map.has(k)) this.map.set(k, []);
          this.map.get(k).push(i);
        }
      }
    });
  }

  // the objects the segment (o + d t, 0 <= t <= maxT, d normalised) crosses: their ids and entry distances
  // in this.ids / this.ts; returns how many
  cast(ox, oy, oz, dx, dy, dz, maxT) {
    let found = 0;
    if (!this.count) return 0;
    const tick = ++this.tick, step = CELL * 0.5;
    const n = Math.max(1, Math.ceil(maxT / step));
    for (let s = 0; s <= n; s++) {
      const t = Math.min(maxT, s * step), x = ox + dx * t, z = oz + dz * t;
      for (let ex = -1; ex <= 1; ex += 2) for (let ez = -1; ez <= 1; ez += 2) {
        const l = this.map.get(Math.floor((x + ex * 0.3) / CELL) * 65536 + Math.floor((z + ez * 0.3) / CELL));
        if (!l) continue;
        for (const i of l) {
          if (this.stamp[i] === tick) continue;
          this.stamp[i] = tick;
          const d = this.defs[i];
          const th = d.kind === 'glass' && d.c ? paneSlab(d, ox, oy, oz, dx, dy, dz, maxT) : slab(d.box, ox, oy, oz, dx, dy, dz, maxT);
          if (th >= 0) { this.ids[found] = i; this.ts[found] = th; found++; }
        }
      }
    }
    return found;
  }
}

// entry distance of a ray into a box within [0, maxT], or -1 (no allocation: runs per bullet segment)
const _r = { t0: 0, t1: 0 };
function axis(lo, hi, o, d) {
  if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
  let a = (lo - o) / d, c = (hi - o) / d;
  if (a > c) { const t = a; a = c; c = t; }
  if (a > _r.t0) _r.t0 = a;
  if (c < _r.t1) _r.t1 = c;
  return _r.t0 <= _r.t1;
}
export function slab(b, ox, oy, oz, dx, dy, dz, maxT) {
  _r.t0 = 0; _r.t1 = maxT;
  if (!axis(b.minX, b.maxX, ox, dx) || !axis(b.minY, b.maxY, oy, dy) || !axis(b.minZ, b.maxZ, oz, dz)) return -1;
  return _r.t0;
}
