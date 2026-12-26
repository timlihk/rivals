// Tunables and the one place that knows the soldier asset's bone names and clip timing.
// Swapping assets/soldier.glb for another humanoid means editing only this file.

// glTF node names after GLTFLoader sanitising (spaces become underscores). Rocketbox / 3ds Max Biped rig.
export const BONES = {
  root: 'Bip01', pelvis: 'Bip01_Pelvis', spine: 'Bip01_Spine',
  // bones that turn the upper body toward the aim; the last one carries the shoulders
  chest: ['Bip01_Spine1', 'Bip01_Spine2', 'Bip01_Neck'],
  head: 'Bip01_Head',
  l: { clav: 'Bip01_L_Clavicle', upper: 'Bip01_L_UpperArm', fore: 'Bip01_L_Forearm', hand: 'Bip01_L_Hand',
    thigh: 'Bip01_L_Thigh', calf: 'Bip01_L_Calf', foot: 'Bip01_L_Foot', toe: 'Bip01_L_Toe0',
    fingers: [['Bip01_L_Finger1', 'Bip01_L_Finger11', 'Bip01_L_Finger12'], ['Bip01_L_Finger2', 'Bip01_L_Finger21', 'Bip01_L_Finger22'],
      ['Bip01_L_Finger3', 'Bip01_L_Finger31', 'Bip01_L_Finger32'], ['Bip01_L_Finger4', 'Bip01_L_Finger41', 'Bip01_L_Finger42']],
    thumb: ['Bip01_L_Finger0', 'Bip01_L_Finger01', 'Bip01_L_Finger02'] },
  r: { clav: 'Bip01_R_Clavicle', upper: 'Bip01_R_UpperArm', fore: 'Bip01_R_Forearm', hand: 'Bip01_R_Hand',
    thigh: 'Bip01_R_Thigh', calf: 'Bip01_R_Calf', foot: 'Bip01_R_Foot', toe: 'Bip01_R_Toe0',
    fingers: [['Bip01_R_Finger1', 'Bip01_R_Finger11', 'Bip01_R_Finger12'], ['Bip01_R_Finger2', 'Bip01_R_Finger21', 'Bip01_R_Finger22'],
      ['Bip01_R_Finger3', 'Bip01_R_Finger31', 'Bip01_R_Finger32'], ['Bip01_R_Finger4', 'Bip01_R_Finger41', 'Bip01_R_Finger42']],
    thumb: ['Bip01_R_Finger0', 'Bip01_R_Finger01', 'Bip01_R_Finger02'] },
};
// finger curl axis in the finger bones' local space (Biped: Z), and the curl per joint when gripping
export const FINGER_AXIS = [0, 0, 1];
export const FINGER_CURL = { grip: [1.15, 1.25, 0.8], trigger: [0.55, 0.7, 0.5], thumb: [0.15, 0.35, 0.3] };

// The asset faces +Z; the game's forward at yaw 0 is -Z.
export const MODEL_YAW = Math.PI;

// Locomotion clips: speed (m/s at model scale 1) and phase of the left foot touchdown, measured from the
// clips by tools/fetch-soldier.mjs and a foot-contact scan. Cycle length = speed * clip duration.
export const GAIT = [
  { clip: 'Walk', speed: 1.018, touch: 0.733 },
  { clip: 'Run', speed: 3.067, touch: 0.392 },
  { clip: 'Sprint', speed: 5.863, touch: 0.825 },
];
export const IDLE_CLIP = 'Idle';

