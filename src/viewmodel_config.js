// Tunables for the first-person body (viewmodel_body.js): where the shooter's shoulders sit relative to the
// eye for each weapon, how far the hands sit from the grip axis, and the finger curl per grip style.
// Camera space: the eye at the origin looking down -Z, +Y up, +X right, metres.

// neck: base of the neck in camera space at the hip / in ADS; twist: torso yaw (negative brings the left
// shoulder forward, "bladed" stance); pitch: torso pitch; follow: share of the gun's travel the shoulders
// take along (keeps the arms reaching during big moves such as the weapon switch).
export const FP_BODY = {
  scale: 1.0,
  shrugL: 0.45, shrugR: 0.3, // share of the reach direction the clavicles turn toward
  twistShare: 0.55, // share of the wrist's twist moved into the forearm (no twist bones in the rig)
  base: { neck: [0.0, -0.15, 0.1], ads: [0.05, -0.12, 0.06], twist: -0.35, pitch: 0.12, follow: 0.5 },
  weapons: {
    revolver: { neck: [0.0, -0.24, 0.14], ads: [0.0, -0.54, -0.08], twist: 0, pitch: 0.1 }, // ADS: shoulders low so the forearms rise steeply below the sights
    shotgun: { ads: [0.06, -0.28, 0.04] },
    benelli: { ads: [0.06, -0.32, 0.04] },
    disc: { ads: [0.05, -0.30, 0.06] },
    shrink: { ads: [0.05, -0.32, 0.06] },
    knife: { neck: [-0.02, -0.17, 0.1], twist: 0.05, pitch: 0.1 },
    sticky: { neck: [0.0, -0.17, 0.1], twist: 0, pitch: 0.1 },
    minigun: { neck: [-0.02, -0.12, 0.12], ads: [0.0, -0.11, 0.1], twist: -0.25, pitch: 0.05 },
    flamer: { twist: -0.3 },
    bazooka: { neck: [0.02, -0.12, 0.06], ads: [0.05, -0.1, 0.04], twist: -0.4 },
  },
};

