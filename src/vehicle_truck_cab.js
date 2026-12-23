// Cab-over cab of the box truck: lofted up from rounded plan rings (radiused front corners, raked
// windscreen rolling into the roof), glass set into rubber seals on dark backing, doors with shut
// lines and handles, grille with slats in a surround, a bumper with recessed dark-lens lamps and
// indicators, arch flares over the front wheels, steps, mirrors on tubular arms, wipers, roof
// markers, sun visor and an interior (seats, dash, steering wheel) behind the glass.
import * as THREE from 'three';
import { vgeo } from './vehicle_mesh.js';
import { ringLoft, rbox, tube, bend, archGuard, edgeFromNormals, plateSweep, area2 } from './vehicle_heavy_geo.js';
import { trim, lens } from './vehicle_heavy_wear.js';
import { W, TR, AX, CAB0, CABY, ROOF, frontX } from './vehicle_truck_dims.js';

const BELT = 1.5, WTOP = 2.22, RF = 0.2, RR = 0.06, BPIL = CAB0 + 0.55;
const halfW = (y) => W / 2 - 0.04 - (y > BELT ? (y - BELT) * 0.03 : 0);

function ring(y, d, near) {
  const xf0 = frontX(y) - d, xr = CAB0 + d, hw = halfW(y) - d, pts = [], tags = [], na = near ? 4 : 1, nw = near ? 6 : 1;
  // the windscreen bows forward in plan; the grille face below stays flat
  const bow = Math.min(1, Math.max(0, (y - 1.3) / 0.3)) * 0.06, bx = (z) => xf0 - bow * (z / hw) ** 2, xf = bx(hw - RF) + 0;
  const arc = (cx, cz, a0, r, tag) => { for (let k = 0; k < na; k++) { const a = a0 + (k / na) * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); tags.push(tag); } };
  for (let k = 0; k < nw; k++) { const z = -hw + RF + (2 * hw - 2 * RF) * k / nw; pts.push([bx(z), z]); tags.push('ws'); } // front (windscreen)
  arc(xf - RF, hw - RF, 0, RF, 'pillar');
  const side = (s) => {                                                                             // side: window ahead of the B pillar
    const xa = xf - RF, n = near ? 3 : 1, z = s * hw;
    const xs = s > 0 ? [xa, ...Array.from({ length: n - 1 }, (_, k) => xa - (xa - BPIL) * (k + 1) / n), BPIL] : [xr + RR, BPIL, ...Array.from({ length: n - 1 }, (_, k) => BPIL + (xa - BPIL) * (k + 1) / n)];
    xs.forEach((x, k) => { pts.push([x, z]); tags.push(s > 0 ? (k < n ? 'side' : 'pillar') : (k === 0 ? 'pillar' : 'side')); });
  };
  side(1); arc(xr + RR, hw - RR, Math.PI / 2, RR, 'pillar');
  pts.push([xr, hw - RR]); tags.push('pillar');                                                    // rear wall
  arc(xr + RR, -hw + RR, Math.PI, RR, 'pillar');
  side(-1); arc(xf - RF, -hw + RF, Math.PI * 1.5, RF, 'pillar');
  return [pts.map(([x, z]) => [x, y, z]), tags];
}

export function truckCab(c) {
  const { P, near } = c;
  const lv = near ? [[CABY, 0], [1.2, 0], [1.42, 0], [BELT, 0], [1.86, 0], [WTOP, 0], [2.32, 0], [2.42, 0.02], [2.47, 0.06], [ROOF, 0.13]]
    : [[CABY, 0], [BELT, 0], [WTOP, 0], [2.42, 0.03], [ROOF, 0.13]];
  const rings = lv.map(([y, d]) => ring(y, d, near)), tags = rings[0][1];
  const g0 = lv.findIndex(([y]) => y === BELT), g1 = lv.findIndex(([y]) => y === WTOP);
  const parts = ringLoft(rings.map((r) => r[0]), (i, j) => (i >= g0 && i < g1 && (tags[j] === 'ws' || tags[j] === 'side') ? 'glass' : 'paint'), 0.02);
  c.cab(edgeFromNormals(parts.paint, 2));
  if (!near) { trim(P, parts.glass, 'gloss'); front(c, false); return; }
  P.glass.push(vgeo(parts.glass, [0.05, 0.06, 0.065], [0, 0.08, 0]));
  trim(P, parts.seal, 'seal');
  front(c, true); doors(c); fittings(c); interior(c);
}

