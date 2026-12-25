import { ROUNDS } from './config_ballistics.js';

// Arcade tuning. Every entry inherits the mechanics of a weapon already in the game.
export const SERVICE_BASE = Object.freeze({
  m4a1: 'ar', ak12: 'ar', qbz191: 'ar', mp7: 'ar', m82: 'sniper', benelli: 'shotgun', qbu203: 'sniper',
});
export const SERVICE_IDS = Object.keys(SERVICE_BASE);
// Built-in weapons drawn with a real model when the weapons pack is there: weapon id -> pack asset id
// (assets/weapons_real). Looks only: the weapon keeps its name and every gameplay value, and the single-file
// page (and a pack page until the model has arrived) draws the procedural model.
export const REAL_BUILTIN = Object.freeze({ ar: 'scarl', shotgun: 'w1300', sniper: 'r700', revolver: 'python' });
export const REAL_ASSET_IDS = Object.freeze([...SERVICE_IDS, ...Object.values(REAL_BUILTIN)]);
// The pack asset drawn for weapon id (a service weapon's own), or undefined.
export const realAsset = (id) => (Object.hasOwn(REAL_BUILTIN, id) ? REAL_BUILTIN[id] : Object.hasOwn(SERVICE_BASE, id) ? id : undefined);
// The procedural weapon a real model stands on (its mechanics and the hands' starting poses): a service weapon's
// base, a replaced built-in itself.
export const realBase = (id) => (Object.hasOwn(REAL_BUILTIN, id) ? id : Object.hasOwn(SERVICE_BASE, id) ? SERVICE_BASE[id] : undefined);

const tuning = {
  m4a1: {
    name: 'M4A1', country: 'United States', desc: 'The US Army moved to an all-M4A1 carbine inventory.',
    dmg: 34, interval: 0.084, falloffStart: 22, falloffEnd: 85, falloffMin: 0.80, moveMul: 1.0,
    recoil: { up: 0.52, upEnd: 0.20, side: 0.25 }, stats: { dmg: 0.57, rate: 0.94, range: 0.65 },
  },
  ak12: {
    name: 'AK-12', country: 'Russia', desc: 'The AK-12 entered service in 2018.',
    // The long-reach rifle: three body hits still kill at 50 m and out to ~100 m, paid for with the slowest
    // cadence and the heaviest climb of the four.
    dmg: 39, interval: 0.099, reload: 2.25, reloadEmpty: 2.85, falloffStart: 50, falloffEnd: 120, falloffMin: 0.80,
    recoil: { up: 0.76, upEnd: 0.29, side: 0.38 }, moveMul: 1.0,
    stats: { dmg: 0.67, rate: 0.83, range: 0.72 },
  },
  qbz191: {
    name: 'QBZ-191', country: 'China', desc: 'The QBZ-191 appeared in the October 2019 parade.',
    // 32 damage is four body hits: what the 3x prism costs. head 2.2 keeps one head hit at 70 and a head
    // plus a body at 102, so a headshot is strong but never a one-shot kill.
    dmg: 32, head: 2.2, interval: 0.089, scope: true, falloffStart: 32, falloffEnd: 100, falloffMin: 0.79,
    recoil: { up: 0.71, upEnd: 0.26, side: 0.14 }, moveMul: 1.0,
    stats: { dmg: 0.57, rate: 0.91, range: 0.72 },
  },
  mp7: {
    name: 'HK MP7', country: 'Germany', desc: 'Heckler & Koch offers the MP7 with three magazine sizes.',
    mag: 40, reserve: 120, dmg: 26, head: 3.0, interval: 0.060, spreadHip: 1.1, moveSpread: 1.05,
    falloffStart: 15, falloffEnd: 54, falloffMin: 0.61, moveMul: 1.04,
    recoil: { up: 0.39, upEnd: 0.16, side: 0.23 }, stats: { dmg: 0.43, rate: 1, range: 0.40 },
  },
  m82: {
    name: 'Barrett M82', country: 'United States', desc: 'The US Army adopted the rifle as the M107 in 2002.',
    mag: 10, dmg: 84, interval: 1.04, limb: 0.54, reload: 3.6, reloadEmpty: 4.2, sway: 0.38, moveMul: 0.85,
    recoil: { up: 4.6, upEnd: 4.6, side: 0.98 }, stats: { dmg: 0.93, rate: 0.21, range: 1 },
  },
  benelli: {
    name: 'Benelli M4', country: 'Italy', desc: 'The US Marine Corps adopted the shotgun as the M1014 in 1999.',
    mag: 7, dmg: 13, interval: 0.58, reload: 0.54, falloffStart: 9, falloffEnd: 28, falloffMin: 0.13, moveMul: 0.97,
    recoil: { up: 2.9, upEnd: 2.9, side: 0.58 }, stats: { dmg: 0.82, rate: 0.37, range: 0.22 },
  },
  qbu203: {
    name: 'QBU-203', country: 'China', desc: 'The PLA\'s 7.62 mm bolt-action sniper rifle of the CS/LR35 family.',
    // Bolt action between the LONGBOW and the M82: two body hits like the M82 but
    // two limb hits instead of three, a faster round, and the lightest handling of the three scoped rifles;
    // paid for with a 5-round magazine and a slower follow-up than the semi-automatic M82.
    mag: 5, reserve: 20, dmg: 90, limb: 0.6, interval: 1.25, reload: 2.6, reloadEmpty: 3.2, sway: 0.28, moveMul: 0.92,
    adsMul: 0.8, boltAction: true, boltCasing: 'r762',
    recoil: { up: 3.2, upEnd: 3.2, side: 0.7 }, stats: { dmg: 0.95, rate: 0.17, range: 1 },
  },
};

