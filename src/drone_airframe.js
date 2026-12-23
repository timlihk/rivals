// The spy drone's airframe as data (pure: no THREE): a folding military quadcopter of the span SPECIALS_FX gives.
// A faceted moulded hull with the battery slid into its back, four folding carbon arms on hinge knuckles, outrunner
// motors, a day / thermal camera head on a two-axis gimbal at the nose, two tube skids, and the light gun
// (src/drone_gun_model.js). Metres, the drone's frame: nose to -z, up +y, right +x.
// A part: {geo, cell, tint, fit?, edge?, team?, at?, rot?} (src/drone_geo.js builders, src/drone_bake.js).
import { SPECIALS_FX as F } from './config_specials.js';
import { PAINT as C } from './config_drone_look.js';
import { box, lathe, loft, loftEnds, ring, tube } from './drone_geo.js';
import { gunParts } from './drone_gun_model.js';

export const ARM_HUB = F.droneSize / 2 - F.droneRotor; // centre to a motor axis along x and z (m)
export const PROP_Y = 0.052;                             // height of the rotor discs above the centre (m)
export const LAMP_Y = -0.006;                            // nav lights: under each motor (m)
export const SKID_Y = -0.1255;                           // the soles of the skids: a parked drone stands on them (m)

const HINGE = [0.05, 0.004, 0.082]; // an arm's hinge pin (mirrored to the four corners)
const FWD = [-Math.PI / 2, 0, 0], RIGHT = [0, 0, -Math.PI / 2];
const SIDES = [-1, 1], CORNERS = SIDES.flatMap((x) => SIDES.map((z) => [x, z]));

// Hull stations from the nose back: z, half widths (bottom, waist, top), heights (bottom, waist low, waist high, top).
const HULL = [
  [-.140, .022, .029, .021, .001, .008, .018, .027], [-.134, .028, .036, .026, -.006, .005, .021, .034],
  [-.108, .036, .046, .031, -.016, -.001, .024, .044], [-.074, .042, .053, .035, -.022, -.006, .025, .050],
  [-.020, .044, .055, .037, -.022, -.006, .025, .052], [.040, .044, .055, .037, -.022, -.006, .025, .052],
  [.084, .042, .053, .036, -.022, -.006, .025, .050], [.118, .036, .047, .033, -.017, -.002, .025, .046],
  [.136, .030, .040, .029, -.010, .003, .023, .040], [.141, .024, .033, .024, -.005, .007, .020, .034],
];

function hull() {
  const rings = HULL.map(([z, wb, w, wt, yb, y0, y1, yt]) => ring(z, [[wb, yb], [w, y0], [w, y1], [wt, yt]], 0.0035));
  return [
    { geo: loft(rings, false), cell: 'shell', fit: true },
    { geo: loftEnds(rings), cell: 'paint', tint: C.shell },
    // identification panels: both flanks and the belly, seen from the ground
    ...SIDES.map((s) => ({ geo: box([.0022, .015, .040, .0008]), cell: 'mark', team: true, at: [s * .0555, .0095, -.008] })),
    { geo: box([.056, .0022, .030, .0008]), cell: 'mark', team: true, at: [0, -.0198, .101], rot: [-.147, 0, 0] },
    // forward obstacle sensors: two small lenses in one dark bar across the brow
    { geo: box([.050, .0035, .0115, .0014]), cell: 'poly', tint: C.poly, edge: 1.4, at: [0, .0392, -.1215], rot: [-.365, 0, 0] },
    ...SIDES.map((s) => ({ geo: lathe([[.0036, 0], [.0036, .0008], [.0020, .0013], [0, .0015]], 10, 'radial'), cell: 'lens', fit: true, at: [s * .0185, .0407, -.1221], rot: [-.365, 0, 0] })),
    // satellite receiver puck, cooling fins on the tail, folded blade antennas
    { geo: lathe([[.018, 0], [.018, .006], [.0155, .0085], [0, .0095]], 18), cell: 'poly', tint: C.poly, at: [0, .0505, -.062] },
    { geo: box([.046, .017, .006, .0012]), cell: 'fins', tint: C.aluDark, fit: true, at: [0, .0135, .1425] },
    ...SIDES.flatMap((s) => [
      { geo: lathe([[.0055, -.006], [.0055, .006], [.0045, .0072], [0, .0072]], 10), cell: 'alu', tint: C.aluDark, at: [s * .034, .034, .122], rot: RIGHT },
      { geo: box([.0032, .056, .0115, .0012]), cell: 'poly', tint: C.poly, edge: 1.5, at: [s * .044, .060, .136], rot: [.42, 0, -s * .22] },
    ]),
  ];
}