export const SOLDIER = {
  // Vault plant: stock sits behind the chest. Barrel is the gun's local -Z; model forward is -Z.
  sling: { offset: [0.18, 0.06, 0.22], rotation: [-0.336, -3.092, 0.0] },
  scale: 0.95, // root scale applied by bot.js (model is 1.84 m tall incl. helmet)
  aimRate: 14, // aim pitch smoothing (1/s)
  legYawRate: 9, // lower-body yaw smoothing (1/s)
  crouchRate: 10,
  crouchDrop: 0.42, // hip drop at crouch 1 (m, model scale)
  airRate: 8, airLift: 0.24, landRate: 30, // landRate: the legs reach the ground at touchdown (1/s)
  maxLegYaw: 0.75, // rad the hips turn toward the travel; the stride itself is turned the rest of the way (soldier_legs.js)
  turnStep: 0.85, // standing still: feet step round once the upper body has twisted this far (rad)
  // hunch: forward set of the shoulders over a shouldered weapon (rad; none when it is carried low); glide: hip
  // drop of a man moving with the weapon up (m, model scale), reached at glideAt m/s
  hunch: 0.17, glide: 0.035, glideAt: 2,
  supportBack: 0.07, // a shouldered long gun: the support hand sits this far back from the weapon's own grip point (m), so that elbow is bent
  chestPitch: 0.55, // share of the aim pitch taken by the spine (the arms and gun take the rest)
  animKeep: 0.15, // share of the clip's own chest motion kept on top of the aim pose
  reachSlack: 0.985, // hands slide back along the gun if the grip is beyond this share of the arm length
  // slide pose (soldier_pose.js slideLegs), metres at model scale / radians: hip drop, backward lean,
  // lead-foot reach ahead of the hips, folded foot position, half stance width, ankle height
  slide: { drop: 0.55, lean: 0.45, lead: 0.62, tuck: 0.05, width: 0.1, ankle: 0.09 },
};

// Legs (soldier_legs.js). contact: a foot whose lower end (heel or toe) is within this of its standing height is
// on the ground (m); maxStretch: a planted foot lets go when dragged this far from the clip's foot (m); release:
// 1/s the leftover offset fades during the swing; backLift / backFlat: foot lift kept / foot pitch flattened when backpedalling; pelvisLean: share
// of the body lean taken by the pelvis; airVy: vertical speed scale; stepSpeed: slower than this a foot coming
// down is not a footstep event; crouchWalk: share of the crouch drop given back when moving at crouchWalkAt m/s.
export const LEGS = { contact: 0.035, maxStretch: 0.3, release: 18, backLift: 0.6, backFlat: 0.8, pelvisLean: 0.5, airVy: 5, stepSpeed: 0.5,
  bootGap: .065, ankleRelease: 14, swingSpeedCap: 9,
  // standing combat stance: extra half-width, support-side (left) foot ahead / other foot behind (m at model
  // scale), hip drop that bends the knees, hips set back and pelvis tipped forward (m, rad); it applies below
  // standBelow m/s and comes in at standRate 1/s. catchLift: height a foot is lifted per metre it has to catch
  // up after being left behind (moving off from rest), at most catchLiftMax (m); landAir: the feet take the
  // ground once the airborne weight is under this (the first frame of a landing), so they plant where they come down
  stand: { width: 0.045, lead: 0.13, trail: -0.10, drop: 0.045, back: 0.03, lean: 0.07, knee: 0 },
  standBelow: 0.6, standRate: 7, catchLift: 1.0, catchLiftMax: 0.11, landAir: 0.9,
  crouchWalk: 0.5, crouchWalkAt: 1.5,
  // settling after a stop: once the stance weight is past `stance`, a planted boot further than `gap` (m, model
  // scale) from its place in the stance steps there, one boot at a time
  settle: { stance: 0.9, gap: 0.07 },
  // crouched stance (soldier_math.js crouchStance): extra half-width, lead foot ahead / other foot (negative:
  // behind), m at model scale; knee: extra outward pull of the knee pole at full crouch (m)
  crouchStance: { width: 0.05, lead: 0.12, trail: -0.08, knee: 0.3 },
  // jump pose: [fore-aft (m, + ahead), height above the standing ankle (m)] for the lead and the trailing foot,
  // rising and falling; airWidth: half the stance width in the air
  airUp: { lead: [0.2, 0.26], trail: [-0.22, 0.12] }, airDown: { lead: [0.14, 0.1], trail: [-0.1, 0.03] }, airWidth: 0.1 };