export function serviceWeapons(bases) {
  return Object.fromEntries(SERVICE_IDS.map(id => {
    const base = bases[SERVICE_BASE[id]], own = tuning[id];
    return [id, { ...base, ...ROUNDS[id], ...own, id, cat: 'service', short: own.name, recoil: { ...base.recoil, ...own.recoil } }];
  }));
}

// Model placement in the game's view camera. Raise the added reflex tubes above the integral posts.
export const SERVICE_DOT = {
  m4a1: { rail: 0.029, axis: 0.088, z: -0.022 },
  ak12: { rail: 0.037, axis: 0.086, z: -0.048 },
  mp7: { rail: 0.052, axis: 0.100, z: -0.045 },
  scarl: { rail: 0.0489, axis: 0.094, z: -0.07 }, // the dot sits on the tip of the rifle's own front post
};
// Bolt-action service rifles: the bolt part turns about its own axis (pivot, gun space) and slides back travel m
// through the LONGBOW's bolt cycle, with the right hand on the knob (src/weapon_service_model.js).
export const SERVICE_BOLT = { qbu203: { pivot: [0, -0.012, 0], travel: 0.075 }, r700: { pivot: [0, 0, 0], travel: 0.085 } };
// Service rifles whose model carries a scope: its objective lens glints (scope_glint.js).
// Surface classes of the untextured service models (assets/weapons_real/prep.json "surfaces": each class is one
// glTF material of that name). The first-person view replaces each by a procedural gun material (weapon_shader.js
// gunHook: triplanar grain, curvature edge wear, scratches, grime, dust, oil smears, rain beads and runs, baked AO
// from the model's _AO attribute). color is sRGB; o are gunHook options. use: an existing model material (M) instead.
// Values follow the matching finishes in weapon_materials.js, a step lighter so the all-dark rifle keeps its shapes
// in shade; the bolt and magazine are a shade apart from the body.
export const SERVICE_SURFACE = {
  park: { color: [0.225, 0.232, 0.224], rough: 0.64, metal: 0.42, o: { wearCol: [0.70, 0.71, 0.72], wear: 0.95, scratch: 0.30, grain: 0.44, bump: 0.32, edge: 1.10, grime: 0.80, machine: 0.65, tri: 16, finish: 3, smear: 0.85 } },
  anod: { color: [0.235, 0.237, 0.234], rough: 0.56, metal: 0.38, o: { wearCol: [0.68, 0.70, 0.72], wear: 1.0, scratch: 0.34, grain: 0.36, bump: 0.34, edge: 1.15, grime: 0.75, tri: 18, finish: 3, smear: 0.88, dustCol: [0.40, 0.38, 0.34] } },
  polymer: { color: [0.165, 0.162, 0.157], rough: 0.78, metal: 0, o: { wearCol: [0.24, 0.235, 0.225], wear: 0.62, scratch: 0.28, grain: 0.34, bump: 0.72, edge: 0.70, grime: 0.75, wearMetal: 0, smear: 0.85, poly: 1.0 } },
  // nitrided bolt: darker and glossier than the receiver, brushed along the bore, bright where the lugs rub
  bolt: { color: [0.15, 0.155, 0.165], rough: 0.36, metal: 0.8, o: { wearCol: [0.74, 0.75, 0.76], wear: 0.9, scratch: 0.26, grain: 0.24, bump: 0.2, edge: 1.2, grime: 0.55, machine: 0.5, finish: 1, smear: 1.0 } },
  // steel magazine body: smoother phosphate than the barrel, a little lighter
  mag: { color: [0.215, 0.218, 0.214], rough: 0.5, metal: 0.5, o: { wearCol: [0.72, 0.73, 0.74], wear: 0.85, scratch: 0.32, grain: 0.3, bump: 0.22, edge: 1.0, grime: 0.7, tri: 14, smear: 0.7 } },
  lens: { use: 'scopeLens' },
};
export const SERVICE_GLINT = ['m82', 'qbu203'];
// Record fields a real model of a built-in weapon takes over from the procedural one it replaces.
// Replacement models that are held exactly as the built-in model they stand in for (a handgun: the rifle hold
// suggested from the anchors does not apply), and the parts that turn about a point of their own [x, y, z].
export const REAL_HOLD = Object.freeze(['python']);
export const REAL_PIVOT = Object.freeze({ python: { cyl: [0, -0.0108, -0.0128], hammer: [0, -0.019, 0.025] } });
export const REAL_KEEP = ['reloadPose', 'reloadYaw', 'pumpTravel', 'flashCol', 'brass', 'kick'];
// Hand poses on the real models of the built-in guns, where the manifest's grip point with the procedural gun's
// hand directions does not fit: the shotgun and the bolt-action rifle have a plain stock wrist, not a pistol grip
// (patch fields as FP_GRIPS hands in viewmodel_grips.js: at, shift, elbow, axis, palm; gun space).
export const REAL_HANDS = {
  // the Python's grip is longer than the procedural revolver's: both hands sit 11 mm further down it
  python: { r: { shift: [0, -0.01, 0.005] }, l: { shift: [0, -0.01, 0.005] } },
  w1300: { r: { axis: [0, -0.82, 0.57], elbow: [0.24, -0.5, 0.36] }, l: { elbow: [-0.3, -0.5, -0.06] } },
  r700: { r: { axis: [0, -0.8, 0.6], elbow: [0.2, -0.4, 0.46] } },
};
// A box magazine built for a model that has none of its own (the hunting rifle's is internal; the game's reload
// takes a magazine out): [x, y, z] centre of its top face in the well, w, h, d (m), rake (rad, bottom forward).
export const REAL_MAG = { r700: { at: [0, -0.036, -0.094], w: 0.0225, h: 0.05, d: 0.078, rake: 0.05 } };
export const SERVICE_ANIM = { chargeTravel: 0.041, chargeStart: 0.72, chargeEnd: 0.93, magDrop: [0, -0.24, 0.035] };