function battery() {
  const z = .036;
  return [
    { geo: box([.064, .008, .128, .002]), cell: 'poly', tint: C.poly, at: [0, .053, z] },
    { geo: box([.060, .029, .124, .0055]), cell: 'poly', tint: C.poly, edge: 1.45, at: [0, .0695, z] },
    { geo: box([.046, .0012, .110]), cell: 'batt', fit: true, at: [0, .0842, z] },
    ...SIDES.flatMap((s) => [-.030, -.018, -.006, .006, .018, .030].map((d) => ({ geo: box([.0025, .017, .0055]), cell: 'poly', tint: C.poly, at: [s * .0306, .069, z + d] }))),
    // release latch at the front, with its pull tab in the team's colour
    { geo: box([.030, .013, .011, .002]), cell: 'alu', tint: C.aluDark, edge: 1.6, at: [0, .0635, z - .067] },
    { geo: box([.020, .003, .013, .001]), cell: 'mark', team: true, at: [0, .0715, z - .066], rot: [.12, 0, 0] },
  ];
}

// Day and thermal cameras with a laser rangefinder, on a yoke under the nose.
function gimbal() {
  const [y, z] = [-.021, -.160], front = z - .019;
  const window = (x, dy, r, cell) => [
    { geo: lathe([[r + .0022, 0], [r + .0022, .004], [r + .0008, .0052], [r, .0042], [r, .002]], 16), cell: 'alu', tint: C.aluDark, edge: 1.5, at: [x, y + dy, front + .001], rot: FWD },
    { geo: lathe([[r, .002], [r * .7, .0034], [r * .35, .0041], [0, .0043]], 16, 'radial'), cell, fit: true, at: [x, y + dy, front + .001], rot: FWD },
  ];
  return [
    { geo: lathe([[.013, -.006], [.015, -.004], [.015, .008], [.012, .010]], 16), cell: 'alu', tint: C.aluDark, at: [0, .003, -.150] },
    { geo: box([.066, .007, .018, .002]), cell: 'paint', tint: C.shell, edge: 1.25, at: [0, .0045, z + .003] },
    ...SIDES.flatMap((s) => [
      { geo: box([.006, .034, .020, .002]), cell: 'paint', tint: C.shell, edge: 1.25, at: [s * .0305, -.0105, z + .003] },
      { geo: lathe([[.0095, 0], [.0095, .003], [.0075, .0045], [0, .0045]], 14), cell: 'alu', tint: C.aluDark, at: [s * .0330, y, z + .003], rot: [0, 0, -s * Math.PI / 2] },
    ]),
    { geo: box([.050, .040, .037, .006]), cell: 'poly', tint: C.poly, edge: 1.4, at: [0, y, z] },
    { geo: box([.039, .029, .0015, .0005]), cell: 'alu', tint: C.aluDark, at: [0, y, front - .0004] },
    ...window(-.0085, .001, .0105, 'lens'), ...window(.0135, .0075, .0062, 'irLens'), ...window(.0135, -.0085, .0040, 'lens'),
    { geo: tube([[.012, .001, -.128], [.018, -.012, -.130], [.014, -.018, -.139], [.010, -.018, -.146]], .0018, 6), cell: 'rubber', tint: C.cable },
  ];
}

function arm(x, z) {
  const hx = x * HINGE[0], hz = z * HINGE[2], mx = x * ARM_HUB, mz = z * ARM_HUB, y = HINGE[1];
  const L = Math.hypot(mx - hx, mz - hz), yaw = Math.atan2(mx - hx, mz - hz), dir = [Math.sin(yaw), Math.cos(yaw)];
  const on = (d, dy = 0) => [hx + dir[0] * d, y + dy, hz + dir[1] * d], rot = [0, yaw, 0];
  // the section of the arm, a flat octagon: half width, half height
  const sec = (d, w, h) => ring(d, [[w * .62, -h], [w, -h * .3], [w, h * .3], [w * .62, h]], .0015);
  return [
    { geo: loft([sec(0, .0115, .0088), sec(L * .5, .0100, .0076), sec(L, .0085, .0066)]), cell: 'carbon', tint: C.carbon, at: on(0), rot },
    // hinge: a clevis on the hull, the knuckle, its pin and lock lever
    ...[-1, 1].map((s) => ({ geo: box([.024, .0042, .026, .0014]), cell: 'alu', tint: C.aluDark, edge: 1.7, at: on(-.003, s * .0118), rot })),
    { geo: loft([sec(-.012, .0125, .0098), sec(.030, .0135, .0098), sec(.040, .0118, .0088)]), cell: 'paint', tint: C.shell, at: on(0), rot },
    { geo: lathe([[.0085, -.0175], [.0085, .0165], [.0070, .0185], [.0030, .0185], [.0024, .0172], [0, .0172]], 14), cell: 'alu', tint: C.alu, at: on(0) },
    { geo: box([.007, .0035, .022, .001]), cell: 'alu', tint: C.aluDark, edge: 1.6, at: on(.016, .0128), rot },
    // identification sleeve
    { geo: loft([sec(0, .0102, .0082), sec(.0012, .0110, .0090), sec(.0428, .0104, .0084), sec(.044, .0096, .0076)]), cell: 'mark', team: true, at: on(L - .078), rot },
    { geo: loft([sec(0, .0094, .0074), sec(.004, .0120, .0088), sec(.034, .0135, .0088)]), cell: 'paint', tint: C.shell, at: on(L - .030), rot },
    ...motor(mx, mz),
  ];
}