// Body weight (soldier_body.js). Speeds m/s at model scale, angles rad.
export const BODY = {
  accelRate: 9, accelLean: 0.016, maxLean: 0.2, leanRate: 7, // lean per m/s² of acceleration
  runSpeed: 4.5, runLean: 0.17, strafeLean: 0.08, // steady lean at run speed (forward / sideways)
  sprintFrom: 6.0, sprintRate: 6, sprintLean: 0.12,
  landFrom: 2.2, landMax: 11, landKick: 0.3, landK: 150, landC: 15, landDrop: 0.3, // landing dip spring
  breathHz: 0.27, breathHzHard: 0.8, breathAmp: 0.012, breathAmpHard: 0.034, exertUp: 0.5, exertDown: 0.14,
  sway: 0.0035,
  shoulderFollow: 9, maxTwist: .26, turnWarp: .65, warpDistance: 1.5,
  stepShift: .025, shiftSpeed: 1.45,
  // strideTwist: shoulder swing against the hips at run speed (rad); strideBob / strideGun: pitch of the weapon
  // per footfall (rad) and the share of the shoulder swing its muzzle follows; idleShift: sideways drift of the
  // hips over planted feet when standing (m, model scale) at idleShiftHz
  strideTwist: .075, strideBob: .014, strideGun: .35, idleShift: .016, idleShiftHz: .11,
};

// Weapon carry poses in the aim frame (x right, y up, z back), relative to the base of the neck, metres.
// 'butt' poses put the stock end on the shoulder; 'grip' poses place the weapon origin directly.
export const CARRY = {
  // low: the lowered carry (sprinting, drawing): extra rotation (rad, XYZ) and offset of the weapon, keep = share
  // of the aim pitch the lowered weapon still follows
  long: { butt: [0.12, -0.03, 0.015], twist: -0.42, headTilt: 0.27, headDip: 0.24, low: { rot: [-0.62, 0.62, 0.3], pos: [-0.05, -0.15, 0.0], keep: 0.3 } },
  bazooka: { butt: [0.13, 0.02, 0.0], twist: -0.35, headTilt: 0.18, headDip: 0.05, low: { rot: [-0.3, 0.1, 0], pos: [0, -0.02, 0], keep: 0.5 } },
  revolver: { grip: [0.03, 0.05, -0.39], twist: -0.12, headTilt: 0.05, headDip: 0.02, low: { rot: [-0.95, 0.25, 0], pos: [0.1, -0.3, 0.16], keep: 0.3 } },
  knife: { grip: [0.2, -0.3, -0.36], rot: [0.5, 0.15, 0], twist: 0.15, headTilt: 0, headDip: 0 },
  // minigun: carried low at the waist on the right, barrels level with the aim
  heavy: { grip: [0.12, -0.4, -0.3], twist: -0.3, headTilt: 0.05, headDip: 0.05 },
  // limpet charges: charge in the right hand and detonator in the left, held out in front of the chest
  gadget: { grip: [0.0, -0.24, -0.38], twist: -0.05, headTilt: 0, headDip: 0.12 },
};
// Weapon handling (soldier_handling.js). Times in s, rates 1/s, offsets m in the aim frame (x right, y up,
// z back), points in the soldier's frame at model scale (y from the feet).
export const HANDLING = {
  // in a burst the kick is over within cycleShare of the time between shots (never shorter than cycleMin) and
  // rises within attackShare of that
  recoil: { attack: .025, settle: .19, stock: .036, muzzle: .083, shoulder: .085, twist: .06, cycleShare: .9, cycleMin: .03, attackShare: .4 },
  reloadLook: .32, reloadHunch: .07, throwDip: .10,
  lowAfterShot: 0.7, lowRate: 6, raiseRate: 16, drawTime: 0.34, cantRate: 10,
  // reload progress marks: cant in / hand on the magazine / at the pouch / leaves the pouch / back on the
  // magazine / seated (hand returns to the grip, cant out)
  reload: [0.1, 0.24, 0.44, 0.54, 0.74, 0.84],
  cant: { rot: [0.5, 0.2, 0.6], pos: [0.0, -0.09, 0.07] },
  pouch: [-0.17, 1.02, -0.17], // spare magazines: front of the belt, left
  magDrop: [0, -0.05, -0.11], // magazine well from the trigger grip, for weapons without a magazine part
  // leanBack / leanFwd: the body rocks back as the arm winds up and follows the throw forward (rad)
  throw: { time: 0.56, from: 0.0, wind: 0.3, release: 0.52, back: [-0.30, 1.72, 0.30], fwd: [-0.06, 1.52, -0.74], twist: 0.55, leanBack: 0.14, leanFwd: 0.2 },
  swing: { time: 0.26, recover: 0.22, from: [0.14, 0, 0], to: [-0.34, 0, 0], lift: 0.2, reach: 0.3, yaw: [-0.7, 1.0], pitch: -0.35, twist: [-0.3, 0.45] },
};
// Hand orientation on each grip in gun space: f = wrist->knuckles, n = palm normal.
export const HAND_POSE = {
  r: { f: [0, -0.45, -1], n: [-1, 0, 0.1] },
  l: { f: [0.75, 0.25, -0.55], n: [0.15, 1, 0.1] },
  lRevolver: { f: [0.25, -0.55, -1], n: [1, 0, 0] },
  rKnife: { f: [0, -0.15, -1], n: [-1, 0, 0] },
  lVgrip: { f: [0.3, -0.45, -1], n: [1, 0, 0.1] },
};

