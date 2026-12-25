// Fixings and steelwork of Hillside School that the first passes left as bare boxes, drawn only (no solids; each
// piece stands within a few centimetres of a solid that is already there, or overhead):
//   - the two central stairs between solid cheek walls get a tubular handrail on each cheek, carried on brackets
//     with a round wall plate, turned back into the wall at both ends;
//   - the covered court's six posts get a base plate with holding-down bolts on a grout pad, the padded wrap a
//     school puts round a post beside a court (to SC_STEEL.pad above the ground, strapped twice), and a cap plate
//     with stiffeners under the roof; its roof beams get flanges (so they read as rolled sections, not bars),
//     end plates on the walls, cleats where the purlins cross, and rod bracing in the two end bays.
import { beamGeo, cylGeo, place } from './geo.js';
import { boxAt } from './school_geo.js';
import { SC_Y, SC_STAIRS, SC_STAIR, SC_COURT } from './school_config.js';

export const SC_STEEL = { rail: 0.9, off: 0.075, tube: 0.042, bracket: 1.07, pad: 1.8, padT: 0.03, post: 0.25, lining: 0.06, padW: 1.4, saddle: 0.9, padZ: [29.4, 40.6], boardZ: [30.3, 38.9], rim: 3.05, conduit: 0.0125 };
const S = SC_STEEL;

// The handrails of a flight between cheeks: [x centre, bottom z, y0, y1, width].
export function cheekRails(b, P, [x, z, y0, y1, w]) {
  const len = ((y1 - y0) / SC_STAIR.rise) * SC_STAIR.run, ze = z - len, n = Math.max(2, Math.round(len / S.bracket));
  for (const s of [-1, 1]) {
    const wall = x + s * w / 2, sx = wall - s * S.off, lo = Math.min(wall, sx), hi = Math.max(wall, sx);
    b.add(P.rail, beamGeo(sx, y0 + S.rail, z, sx, y1 + S.rail, ze, S.tube, S.tube, 0.012));
    for (const [yy, zz] of [[y0, z], [y1, ze]]) boxAt(b, P.rail, lo, yy + S.rail - S.tube / 2, zz - S.tube / 2, hi, yy + S.rail + S.tube / 2, zz + S.tube / 2); // returns
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, zz = z + (ze - z) * t, yy = y0 + (y1 - y0) * t + S.rail;
      boxAt(b, P.metalDark, lo, yy - 0.075, zz - 0.012, hi, yy - 0.05, zz + 0.012);                                   // arm
      boxAt(b, P.metalDark, sx - 0.012, yy - 0.075, zz - 0.012, sx + 0.012, yy - S.tube / 2, zz + 0.012);             // upstand under the tube
      boxAt(b, P.metalDark, Math.min(wall, wall - s * 0.008), yy - 0.11, zz - 0.045, Math.max(wall, wall - s * 0.008), yy - 0.02, zz + 0.045); // wall plate
    }
  }
}

function courtPosts(b, P) {
  const C = SC_COURT, [wz0, wz1] = C.wallZ, y = SC_Y.court, ry = C.roofY, h = S.post / 2, p = h + S.padT;
  for (const x of [-6, 0, 6]) for (const z of [wz0 - 0.1, wz1 + 0.1]) {
    boxAt(b, P.kerb, x - 0.26, y, z - 0.26, x + 0.26, y + 0.025, z + 0.26);                    // grout pad
    boxAt(b, P.rail, x - 0.22, y + 0.025, z - 0.22, x + 0.22, y + 0.045, z + 0.22);            // base plate
    for (const dx of [-0.18, 0.18]) for (const dz of [-0.18, 0.18]) boxAt(b, P.metalDark, x + dx - 0.016, y + 0.045, z + dz - 0.016, x + dx + 0.016, y + 0.075, z + dz + 0.016);
    boxAt(b, P.mat, x - p, y + 0.09, z - p, x + p, y + S.pad, z + p);                           // the padded wrap
    for (const yy of [0.5, 1.4]) boxAt(b, P.tactile, x - p - 0.004, y + yy, z - p - 0.004, x + p + 0.004, y + yy + 0.05, z + p + 0.004); // straps
    boxAt(b, P.rail, x - 0.2, ry - 0.36, z - 0.2, x + 0.2, ry - 0.34, z + 0.2);                 // cap plate
    for (const dx of [-0.135, 0.135]) boxAt(b, P.rail, x + dx - 0.006, ry - 0.6, z - 0.006, x + dx + 0.006, ry - 0.36, z + 0.006);
  }
}

