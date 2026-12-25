// RICOCHET DISC: a disc launcher. Rear to front: polymer stock and grip, an enamel receiver with seams,
// fasteners and top vents, a safety-yellow battery pack under it (ribbed grip panels, latch, charge LEDs),
// then the launch cradle: a lightened deck plate, steel C-channel guide rails catching the disc rim, two
// rim-drive flywheels in vented motor housings at the rear corners, the spindle motor under the deck and
// the loaded disc (parts.disc, origin at its centre, turns about its own y axis).
import * as THREE from 'three';
import { add, box, compact, cyl, finish, lathe, profile, repeat, section, side, sphere } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { picatinny, redDot, triggerGroup } from './weapon_parts.js';
import { cableGeo, capScrew, energyMats, rb, rivet, seam } from './weapon_energy_kit.js';
import { fuseGlow, glowMat, stockAndGrip } from './weapon_energy_common.js';
import { buildDisc } from './weapon_models_ammo2.js';

const TAU = Math.PI * 2;
const DISC_Z = -0.27, DISC_Y = 0.018, DISC_R = 0.095, RW = 0.03, RAIL_X = 0.106;
const DECK_Y = DISC_Y - 0.016;

// Plan-view plate (shape coords x, -z) extruded up from y0 to y1.
function plate(g, mat, shape, y0, y1, bevel = 0.001) {
  add(g, section(shape, y0, y1, bevel), mat, 0, 0, 0, -Math.PI / 2, 0, 0);
}

function receiver(g, M, E) {
  add(g, side([[-0.172, DECK_Y + 0.002, 0.004], [-0.14, 0.036, 0.012], [0.12, 0.036, 0.01], [0.15, 0.014, 0.006], [0.15, -0.006], [-0.172, -0.006]], RW * 2, 0.003, 2), E.navy);
  add(g, side([[-0.15, -0.0062], [0.142, -0.0062], [0.142, -0.03, 0.004], [0.12, -0.05, 0.006], [-0.03, -0.05, 0.004], [-0.15, -0.03, 0.004]], RW * 2, 0.002), M.anod);
  for (const sx of [-1, 1]) {
    seam(g, M, sx * (RW + 0.0001), 0.014, -0.02, 0.0012, 0.04, 0.0011);
    seam(g, M, sx * (RW + 0.0001), 0.0, -0.105, 0.0012, 0.0011, 0.17);
    for (const [y, z] of [[0.028, 0.1], [0.028, -0.115], [0.008, -0.115], [0.008, 0.1]]) capScrew(g, M, sx * RW, y, z, 'x', sx, 0.002);
    add(g, cyl(0.0032, 0.0032, RW * 2 + 0.002, 12, 'x'), M.park, 0, -0.026, 0.03);
    repeat(5, (i) => add(g, box(0.0055, 0.0009, 0.0026), M.black, sx * 0.02, 0.0362, -0.12 + i * 0.0125));
  }
  picatinny(g, M, M.anod, 0.036, 0.11, -0.06);
}

// Safety-yellow battery pack under the receiver: ribbed rubber side panels, latch, contacts, LED window.
function battery(g, M, E) {
  add(g, side([[-0.15, -0.012, 0.004], [-0.035, -0.012], [-0.035, -0.074, 0.008], [-0.15, -0.074, 0.012]], 0.054, 0.004, 2), E.hazard);
  add(g, side([[-0.152, -0.008], [-0.03, -0.008], [-0.03, -0.014], [-0.152, -0.014]], 0.058, 0.0015), M.park);
  for (const sx of [-1, 1]) {
    const pan = finish(rb(0.003, 0.036, 0.07, 0.0012), FIN.ribs, 'p');
    add(g, pan, M.rubber, sx * 0.027, -0.045, -0.093);
  }
  add(g, rb(0.022, 0.006, 0.014, 0.002), M.rubber, 0, -0.075, -0.05);
  add(g, rb(0.026, 0.004, 0.08, 0.0015), M.rubber, 0, -0.0755, -0.1);
  if (hd()) repeat(3, (i) => add(g, box(0.02, 0.0008, 0.0018), M.black, 0, -0.0772, -0.125 + i * 0.006));
}