// Hit volumes: [parent bone, from, to, width, depth, zone]. from/to are bone names or [bone, dx, dy, dz]
// offsets in bind pose (model space, facing -Z after MODEL_YAW, metres).
export const HIT_BOXES = [
  ['Bip01_Head', ['Bip01_Head', 0, -0.02, -0.015], ['Bip01_Head', 0, 0.255, -0.015], 0.24, 0.27, 'head'],
  ['Bip01_Neck', 'Bip01_Neck', ['Bip01_Head', 0, 0.01, 0], 0.13, 0.13, 'body'],
  ['Bip01_Spine2', 'Bip01_Spine2', ['Bip01_Neck', 0, -0.02, 0], 0.4, 0.28, 'body'],
  ['Bip01_Spine1', 'Bip01_Spine1', 'Bip01_Spine2', 0.37, 0.27, 'body'],
  ['Bip01_Spine', 'Bip01_Spine', 'Bip01_Spine1', 0.34, 0.25, 'body'],
  ['Bip01_Pelvis', ['Bip01_Pelvis', 0, -0.1, 0], 'Bip01_Spine', 0.36, 0.25, 'body'],
  ['Bip01_L_UpperArm', 'Bip01_L_UpperArm', 'Bip01_L_Forearm', 0.115, 0.115, 'limb'],
  ['Bip01_R_UpperArm', 'Bip01_R_UpperArm', 'Bip01_R_Forearm', 0.115, 0.115, 'limb'],
  ['Bip01_L_Forearm', 'Bip01_L_Forearm', 'Bip01_L_Finger2', 0.095, 0.095, 'limb'],
  ['Bip01_R_Forearm', 'Bip01_R_Forearm', 'Bip01_R_Finger2', 0.095, 0.095, 'limb'],
  ['Bip01_L_Thigh', 'Bip01_L_Thigh', 'Bip01_L_Calf', 0.17, 0.17, 'limb'],
  ['Bip01_R_Thigh', 'Bip01_R_Thigh', 'Bip01_R_Calf', 0.17, 0.17, 'limb'],
  ['Bip01_L_Calf', 'Bip01_L_Calf', 'Bip01_L_Foot', 0.125, 0.125, 'limb'],
  ['Bip01_R_Calf', 'Bip01_R_Calf', 'Bip01_R_Foot', 0.125, 0.125, 'limb'],
  ['Bip01_L_Foot', ['Bip01_L_Foot', 0, -0.05, 0.07], ['Bip01_L_Toe0', 0, 0.04, -0.07], 0.11, 0.1, 'limb'],
  ['Bip01_R_Foot', ['Bip01_R_Foot', 0, -0.05, 0.07], ['Bip01_R_Toe0', 0, 0.04, -0.07], 0.11, 0.1, 'limb'],
];