function courtRoof(b, P) {
  const C = SC_COURT, [wz0, wz1] = C.wallZ, ry = C.roofY, X = C.wallX - 0.2, zs = [];
  for (let z = wz0 + 0.5; z < wz1; z += 2.75) zs.push(z);
  for (const z of zs) {
    boxAt(b, P.rail, -X, ry - 0.36, z - 0.13, X, ry - 0.34, z + 0.13);                           // bottom flange
    for (const s of [-1, 1]) boxAt(b, P.rail, Math.min(s * X, s * (X + 0.02)), ry - 0.44, z - 0.2, Math.max(s * X, s * (X + 0.02)), ry + 0.0, z + 0.2); // end plate on the wall
    for (const x of [-9, -3, 3, 9]) boxAt(b, P.rail, x - 0.09, ry - 0.2, z - 0.1, x + 0.09, ry - 0.14, z + 0.1); // purlin cleats
  }
  for (const [a, c] of [[zs[0], zs[1]], [zs[zs.length - 2], zs[zs.length - 1]]]) for (const [x0, x1] of [[-9, -3], [3, 9]]) {
    b.add(P.rail, beamGeo(x0, ry - 0.17, a, x1, ry - 0.17, c, 0.018));
    b.add(P.rail, beamGeo(x0, ry - 0.19, c, x1, ry - 0.19, a, 0.018));
  }
}

// Under the entrance canopy: the slab hung with a lining of aluminium planks between steel channels (a frame
// round the edge, a spine and ribs), a gutter lip at the front and the wall flashing behind. y: the slab's underside.
export function entranceSoffit(b, P, x0, x1, y, z0, z1) {
  const L = y - SC_STEEL.lining;
  for (let x = x0 + 0.08; x < x1 - 0.09; x += 0.3) boxAt(b, P.soffit0, x + 0.006, L, z0 + 0.08, Math.min(x + 0.294, x1 - 0.08), L + 0.02, z1 - 0.03);   // planks, shadow gaps between
  boxAt(b, P.metalDark, x0 + 0.08, L + 0.02, z0 + 0.08, x1 - 0.08, L + 0.03, z1 - 0.03);                                           // the dark of the void in the gaps
  for (const [a, c, d, e] of [[x0, x1, z0, z0 + 0.08], [x0, x0 + 0.08, z0 + 0.08, z1], [x1 - 0.08, x1, z0 + 0.08, z1]]) boxAt(b, P.rail, a, L - 0.03, d, c, y, e);   // channel frame
  for (const x of [(2 * x0 + x1) / 3, (x0 + 2 * x1) / 3]) boxAt(b, P.rail, x - 0.03, L - 0.012, z0 + 0.08, x + 0.03, L, z1 - 0.03);        // ribs over the plank ends
  boxAt(b, P.rail, x0, L - 0.03, z1 - 0.03, x1, y, z1);                                                                             // wall angle
}

// Impact pads on the gym's west wall under the scoreboard: vinyl-covered panels SC_STEEL.padW wide on a timber
// rail, a gap of shadow between neighbours (drawn only, SC_STEEL.padT off the wall).
export function gymPads(b, P, wx) {
  const S = SC_STEEL;
  const [z0, z1] = S.padZ; // clear of the west door
  for (let z = z0; z < z1 - 0.01; z += S.padW) boxAt(b, P.mat, wx, 0.14, z + 0.008, wx + S.padT + 0.02, 1.94, z + S.padW - 0.008);
  boxAt(b, P.timber, wx, 1.94, z0, wx + 0.03, 2.02, z1);
  boxAt(b, P.metalDark, wx, 0.14, z0, wx + 0.012, 1.94, z1);
  for (const z of S.boardZ) backboard(b, P, wx, z);
}

