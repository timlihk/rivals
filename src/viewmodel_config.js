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

// Reloads: share of each weapon's reload tilt that is applied (the full tilt rolled guns nearly on their
// side), and how far the magazine travels (share of magDrop) so the support hand stays in view with it.
export const FP_RELOAD = {
  holdIn: 13, holdOut: 15, // 1/s: how fast a gun loaded shell by shell is carried up to the loading pose, and back
  tilt: 0.8, magHold: 0.4, lift: 0.045, pull: -0.03, pitch: 0.16, // lift: up, pull: away (m), pitch: muzzle up (rad)
  handReturn: 0.075,  // s (60-90 ms) support hand ease-back after reload cancel
  hideOff: 0.95,      // off fraction past the lower edge where a withdrawn mag hides
  withdrawEnd: 0.28,  // reload fraction when withdrawn mag clears the lower edge
  insertStart: 0.38,  // reload fraction when fresh mag enters from below (normal reload)
  resumeInsert: 0.24, // reload fraction when fresh mag enters from below (resumed from 'out')
  handEnd: 0.72,      // reload fraction when support hand finishes returning after H.magIn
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
// [mcp, pip, dip]; free: finger curls when nothing is touched; trigger: the firing hand's index finger, laid
// along the frame. thumb: swings from `from` to `to` until it touches, then flexes toward `toward` by at
// most max [mcp, ip]; free = [swing 0..1, mcp, ip] when it touches nothing.
const WRAP_THUMB = { from: [0.15, -0.25, -1], to: [0.1, 0.9, -0.45], toward: [0, 1, -0.1], max: [0.5, 0.6], free: [0.55, 0.3, 0.4] };
const SIDE_THUMB = { from: [0.75, -0.45, -0.45], to: [0.6, 0.65, -0.45], toward: [0, 0.6, -0.8], max: [0.25, 0.35], free: [0.5, 0.15, 0.2] };
export const FP_HAND = {
  scale: 1.0,
  styles: {
    pistol: { autoBack: [0.052, 0.082], seat: 0.031, lean: [0.03, 0, -0.03, -0.08], start: [0.45, 0.5, 0.3], trigger: [0.045, 0.085, 0.05], thumb: WRAP_THUMB },
    handgun: { autoBack: [0.052, 0.082], seat: 0.031, lean: [0.03, 0, -0.03, -0.08], start: [0.45, 0.5, 0.3], trigger: [0.045, 0.085, 0.05], thumb: { ...WRAP_THUMB, max: [0.2, 0.25] } },
    vgrip: { autoBack: [0.052, 0.082], seat: 0.031, lean: [0.03, 0, -0.03, -0.08], start: [0.45, 0.5, 0.3], thumb: WRAP_THUMB },
    fist: { autoBack: [0.055, 0.082], seat: 0.028, lean: [0.03, 0, -0.03, -0.08], start: [0.7, 0.8, 0.4], thumb: { ...WRAP_THUMB, max: [0.6, 0.8] } },
    fore: { autoBack: [0.045, 0.08], seat: 0.04, lean: [0.05, 0, -0.04, -0.1], start: [0.25, 0.3, 0.2], thumb: SIDE_THUMB },
    // support hand of a two-hand pistol hold: wrapped over the firing hand's fingers, thumb forward along the frame
    support: { autoBack: [0.05, 0.085], seat: 0.04, lean: [0.03, 0, -0.03, -0.08], start: [0.45, 0.5, 0.3], thumb: { from: [0.5, 0.8, 0.45], to: [0.4, 0.8, -0.6], toward: [0, 0.2, -1], max: [0.25, 0.3], free: [0.6, 0.15, 0.2] } },
    tube: { autoBack: [0.045, 0.08], seat: 0.045, lean: [0.05, 0, -0.04, -0.1], start: [0.2, 0.25, 0.15], thumb: SIDE_THUMB },
    palm: { back: 0.07, seat: 0.023, lean: [0.1, 0.02, -0.06, -0.14], start: [0.1, 0.15, 0.1], max: [0.5, 0.6, 0.4], free: [0.25, 0.3, 0.2], thumb: { from: [0.9, 0.3, 0.1], to: [0.5, 0.6, -0.7], toward: [0, 0.3, -1], max: [0.3, 0.4], free: [0.4, 0.2, 0.2] } },
    open: { back: 0.07, seat: 0.03, fixedSeat: true, lean: [0.12, 0.03, -0.07, -0.16], fixed: [[0.06, 0.1, 0.06], [0.04, 0.08, 0.05], [0.06, 0.1, 0.06], [0.1, 0.14, 0.08]], thumb: { fixed: [0.8, 0.6, -0.1], curls: [0.05, 0.1] } },
    relaxed: { back: 0.07, seat: 0.03, fixedSeat: true, lean: [0.06, 0, -0.04, -0.1], fixed: [[0.35, 0.5, 0.3], [0.45, 0.6, 0.35], [0.5, 0.65, 0.4], [0.55, 0.7, 0.4]], thumb: { fixed: [0.6, 0.72, -0.35], curls: [0.2, 0.3] } },
  },
};

// First-person arm (viewmodel_hand.js, viewmodel_glove.js). mitre: how much of a mitre joint's stretch a bent
// knuckle gets, and its limit; texture: map size (px) per tier; pattern: contrast of the sleeve's camouflage
// (1 = as painted); leather: colour of the glove (sRGB) and polish: share of its map roughness; weave: repeats of the fine weave over the map; bump: its height (m); sheen: cloth rim light.
export const FP_ARM = {
  mitre: 0.35, mitreMax: 1.12, anisotropy: 8, texture: { hd: 2048, tablet: 1024, lite: 1024 },
  tint: 0xffffff, roughness: 1, env: 0.8, normal: 0.8, pattern: 0.7, leather: 0x45413a, polish: 0.8, weave: 90, bump: 0.00012, sheen: 0.5,
};

// Local axis of the side-mounted optical sight in the Goliath model.
export const FP_SIGHT_AXIS = { bazooka: [-0.062, 0.043] };

export const FP_CLOTH = { oilskin: 0x455157 }; // sleeve colour of the Pier outfit
export const FP_FINGERS = { press: [.25,.48,.27], throwRelease: .68 };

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