// Ragdoll (soldier_death.js drives soldier_ragdoll.js). Lengths in metres at model scale 1, speeds in m/s.
export const RAGDOLL = {
  // solver: gravity, air drag (1/s), share of sliding speed lost per contact, speed kept per step while
  // resting on a surface, constraint iterations, largest sub-step (s) and most sub-steps per frame, travel per
  // step (m) above which the step is halved, sleep: slower than sleepSpeed for sleepTime -> frozen
  solver: { gravity: 9.81, drag: 0.35, friction: 0.6, restKeep: 0.9, iterations: 6, maxStep: 1 / 60, maxSubsteps: 4, tunnel: 0.07, sleepSpeed: 0.16, sleepTime: 0.45,
    // down (lieShare of the particles resting on something) and slower than lieSpeed (m/s) for lieTime (s): braked
    // to rest over lieEase (s) (src/soldier_ragdoll.js)
    lieSpeed: 2.6, lieShare: 0.5, lieTime: 0.6, lieEase: 0.6,
    // a particle whose centre is inside a box no more than stepUp (m) under its top leaves through the top
    stepUp: 0.3 },
  maxTime: 7, // s after which the body is frozen whatever it is doing
  minTime: 0.9, // never frozen earlier than this
  lateTime: 3, lateSpeed: 0.6, // after lateTime s the body is frozen once nothing moves faster than lateSpeed m/s
  // sphere radius per particle group (body thickness against floors and walls)
  radius: { hip: 0.115, shoulder: 0.12, head: 0.115, elbow: 0.055, hand: 0.045, knee: 0.07, foot: 0.075 },
  // inverse mass per group (smaller = heavier)
  inv: { hip: 0.3, shoulder: 0.35, head: 0.9, elbow: 1.4, hand: 2.2, knee: 0.9, foot: 1.3 },
  headUp: 0.1, // head particle above the head joint
  spineSoft: 0.7, // stiffness of the torso's diagonal braces (1 = rigid, lower lets the shoulders twist)
  neck: [0.86, 1.03], // head-to-hip distance range as a share of its length at death (how far the head can nod)
  foldArm: 0.25, foldLeg: 0.46, // closest hand-shoulder / foot-hip distance as a share of the limb length
  thighFold: 0.5, // closest knee-to-shoulder distance (m): the thigh cannot fold onto the chest
  kneeGap: 0.16, footGap: 0.16, crossGap: 0.14, headGap: 0.17,
  kneeFwd: 0.02, kneeK: 0.5, hipBack: -0.14, elbowK: 0.15, torsoR: 0.1,
  // muscle tone: for a moment the limbs keep their pose, then give way (stiffness k decays with time constant
  // tau s, each leg a random share of it so one knee goes first)
  collapse: { kneeSpeed: .85, pelvisSpeed: .68, swingKeep: .72 },
  tone: { leg: 0.3, arm: 0.2, neck: 0.4, tau: 0.13, spread: 0.8 },
  // killing-shot impulse: base = whole-body share of the push, near = extra share for the particles within
  // reach m of the hit point; bullet m/s per unit power (soldier_hitinfo.js sets power from the weapon);
  // blast: outward and upward speed per unit power, tumble = random share per particle
  impulse: { base: 0.3, near: 1.0, reach: 0.38, bullet: 1.2, head: 1.5, blastOut: 3.4, blastUp: 2.8, blastMaxOut: 9.5, blastMaxUp: 6.2, wakeOut: 7.8, wakeUp: 4.8, tumble: 0.35, velKeep: 0.85 },
  limpRate: 9, // hands / feet relax to their rest pose (1/s)
  fallSpeed: 1.6, // torso impact speed (m/s) that counts as the body hitting the ground (bodyFall event)
  gun: { out: 0.7, up: 0.15, blastOut: 3.2, blastUp: 2.4, spin: 4.2, rest: 14, lift: 0.035 },
};

// Hit strength (soldier_hitinfo.js): power = damage / refDamage clamped to [minPower, maxPower]; a blast scales
// with its damage against blastRef; memory = s a hit stays "the killing shot" for the death that follows;
// shotRise = jump in bot.recoil that counts as a shot.
export const HIT_INFO = { refDamage: 34, minPower: 0.5, maxPower: 2.2, knife: 0.7, blastRef: 90, blastBigMul: 1.35, memory: 0.5, shotRise: 0.3 };

