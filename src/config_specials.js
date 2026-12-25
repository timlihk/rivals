// The three "specials": deliberately unrealistic, fun weapons: a GRAPPLE GUN, a
// REMOTE-CONTROLLED DRONE and a SHRINK RAY. Every number the three pure modules use lives here and is GAME
// TUNING (not a fact about anything). The logic is src/special_grapple.js, src/special_drone.js and
// src/special_shrink.js; the replication codecs are src/special_net.js; the design, the balance and the
// integration checklist are the design notes.
//
// Units: distances in m, speeds in m/s, accelerations in m/s^2, times in s, rates in 1/s, angles in rad,
// hp in hit points, 0..1 values are shares. The defaults are BEGINNER-FRIENDLY: forgiving timings, short stuns,
// generous ranges, low frustration. The game wires these through src/specials_play.js.
import { ROUNDS } from './config_ballistics.js';

// ------------------------------------------------------------------------------------------- grapple gun
// Fire a hook along the aim ray; it sticks to world geometry and reels the player in on a rope that can
// only pull. A hook that lands on an enemy pulls THEM a short way instead.
export const GRAPPLE = {
  range: 40,            // m: longest rope; a hook that reaches it without a hit is a miss
  hookSpeed: 70,        // m/s the hook travels (so the longest shot takes 0.57 s)
  cooldown: 1.0,        // s after a release before the next shot
  missCooldown: 0.6,    // s after a miss or a refused surface
  retractTime: 0.25,    // s the hook takes to fly back to the hand after a release
  minLength: 1.0,       // m: the rope never reels shorter than this
  reelSpeed: 9,         // m/s the rope shortens while reeling
  autoReel: true,       // true: the rope reels by itself shortly after it sticks (no need to hold a key)
  autoReelDelay: 0.12,  // s after the hook sticks before the automatic reel starts
  springK: 60,          // 1/s^2: rope stiffness; acceleration = springK * stretch
  damper: 9,            // 1/s: rope damping toward the wanted radial speed
  maxAccel: 60,         // m/s^2: the most the rope may add in one frame
  maxSpeed: 18,         // m/s: the player's speed is capped to this while roped
  releaseMaxSpeed: 14,  // m/s: the player's speed is capped to this on the frame the rope lets go
  arriveDist: 1.1,      // m: closer than this to the anchor the rope lets go by itself
  ledgeDist: 2.2,       // m: inside this the state reports nearLedge (the vault code may take over)
  ledgeMinRise: 0.6,    // m: the anchor must be at least this far above the rope's end to count as a ledge
  losGrace: 0.25,       // s the rope survives a broken line of sight (a door closing, a corner)
  losSlack: 0.05,       // m: a ray hit this close to the anchor is the anchor face, not a blocker
  fallGuard: 0.6,       // s after the rope lets go during which landing damage is waived
  // ---- hooking an enemy: the target is pulled toward the shooter
  enemyPullMax: 6,      // m: the most one hook moves an enemy
  enemyPullSpeed: 12,   // m/s the target is dragged
  enemyPullMargin: 0.35,// m the pull stops short of any wall, so a body never ends inside one
  enemyGap: 1.0,        // m the pull stops this far from the shooter, so the two bodies never overlap
  enemyStun: 0.6,       // s the target cannot act after being hooked (short: it is a toy)
  enemyDmg: 5,          // hp the hook itself does (small; 0 turns it off)
  // ---- tolerances
  eps: 1e-6,            // m / s comparisons of "did it arrive"
  minDir: 1e-6,         // a direction shorter than this is treated as "straight ahead"
};

export const GRAPPLE_PHASES = ['idle', 'flying', 'attached', 'reeling', 'released'];
export const GRAPPLE_KINDS = ['', 'world', 'enemy'];
// surfaces a hook may not stick to (the world query reports them in out.tag)
export const GRAPPLE_REFUSED = ['moving', 'broken'];

