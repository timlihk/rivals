// The grenade hanging under the spy drone until it is dropped, as airframe parts (src/drone_airframe.js format;
// pure, no THREE): a round fragmentation grenade held at its neck by the release clamp. It is baked and drawn with
// the drone's own material, so it adds no material and no shader program.
// Drone space: nose to -z, +y up. It hangs from the belly behind the gun (which ends at z +0.031) and the ammunition
// box, between the skid struts, its bottom above the soles of the skids (SKID_Y), so the parked drone stands on its
// skids, not on the grenade.
import { PAINT as C } from './config_drone_look.js';
import { box, lathe, tube } from './drone_geo.js';

const X = -0.008, Z = 0.074, BODY_Y = -0.0885, R = 0.0300;

/** The carried frag: release clamp, fuse, body with its marking band, safety lever, pin ring. */
export function bombParts() {
  const at = [X, BODY_Y, Z], ball = Array.from({ length: 11 }, (_, i) => { const a = -Math.PI / 2 + i / 10 * Math.PI * .94; return [Math.max(0, Math.cos(a) * R), Math.sin(a) * R]; });
  const lever = [[.004, -.0475], [.015, -.0490], [.0225, -.0560], [.0280, -.0670], [.0325, -.0800], [.0325, -.0930]].map(([x, y]) => [X + x, y, Z]);
  const pin = Array.from({ length: 11 }, (_, i) => { const a = i / 10 * Math.PI * 2; return [X - .0175 + Math.cos(a) * .0075, -.0590 + Math.sin(a) * .0075, Z + .002]; });
  return [
    { geo: box([.030, .010, .030, .002]), cell: 'alu', tint: C.aluDark, edge: 1.7, at: [X, -.0265, Z] },
    ...[-1, 1].map((s) => ({ geo: box([.022, .024, .004, .0012]), cell: 'alu', tint: C.aluDark, edge: 1.7, at: [X, -.0400, Z + s * .0115], rot: [s * .10, 0, 0] })),
    { geo: lathe(ball, 20), cell: 'nade', fit: true, at },
    { geo: lathe([[.0125, -.0625], [.0125, -.0585], [.0095, -.0570], [.0095, -.0440], [.0080, -.0425], [0, -.0425]], 14), cell: 'steel', tint: C.steelWorn, at: [X, 0, Z] },
    { geo: tube(lever, .0058, 6, .18), cell: 'steel', tint: C.olive, edge: 1.3 },
    { geo: tube(pin, .0009, 5), cell: 'alu', tint: C.alu },
  ];
}