// Deck plate with lightening windows, C-channel guide rails, front bumper, spindle motor below.
function cradle(g, M, E) {
  const deck = profile([[-0.05, 0.15, 0.01], [0.05, 0.15, 0.01], [0.092, 0.2, 0.03], [RAIL_X, 0.235, 0.01], [RAIL_X, 0.39, 0.02], [-RAIL_X, 0.39, 0.02], [-RAIL_X, 0.235, 0.01], [-0.092, 0.2, 0.03]]);
  for (const sx of [-1, 1]) deck.holes.push(profile([[sx * 0.04, 0.2, 0.008], [sx * 0.08, 0.235, 0.008], [sx * 0.08, 0.33, 0.008], [sx * 0.04, 0.35, 0.008]]));
  plate(g, E.navy, deck, DECK_Y - 0.005, DECK_Y);
  // rails: C-channel open toward the disc, rim rides between the lips
  for (const sx of [-1, 1]) {
    const c = [[0, -0.016], [0.007, -0.016], [0.007, 0.016], [0, 0.016], [0, 0.0105], [-0.006, 0.0105], [-0.006, 0.0075], [0.0025, 0.0075], [0.0025, -0.0075], [-0.006, -0.0075], [-0.006, -0.0105], [0, -0.0105]];
    add(g, section(c.map(([x, y]) => [sx * x, y]), -0.405, -0.232, 0.0008), M.park, sx * (RAIL_X - 0.002), DISC_Y, 0);
    for (const z of [-0.39, -0.33, -0.27, -0.25]) capScrew(g, M, sx * (RAIL_X + 0.005), DISC_Y, z, 'x', sx, 0.0017);
  }
  add(g, side([[-0.418, DECK_Y - 0.004, 0.006], [-0.398, DECK_Y - 0.004], [-0.398, DECK_Y - 0.022], [-0.41, DECK_Y - 0.022, 0.008]], RAIL_X * 2 + 0.014, 0.003), E.navy);
  // spindle motor under the disc centre: vented can with radial fins, spindle with drive dogs
  add(g, lathe([[0.012, -0.034], [0.03, -0.033], [0.032, -0.03], [0.032, -0.006], [0.028, -0.004], [0.012, 0]], R(40)), M.park, 0, DECK_Y - 0.005, DISC_Z, -Math.PI / 2, 0, 0);
  repeat(hd() ? 16 : 8, (i) => { const a = (i / (hd() ? 16 : 8)) * TAU; add(g, box(0.0014, 0.024, 0.008), M.park, Math.cos(a) * 0.035, DECK_Y - 0.022, DISC_Z + Math.sin(a) * 0.035, 0, -a, 0); });
  add(g, cyl(0.007, 0.007, 0.014, R(16), 'y'), M.stainless, 0, DECK_Y + 0.002, DISC_Z);
  // web from the receiver nose into the deck
  add(g, side([[-0.2, DECK_Y - 0.005], [-0.15, DECK_Y - 0.005], [-0.15, -0.03, 0.006], [-0.2, -0.012, 0.01]], 0.05, 0.003), E.navy);
}