// Team markers (soldier_team.js): cloth bands on both upper arms and round the helmet and a recognition panel
// on the upper back, in the team colour (sRGB) over the unchanged camouflage. Bones are glTF node names.
export const TEAMS = {
  // palette: 'standard' (blue vs red) or 'colorblind' (blue vs orange, safe for red-green colour blindness)
  palette: 'standard',
  palettes: {
    standard: { blue: [0.1, 0.38, 1.0], red: [1.0, 0.12, 0.08] },
    colorblind: { blue: [0.1, 0.42, 1.0], red: [1.0, 0.55, 0.04] },
  },
  blue: {}, red: {},
  paint: 1.0, // share of team colour over the texture on the markers
  arms: [['Bip01_L_UpperArm', 'Bip01_L_Forearm'], ['Bip01_R_UpperArm', 'Bip01_R_Forearm']],
  // arm band, dyed into the sleeve: centre along the upper arm (0 shoulder .. 1 elbow), width (m), reach = how
  // far from the arm's axis a sleeve vertex may be (m), soft = distance over which the paint weight ramps (m)
  armAt: 0.5, armWidth: 0.10, forearmAt: 1.43, forearmWidth: .06, armReach: 0.16, armSoft: 0.12,
  // a vertex with more skin weight than torsoMax on these bones is body, not sleeve
  torso: ['Bip01_Pelvis', 'Bip01_Spine', 'Bip01_Spine1', 'Bip01_Spine2'], torsoMax: 0.35,
  headBone: 'Bip01_Head',
  // back panel: bone, height of its centre above that joint, panel height, arc (rad) and stand-off (m)
  panel: { bone: 'Bip01_Spine2', up: 0.11, height: 0.075, arc: 1.0, pad: 0.006 },
  tagHeight: 0.38, // name-tag anchor above the head joint (m)
  // Beyond match distances the whole visible body carries the team livery. Distances are world metres. It starts
  // past the close-range sweep (3-15 m), where the arm, helmet and shoulder markings carry the team.
  distanceColour: { from: 18, to: 28, fill: 1.44, rim: 1.32, fogKeep: 0.9 },
  // Bind-space limits (metres) of the helmet band and the two ID patches on the shoulder caps; paintEdge = ramp.
  helmetBand: { height: 1.755, halfWidth: .026 },
  shoulderTab: { height: 1.43, halfHeight: .045, offset: .19, halfWidth: .04 },
  paintEdge: .055,
  // Close-range marks (src/soldier_team_shader.js): nearK = rangeFade by which the distance look has fully taken
  // over (0.35 = about 21 m); markGrow = how far the paint threshold drops by then (the narrow close-range tape
  // widens back to the distance bands); tape = albedo scale of the dyed tape against the distance dye.
  // nightRim: share of the night rim light (weather NIGHT preset) kept up close; all of it from nearK on.
  near: { nearK: '0.35', markGrow: '0.30', tape: '0.55', nightRim: '0.3' },
  // The same marks as cloth, inside about 12 m (all gone by nearK): grey = share of the dye's own grey mixed in
  // (dyed nylon is never pure colour); shade = [floor, slope] of its brightness over the camouflage's value under
  // it, so folds, seams and the print show through. The paint it replaces was .46 + 1.4 x value: the same at a
  // mid value (.16), darker in the folds, brighter on the pale print. A slope of 3 hid the red at 10 m in shade.
  cloth: { grey: 0.15, shade: [0.3, 2.4] },
  blueGreen: .06, // green added to the blue dye so it reads as blue, not navy, in cool shade
};