// Grille, bumper, lamps, plate, arch flares.
function front(c, near) {
  const P = c.P, fx = frontX(1.0);
  trim(P, rbox(0.03, 0.34, 1.5, fx + 0.012, 1.2, 0, 0, 0), 'grilleBack');
  trim(P, rbox(0.24, 0.36, W - 0.06, fx - 0.05, 0.6, 0, near ? 0.04 : 0, 0), 'bumper');              // bumper
  c.cab(rbox(0.16, 0.22, W - 0.5, fx - 0.08, 0.89, 0, near ? 0.02 : 0, near ? 2 : 0));              // valance under the grille
  for (const s of [-1, 1]) {
    trim(P, rbox(0.03, 0.14, 0.34, fx + 0.065, 0.66, s * 0.82, 0, 0), near ? 'grilleBack' : 'lensClear'); // lamp recess
    if (near) {
      trim(P, rbox(0.01, 0.12, 0.32, fx + 0.07, 0.66, s * 0.82, 0, 0), 'reflector');
      for (const dz of [-0.07, 0.07]) trim(P, new THREE.CylinderGeometry(0.04, 0.045, 0.02, 10).rotateZ(Math.PI / 2).translate(fx + 0.08, 0.66, s * 0.82 + dz), 'black'); // projector bezels
      lens(P, rbox(0.012, 0.12, 0.32, fx + 0.092, 0.66, s * 0.82, 0, 0));
      trim(P, rbox(0.014, 0.06, 0.12, fx + 0.075, 0.66, s * 1.07, 0, 0), 'lensAmber');
      trim(P, rbox(0.02, 0.06, 0.1, fx + 0.072, 0.5, s * 0.82, 0, 0), 'reflector');               // fog lamp
      lens(P, rbox(0.01, 0.06, 0.1, fx + 0.086, 0.5, s * 0.82, 0, 0));
      const fl = archGuard(TR + 0.07, 0.36, 0.25, Math.PI - 0.25, 0.015, 9); fl.translate(AX[0], TR, s * (W / 2 - 0.2)); trim(P, fl, 'black');
      trim(P, rbox(0.24, 0.06, 0.4, CAB0, 0.42, s * (W / 2 - 0.24), 0, 0), 'tread');             // steps
      trim(P, rbox(0.24, 0.05, 0.4, CAB0, 0.74, s * (W / 2 - 0.24), 0, 0), 'tread');
      trim(P, rbox(0.03, 0.42, 0.03, CAB0 - 0.1, 0.6, s * (W / 2 - 0.08), 0.008, 0), 'black');        // step hanger
    }
  }
  if (!near) return;
  for (let k = 0; k < 5; k++) c.cab(rbox(0.035, 0.03, 1.46, fx + 0.03, 1.06 + k * 0.07, 0, 0.01, 0)); // grille slats
  for (const s of [-1, 1]) c.cab(rbox(0.05, 0.4, 0.06, fx + 0.03, 1.2, s * 0.78, 0.012, 0));       // surround
  for (const y of [0.99, 1.41]) c.cab(rbox(0.05, 0.04, 1.62, fx + 0.03, y, 0, 0.012, 0));
  trim(P, rbox(0.012, 0.13, 0.54, fx + 0.072, 0.58, 0, 0, 0), 'black');                            // plate recess
}