// ------------------------------------------------------------------------------------------------- drone
// A small quadcopter the player pilots in first person while their body stays behind, crouched and
// vulnerable. It marks enemies for the team and can dive-bomb once; it has hit points and a battery.
export const DRONE = {
  radius: 0.22,         // m: the drone's collision sphere
  perMatch: 10,         // drones each combatant may lose per match (src/drone_stock.js); 0 or Infinity: unlimited
  hp: 50,               // hp: shot down at 0 (50, not 30: a Hard bot's rifle round is 32.4, design decision 2026-12-21)
  // ---- flight
  maxSpeed: 11,         // m/s horizontal
  maxVertSpeed: 5,      // m/s vertical
  maxAccel: 16,         // m/s^2 horizontal, reached at full tilt
  vertAccel: 12,        // m/s^2 from the up / down input
  drag: 2.2,            // 1/s horizontal drag
  vertDrag: 4,          // 1/s vertical drag
  hoverGain: 6,         // 1/s extra vertical damping with no up / down input (holds the height for a new player)
  maxTilt: 0.35,        // rad: the drone banks this far at full input; the acceleration follows the tilt
  tiltRate: 8,          // 1/s how fast the tilt follows the input
  spoolTime: 0.4,       // s after take-off during which the thrust ramps up
  subStep: 0.15,        // m: the longest step of one sweep, so a fast drone cannot tunnel
  skin: 0.02,           // m kept between the drone and a surface it touches
  bounce: 0.2,          // 0..1 share of the speed into a wall it springs back with after a hard hit
  bounceMin: 1.5,       // m/s into the surface below which a contact just slides (no bounce, no jitter)
  slideIters: 3,        // contacts resolved in one sub-step (a corner is two)
  // ---- limits
  minAlt: 0.4,          // m above the floor below it
  maxAlt: 14,           // m above the floor below it
  maxRange: 45,         // m from the pilot: the sphere a limited drone cannot leave (see playerRangeLimit)
  rangeWarn: 30,        // m: a limited drone's picture starts to break up here (signal 1 -> 0 at maxRange)
  playerRangeLimit: false, // false: the player's drone flies anywhere in the map (bounds and maxAlt still hold it) at full signal; bots always keep maxRange
  // ---- what a receiver accepts as a remote drone pose (specials_logic.js poseInMap): the map bounds grown by
  // DRONE_HULL.boundsPad (the honest drone is walled in at the bounds), at most maxAlt + poseAltSlack above the
  // floor under the pose (the honest drone may sit one frame above that after it flies off a roof edge)
  poseAltSlack: 2,      // m above floor + maxAlt still accepted
  poseMinY: -50,        // m: no map has a floor below this; a pose under it is refused
  // ---- timers
  batteryMax: 300,      // s of flight on one charge (5 min)
  deployTime: 0.35,     // s from the hand to a hover
  deployUp: 0.5,        // m above the pilot's eye it starts from
  deployFwd: 0.6,       // m in front of the pilot's eye it starts from
  deployRise: 2.5,      // m/s it rises while deploying
  recallCooldown: 1.5,  // s before it can be sent up again after a recall
  batteryCooldown: 5,   // s after the battery ran out
  destroyCooldown: 8,   // s after it was shot down or blew itself up
  // ---- marking
  markRange: 40,        // m: how far it can mark
  markTime: 0.5,        // s the crosshair must rest on an enemy to mark it
  markLife: 8,          // s a mark lasts
  maxMarks: 6,          // marks kept at once (the oldest goes first)
  // ---- dive attack (one shot: it destroys the drone)
  diveSpeed: 16,        // m/s
  diveTime: 1.6,        // s before it blows up in mid-air anyway
  diveRadius: 3.0,      // m splash radius
  diveDmg: 45,          // hp at the centre of the splash
  // ---- camera
  camUp: 0,             // m the camera sits above the drone's centre
  lookPitch: 1.5,       // rad: view stop, the same clamp as player.js
  rollFromTilt: 0.6,    // share of the sideways tilt that becomes camera roll
  fovKick: 8,           // deg added to the field of view at full speed
  // ---- sound
  humRange: 70,         // m: the rotor hum fades (squared) to silence here, apart from the flight range. A small
                        // quadcopter is plainly audible at a few tens of metres: at 35 m the hum is a quarter of
                        // its overhead loudness, so it warns the people it is coming for well before it is above them
  eps: 1e-6,
};

export const DRONE_PHASES = ['idle', 'deploying', 'flying', 'diving'];

// The dive is a deliberate action apart from the gun: this key on a keyboard, the touch RELOAD button (labelled
// DIVE while flying, src/input.js). Recall stays on the right mouse button, Q and the swap key.
export const DRONE_DIVE_KEY = 'KeyE';