// The look without the visibility aids (src/soldier_team_shader.js; the setting is easySee, src/access_settings.js).
// albedo: scale of the scanned uniform's colour (the scan is paler than worn cloth); helmetCanvas: share of the
// pale canvas over the helmet scan; ambient: extra share of the scene's own indirect light on him.
// far: at 44 m, the albedo of the legs and the indirect light's extra share on the upper half.
// night: shares of the night weather's rim light and of its flat light on soldiers, near and at 44 m (there it is
// what is left to find him by).
// team: share of dyed cloth at range on the yoke, helmet cover, rest of the jacket (body) and trousers (legs);
// dye = its albedo against the team dye; from / to = the rangeFade over which it comes in (.05 = about 14 m,
// .5 = 26.5 m).
export const NATURAL_LOOK = {
  albedo: 0.95, helmetCanvas: 0.4, ambient: 1.3, far: { legs: 0.5, ambient: 2.8 },
  night: { rim: 0.35, near: 0.3, far: 2 },
  team: { yoke: 0.85, helmet: 0.85, body: 0.0, legs: 0.0, yokeFrom: 1.33, yokeTo: 1.43, dye: 1.7, from: 0.05, to: 0.5 },
  // one man's fatigues against the next, by his face number: dark olive, coyote tan, and the pale scan as it is
  // (colour factors; none above 1: sunlit pale cloth is already near the top of the tone curve, so brighter does
  // not show). With the team dye on shoulders and helmet only, this is the value that differs between far figures.
  wash: [[0.40, 0.47, 0.36], [0.78, 0.68, 0.50], [1.0, 1.0, 1.0]],
};

// Material-space ripstop yarn density, along the two axes of the full atlas, and normal amplitude.
// sheen: share of the arriving map light the cloth nap returns at grazing angles (all ranges).
// hq: cloth detail drawn only on the full-detail tiers (SOLDIER_HQ, soldier_cloth_shader.js): mid-scale
// aperiodic folds and wear/dust on lower legs and cuffs; frozen out of tablet/low. There is no
// regular ripstop/weave grid: it read as plaid at 1-3 m; the original subpixel weave stays the only
// thread relief and dies out before 0.5 m via its pixel-footprint cut.
export const CLOTH = {
  threads: [480, 360], depth: .15, sheen: .5,
  hq: {
    foldUV: [24, 31], foldDetail: 2.35, foldDepth: 2.8,
    crease: [.78, 1.12], grime: .55, grimeColour: [.30, .28, .23], rough: .19,
  },
};

// Distance LOD (m from the camera that last drew the soldier). Beyond gunNear the held weapon swaps to its
// merged single-mesh version (soldier_guns.js). Finger and toe bones (never hitbox ancestors) ease off past
// `finger` and hold their last pose past `hold` or when the body was not drawn. halfRate is unused: the
// full stack, including every hitbox bone, still runs every update so a far pose matches a near one.
export const SOLDIER_LOD = {
  gunNear: 7, halfRate: 35, finger: 12, hold: 22, fingerBlend: 0.5, liteMinArea: 4e-6,
}; // liteMinArea: m², smaller triangles dropped

// Hit reactions (soldier_react.js). Springs: k stiffness (1/s²), c damping (1/s) for the torso, the head
// (snappier) and the slow group (hip drop, knee buckle, stagger). *V = starting speed of a jolt per unit
// strength (rad/s, or m/s for stagger / drop); strength = damage / refDamage within [min, max], x blast for an
// explosion. head = share of the torso jolt the head adds; gun = share the weapon is thrown off; legBelow =
// limb hits lower than this (m above the feet, model scale) are leg hits; maxAngle / maxSlow cap a pile-up of
// hits; flash = brightening of the body for flashTime s.
export const HIT_REACT = {
  flash: 0.12, flashTime: 0.05,
  refDamage: 30, min: 0.45, max: 1.7, blast: 1.5,
  k: 150, c: 11, kHead: 230, cHead: 17, kSlow: 80, cSlow: 11,
  pitchV: 6.6, rollV: 5.2, twistV: 6.4, headV: 10, shoulderV: 8.5, staggerV: 1.5, dropV: 1.2, buckleV: 4.4, buckleDrop: 0.15,
  head: 0.5, gun: 0.6, legBelow: 0.98, maxAngle: 0.7, maxSlow: 0.3,
  // the flinch: start speed, and how much of it goes to the trunk's curl, the head's duck (rad), the hips (m) and the weapon
  flinchV: 3.2, flinchChest: 1.1, flinchHead: 0.9, flinchDrop: 0.3, flinchGun: 0.8,
};

