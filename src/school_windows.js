// Where the rooms of Hillside School have windows to the open air: every wall of an enterable void that lies
// on its block's shell with lower ground beyond it gets a band of glazing between a sill and a head, split
// round the doors. One list (pure data) feeds the panes drawn inside the rooms (src/school_dress.js) and the
// sunlight the shader lets in through the south-facing ones (src/school_day.js).
import { rectMinus, sidesOf } from './school_shell.js';
import { scGroundY } from './school_site.js';
import { SC_SHELL } from './school_config.js';

const T = SC_SHELL.wall;
export const SC_PANE = 1.35;   // m, spacing of the mullions (on a world grid along the wall)
// Sill and head of a void's window band: halls have a clerestory, rooms a ribbon.
export const bandOf = (v) => (v[3] - v[2] > 6 ? [v[2] + 5.6, v[2] + 7.6] : [v[2] + 1.05, Math.min(v[2] + 2.95, v[3] - 0.3)]);

// -> [{ room, axis, at (inner wall face), shell, n: [nx, nz] outward, p, q (along the wall), y0, y1, hall }]
export function scWindows(blocks) {
  const out = [];
  for (const k of blocks) for (const v of k.voids) {
    if (!v[6] || v[6] === 'door') continue;
    const box = k.box, hall = v[3] - v[2] > 6, [y0, y1] = bandOf(v);
    for (const side of sidesOf(v)) {
      const [nx, nz] = side.out, shell = side.axis === 'z' ? (nz < 0 ? box[4] : box[5]) : (nx < 0 ? box[0] : box[1]);
      if (Math.abs(shell - side.at) > T + 0.01) continue;
      const mid = (side.lo + side.hi) / 2, ox = side.axis === 'z' ? mid : side.at + nx, oz = side.axis === 'z' ? side.at + nz : mid;
      if (scGroundY(ox, oz) > v[2] + 1) continue; // that wall is against the hill
      const doors = k.voids.filter((d) => d[6] === 'door').map((d) => (side.axis === 'z' ? [d[0] - 0.4, d[1] + 0.4, d[4], d[5]] : [d[4] - 0.4, d[5] + 0.4, d[0], d[1]]))
        .filter((d) => Math.abs((d[2] + d[3]) / 2 - shell) < 1).map((d) => [d[0], d[1], 0, 99]);
      for (const [p, q] of rectMinus([side.lo + 0.5, side.hi - 0.5, 0, 1], doors)) {
        if (q - p >= 1) out.push({ room: v[6], axis: side.axis, at: side.at, shell, n: [nx, nz], p, q, y0, y1, hall });
      }
    }
  }
  return out;
}