// Rim-drive flywheel in a vented housing at each rear corner; motor can on top with its lead.
function flywheels(g, M, E) {
  for (const sx of [-1, 1]) {
    const a = 0.62, d = DISC_R + 0.021, x = sx * Math.cos(a) * d, z = DISC_Z + Math.sin(a) * d;
    add(g, lathe([[0.006, -0.009], [0.019, -0.009], [0.021, -0.006], [0.021, 0.006], [0.019, 0.009], [0.006, 0.009]], R(32)), M.rubber, x, DISC_Y, z, Math.PI / 2, 0, 0);
    add(g, cyl(0.008, 0.008, 0.022, R(16), 'y'), M.stainless, x, DISC_Y, z);
    // housing: open toward the disc, vents on the outer wall
    const sh = new THREE.Shape();
    const o = Math.PI - a; // gap faces the disc centre
    sh.absarc(0, 0, 0.029, o + 0.9, o + TAU - 0.9, false);
    sh.absarc(0, 0, 0.025, o + TAU - 0.9, o + 0.9, true);
    const shell = add(g, section(sh, 0, 0.026, 0.0008), E.navy, x, DISC_Y - 0.013, z, -Math.PI / 2, 0, 0);
    if (sx < 0) shell.scale.x = -1;
    add(g, cyl(0.03, 0.03, 0.004, R(32), 'y'), E.navy, x, DISC_Y + 0.015, z);
    add(g, cyl(0.03, 0.03, 0.004, R(32), 'y'), E.navy, x, DISC_Y - 0.015, z);
    add(g, lathe([[0, -0.014], [0.0145, -0.013], [0.0155, -0.01], [0.0155, 0.012], [0.013, 0.014], [0, 0.014]], R(28)), M.park, x, DISC_Y + 0.031, z, Math.PI / 2, 0, 0);
    if (hd()) repeat(10, (i) => { const b = (i / 10) * TAU; add(g, box(0.0016, 0.016, 0.003), M.black, x + Math.cos(b) * 0.0153, DISC_Y + 0.031, z + Math.sin(b) * 0.0153, 0, -b, 0); });
    add(g, cableGeo([[x, DISC_Y + 0.044, z + 0.006], [x * 0.95, DISC_Y + 0.04, z + 0.03], [sx * 0.05, 0.032, -0.152], [sx * (RW + 0.001), 0.026, -0.142]], 0.0025), M.rubber);
    // vent slots round the housing's outer wall
    if (hd()) repeat(7, (i) => { const b = o + 1.3 + (i / 6) * (TAU - 2.6); add(g, box(0.0012, 0.016, 0.004), M.black, x + sx * Math.cos(b) * 0.0292, DISC_Y, z - Math.sin(b) * 0.0292, 0, sx > 0 ? b : Math.PI - b, 0); });
  }
}

// The loaded disc (buildDisc, scaled so its rim radius is DISC_R), origin at its centre.
function loadedDisc(M) {
  const disc = buildDisc(M);
  const b = new THREE.Box3().setFromObject(disc), r = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
  disc.scale.setScalar(r > 0 ? DISC_R / r : 1);
  disc.position.set(0, DISC_Y, DISC_Z);
  return disc;
}

export function buildDiscLauncher(M) {
  const E = energyMats(M);
  const g = new THREE.Group();
  receiver(g, M, E);
  battery(g, M, E);
  cradle(g, M, E);
  flywheels(g, M, E);
  stockAndGrip(g, M, 0.06, -0.046, 0.15);
  triggerGroup(g, M, M.anod, 0.03, -0.048, 0.074);
  const sightY = redDot(g, M, 0.0445, 0.078, 0.0);
  compact(g);
  const glow = fuseGlow(g, [...[-1, 1].map((sx) => [box(0.0016, 0.004, 0.15), sx * (RAIL_X + 0.0058), DISC_Y, -0.318]),
    ...[0, 1, 2, 3].map((i) => [box(0.0035, 0.0012, 0.0035), 0.0, -0.0768, -0.084 + i * 0.006])], glowMat(1.0, 0.3, 0.85, 2.5));
  const disc = loadedDisc(M);
  g.add(disc);
  return {
    group: g, muzzle: new THREE.Vector3(0, DISC_Y, -0.42), sightY, parts: { disc, glow },
    grip: { r: 'pistol', l: 'fore' },
    // left hand round the left guide rail, fingers over its top
    hands: { r: [0, -0.062, 0.098, 0.17, -0.34, 0.42, 0, -0.95, 0.3, 1, 0, 0.3], l: [-0.114, DISC_Y, -0.31, -0.36, -0.34, -0.04, 0, 0, 1, -1, -0.5, 0] },
    hip: [0.12, -0.142, -0.23], hipRot: [0, 0.06, 0], adsZ: -0.24, kick: 0.025,
    reloadPose: [-0.05, 0.04, -0.05, 0.3, 0.3], flashCol: [3.0, 1.0, 2.6],
  };
}