function motor(x, z) {
  const at = [x, 0, z];
  return [
    { geo: lathe([[.0100, -.0110], [.0172, -.0098], [.0202, -.0066], [.0208, .0050], [.0190, .0066], [0, .0066]], 18), cell: 'paint', tint: C.shell, at },
    { geo: lathe([[0, -.0162], [.0050, -.0156], [.0080, -.0136], [.0088, -.0105]], 10), cell: 'mark', team: true, at }, // lamp glass
    { geo: lathe([[.0225, .0066], [.0225, .0092], [.0185, .0100]], 18), cell: 'alu', tint: C.aluDark, at },
    { geo: lathe([[.0190, .0095], [.0190, .0150]], 18), cell: 'winding', tint: C.copper, fit: true, at },
    { geo: lathe([[.0180, .0142], [.0232, .0142], [.0238, .0150], [.0238, .0280], [.0226, .0300]], 20), cell: 'bell', tint: C.aluDark, fit: true, at },
    { geo: lathe([[.0226, .0300], [.0190, .0316], [.0080, .0326], [0, .0326]], 20, 'radial'), cell: 'bellTop', tint: C.aluDark, fit: true, at },
    { geo: lathe([[.0068, .0322], [.0068, .0450], [.0092, .0462], [.0092, .0505], [.0080, .0518], [.0048, .0518]], 12), cell: 'alu', tint: C.aluDark, at },
    { geo: lathe([[.0046, .0515], [.0046, .0560], [.0036, .0572], [0, .0572]], 6), cell: 'alu', tint: C.alu, at },
  ];
}

function skids() {
  const parts = [];
  for (const s of SIDES) {
    const rail = SKID_Y + .0075;
    parts.push({ geo: tube([[s * .070, rail + .010, -.112], [s * .070, rail + .0025, -.101], [s * .070, rail, -.088], [s * .070, rail, .098], [s * .070, rail + .0025, .111], [s * .070, rail + .010, .122]], .0058, 10), cell: 'carbon', tint: C.carbon });
    for (const z of [-.062, .078]) {
      parts.push(
        { geo: lathe([[.0062, -.017], [.0075, -.0155], [.0075, .0155], [.0062, .017]], 10), cell: 'rubber', tint: C.rubber, at: [s * .070, rail, z * 1.02], rot: [Math.PI / 2, 0, 0] },
        { geo: tube([[s * .034, -.016, z * .78], [s * .046, -.050, z * .86], [s * .0695, rail + .002, z]], .0052, 8, .72), cell: 'poly', tint: C.poly },
        { geo: box([.020, .008, .022, .002]), cell: 'alu', tint: C.aluDark, edge: 1.6, at: [s * .034, -.0235, z * .78] },
        { geo: box([.0155, .013, .014, .002]), cell: 'poly', tint: C.poly, edge: 1.4, at: [s * .070, rail + .0025, z] },
      );
    }
  }
  return parts;
}

/** All parts of the drone. The team shows in the parts marked `team` (the paint is a bake argument). */
export function airframeParts() {
  return [...hull(), ...battery(), ...gimbal(), ...CORNERS.flatMap(([x, z]) => arm(x, z)), ...skids(), ...gunParts()];
}

/** Rotor disc centres (one per motor), in the drone's frame, with the way each one turns. */
export function rotorCentres() {
  return CORNERS.map(([x, z]) => [x * ARM_HUB, PROP_Y, z * ARM_HUB, x * z]);
}