// A practice backboard on the gym wall: a steel frame SC_STEEL.reach off the wall carrying a white board with its
// target square, the ring at SC_STEEL.rim on a plate, overhead and drawn only.
function backboard(b, P, wx, z) {
  const R = 1.15, y = SC_STEEL.rim, f = wx + R;
  for (const dz of [-0.5, 0.5]) for (const yy of [y + 0.1, y + 0.75]) boxAt(b, P.rail, wx, yy - 0.025, z + dz - 0.025, f, yy + 0.025, z + dz + 0.025);
  for (const dz of [-0.5, 0.5]) b.add(P.rail, beamGeo(wx, y + 1.5, z + dz, f - 0.02, y + 0.78, z + dz, 0.035));
  boxAt(b, P.rail, wx, y + 0.05, z - 0.56, wx + 0.012, y + 0.8, z + 0.56);
  boxAt(b, P.steelIn, f, y - 0.15, z - 0.9, f + 0.035, y + 0.9, z + 0.9);
  const e = f + 0.035, t = 0.025;
  for (const [a, c, d, g] of [[y + 0.15, y + 0.15 + t, -0.295, 0.295], [y + 0.6 - t, y + 0.6, -0.295, 0.295], [y + 0.15, y + 0.6, -0.295, -0.295 + t], [y + 0.15, y + 0.6, 0.295 - t, 0.295]]) boxAt(b, P.metalDark, e, a, z + d, e + 0.003, c, z + g);
  boxAt(b, P.chairA, e, y - 0.06, z - 0.07, e + 0.14, y + 0.012, z + 0.07);
  b.add(P.chairA, place(cylGeo(0.235, 0.235, 0.022, 16, true), e + 0.14 + 0.225, y, z));
}

// Surface wiring of a classroom or lab: conduit from one ceiling fan to the other and on to the west wall, along
// the head of that wall to the north corner and down it to the fans' regulator, saddled every SC_STEEL.saddle.
// v: the room [x0, x1, y0, y1, z0, z1]; fx: the two fans' x, fz their z (src/school_models.js).
export function fanConduit(b, P, [x0, , y0, y1, z0], fx, fz) {
  const r = SC_STEEL.conduit, c = y1 - r - 0.004, wxc = x0 + r + 0.004, zc = z0 + 0.22, sd = SC_STEEL.saddle;
  boxAt(b, P.rail, x0, c - r, fz - r, Math.max(...fx), c + r, fz + r);
  boxAt(b, P.rail, wxc - r, c - r, zc, wxc + r, c + r, fz);
  boxAt(b, P.rail, wxc - r, y0 + 1.5, zc - r, wxc + r, c, zc + r);
  boxAt(b, P.rail, x0, y0 + 1.34, zc - 0.045, x0 + 0.04, y0 + 1.5, zc + 0.045);                       // regulator
  boxAt(b, P.metalDark, x0 + 0.04, y0 + 1.40, zc - 0.018, x0 + 0.052, y0 + 1.44, zc + 0.018);           // its knob
  for (const x of fx) boxAt(b, P.rail, x - 0.045, c - 0.022, fz - 0.045, x + 0.045, y1, fz + 0.045);  // ceiling boxes over the fans
  for (let x = x0 + 0.5; x < Math.max(...fx) - 0.2; x += sd) boxAt(b, P.metalDark, x - 0.012, c - r - 0.003, fz - 0.03, x + 0.012, y1, fz + 0.03);
  for (let y = y0 + 1.8; y < c - 0.2; y += sd) boxAt(b, P.metalDark, x0, y - 0.012, zc - 0.03, wxc + r + 0.003, y + 0.012, zc + 0.03);
}

export function buildSteel(b, P) {
  for (const st of SC_STAIRS) if (st[5]) cheekRails(b, P, st);
  courtPosts(b, P);
  courtRoof(b, P);
}