// The light automatic gun under the drone (src/special_drone_gun.js). Primary fire while piloting; the dive is
// its own binding (E, or the touch DIVE button). Damage is per round, before falloff; angles in degrees.
// Against a standing soldier (100 hp) a round does 34 body / 51 head (limb 25.5). Falloff starts at 30 m and
// reaches 80 % at 80 m (27.2 hp a body hit). Up close 3 body hits kill (0.18 s, like the carbine) or 2 head
// hits (0.09 s); past 30 m it takes 4 body or 3 head hits at most. About 667 rounds a minute.
export const DRONE_GUN = {
  dmg: 34,              // hp per body hit up to falloffStart
  head: 1.5,            // head multiplier (51 hp)
  limb: 0.75,           // limb multiplier (25.5 hp)
  interval: 0.09,       // s between rounds (about 667 rounds a minute)
  mag: 200,             // rounds for one flight (18 s of fire); no reload, a new flight brings a full belt
  spread: 0.4,          // deg cone of the first round
  bloom: 0.1,           // deg added per round of sustained fire
  bloomMax: 1.5,        // deg most extra spread
  bloomRecover: 6,      // deg per second the bloom settles while the trigger is up
  recoil: 0.1,          // m/s each round pushes the drone back along the line of fire
  maxShotsPerStep: 4,   // rounds one reducer step can release (a bot drone steps at 15 Hz: at 0.09 s it releases at most one a step)
  falloffStart: 30,     // m: full damage to here
  falloffEnd: 80,       // m: least damage from here
  falloffMin: 0.8,      // share left past falloffEnd (27.2 hp a body hit)
  muzzleFwd: 0.27,      // m ahead of the drone's centre: the drawn flash hider (src/specials_world_models.js)
  muzzleDown: 0.09,     // m below the centre: the gun hangs under the body
  tracerEvery: 2,       // every n-th round draws a tracer
  noise: 18,            // m the shots are heard by bots (quieter than a rifle)
};

// Drone-only collision for drawn shapes that have no collision box (pitched roofs, gables, awnings, canopies):
// src/drone_hull.js voxelises them once per map load. Players, bullets, bots and navigation never see it.
export const DRONE_HULL = {
  cell: 0.25,           // m voxel edge: the hull is at most this much bigger than the drawn surface
  inset: 0.5,           // share of a voxel each merged box face is pulled in (the surface lies inside its voxels)
  sample: 0.25,         // m: drawn triangles are split until no edge is longer than this (one voxel)
  trimEdge: 0.6,        // m: a split piece this small with every corner on a collision box counts as trim
  covered: 0.25,        // m: a drawn point this close to a collision box is trim on it (DRONE.radius + 0.03)
  maxSpan: 120,         // m: triangles wider than this are ground sheets and backdrops, covered by the floor boxes
  boundsPad: 1,         // m past the map bounds still kept (the drone is walled in at the bounds)
  maxLeaves: 200000,    // most leaf pieces one drawn triangle is split into (a runaway guard)
  lookupCell: 2,        // m grid cell of the collider lookup
  chunk: 4,             // m: the hull is built in columns this wide, the first time a drone needs one
  warmMs: 1.5,          // ms per frame spent building columns ahead of need while a drone is in a loadout
  warmEarlyMs: 4,       // ms per frame while the round has not gone live yet (spawn protection, countdown)
};

// -------------------------------------------------------------------------------------------- shrink ray
// A short-range beam. Exposure fills a meter on the target; at full it shrinks them for a while. A shrunk
// player is faster, hits lighter, sounds higher and fits under low gaps, but is a smaller target.
export const SHRINK = {
  range: 14,            // m: the beam's reach (the weapon code does the ray)
  exposeTime: 1.0,      // s of continuous beam on one target to fill the meter
  decayDelay: 0.5,      // s after the beam stops before the meter starts to drain
  decayRate: 0.6,       // per s the meter drains
  scale: 0.5,           // size when fully shrunk (1 = normal)
  minScale: 0.3,        // the smallest the tuning may ask for
  duration: 10,         // s spent small
  shrinkTime: 0.35,     // s the model takes to shrink (rendering interpolation)
  growTime: 0.5,        // s the model takes to grow back
  immunity: 3,          // s after growing back during which the beam does nothing (no chain-shrinking)
  // ---- "no room to grow": a small player under a low ceiling stays small until there is room
  blockCap: 2.5,        // s of waiting before the target is nudged to the nearest free spot
  retryEvery: 0.25,     // s between the checks while blocked
  maxNudges: 3,         // nudges tried before it just keeps waiting
  bodyR: 0.34,          // m: the full-size capsule radius (PLAYER.radius) used for the room check
  bodyH: 1.8,           // m: the full-size capsule height (PLAYER.height)
  // ---- effects while small, as multipliers at full shrink (1 = unchanged)
  speedMul: 1.25,       // move speed
  dmgMul: 0.6,          // damage dealt
  pitchMul: 1.5,        // voice and footstep pitch (audio)
  jumpMul: 1.15,        // jump velocity (the height goes with its square)
  smallAt: 0.5,         // share shrunk above which the drone and the grapple are refused
  allowDrone: false,    // true: a shrunk player may still fly the drone
  allowGrapple: false,  // true: a shrunk player may still use the grapple
  beamDps: 0,           // hp per second the beam itself does (0: it only shrinks)
  eps: 1e-6,
};

