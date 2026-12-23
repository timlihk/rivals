// The light gun slung under the spy drone (parts of src/drone_airframe.js; pure, no THREE): a sprung cradle on the
// belly, the receiver, a perforated barrel jacket, the bare barrel with its gas block, a slotted muzzle brake that
// ends at DRONE_GUN.muzzleFwd, the ammunition box on the right with its feed chute, and a laser pointer on the left.
import { DRONE_GUN } from './config_specials.js';
import { PAINT as C } from './config_drone_look.js';
import { box, lathe, tube } from './drone_geo.js';

export const BORE_Y = -0.088; // the barrel's axis under the drone's centre (m)
const FWD = [-Math.PI / 2, 0, 0], RIGHT = [0, 0, -Math.PI / 2], LEFT = [0, 0, Math.PI / 2];

// A turned part on the bore line: profile [[radius, m ahead of the drone's centre], ...] from the back.
const onBore = (profile, sides, cell, tint, extra = {}) => ({ geo: lathe(profile, sides), cell, tint, at: [0, BORE_Y, 0], rot: FWD, ...extra });

export function muzzleBrake() {
  const m = DRONE_GUN.muzzleFwd;
  return onBore([[.0085, m - .034], [.0125, m - .032], [.0125, m - .002], [.0108, m], [.0052, m], [.0048, m - .012], [0, m - .012]], 14, 'brake', C.steel, { fit: true });
}

function cradle() {
  return [
    { geo: box([.058, .006, .096, .0015]), cell: 'alu', tint: C.aluDark, edge: 1.7, at: [0, -.0265, -.036] },
    ...[-1, 1].flatMap((x) => [-.070, -.004].map((z) => ({ geo: lathe([[.0055, -.0075], [.0072, -.004], [.0055, 0], [.0072, .004], [.0055, .0075]], 10), cell: 'rubber', tint: C.rubber, at: [x * .0185, -.0370, z] }))),
    { geo: box([.050, .005, .088, .0015]), cell: 'alu', tint: C.aluDark, edge: 1.7, at: [0, -.0465, -.036] },
    ...[-1, 1].map((x) => ({ geo: box([.004, .030, .034, .0012]), cell: 'alu', tint: C.aluDark, edge: 1.7, at: [x * .0215, -.0610, -.054] })),
    ...[-1, 1].map((x) => ({ geo: lathe([[.0048, 0], [.0048, .0022], [.0036, .0034], [0, .0034]], 6), cell: 'alu', tint: C.alu, at: [x * .0235, -.0690, -.054], rot: x > 0 ? RIGHT : LEFT })),
  ];
}

function receiver() {
  return [
    { geo: box([.036, .040, .128, .004]), cell: 'steel', tint: C.steel, edge: 1.7, at: [0, -.0860, -.036] },
    { geo: box([.030, .010, .092, .003]), cell: 'steel', tint: C.steel, edge: 1.7, at: [0, -.0630, -.026] },   // top cover
    { geo: box([.028, .010, .050, .002]), cell: 'poly', tint: C.poly, edge: 1.4, at: [0, -.1085, -.018] },     // ejection chute
    { geo: box([.0012, .013, .034]), cell: 'rubber', tint: C.port, at: [-.0182, -.0800, -.050] },                // ejection port and its bolt
    { geo: box([.0014, .0085, .020, .0004]), cell: 'alu', tint: C.alu, at: [-.0183, -.0800, -.054] },
    { geo: lathe([[.0030, 0], [.0030, .010], [.0048, .011], [.0048, .016], [.0036, .0175], [0, .0175]], 10), cell: 'steel', tint: C.steelWorn, at: [-.0175, -.0920, -.018], rot: LEFT },
    onBore([[0, -.031], [.0125, -.031], [.0145, -.029], [.0145, -.024]], 14, 'steel', C.steel), // buffer cap
    ...[[-.090, .010], [-.090, -.082], [-.100, .010]].flatMap(([y, z]) => [-1, 1].map((x) => ({ geo: lathe([[.0026, 0], [.0026, .0008], [.0018, .0014], [0, .0014]], 6), cell: 'alu', tint: C.alu, at: [x * .0180, y, z], rot: x > 0 ? RIGHT : LEFT }))),
  ];
}

function barrel() {
  return [
    onBore([[.0150, .098], [.0185, .100], [.0185, .108], [.0168, .110]], 16, 'steel', C.steel),
    onBore([[.0165, .108], [.0165, .178]], 16, 'shroud', C.steel, { fit: true }),
    onBore([[.0165, .177], [.0176, .178], [.0176, .183], [.0160, .185], [.0090, .185]], 16, 'steel', C.steel),
    onBore([[.0082, .180], [.0082, .238]], 12, 'steel', C.steelWorn),
    { geo: box([.018, .024, .016, .0025]), cell: 'steel', tint: C.steel, edge: 1.7, at: [0, BORE_Y + .003, -.206] },
    { geo: tube([[0, BORE_Y + .0112, -.202], [0, BORE_Y + .0135, -.190], [0, BORE_Y + .0135, -.182]], .0030, 8), cell: 'steel', tint: C.steelWorn },
    muzzleBrake(),
  ];
}

function feed() {
  const chute = [[.050, -.0500, -.002], [.047, -.0440, -.010], [.039, -.0425, -.018], [.030, -.0475, -.026], [.022, -.0570, -.031], [.014, -.0620, -.034]];
  return [
    { geo: box([.044, .052, .070, .004]), cell: 'paint', tint: C.olive, edge: 1.35, at: [.0520, -.0840, .006] },
    { geo: box([.047, .008, .073, .002]), cell: 'poly', tint: C.poly, edge: 1.5, at: [.0520, -.0560, .006] },
    { geo: box([.0010, .036, .054]), cell: 'ammo', fit: true, at: [.0743, -.0850, .006] },
    { geo: box([.012, .014, .003, .001]), cell: 'steel', tint: C.steelWorn, at: [.0520, -.0620, -.0305] },
    { geo: tube(chute, .0085, 8, .5), cell: 'fins', tint: C.steel, fit: true },
    { geo: box([.014, .010, .040, .002]), cell: 'steel', tint: C.steel, edge: 1.6, at: [.0240, -.0900, .000] },
  ];
}

function pointer() {
  return [
    { geo: box([.015, .017, .042, .0025]), cell: 'poly', tint: C.poly, edge: 1.5, at: [-.0275, -.0720, -.094] },
    { geo: lathe([[.0058, 0], [.0058, .004], [.0044, .0045], [.0044, .003]], 12), cell: 'alu', tint: C.aluDark, at: [-.0275, -.0720, -.1145], rot: FWD },
    { geo: lathe([[.0044, .003], [0, .0036]], 10, 'radial'), cell: 'irLens', fit: true, at: [-.0275, -.0720, -.1145], rot: FWD },
    { geo: box([.010, .010, .014, .002]), cell: 'alu', tint: C.aluDark, at: [-.0200, -.0700, -.086] },
    { geo: tube([[-.0275, -.0660, -.074], [-.0300, -.0560, -.060], [-.0290, -.0400, -.044], [-.0240, -.0200, -.036]], .0016, 6), cell: 'rubber', tint: C.cable },
    { geo: tube([[.0100, -.0750, .026], [.0140, -.0640, .036], [.0130, -.0400, .038], [.0120, -.0200, .030]], .0020, 6), cell: 'rubber', tint: C.cable },
  ];
}

/** The gun and its mount, as airframe parts. */
export function gunParts() {
  return [...cradle(), ...receiver(), ...barrel(), ...feed(), ...pointer()];
}
