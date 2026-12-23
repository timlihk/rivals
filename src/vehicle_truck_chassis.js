// Box truck running gear (truck space): ladder frame, leaf-sprung axles with a differential and a
// prop shaft, fuel tank with straps and cap (left), battery box and air tanks (right), aluminium
// side underrun guards, the rear underrun bar on brackets with tail lamp clusters, plate and red /
// white chevrons, two-skinned mudguards over the rear duals, mud flaps behind each axle, an exhaust,
// and commercial steel wheels (props_wheels.js 'truck', inner duals at the mid level).
import * as THREE from 'three';
import { rbox, tube, archGuard } from './vehicle_heavy_geo.js';
import { trim, oilStain } from './vehicle_heavy_wear.js';
import { decalQuad, decalStrip } from './vehicle_decals.js';
import { wheelParts } from './props_wheels.js';
import { W, TR, TW, AX, BOX0 } from './vehicle_truck_dims.js';

const cylX = (r, len, seg, x, y, z) => { const g = new THREE.CylinderGeometry(r, r, len, seg, 1); g.rotateZ(Math.PI / 2); return g.translate(x, y, z); };
const OFF = 0.004;

function frame(c, near) {
  for (const s of [-1, 1]) trim(c.P, rbox(5.7, 0.22, 0.08, -0.15, 0.78, s * 0.42, near ? 0.01 : 0, 0), 'chassis');
  for (const x of [-2.6, -1.4, -0.4, 1.0, 2.5]) trim(c.P, rbox(0.1, 0.16, 0.8, x, 0.78, 0, 0, 0), 'chassis');
  for (const x of [-2.6, -0.4, 1.0]) trim(c.P, rbox(0.12, 0.12, 0.84, x, 0.95, 0, 0, 0), 'chassis');   // body subframe bearers
  trim(c.P, cylX(0.12, 0.3, near ? 10 : 6, AX[1], TR, 0).rotateY(0), 'chassisMud');
  trim(c.P, rbox(0.3, 0.3, 0.42, AX[1], TR, 0, near ? 0.04 : 0, 0), 'chassisMud');                   // differential
  const ax = new THREE.CylinderGeometry(0.07, 0.07, W - 0.5, near ? 8 : 5, 1); ax.rotateX(Math.PI / 2); ax.translate(AX[1], TR, 0); trim(c.P, ax, 'chassisMud');
  trim(c.P, rbox(0.1, 0.1, W - 0.5, AX[0], TR, 0, 0, 0), 'chassisMud');                                // front beam
  if (!near) return;
  for (const s of [-1, 1]) for (const a of AX) for (let k = 0; k < 3; k++)                            // leaf springs
    trim(c.P, rbox(1.1 - k * 0.25, 0.025, 0.07, a, TR + 0.1 + k * 0.028, s * 0.42, 0, 0), 'chassisMud');
  trim(c.P, tube([[1.6, 0.62, 0], [AX[1] + 0.2, TR + 0.02, 0]], 0.04, 6, true), 'chassisMud');         // prop shaft
}

function tanks(c) {
  const P = c.P;
  trim(P, cylX(0.24, 0.95, 16, 0.3, 0.6, -0.86), 'alu');                                               // fuel tank
  for (const dx of [-0.3, 0.3]) { const st = new THREE.CylinderGeometry(0.248, 0.248, 0.04, 16, 1, true); st.rotateZ(Math.PI / 2); st.translate(0.3 + dx, 0.6, -0.86); trim(P, st, 'black'); }
  trim(P, new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10).translate(0.62, 0.86, -0.86), 'black');      // cap
  oilStain(P, 0.62, 0.84, -0.86 - 0.235, '-z', 0.14, 0.2, 5);                                          // diesel spill
  trim(P, rbox(0.12, 0.34, 0.1, 0.3, 0.68, -0.5, 0, 0), 'chassis');                                     // bracket
  trim(P, rbox(0.55, 0.32, 0.38, 0.45, 0.62, 0.84, 0.015, 0), 'black');                                 // battery box
  trim(P, rbox(0.57, 0.02, 0.4, 0.45, 0.79, 0.84, 0, 0), 'dark');
  for (const dz of [0.5, 0.75]) trim(P, cylX(0.09, 0.6, 10, -0.35, 0.55, dz), 'steel');                // air tanks
  trim(P, cylX(0.11, 0.42, 10, 1.25, 0.5, 0.75), 'steel');                                              // silencer
  trim(P, tube([[1.04, 0.5, 0.75], [0.95, 0.42, 0.85], [0.95, 0.3, 0.9]], 0.035, 6, true), 'rust');
}

