// Structure and services on the outside of the three tall blocks of Hillside School (the two teaching blocks
// and the atrium block), which the cladding program alone drew as one flat window module from end to end:
// concrete columns standing proud of the wall at the classroom bays, a projecting slab edge at every upper floor,
// rainwater pipes beside some columns and split-unit condensers on brackets under the upper windows. Drawn only:
// every piece stands less than a body's radius off a wall that already stops the player, or above head height.
import { boxAt } from './school_geo.js';
import { SC_SHELL } from './school_config.js';

// fin: [width, proud]; band: [below the floor line, above it, proud], from floor `from` up; pipe: [size, off the
// wall, bracket spacing]; ac: [w, h, d] of a condenser, its centre below the floor line above the storey it serves.
export const SC_FACADE = { fin: [0.45, 0.22], band: [0.2, 0.08, 0.14], from: 2, pipe: [0.11, 0.04, 1.8], ac: [0.82, 0.56, 0.3], acDrop: 2.75, bay: 7.8 };
const TALL = ['teachW', 'teachE', 'atrium'];
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// The four faces of a block: axis the face runs along, the fixed coordinate, the outward sign, its span.
const faces = ([x0, x1, , , z0, z1]) => [
  { axis: 'x', at: z0, out: -1, lo: x0, hi: x1 }, { axis: 'x', at: z1, out: 1, lo: x0, hi: x1 },
  { axis: 'z', at: x0, out: -1, lo: z0, hi: z1 }, { axis: 'z', at: x1, out: 1, lo: z0, hi: z1 },
];
// Column centres along a face: one inside each corner and one about every bay between.
export function finsOf(f) {
  const [fw] = SC_FACADE.fin, a = f.lo + fw / 2 + 0.05, c = f.hi - fw / 2 - 0.05, n = Math.max(1, Math.round((c - a) / SC_FACADE.bay));
  return Array.from({ length: n + 1 }, (_, i) => a + ((c - a) * i) / n);
}
// The floor lines that get a slab edge: from the second floor up, clear of the parapet.
export function bandsOf([, , y0, y1]) {
  const out = [];
  for (let k = SC_FACADE.from; y0 + k * SC_SHELL.storey < y1 - 1; k++) out.push(y0 + k * SC_SHELL.storey);
  return out;
}

export function buildFacadeRelief(b, P, blocks) {
  const F = SC_FACADE, [fw, fp] = F.fin, [bb, ba, bp] = F.band, [ps, po, pb] = F.pipe, [aw, ah, ad] = F.ac;
  for (const blk of blocks) {
    if (!TALL.includes(blk.key)) continue;
    const [, , y0, y1] = blk.box, floors = bandsOf(blk.box);
    for (const f of faces(blk.box)) {
      // a box on the face: a0..a1 along it, h0..h1 up, standing d0..d1 out of the wall
      const on = (mat, a0, a1, h0, h1, d0, d1) => {
        const t0 = f.at + f.out * d0, t1 = f.at + f.out * d1, lo = Math.min(t0, t1), hi = Math.max(t0, t1);
        if (f.axis === 'x') boxAt(b, mat, a0, h0, lo, a1, h1, hi); else boxAt(b, mat, lo, h0, a0, hi, h1, a1);
      };
      // columns on the long north and south faces only: the end faces carry the corridor doors and the link
      // bridges, and stand over the light wells, where a column would end in the air
      const fins = f.axis === 'x' ? finsOf(f) : [f.lo, f.hi];
      for (const [i, u] of fins.entries()) {
        if (f.axis !== 'x') continue;
        on(P.render, u - fw / 2, u + fw / 2, y0, y1 + 0.02, 0, fp);
        if (hash(u, f.at) > 0.5 && i > 0 && i < fins.length - 1) {   // a rainwater pipe down one side of it, on brackets
          const pu = u + fw / 2 + 0.1;
          on(P.plant, pu, pu + ps, y0 + 3.2, y1 - 0.4, po, po + ps);
          for (let y = y0 + 3.6; y < y1 - 0.5; y += pb) on(P.metalDark, pu - 0.03, pu + ps + 0.03, y, y + 0.04, 0, po + ps + 0.012);
        }
      }
      for (const y of floors) on(P.render, f.lo - bp, f.hi + bp, y - bb, y + ba, 0, bp);
      // condensers under the windows of the storeys above the first: one or two a bay, some bays without
      for (let i = 0; i + 1 < fins.length; i++) for (const [k, y] of floors.entries()) {
        const h = hash(fins[i] + k * 7.3, f.at + y);
        if (h < 0.3) continue;
        const u = fins[i] + (fins[i + 1] - fins[i]) * (0.3 + 0.4 * hash(h, k)), yc = y + SC_SHELL.storey - F.acDrop;
        if (yc + ah > y1 - 0.6) continue;
        on(P.plant, u - aw / 2, u + aw / 2, yc, yc + ah, 0.06, 0.06 + ad);
        on(P.metalDark, u - aw / 2 + 0.07, u - aw / 2 + 0.07 + ah - 0.12, yc + 0.06, yc + ah - 0.06, 0.06 + ad, 0.066 + ad);   // the fan grille
        for (const e of [-1, 1]) on(P.metalDark, u + e * (aw / 2 - 0.09) - 0.02, u + e * (aw / 2 - 0.09) + 0.02, yc - 0.05, yc, 0, 0.08 + ad);   // brackets
      }
    }
  }
}