// Elbows (viewmodel_body.js, camera space, metres): where each elbow rests at the hip (r, l) and aiming (adsR, adsL).
// The forearm runs from there to the wrist as far as the wrist's range allows (FP_WRIST, rad: the palm bending
// toward / away from the forearm, the hand turning to the little finger / the thumb); past that the elbow gives way.
export const FP_ELBOW = {
  base: { r: [0.30, -0.40, 0.04], l: [-0.09, -0.54, -0.24], adsR: [0.28, -0.36, 0.02], adsL: [-0.20, -0.40, -0.18] },
  // the elbow goes with the wrist: share of the wrist's move away from where it rests at the hip that the elbow
  // makes too, so a hand brought back to the body, across it or out to throw keeps its forearm's line
  follow: 0.75,
  top: -0.2, // the highest the elbow rides (camera space y, m): above this the sleeve fills the side of the view
  weapons: {
    revolver: { r: [0.30, -0.42, -0.08], l: [-0.12, -0.44, -0.10], adsR: [0.24, -0.50, -0.16], adsL: [-0.20, -0.50, -0.16] },
    knife: { r: [0.36, -0.42, -0.02] },
    disc: { l: [-0.10, -0.46, -0.32] },
    // hand-held devices: the support arm comes in from the left, so the two forearms converge on the device
    shrink: { l: [-0.16, -0.5, -0.24] }, grapple: { l: [-0.22, -0.46, -0.2] }, minigun: { l: [-0.2, -0.5, -0.2] },
    sticky: { r: [0.34, -0.46, -0.06], l: [-0.30, -0.46, -0.06] },
    drone: { r: [0.34, -0.46, -0.06], l: [-0.30, -0.46, -0.06] },
  },
};
// What the picture never shows (viewmodel_wrist.js underView): tan: tangent of half the widest vertical field of view
// (FP_VIEW.carry); shoulder / elbow: how far under the lower edge the shoulder is kept and an elbow wants to be (m).
// A shoulder carried forward to a hand out of reach used to come into the picture, and its sleeve filled a quarter of it.
export const FP_FRAME = { tan: 0.5774, shoulder: 0.12, elbow: 0.07 };
// give: share of the way past that range the forearm still goes toward a far-off elbow.
export const FP_WRIST = { flex: 0.45, extend: 0.6, ulnar: 0.5, radial: 0.3, give: 0.5 };
// Hip carry of the long guns (trigger hand on a pistol grip), on top of where the builders put it: shift [x, y, z]
// (m, camera space) and rot [pitch, yaw, roll] (rad). The builders shoulder the gun at its true place, 10-15 cm from
// the eye, where the trigger hand is below the picture and three times the size of the other one. Carried a forearm's
// length further out, a little right and down, and canted top-outward, the grip and the fingers round it are in the
// lower right of the picture and the gun covers less of it. Aiming is not affected (the ADS pose has its own
// position and the rotation fades out).
// drop: how far down its pistol grip (along the grip axis, m) the trigger hand of a built-in gun sits below where its
// builder put it: the builders had the fist round the top of the grip with half the grip showing under it. none: the
// guns with a stock wrist instead of a separate grip. (The service weapons' grip points are in their manifests.)
// fov: the view-model camera's field of view (deg, vertical): `aim` down the sights (and for every weapon that is not
// carried this way), `carry` at the hip. At 50 degrees a hand on a pistol grip 35 cm from the eye is below the
// picture whatever the carry; the wider hip view has it in, and the aimed picture is the one the sights were set up in.
export const FP_VIEW = { aim: 50, carry: 60 };
// builtin: a further shift of the built-in guns (their trigger hand is `drop` lower). span: the furthest a support hand
// on a fore-end is taken ahead of the trigger hand (m): the builders put it at arm's length, where the arm is straight and
// the hand small; magClear: ... but no nearer than this ahead of the front of the magazine. own: per weapon, on top:
// shift / rot of the carry, support: where the support hand goes instead (gun space z, m; false: where the builder put it).
// depth: how far from the eye the hands may be at the hip (grip points, camera space z, m). A person's wrist is at most
// about 0.6 m from the shoulder, and the elbow is under the picture only while the hand is nearer than that: a gun
// carried further out was held at arm's length on two straight, parallel arms. trigger: the trigger hand is brought
// back to this; support: ... and the gun further back until the support hand is no further than this, but the trigger
// hand no nearer than `near`.
export const FP_CARRY = {
  depth: { trigger: -0.40, support: -0.66, near: -0.27 },
  styles: ['pistol'], shift: [0.03, 0.028, -0.18], rot: [-0.06, -0.03, -0.18], drop: 0.03, none: ['shotgun', 'sniper'],
  builtin: [0, 0.012, -0.03], far: -0.4, span: 0.27, magClear: 0.065, // far: a builder's hip z beyond which `builtin` is not added
  own: {
    qbu203: { shift: [0, 0.03, -0.03] },
    sniper: { shift: [0, 0.01, -0.05], rot: [0, 0.06, 0], support: -0.15 }, // muzzle in, so the butt leaves the picture
    railgun: { shift: [0, 0.015, 0] }, freeze: { shift: [0, 0.015, 0] }, homing: { shift: [0, 0.015, 0] },
    shotgun: { shift: [0.02, -0.035, 0], rot: [0.04, 0.06, 0], support: false }, disc: { support: false },
    // devices held out in front on a pistol grip: nearer, lower and toward the middle, so the arms are bent and
    // mostly under the picture instead of two straight sleeves side by side
    grapple: { shift: [-0.04, -0.045, 0.06] }, shrink: { shift: [-0.035, -0.04, 0.06] }, minigun: { shift: [-0.03, -0.02, 0.03] },
    // low and to the right: the trigger hand, the nearest thing in the picture, is mostly under its edge
    w1300: { shift: [0.02, -0.035, 0], rot: [0.04, 0.06, 0], support: false }, r700: { shift: [0, 0.01, -0.03], rot: [0, 0.06, 0], support: -0.17 },
  },
};
// Aimed eye distance (adsZ: the gun's origin in camera space z, m) of the real models, whose own comes from their
// sight lines (config_service.js): by weapon or model id. The pump shotgun's stock wrist is 6 cm under its sight line:
// aimed at 27 cm the trigger hand was 12 cm in front of the eye and filled the lower right of the picture as a blur;
// at 15 cm it is beside the cheek, behind the picture, where a shooter's hand is.
export const FP_AIM = { w1300: -0.15 };
// The held charge of the sticky launcher (viewmodel_special.js): how far (m) the empty hand goes down for the next
// one, and how fast it goes and comes back with it (1/s).
export const FP_CHARGE = { drop: 0.3, down: 7, up: 8 };
// Sprint carry of those guns: offset [x, y, z] (m) and turn [pitch, yaw, roll] (rad) at full sprint, from the hip
// carry: brought in low across the body, muzzle up and to the left, so the gun lies diagonally over the lower right
// of the picture with both hands on it and the way ahead is clear. other: every other weapon (as before).
export const FP_SPRINT = { pos: [-0.07, -0.05, 0.08], rot: [0.02, 0.66, 0.42], other: { pos: [-0.02, -0.02, 0.02], rot: [-0.16, 0.36, 0.32] } };
// Weapon switch (viewmodel.js poseHolder), the weapon fully lowered: drop (m), pitch and roll (rad), back: toward the
// body (m). long: the guns carried by FP_CARRY. Pitched 0.8 rad muzzle-down about their receiver they swung the butt
// up into the picture while the hands went under it, so a rifle came up butt first with nobody holding it; they go
// straight down instead, nearly level, and the last and first thing in the picture is the top of the gun in the hands.
export const FP_SWITCH = { drop: 0.26, pitch: -0.8, roll: 0.25, back: 0, long: { drop: 0.46, pitch: -0.28, roll: 0.3, back: 0.05 } };
// The throwing hand (viewmodel_frag.js), camera space (m; x right, y up, -z ahead). hold: the wrist while a grenade
// is held; toss: at the far end of the throw; fwd / palm and tossFwd / tossPalm: the hand's direction (wrist to
// knuckles) and palm normal in the two; swing: share of the throw's pulse that carries the hand there; rise / fall:
// how fast the hand goes to the holding pose and leaves it (1/s); show: holding share from which the grenade is
// drawn; grip: finger curls [index..little][mcp, pip, dip], their lean, and the thumb round the grenade; at / tilt:
// the grenade's centre in the glove's frame (thumb side, to the knuckles, out of the back) and its tilt (rad).
export const FP_FRAG = {
  hold: [-0.13, -0.15, -0.36], toss: [-0.05, -0.03, -0.6],
  fwd: [0.25, 0.8, -0.55], palm: [0.93, -0.05, 0.36], tossFwd: [0.05, 0.3, -0.95], tossPalm: [0.35, -0.9, -0.25],
  swing: 0.9, rise: 14, fall: 10, show: 0.35,
  grip: {
    fingers: [[0.7, 0.85, 0.45], [0.8, 0.9, 0.5], [0.85, 0.9, 0.5], [0.95, 0.9, 0.5]], lean: [0.06, 0.01, -0.04, -0.1],
    thumb: { dir: [0.5, 0.62, -0.6], toward: [-0.4, 0.3, -1], curls: [0.3, 0.45] },
  },
  at: [0.004, 0.078, -0.046], tilt: 0.25,
};
// A thumb laid along what the hand holds (viewmodel_hand_pose.js thumbAlong): out / in: its angle from the fingers
// (rad) where the sweep starts at most and where it ends; dip: how far below the palm plane at each end; toward:
// the way its joints close (hand axes); max: [mcp, ip] closing limits; slack: the bend of a joint that met nothing;
// free: the pose when the sweep meets nothing at all.
export const FP_THUMB_ALONG = { out: 1.0, in: 0.2, dip: [0.3, 0.55], toward: [-0.3, 0.2, -1], max: [0.55, 0.7], slack: [0.12, 0.3], free: [0.35, 0.15, 0.25] };
// By grip style: the support hand of a two-hand pistol hold is canted forward with the wrist locked.
export const FP_WRIST_STYLE = { support: { flex: 0.45, extend: 0.6, ulnar: 0.85, radial: 0.2 } };
// Seating a support hand (viewmodel_seat.js), per grip style: how far the hand may roll round what it holds and yaw
// across it (rad); thumb: lay the thumb along the held part (true) or along the barrel ('bore'). step: search step; rest: the wrist's easy [flex, dev];
// stiff: cost of [roll, yaw] away from the builder's hold; back / seat: where the wrist sits from the grip point
// while searching (m); rev: see below. A fore-end is taken diagonally across the palm; a hand on a post can come round it from any
// side; the support hand of a two-hand pistol hold stays on its side of the grip and cants forward.
const LONG = { roll: [-0.5, 0.5], yaw: [-0.52, 0.52], thumb: true };
export const FP_SEAT = {
  styles: {
    fore: LONG, tube: LONG, vgrip: { roll: [-0.8, 0.8], yaw: [-0.35, 0.35] },
    support: { roll: [0, 0], yaw: [-0.35, 0.35], rest: [-0.1, 0.6], thumb: 'bore' }, handgun: { roll: [0, 0], yaw: [0, 0], thumb: 'bore' },
  },
  step: 0.0873, rest: [-0.25, 0.1], stiff: [0.3, 0.1], back: 0.065, seat: 0.04,
  rev: 8, // raise when seating, elbows or grip styles change: baked service-weapon fits of another rev are refitted at run time
};