function guards(c, near) {
  const P = c.P;
  for (const s of [-1, 1]) {
    const z = s * (W / 2 - 0.05);
    for (const y of [0.56, 0.82]) trim(P, rbox(AX[0] - AX[1] - 1.2, 0.07, 0.03, (AX[0] + AX[1]) / 2 + 0.05, y, z, near ? 0.008 : 0, 0), 'aluDull');
    if (!near) continue;
    for (const x of [-0.6, 0.6, 1.4]) trim(P, rbox(0.04, 0.34, 0.06, x, 0.72, z - s * 0.03, 0, 0), 'chassis');
    const mg = archGuard(TR + 0.06, 0.7, 0.3, Math.PI - 0.3, 0.014, 10);                                // two-skinned rear guard
    mg.translate(AX[1], TR, s * (W / 2 - 0.37)); trim(P, mg, 'black');
    trim(P, rbox(0.03, 0.42, 0.62, AX[1] - TR - 0.12, 0.42, s * (W / 2 - 0.37), 0, 0), 'flap');        // flaps
    trim(P, rbox(0.03, 0.36, 0.3, AX[0] - TR - 0.1, 0.48, s * (W / 2 - 0.2), 0, 0), 'flap');
  }
  // rear underrun bar on brackets, tail lamp clusters and plate
  const bx = BOX0 + 0.07;
  c.steel(rbox(0.1, 0.12, W - 0.24, bx, 0.48, 0, near ? 0.015 : 0, near ? 2 : 0));
  for (const s of [-1, 1]) {
    c.steel(rbox(0.08, 0.36, 0.08, bx + 0.08, 0.68, s * 0.42, 0.01, 0));
    trim(P, rbox(0.05, 0.12, 0.42, bx - 0.02, 0.66, s * 0.8, near ? 0.01 : 0, 0), 'black');            // lamp body
    if (!near) continue;
    trim(P, rbox(0.01, 0.1, 0.16, bx - 0.05, 0.66, s * 0.9, 0, 0), 'lensRed');
    trim(P, rbox(0.01, 0.1, 0.1, bx - 0.05, 0.66, s * 0.76, 0, 0), 'lensAmber');
    trim(P, rbox(0.01, 0.1, 0.08, bx - 0.05, 0.66, s * 0.66, 0, 0), 'lensClear');
    for (const q of decalStrip('chevronRed', 0.42, 0.1)) { q.rotateY(-Math.PI / 2); q.translate(bx - 0.05 - OFF, 0.48, s * 0.82); P.plate.push(q); }
  }
  if (near) { const pl = decalQuad('plate' + (c.plate ?? 0), 0.52, 0.12); pl.rotateY(-Math.PI / 2); pl.translate(bx - 0.05 - OFF, 0.48, 0); P.plate.push(pl); }
}

function wheels(c) {
  const lod = c.near ? 'near' : 'far', o = (s, l) => ({ r: TR, w: TW, side: s, lod: l, style: 'truck', dirt: 0.6 });
  for (const s of [-1, 1]) {
    wheelParts(c.P, AX[0], TR, s * (W / 2 - TW / 2 - 0.05), o(s, lod));
    wheelParts(c.P, AX[1], TR, s * (W / 2 - TW / 2 - 0.05), o(s, lod));
    wheelParts(c.P, AX[1], TR, s * (W / 2 - TW * 1.5 - 0.07), o(s, c.near ? 'mid' : 'far'));
  }
}

export function truckChassis(c) {
  frame(c, c.near); if (c.near) tanks(c); guards(c, c.near); wheels(c);
}