export const SERVICE_FRAMING = {
  hipDepth: -0.065, compactDepth: -0.095, hipYaw: 0.12,
  prism: { rail: 0.032, axis: 0.083, front: -0.165, rear: 0.008, rings: [-0.095, -0.04] },
  // Scopes added to a model that carries a bare rail (the builder's own 34 mm scope, weapon_scope.js): the prism
  // above for the QBZ-191, a full-length one in two rings for the bolt-action rifle.
  scope: { r700: { rail: 0.0216, axis: 0.0536, front: -0.3, rear: 0.0715, rings: [-0.155, -0.045] } },
  // Optical centres measured on the imported artwork. The ghost-ring assembly is canted in gun space.
  // line: rear and front point of the iron-sight line, the roll of the assembly, and the aimed depth. The pump
  // shotgun has a bead and no rear sight: its rear point is where the eye sits over the receiver.
  line: {
    benelli: { rear: [-0.0028, 0.03325, -0.005], front: [-0.0073, 0.038, -0.5524], roll: -0.17, depth: -0.175 },
    // bead: a brass bead the game sets on the muzzle end of the barrel (the model's own is a 2 mm stub).
    w1300: { rear: [0, 0.06, 0.05], front: [0, 0.0182, -0.622], roll: 0, depth: -0.27, eye: 0.06, bead: { at: [0, 0.0127, -0.622], r: 0.0055 } },
  },
  // Per-gun hip carry on top of the manifest's grip-derived pose: shift [dx, dy, dz] (m, camera space), yaw and
  // pitch (rad; pitch < 0 dips the muzzle). The QBU-203's grip sits 25 mm lower than the others' and its long scope
  // rides close to the eye: carried a little lower and right with the muzzle dipped, it frames like the LONGBOW
  // (13% of the screen, scope bell right of and below the crosshair).
  // Aiming is unchanged (hipRot fades out in ADS).
  hold: { qbu203: { shift: [0.025, -0.065, 0.01], yaw: 0.13, pitch: -0.06 } },
};

// Which copy of a service weapon the first-person view draws. The 2,000-triangle copy is made for soldiers seen
// across a street: held 30 cm from the camera its facets and its 128-pixel colours show, and the built-in weapons
// draw 7,000 to 25,000 triangles in the same place on every tier. So every tier holds the full model (the pack
// carries both copies either way); soldiers and the loadout pictures keep the small one.
export const serviceViewDetail = () => 'full';