export const SHRINK_PHASES = ['normal', 'small', 'blocked', 'growing', 'immune'];

// --------------------------------------------------------------------------------------------- replication
// Quantisation and bounds of the specials' network codecs (src/special_net.js). The limits match
// NET_LIMITS in src/config_net.js so a value that survives one check survives the other.
export const SPECIALS_NET = {
  posStep: 0.01,        // m
  velStep: 0.01,        // m/s
  yawStep: 0.01,        // rad
  pitchStep: 0.01,      // rad
  lengthStep: 0.1,      // m (rope length)
  levelStep: 1 / 32,    // battery, signal
  scaleStep: 0.01,      // shrink scale
  timeStep: 0.1,        // s (time left small)
  meterSteps: 16,       // shrink meter
  markStep: 0.5,        // s (mark lifetime)
  posLimit: 1000,       // m, any coordinate
  velLimit: 300,        // m/s
  pitchLimit: 2,        // rad
  yawLimit: 1e5,        // rad (the game's yaw is not wrapped in the duel)
  idLimit: 999,         // combatant ids
  maxMarks: 6,          // marks in one drone message
  maxHp: 1000,
  maxLength: 64,        // m, a rope length that arrives from the network
  maxTime: 3600,        // s
};

// ------------------------------------------------------------------------------------- weapon definitions
// The shape of a WEAPONS entry (src/config.js). `cat: 'specials'` is a new category, apart from the real
// weapons' 'rifle' / 'heavy' / 'special'. `unlimited: true` means the ammo counters are not used and the
// weapon's own cooldown is the only limit.
export const SPECIALS_IDS = ['grapple', 'drone', 'shrink'];

export const SPECIALS_NOISE = { grapple: 22, drone: 30, shrink: 16 };

// The drone's gun as a weapon entry (kill feed, hit validation, ballistics); not in SPECIALS_IDS, so it is
// never in a loadout: the drone's own gun fires it (src/specials_play_gun.js).
export const DRONE_GUN_ID = 'dronegun';

export const SPECIALS_WEAPONS = {
  grapple: {
    id: 'grapple', name: 'GRAPPLE GUN', short: 'GRAPPLE', cls: 'GRAPPLE GUN', cat: 'specials', slot: 0, auto: false,
    dmg: GRAPPLE.enemyDmg, head: 1, limb: 1, pellets: 1, moveMul: 1.0,
    interval: 0.4, mag: 1, reserve: 0, reload: 0, unlimited: true,
    spreadHip: 0, spreadAds: 0, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 0,
    kick: 0.02, adsZoom: 1, adsTime: 0.12, sway: 0.03,
    falloffStart: 999, falloffEnd: 999, falloffMin: 1, noAds: true, noise: SPECIALS_NOISE.grapple,
    desc: 'Fires a hook. Stick it to a wall or a ledge and it reels you in. Hook a person to yank them close.',
    stats: { dmg: 0.1, rate: 0.3, range: 0.7 },
  },
  drone: {
    id: 'drone', name: 'SPY DRONE', short: 'DRONE', cls: 'REMOTE DRONE', cat: 'specials', slot: 0, auto: false,
    dmg: DRONE.diveDmg, head: 1, limb: 1, pellets: 1, radius: DRONE.diveRadius, selfMul: 0, moveMul: 1.0,
    interval: 0.5, mag: 1, reserve: 0, reload: 0, unlimited: true,
    spreadHip: 0, spreadAds: 0, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 0,
    kick: 0, adsZoom: 1, adsTime: 0.1, sway: 0,
    falloffStart: 999, falloffEnd: 999, falloffMin: 1, noAds: true, noise: SPECIALS_NOISE.drone,
    desc: 'Fly a little drone and mark enemies for your team. Dive it at them once: it blows up.',
    stats: { dmg: 0.4, rate: 0.2, range: 0.8 },
  },
  dronegun: {
    id: 'dronegun', name: 'DRONE GUN', short: 'DRONE GUN', cls: 'DRONE GUN', cat: 'specials', slot: 0, auto: true,
    dmg: DRONE_GUN.dmg, head: DRONE_GUN.head, limb: DRONE_GUN.limb, pellets: 1, moveMul: 1.0,
    interval: DRONE_GUN.interval, mag: DRONE_GUN.mag, reserve: 0, reload: 0, unlimited: true, mounted: true,
    spreadHip: DRONE_GUN.spread, spreadAds: DRONE_GUN.spread, bloom: DRONE_GUN.bloom, bloomMax: DRONE_GUN.bloomMax,
    bloomRecover: DRONE_GUN.bloomRecover, moveSpread: 0, kick: 0, adsZoom: 1, adsTime: 0.1, sway: 0,
    falloffStart: DRONE_GUN.falloffStart, falloffEnd: DRONE_GUN.falloffEnd, falloffMin: DRONE_GUN.falloffMin,
    noAds: true, noise: DRONE_GUN.noise, ...ROUNDS.mp7, // the compact round of the MP7
    desc: 'The light gun under the spy drone.',
    stats: { dmg: 0.9, rate: 0.85, range: 0.65 },
  },
  shrink: {
    id: 'shrink', name: 'SHRINK RAY', short: 'SHRINK', cls: 'SHRINK RAY', cat: 'specials', slot: 0, auto: true,
    dmg: SHRINK.beamDps, head: 1, limb: 1, pellets: 1, moveMul: 0.95,
    interval: 0.05, mag: 1, reserve: 0, reload: 0, unlimited: true,
    spreadHip: 0, spreadAds: 0, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 0,
    kick: 0.001, adsZoom: 1.15, adsTime: 0.15, sway: 0.04,
    falloffStart: 999, falloffEnd: 999, falloffMin: 1, noise: SPECIALS_NOISE.shrink,
    desc: 'Hold the beam on someone for a second and they shrink to half size for ten seconds.',
    stats: { dmg: 0.15, rate: 0.6, range: 0.25 },
  },
};