// Metres (root space unless planting on geometry), radians, and fractions of traversal time.
export const TRAVERSE = {
  peekRoll: 0.58, hipShare: 0.12, centerRate: 8,
  vaultTuck: 0.92, mantleTuck: 1, reachIn: 0.19, release: 0.42,
  hipDrop: 0.68, fold: 1.25, handWidth: 0.24, palmHeight: 0.035,
  // Judged in the real game: the capsule's feet are level with the top within a third
  // of the move, so a body drawn standing on them hovers over the obstacle with its hands in the air.
  // Vault: the hands go to the middle of the top (handIn m past the near edge at most) and leave it between
  // handOff phases; the chest folds down over them (fold share between foldIn / foldOut phases); the legs stay
  // long at the take-off and reach down again for the landing (legReach m, between the phases given).
  vault: { handIn: 0.3, handOff: [0.5, 0.74], hipDrop: 0.84, fold: 1.12, foldIn: [0.03, 0.17], foldOut: [0.5, 0.8],
    tuckGain: 1.5, legReach: 0.42, takeOff: [0.1, 0.2, 0.2, 0.32], landing: [0.83, 0.9, 0.96, 1] },
  // Mantle: he hangs from his arms beside the ledge (hips drop m below where the capsule would put them and clear m
  // out from its face: forward m toward the wall at most, back m away from it at most; feet hangFoot m below their
  // standing place and hangBack m behind the hips), presses up, puts the lead foot on the ledge (kneeIn m past
  // his hands) and stands over it. Phases: hang in / out, trailing leg out, hands in / off, lead foot up / handed
  // back to the gait.
  mantle: { drop: 1.12, clear: 0.3, forward: 0.4, back: 0.4, hangFoot: 1.04, hangBack: 0.05, kneeIn: 0.1, reachLean: 0.4, pressLean: 0.7,
    hangIn: [0.1, 0.27], hangOut: [0.44, 0.95], trailOut: [0.46, 0.66], handIn: 0.12, handOff: [0.56, 0.8],
    kneeUp: [0.3, 0.42], kneeOver: [0.4, 0.52], kneeOut: [0.86, 1] },
  highReach: 1.45, lowReach: 0.80, handReach: 0.48, ankleLift: 0.15,
  // A mantle brings one knee onto the ledge, then the hips rise over the planted foot.
  kneeForward: 0.46, kneeLift: 0.27, hangingFoot: -0.22,
  pullFrom: 0.40, standAt: 0.84, standLift: 0.5,
  legSweep: 0.62, leadStep: 0.24, trailStep: -0.17,
};

// Near-field receivers. Distances in metres, footprint dimensions are half-axes at full scale.
export const SOLDIER_SURFACE = {
  contactNear: 24, contactEnd: 48, contactHeight: .29, ankle: .08, width: .125, length: .215,
  opacity: .65, reflectNear: 12, reflectEnd: 20, mirrorCell: .047,
};

// One man against the next (src/soldier_gait.js manGait): ranges of his lean factor, shoulder swing factor, extra
// hunch (rad), extra half stance width (m, model scale), head busyness factor and extra standing hip drop (m).
export const GAIT_MAN = { lean: [0.8, 1.25], swing: [0.6, 1.5], hunch: [-0.035, 0.05], width: [-0.012, 0.022], head: [0.6, 1.4], drop: [-0.01, 0.02] };

// The head (src/soldier_gait.js HeadLook). lead: s of the body's turn the head is ahead by, at most maxLead rad;
// rateFollow / follow: 1/s the turn rate and the head follow; a man looks about once his weapon has been quiet
// for calmAfter s (fully after calmRamp more): every hold[0..1] s a new point within glance rad to either side
// (glanceUp up or down), straight ahead `front` of the time; half of it at runSpeed m/s.
export const HEAD_LOOK = { lead: 0.16, maxLead: 0.5, maxRate: 6, rateFollow: 10, follow: 9, calmAfter: 2.5, calmRamp: 1.5,
  hold: [1.2, 3.6], glance: 0.42, glanceUp: 0.1, front: 0.35, glanceRate: 5, runSpeed: 4.5 };