function doors(c) {
  const P = c.P;
  for (const s of [-1, 1]) {
    const z = s * (halfW(1.2) + 0.002), xa = frontX(1.2) - RF - 0.02, f = (w, h, x, y, zz = z) => trim(P, rbox(w, h, 0.005, x, y, zz, 0, 0), 'seal');
    f(0.008, WTOP - CABY - 0.08, BPIL + 0.03, (WTOP + CABY) / 2 + 0.02); f(0.008, BELT - CABY - 0.08, xa, (BELT + CABY) / 2 + 0.02);
    f(xa - BPIL - 0.03, 0.008, (xa + BPIL) / 2 + 0.015, CABY + 0.05);
    trim(P, rbox(0.16, 0.035, 0.03, BPIL + 0.2, 1.4, z + s * 0.012, 0.008, 0), 'black');             // handle
    trim(P, rbox(0.04, 0.025, 0.01, BPIL + 0.12, 1.4, z + s * 0.005, 0, 0), 'chrome');
    // mirror arm from the A pillar to a tall head ahead of the door, plus a wide-angle mirror
    const ax = frontX(1.9) - 0.12, az = s * (halfW(1.9) - 0.02);
    trim(P, tube(bend([[ax, 2.1, az], [ax + 0.1, 2.12, az], [ax + 0.12, 2.0, az]], 0.04, 2), 0.013, 6), 'dark');
    trim(P, tube(bend([[ax - 0.02, 1.62, az], [ax + 0.1, 1.62, az], [ax + 0.12, 1.7, az]], 0.04, 2), 0.013, 6), 'dark');
    trim(P, rbox(0.07, 0.36, 0.14, ax + 0.14, 1.84, az, 0.025, 0), 'black');
    trim(P, rbox(0.006, 0.32, 0.11, ax + 0.104, 1.84, az, 0, 0), 'chrome');
    trim(P, rbox(0.06, 0.16, 0.14, ax + 0.14, 1.6, az, 0.02, 0), 'black');
  }
}

function fittings(c) {
  const P = c.P, yv = WTOP + 0.06;
  trim(P, rbox(0.1, 0.04, W - 0.4, frontX(yv) + 0.04, yv, 0, 0.01, 0), 'black');                    // sun visor
  for (const dz of [-0.36, 0.5]) {                                                                   // parked wipers
    const w = rbox(0.012, 0.012, 0.66, frontX(BELT + 0.04) + 0.02, BELT + 0.04, dz, 0, 0); trim(P, w, 'black');
    trim(P, rbox(0.03, 0.03, 0.03, frontX(BELT + 0.03) + 0.015, BELT + 0.03, dz + 0.3, 0.008, 0), 'black');
  }
  for (const dz of [-0.3, 0, 0.3]) trim(P, rbox(0.03, 0.04, 0.09, frontX(2.43) - 0.0, 2.43, dz, 0, 0), 'marker'); // roof markers
  // roof wind deflector rising from the cab roof to the box top
  const hw = halfW(2.45) - 0.18, xs = [CAB0 + 0.02, CAB0 + 0.35, CAB0 + 0.65];
  const sec = (i) => { const t = 2.585 - i * 0.04, q = [[hw, ROOF - 0.03], [hw, t], [-hw, t], [-hw, ROOF - 0.03]]; return area2(q) > 0 ? q : q.reverse(); };
  for (const g of plateSweep(xs, sec, 2)) c.cab(g);
}

function interior(c) {
  const P = c.P, xs = CAB0 + 0.45;
  const li = rbox(frontX(1.8) - CAB0 - 0.12, ROOF - CABY - 0.1, W - 0.16, (frontX(1.8) + CAB0) / 2, (ROOF + CABY) / 2, 0, 0, 0);
  const ix = li.index.array; for (let t = 0; t < ix.length; t += 3) { const k = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = k; }
  const nn = li.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i));
  trim(P, li, 'linerDark');
  for (const z of [-0.55, 0.5]) {
    trim(P, rbox(0.45, 0.12, 0.48, xs, 1.48, z, 0.04, 0), 'fabric');
    const b = rbox(0.12, 0.62, 0.48, 0, 0.3, 0, 0.04, 0); b.rotateZ(-0.15); b.translate(xs - 0.24, 1.52, z); trim(P, b, 'fabric');
  }
  trim(P, rbox(0.34, 0.3, W - 0.3, frontX(1.5) - 0.24, 1.42, 0, 0.04, 0), 'dash');
  const sw = new THREE.TorusGeometry(0.2, 0.018, 4, 14); sw.rotateY(Math.PI / 2); sw.rotateZ(0.9); sw.translate(frontX(1.6) - 0.5, 1.68, -0.55); trim(P, sw, 'black');
}