// Menu group of the specials (append to WEAPON_CATS in src/config_special.js).
export const SPECIALS_CATS = [['specials', 'Specials']];

// Room rules. `allow: false` takes every specials weapon out of the loadout picker and out of the bots'
// kits for the match; the host mirrors it in the lobby message.
export const SPECIALS_RULES = {
  allow: true,          // the host may forbid the specials for a match
  bots: true,           // bots may pick the specials when allow is true
};

// What the specials look like (numbers the modeller / effects / audio work to; see the doc).
export const SPECIALS_FX = {
  identifyNear: 15,     // m: label a distant drone in sight
  identifyCone: .30,    // centre of screen, in normalised display coordinates
  beamHold: .25,       // s after the last snapshot before an observer drops a beam
  beamSend: .1,        // s between exposure reports
  ropeWidth: 0.035,     // m: drawn rope thickness
  ropeSag: 0.06,        // m of sag per metre of slack rope
  hookSize: 0.12,       // m: the hook head
  droneSize: 0.6,      // m: rotor-to-rotor span
  droneRotor: 0.11,     // m: one rotor's radius
  beamWidth: 0.05,      // m: shrink beam core
  beamJitter: 0.03,     // m: wobble of the drawn beam
  staticMax: 0.85,      // 0..1: strongest picture break-up at the edge of the range
  markSize: 34,         // px: the marker drawn over a marked enemy
  ledgeHint: 0.9,       // 0..1: brightness of the "you can climb here" hint at nearLedge
};

// How the AI uses and answers the specials (src/bot_special.js / a new src/bot_specials.js).
export const AI_SPECIALS = {
  // Per eligible decision; cooldown in seconds across all three devices, including respawns.
  rates: {
    ROOKIE:  { drone: 0.008, shrink: 0.01,  grapple: 0.04, cooldown: 42 },
    VETERAN: { drone: 0.065, shrink: 0.08,  grapple: 0.28, cooldown: 25 },
    ELITE:   { drone: 0.095, shrink: 0.12,  grapple: 0.38, cooldown: 22 },
  },
  think: 0.8, deployDelay: 2.2, grappleMin: 2, grappleMax: 25,
  hookRise: 1.3, hookEdge: 0.18, hookHold: 1.8, hookSteps: 10,
  hookTurn: 1.8, // s a bot may take to turn to the ledge before the hook is given up
  droneTeamGap: 22, droneRepeat: 65, droneMax: 5, droneTick: 1 / 15, droneHeight: 3, scoutMin: 5, scoutAge: 8,
  diveRange: 12, droneSafeTime: 1, scanArc: 0.35, scanRate: 2,
  // the drone gun: shoot an enemy in the drone's sight inside this range (m); dive only to finish one at or
  // under droneFinishHp (the dive's centre damage) or once the belt is empty
  droneGunRange: 30, droneFinishHp: DRONE.diveDmg,
  shrinkKeep: 0.8, shrinkHold: 2.2, shrinkAimError: 3, shrinkPerLife: 1,
};