// Reloads: share of each weapon's reload tilt that is applied (the full tilt rolled guns nearly on their
// side), and how far the magazine travels (share of magDrop) so the support hand stays in view with it.
export const FP_RELOAD = {
  holdIn: 13, holdOut: 15, // 1/s: how fast a gun loaded shell by shell is carried up to the loading pose, and back
  tilt: 0.8, lift: 0.025, pull: -0.03, pitch: 0.16, // lift: up, pull: away (m), pitch: muzzle up (rad)
  out: 0.04, // the least a reload brings a gun toward the eye (m, with pull): pushed away, the support arm is at full stretch
  // the magazine in the support hand (viewmodel_load.js magPath): it goes `clear` of magDrop out of the well over the
  // first clearAt of its travel, then `away` [x, y, z] (gun space, m): down to the belt and out of the picture
  clear: 0.55, clearAt: 0.4, away: [-0.05, -0.2, 0.2],
  handReturn: 0.075,  // s (60-90 ms) support hand ease-back after reload cancel
  hideOff: 0.95,      // off fraction past the lower edge where a withdrawn mag hides
  withdrawEnd: 0.28,  // reload fraction when withdrawn mag clears the lower edge
  insertStart: 0.38,  // reload fraction when fresh mag enters from below (normal reload)
  resumeInsert: 0.24, // reload fraction when fresh mag enters from below (resumed from 'out')
  handEnd: 0.72,      // reload fraction when support hand finishes returning after H.magIn
};
// The reload pose of a magazine-fed gun that defines none: [dx, dy, dz (m), roll, pitch (rad)] at the middle of the
// reload, and yaw: brought in and up with the muzzle a little up and left and the magazine well turned to the
// support hand, the gun still pointing down range (not across the picture).
export const FP_RELOAD_POSE = { pose: [-0.045, 0.02, 0.05, -0.42, 0.14], yaw: 0.2 };
// Loading shell by shell (viewmodel_load.js). ports: the loading port per weapon (gun space, m); pose / yaw: the
// gun's reload pose, rolled so the port under the receiver faces the support hand. One shell, by share of its time:
// the hand comes up from `from` (relative to the port) to `seat` by `reach`, pushes the shell `push` into the tube by
// `home`, and drops back. show / gone: when the shell is first drawn, and how far in it stops being drawn.
// hand: the support hand on the carrier [grip point, elbow, axis index->little, palm side] (viewmodel_arms.js).
export const FP_LOAD = {
  ports: { shotgun: [0, -0.052, -0.035], benelli: [0, -0.04, -0.06], w1300: [0, -0.05, -0.05] },
  gun: { pose: [-0.05, -0.01, 0.0, -1.0, 0.0], yaw: 0.08 },
  from: [-0.03, -0.2, 0.17], seat: [0, -0.014, 0.05], push: [0, 0.006, -0.055], reach: 0.42, home: 0.62, show: 0.12, gone: 0.8,
  pose: [0.004, -0.016, 0.04, -0.2, -0.3, 0.3, 0.94, 0, -0.34, 0.1, -1, 0.15],
  shell: { r: 0.0098, len: 0.06, head: 0.012, color: 0x7d1a12 },
};
// Reloads of the guns with neither a magazine nor a loading port (viewmodel_load.js worker): the support hand leaves
// the fore-end, goes down to the belt, comes up to the part that is loaded and back to the fore-end. Per weapon:
// part: the loaded part (weapon builders' names; its middle is the place), home: share of the reload at which the hand
// is on it, show: the part is drawn from then on (the builders show it only when the reload is over), off: the hand's
// place from the part's middle (gun space, m). leave / rise: when the hand has left the fore-end and starts up from
// the belt; push: the last move onto the part; stay / back: how long it stays, and the time it takes back to the fore-end.
// held: what the hand brings ('part': the loaded part itself, 'loader', 'round', 'cell'; viewmodel_load.js); grip: its hold
// (FP_HAND.styles; 'hold' unless given);
// at: the place itself (gun space, m) where the middle of the part is not where a hand loads it.
export const FP_WORK = {
  weapons: {
    crossbow: { part: 'arrow', home: 0.72, show: true, off: [-0.03, -0.012, 0.1], held: 'part' },
    disc: { part: 'disc', home: 0.7, show: true, off: [-0.01, -0.03, 0.05], held: 'part' },
    bazooka: { part: 'rocket', home: 0.7, show: true, held: 'part' },
    homing: { part: 'rockets', home: 0.62, held: 'part', at: [-0.1, 0.05, -0.2] }, // beside the pod, not at its mouth
    gl: { part: 'drum', home: 0.62, held: 'round' },
    tesla: { part: 'glow', home: 0.62, held: 'cell' },
    revolver: { part: 'cyl', home: 0.6, held: 'loader', off: [-0.035, -0.01, 0.05] },
  },
  // the working hand on its carrier [grip point, elbow, axis index->little, palm side] (viewmodel_arms.js): palm up,
  // the fingers to the right and a little forward and up, the thumb ahead: what the hand holds lies across the palm
  // pointing down the gun, the fingers come up its far side and the thumb its near side, the forearm comes from the
  // lower left
  pose: [0, 0, 0, -0.26, -0.3, 0.22, 0.47, 0, 0.88, 0.3, -0.95, 0],
  // what the hand closes round (m): items: radius and half length of the made things; part: limits of the radius
  // taken from the loaded part itself, flat: a part this many times wider than thick is held as a plate; lead: how far
  // ahead of the hand its middle lies at most
  items: { loader: [0.019, 0.03], round: [0.021, 0.05], cell: [0.022, 0.04] }, part: [0.007, 0.034], flat: 2.5, lead: 0.06,
  off: [-0.03, -0.04, 0.04], from: [-0.05, -0.24, 0.2], push: [0, 0.012, -0.03], near: -0.34,
  far: -0.58, // the furthest from the eye the hand works (camera space z at the hip carry, m): the place is brought back to it
  leave: 0.14, rise: 0.3, reach: 0.12, stay: 0.06, back: 0.2,
};
// Slide (player.slide 0..1): holder offset (m) and rotation (rad) at full slide; adsKeep = share removed
// while aiming down sights, so ADS stays on target.
export const FP_SLIDE = { pos: [-0.015, -0.03, 0.03], rot: [0.08, 0.06, 0.22], adsKeep: 0.85 };

