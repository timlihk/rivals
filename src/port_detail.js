// GEO-port detail that is not cover (desktop tiers only; the caller skips all of it on tablet and low): dents in
// container sides, flush crane rails in the quays, the ship-to-shore cranes past the ends of the play area.
import { currentVariety } from './port_containers.js';
import { dentPanel } from './port_dent.js';
import { stsCrane } from './port_sts.js';
import { portClutter } from './port_clutter.js';
import { shedDressing } from './port_shed_detail.js';
import { STS, QUAY_RAILS, QUAY_KIT, HIGH_MAST, QUAY_ENDS } from './config_port_geo.js';
import { rodGeo, cylGeo, place, planeGeo } from './geo.js';

function shiftU(geo, du) {
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + du);
}

// Wrap b.add so every fluted panel of a box slides its texture by the box's uShift, and the long side of a box
// that drew a dent is rebuilt dented before it is batched.
export function installDents(b) {
  const add = b.add.bind(b), seen = new WeakMap();
  b.add = (mat, geo) => {
    const v = currentVariety();
    if (v && v.uShift && geo.userData && geo.userData.flutedWidth) shiftU(geo, v.uShift);
    if (v && v.dent && geo.userData && geo.userData.flutedWidth > 4) {
      const k = (seen.get(v) || 0) + 1;
      seen.set(v, k);
      if (k === (v.dent.side > 0 ? 2 : 1)) return add(mat, dentPanel(geo, v.dent));
    }
    return add(mat, geo);
  };
}

// Crane rails set flush in both quays: a steel head in a dark slot, the full length of the quay.
function quayRails(b, M) {
  const R = QUAY_RAILS, slot = M.paint(0.2, 0.2, 0.19);
  const rail = (x0, x1, z) => {
    const o = { collide: false }, cx = (x0 + x1) / 2, len = x1 - x0;
    b.box(slot, cx, 0.004, z, len, 0.008, R.slot, o);
    b.box(M.steel, cx, 0.009, z, len, 0.006, R.head, o);
  };
  for (const s of [-1, 1]) {
    rail(R.x0, R.x1, s * R.water);
    rail(R.fence, R.x1, s * R.land);
    rail(R.x0, -R.fence, s * R.land);
  }
}

// Quay edge kit: a worn yellow line on the capping beam and steel ladders down the face to the water.
function quayKit(b, M) {
  const Q = QUAY_KIT, o = { collide: false }, yel = M.paint(...Q.edgeColour), len = Q.x1 - Q.x0;
  for (const s of [-1, 1]) {
    const z = s * Q.edgeZ;
    b.box(yel, 0, 0.242, z - s * 0.25, len, 0.004, 0.46, o);
    for (const x0 of Q.ladders) {
      const x = s * x0, zf = z + s * 0.86;
      for (const e of [-0.22, 0.22]) b.box(M.steel, x + e, -1.0, zf, 0.06, 2.3, 0.06, o);
      for (let y = -1.95; y < 0.1; y += 0.3) b.box(M.steel, x, y, zf, 0.44, 0.03, 0.03, o);
      for (const e of [-0.22, 0.22]) b.add(M.steel, rodGeo(x + e, 0.24, z - s * 0.3, x + e, 0.9, z + s * 0.3, 0.022, 5)); // grab hoop
    }
  }
}

// Floodlight high masts on the landside, past the fence: a tapered pole and a ring of lamps at the top.
function highMast(b, M, x, z) {
  const H = HIGH_MAST, o = { collide: false };
  b.add(M.steel, place(cylGeo(H.rTop, H.rBase, H.h, 12), x, H.h / 2, z));
  b.add(M.steel, place(cylGeo(H.rBase * 1.6, H.rBase * 1.6, 0.5, 12), x, 0.25, z));
  b.add(M.steel, place(cylGeo(H.ring, H.ring, 0.25, 16, true), x, H.h - 0.4, z));
  for (let i = 0; i < H.lamps; i++) {
    const a = (i / H.lamps) * Math.PI * 2, lx = x + Math.cos(a) * H.ring, lz = z + Math.sin(a) * H.ring;
    b.box(M.steel, lx, H.h - 0.1, lz, 0.7, 0.5, 0.25, { ...o, ry: -a + Math.PI / 2 });
    b.box(M.lampOff, lx, H.h - 0.36, lz, 0.6, 0.03, 0.2, { ...o, ry: -a + Math.PI / 2 });
  }
  b.box(M.steel, x, H.h + 0.6, z, 0.06, 1.2, 0.06, o);
}

// The quay and its slab carried on past the ends of the play area, under the ship-to-shore cranes and the sheds
// (visual only: nobody can go there).
function quayEnds(b, M) {
  const E = QUAY_ENDS, o = { collide: false };
  for (const s of [-1, 1]) {
    const x0 = s * E.from, x1 = s * E.to, cx = (x0 + x1) / 2, len = Math.abs(x1 - x0);
    b.add(M.floor, place(planeGeo(len, 2 * E.z, cx, 0), cx, 0, 0));
    for (const zs of [-1, 1]) b.box(M.wall, s * (E.faceFrom + E.to) / 2, -2.2, zs * (E.z - 0.2), E.to - E.faceFrom, 4.6, 0.8, o);
  }
}

export function portDetail(b, M) {
  quayEnds(b, M);
  for (const [x, z] of HIGH_MAST.at) highMast(b, M, x, z);
  quayRails(b, M);
  quayKit(b, M);
  for (const crane of STS.cranes) stsCrane(b, M, crane);
  shedDressing(b, M, 0, 0);
  portClutter(b, M, 1);
  portClutter(b, M, -1);
}