// Weapon markings (weapon_markings.js): text per weapon (first line bold), decal length as a share of the
// receiver length (max maxLen m), height position on the receiver (0 bottom .. 1 top), z shift (share of
// length, + toward the stock), lift off the surface (m), fill colour (linear rgb). reticleWindow: radius (m)
// of the red-dot window inside which the dot is visible.
export const MARKINGS = {
  share: 0.42, maxLen: 0.085, heightAt: 0.55, shiftZ: 0.05, lift: 0.0004, fill: [0.42, 0.43, 0.41], reticleWindow: 0.0105,
  text: {
    ar: ['INSPECTED', 'LOT 047193'], shotgun: ['FIELD ISSUE', 'LOT 02281'],
    sniper: ['OPTICAL GROUP', 'BENCH 00834'], revolver: ['PROOFED', 'LOT 40712'],
    minigun: ['ROTARY GROUP', 'LOT 1104'], gl: ['INDEX', 'LOT 0921'],
    crossbow: ['FIELD ISSUE', 'LOT 185'], flamer: ['HOT SURFACE', 'INSPECTED'],
    bazooka: ['LIFT HERE', 'LOT 66'], railgun: ['STORED CHARGE', 'ISOLATE'],
    plasma: ['CELL', 'INSPECTED'], tesla: ['ISOLATE', 'HIGH VOLTAGE'],
    freeze: ['CRYOGENIC', 'COLD SURFACE'], disc: ['FEED', 'LOT 3304'], homing: ['OPTICAL HEAD', 'LOT 77'],
  },
};

// View-model lighting (viewmodel_hd.js): sun self-shadow map size in texels per quality preset (0 = the light
// does not cast at all and holds no map), half-size of the ortho shadow box around the eye (m), its depth
// either side of the light plane (m), depth / normal bias, PCF radius. The tier table is read where a preset is
// applied (src/post.js setQuality), so the map also goes away when the quality drops.
// gated: presets that redraw the map only when the weapon in the hands, or the sun relative to the view, has
// moved more than gate.move metres / gate.turn radians since the last redraw (a reload, a weapon switch, an
// inspect; small sway does not count). Everything else redraws every frame. On the tablet the map is 512
// texels: it matches 1024 pixel for pixel in the crop pairs, and the gate keeps the shadow pass off the frames
// where the weapon is still.
export const VM_LIGHT = {
  shadow: { low: 0, tablet: 512, medium: 1024, high: 1024, ultra: 1024 },
  gated: ['tablet'], gate: { move: 0.004, turn: 0.01, sun: 0.15 },
  shadowBox: 0.55, shadowDepth: 2.5, bias: -0.0004, normalBias: 0.0012, radius: 2,
};

// Camera-space hemisphere and the single view-model irradiance probe. The night lamp's
// 0.3 + 0.7 max(0,N.L) response averages to 0.475 over a sphere.
export const VM_PROBE = { seconds: 0.25, fill: 0.62, fillDirection: [-0.45, 1, 0.55], lampMean: 0.475 };

// Minimum fill on the hands and gun (viewmodel_light.js envFloor). Standing in shade and looking at a bright
// scene, the exposure is set by the bright view and the dark, mostly metallic gun finish sat at the film floor.
// Diffuse fill barely moves a metal finish (a hemisphere-fill top-up tried first moved Town cover's view-model
// median 0.0084 to 0.0090), so the floor is on the view scene's environment light: environmentIntensity is
// kept at least env / exposure, scaled by shade (vmSunK at shadeSunK = full shade, 1 = sun: no floor).
// env 0.6 was picked from measured frames; minExposure clamps the
// exposure used so a very dark scene cannot ask for an unbounded floor.
export const VM_FILL = { env: 0.6, minExposure: 0.25, shadeSunK: 0.1 };

// Glove hands: grip styles for the contact fit (viewmodel_hand_pose.js fitGrip). All lengths in metres of
// hand, angles in radians, vectors in the hand frame (+Y to the knuckles, -Z out of the palm, +X the thumb
// side). back: wrist distance behind the grip point; autoBack [min, max]: instead place the knuckles at the
// far edge of the gripped part (+ edge); seat: wrist height above the grip point when the palm finds
// nothing to rest on; lean: finger tilt toward the thumb side (index..little); start / max: joint ranges
// [mcp, pip, dip]; free: finger curls when nothing is touched; trigger: the firing hand's index finger, on the
// trigger (closed no further than this, less where the guard is in the way). thumb: swings from `from` to `to` until it touches, then flexes toward `toward` by at
// most max [mcp, ip] (a joint that meets nothing takes slack instead); free = [swing 0..1, mcp, ip] when it touches
// nothing, or cannot get clear of a part it starts inside.
const WRAP_THUMB = { from: [0.15, -0.25, -1], to: [0.1, 0.9, -0.45], toward: [0, 1, -0.1], max: [0.5, 0.6], free: [0.9, 0.2, 0.3] };
// The trigger hand's thumb on a pistol grip: laid forward along the side of the gun, as far round as it goes
// without entering the body (tuck: the swing is searched from the `to` end back).
const TUCK_THUMB = { ...WRAP_THUMB, tuck: true, max: [0.45, 0.75], slack: [0.3, 0.6] };
const SIDE_THUMB = { from: [0.75, -0.45, -0.45], to: [0.6, 0.65, -0.45], toward: [0, 0.6, -0.8], max: [0.25, 0.35], free: [0.5, 0.15, 0.2] };
// The relaxed open hand, [index..little][mcp, pip, dip] (rad) and the fingers' spread: a hand at rest hangs half
// closed, each finger a little further than the one before, the fingers not touching. A flat hand with straight
// fingers pressed together is what a mannequin has.
const CUP = [[0.42, 0.58, 0.3], [0.58, 0.74, 0.4], [0.7, 0.86, 0.46], [0.84, 0.92, 0.5]], CUP_LEAN = [0.11, 0.02, -0.07, -0.16];
export const FP_HAND = {
  scale: 1.0, // seats are wrist heights over the grip point: the glove's palm is 22 mm under the wrist line (HAND.palm.zPalm)
  styles: {
    pistol: { autoBack: [0.052, 0.082], seat: 0.036, lean: [0.03, 0, -0.03, -0.08], start: [0.45, 0.5, 0.3], trigger: [0.32, 0.8, 0.35], thumb: TUCK_THUMB },
    handgun: { autoBack: [0.052, 0.082], seat: 0.036, lean: [0.03, 0, -0.03, -0.08], start: [0.45, 0.5, 0.3], trigger: [0.32, 0.8, 0.35], thumb: { ...WRAP_THUMB, max: [0.2, 0.25] } },
    vgrip: { autoBack: [0.052, 0.082], seat: 0.036, lean: [0.03, 0, -0.03, -0.08], start: [0.45, 0.5, 0.3], thumb: WRAP_THUMB },
    fist: { autoBack: [0.055, 0.082], seat: 0.033, lean: [0.03, 0, -0.03, -0.08], start: [0.7, 0.8, 0.4], thumb: { ...WRAP_THUMB, max: [0.6, 0.8] } },
    fore: { autoBack: [0.045, 0.08], seat: 0.045, lean: [0.05, 0, -0.04, -0.1], start: [0.25, 0.3, 0.2], thumb: SIDE_THUMB },
    // support hand of a two-hand pistol hold: wrapped over the firing hand's fingers, thumb forward along the frame
    support: { autoBack: [0.05, 0.085], seat: 0.045, lean: [0.03, 0, -0.03, -0.08], start: [0.45, 0.5, 0.3], thumb: { from: [0.5, 0.8, 0.45], to: [0.4, 0.8, -0.6], toward: [0, 0.2, -1], max: [0.25, 0.3], free: [0.6, 0.15, 0.2] } },
    tube: { autoBack: [0.045, 0.08], seat: 0.05, lean: [0.05, 0, -0.04, -0.1], start: [0.2, 0.25, 0.15], thumb: SIDE_THUMB },
    palm: { back: 0.07, seat: 0.028, lean: [0.1, 0.02, -0.06, -0.14], start: [0.3, 0.42, 0.28], max: [0.5, 0.6, 0.4], free: [0.25, 0.3, 0.2], thumb: { from: [0.9, 0.3, 0.1], to: [0.5, 0.6, -0.7], toward: [0, 0.3, -1], max: [0.3, 0.4], free: [0.4, 0.2, 0.2] } },
    // the one open hand: relaxed, never flat. The fingers curl more from the index to the little finger and stand a
    // little apart, the thumb is brought round in front of the palm (CUP below; also what an opened hand eases to)
    cup: { back: 0.07, seat: 0.035, fixedSeat: true, lean: CUP_LEAN, fixed: CUP, thumb: { fixed: [0.5, 0.62, -0.6], toward: [-0.4, 0.3, -1], curls: [0.25, 0.35] } },
    // round a thing the hand brings (a rocket, a round, a power cell; item: viewmodel_hand_pose.js itemOcc): the palm
    // seats on it, the fingers close on it one by one and the thumb comes over it
    hold: { autoBack: [0.05, 0.085], seat: 0.04, lean: CUP_LEAN, start: [0.3, 0.35, 0.2], free: CUP, thumb: { from: [0.25, -0.25, -1], to: [0.15, 0.9, -0.45], toward: [0.2, 1, -0.1], max: [0.5, 0.6], free: [0.5, 0.3, 0.4] } },
    // a shell lying along the fingers, the thumb behind it
    shell: { back: 0.075, seat: 0.017, fixedSeat: true, lean: [0.04, 0, -0.03, -0.07], fixed: [[0.55, 0.85, 0.5], [0.6, 0.9, 0.5], [0.7, 0.95, 0.55], [0.8, 1.0, 0.55]], thumb: { fixed: [0.2, 0.85, -0.55], curls: [0.3, 0.45] } },
  },
};

// First-person arm (viewmodel_hand.js, viewmodel_glove.js). mitre: how much of a mitre joint's stretch a bent
// knuckle gets, and its limit; texture: map size (px) per tier; pattern: contrast of the sleeve's camouflage
// (1 = as painted); leather: colour of the glove (sRGB) and polish: share of its map roughness; weave: repeats of the fine weave over the map; bump: its height (m); sheen: cloth rim light.
export const FP_ARM = {
  mitre: 0.35, mitreMax: 1.12, anisotropy: 8, texture: { hd: 2048, tablet: 1024, lite: 1024 },
  tint: 0xffffff, roughness: 1, env: 0.8, normal: 1.15, pattern: 0.7, leather: 0x45413a, polish: 1, weave: 90, bump: 0.00012, sheen: 0.5,
  girth: 1.15, // thickness of the sleeved forearm and upper arm against the mesh as made
  gloveGain: 0.86, gloveOwn: 1, // brightness of the glove's own colours, and their share against the one dye
  cuff: 0x4a4636, cuffShare: 1, // the knit cuff that covers the wrist between glove and sleeve: its dye, and its share against bare skin (0: skin)
  fine: 0.7, // strength of the finer yarn shown in the sleeve's weave close to the eye
};

// Local axis of the side-mounted optical sight in the Goliath model.
export const FP_SIGHT_AXIS = { bazooka: [-0.062, 0.043] };

export const FP_CLOTH = { oilskin: 0x455157 }; // sleeve colour of the Pier outfit
// loose: the curls [index..little][mcp, pip, dip] of a hand that has let go (the throwing hand, mid throw): a
// slack cupped hand, never a flat one; throwRelease: how far a full release takes the fingers there.
export const FP_FINGERS = {
  press: [.25,.48,.27], throwRelease: .85,
  loose: CUP,
};

// The fingers' own movement on top of the fitted grips (viewmodel_fingers.js; shares 0..1 of the way a finger opens
// off what it holds, times in s). away: letting go while a weapon is lowered; reach: the open hand between two holds;
// settle: closing on a weapon that came up, from the moment it is within `from` of its place (lag: share of the time
// by which the little finger leads the index finger); slackOff: how far under the loose pose an opened joint goes
// (rad); thumbLift: the thumb's joints (rad).
export const FP_LIFE = {
  away: 0.7, reach: 0.6,
  settle: { from: 0.2, time: 0.5, lag: 0.6, open: 0.85 },
  slackOff: 0.04, thumbLift: [0.3, 0.4],
};

// Attachment centres in the existing cosmetic meshes, plus hanging depth.
export const FP_SLINGS = {
  ar: [[-.024,-.003,-.158],[-.021,-.029,.265],.091],
  shotgun: [[0,-.051,-.507],[0,-.130,.41],.135],
  sniper: [[0,-.061,-.37],[0,-.133,.41],.13],
  bazooka: [[-.030,-.011,-.30],[-.032,-.015,.22],.10],
};

// First-person weapon over a kerb or terrace step (viewmodel_step.js): share of the eye's lag behind the
// stepped feet that the weapon dips by, and the angular frequency (rad/s) of the critically damped spring
// that carries it there, so the weapon has its own inertia instead of moving with the feet in one frame.
export const FP_STEP = { lag: 0.06, omega: 18 }; // s of the eye's vertical rate the weapon trails by (viewmodel_step.js)

// First-person look sway normalized to a 60 Hz reference frame so turning at the same angular speed
// produces the same weapon inertia across 30 / 60 / 120+ Hz displays.
export const FP_SWAY = {
  refHz: 60, dtMin: 1 / 240, dtMax: 1 / 20,
  gain: 0.00045, maxX: 0.035, maxY: 0.03, rate: 9,
};

// Critically damped shoulder follow-through driven by visual recoil and landing displacement (<= 5 mm).
export const FP_SHOULDER = {
  tau: 0.045,       // s, critically damped response time constant
  recoilGain: 0.15, // share of visual recoil setback absorbed into shoulder (+Z)
  landGain: 0.08,   // share of landing dip absorbed into shoulder (-Y)
  maxOffset: 0.005, // m (5 mm hard cap on additional shoulder movement)
};

// Breathing, exertion envelope, and lagged landing weight for first-person body and camera.
export const FP_BREATH = {
  riseTau: 0.35,       // s, exertion envelope rise time constant
  fallTau: 2.5,        // s, exertion envelope recovery time constant
  hzMin: 0.20,         // Hz, resting breathing rate
  hzMax: 0.48,         // Hz, peak exertion breathing rate
  inhaleFrac: 0.40,    // 40% inhale, 60% exhale
  shoulderMin: 0.001,  // m (1 mm peak-to-peak shoulder travel at rest)
  shoulderMax: 0.004,  // m (4 mm peak-to-peak shoulder travel at full exertion)
  elbowCounter: 0.6,   // opposing vertical elbow share of shoulder breath
  weaponShare: 0.35,   // subtle weapon breath coupling (<= 1.4 mm at hip, fades with ADS)
  camMin: 0.0005,      // m (0.5 mm at rest in realistic)
  camMax: 0.002,       // m (2 mm hard cap on realistic vertical camera breath)
  landTrailTau: 0.05,  // s (~50 ms arm landing weight lag behind landDip)
  landElbowGain: 0.06, // m elbow droop per m of lagged landDip
  landElbowMax: 0.008, // m max elbow landing droop
};

// First-person glove and sleeve moisture memory (viewmodel_wet.js): wetting in rain, drying under shelter.
export const FP_WET = {
  wetTau: 2.0,     // s, wetting time constant in exposed precipitation
  dryTau: 12.0,    // s, drying time constant under shelter or dry air
  rainGamma: 0.65, // response curve for rain density
  snowScale: 0.25, // light dampness from melting snow
};

// Directional locomotion weight transfer for first-person shoulders and elbows (viewmodel_weight.js).
export const FP_WEIGHT = {
  tau: 0.075,           // s, critically damped response (60-90 ms)
  accelRef: 24,         // m/s^2 reference acceleration
  fwdTrailMax: 0.004,   // m (+Z shoulder trailing on forward acceleration)
  brakeFwdMax: 0.005,   // m (-Z shoulder forward brace on braking)
  latShiftMax: 0.004,   // m (opposite X shoulder shift on lateral acceleration)
  revTwistMax: 0.0115,  // rad (~0.66 deg, produces 0.4-0.7 deg transient torso twist)
  revAccelMin: 10,      // m/s^2 opposing acceleration threshold for reversal twist
  revHoldTime: 0.14,    // s minimum reversal pulse duration
  backRiseMax: 0.0025,  // m (+Y guarded posture moving backwards)
  backPullMax: 0.0015,  // m (+Z guarded posture moving backwards)
  backPitch: -0.02,     // rad slightly more upright torso pitch moving backwards
  crouchElbowMax: 0.003,// m (<= 3 mm inward elbow settle on crouch transition)
  stepDipMax: 0.0015,   // m strong foot-contact shoulder dip
  stepLatMax: 0.001,    // m strong foot-contact lateral shoulder shift
  maxX: 0.0045, maxY: 0.004, maxZPos: 0.0045, maxZNeg: 0.005,
};
