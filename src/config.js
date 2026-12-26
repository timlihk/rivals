import { ROUNDS, SHOT } from './config_ballistics.js';
// Gameplay constants: player tuning, weapons, difficulty presets.
import { OPTICS } from './aim_optics.js';
import { SERVICE_IDS, serviceWeapons } from './config_service.js';
import { SPECIAL_WEAPONS } from './config_special.js';
import { SPECIALS_IDS, SPECIALS_WEAPONS } from './config_specials.js';
import { heavyWeapons } from './config_heavy.js';
export { CHILL, LOCK, STICKY, SPECIAL_FX, AI_SPECIAL, WEAPON_CATS, SPECIAL_NOISE } from './config_special.js';
export { NET } from './config_net.js';

export const PLAYER = {
  radius: 0.34,          // m
  height: 1.8,           // m
  crouchHeight: 1.15,    // m
  eye: 1.64,             // m above the feet
  crouchEye: 1.02,       // m
  crouchTime: 0.5,       // s the first-person eye takes for a full crouch or stand (src/crouch_view.js);
                         // it is within 1 mm at 0.459 s, the time the old exponential eye (rate 14) took
  crouchSkew: 1.5,       // >= 1: how much of that travel comes early (1 is a plain smoothstep)
  walk: 5.0,             // m/s
  sprint: 7.6,           // m/s
  crouch: 2.5,           // m/s
  ads: 2.9,              // m/s while aiming
  adsSightMag: OPTICS.zoom.moveMag, // a sight at this magnification or above weighs on the walk
  adsSightMul: OPTICS.zoom.move,    // ... by this much, once the sights are up (src/player.js)
  jumpVel: 6.7,          // m/s
  gravity: 19.5,         // m/s^2 (movement only; bullets use their ROUNDS profile)
  accel: 24,             // m/s^2 ground acceleration towards the wanted velocity
  friction: 17,          // m/s^2 ground deceleration with no input
  airAccel: 9,           // m/s^2
  stepHeight: 0.42,      // m: the highest lip the legs step without a jump. Nav (src/nav.js WALK) imports
                         // this same value, so a rise the AI calls walkable is one the body can walk
  hp: 100,
  landSlowFrom: 7,       // m/s landing speed above which the player is slowed
  landSlowMax: 0.7,      // s, longest landing slow-down
  landSlowMul: 0.45,     // speed multiplier while slowed
  exhaustedJump: 0.8,    // jump velocity multiplier when stamina is empty
};

// Stamina: 0..max. Sprinting and jumping spend it; it comes back after a short rest. Holding breath is timed
// by OPTICS.breath (src/aim_optics.js) and only paid for here, so its cost is derived from that table.
export const STAMINA = {
  max: 100,
  sprintDrain: 15,       // per second of sprinting (about 6.5 s from full)
  jumpCost: 14,          // per jump
  regen: 20,             // per second once resting
  regenDelay: 0.9,       // s after the last spend before regeneration starts
  recoverTo: 30,         // after running dry, sprint is locked until stamina is back to this
  breathCost: OPTICS.breath.staminaStart,  // to start holding breath (OPTICS.breath.staminaStart)
  breathDrain: OPTICS.breath.staminaDrain, // per second while holding breath (a full hold costs 54 of 100)
};

// Lean / peek on Q and E.
export const LEAN = {
  dist: 0.42,            // m sideways eye offset at full lean
  drop: 0.06,            // m the eye drops at full lean
  roll: 0.16,            // rad camera roll at full lean
  rate: 11,              // 1/s how fast the lean follows the key
  probeR: 0.16,          // m radius of the head box used to stop leaning into walls
};

// Pool, range and FX limits. Legacy resistance values also serve the AI cover heuristic.
export const BALLISTICS = {
  gravity: 9.81,         // m/s^2
  maxStep: 3,            // m, legacy quadratic integrator reference step
  life: 1.6,             // s before a bullet is retired
  maxDist: 450,          // m
  maxPens: SHOT.maxPens, // surfaces one bullet may pass through
  minLeft: 0.15,         // fraction of power below which a bullet stops inside the material
  tracerLen: 7,          // m, longest visible streak
  tracerConverge: 9,     // m over which the tracer drifts from the muzzle onto the true bullet path
  pool: 96,              // pooled bullets
  resist: { wood: 1.0, rubber: 2.6, metal: 2.2, concrete: 45, stone: 45 }, // power per metre
  whizDist: SHOT.whizDist, // m, near-miss distance for the flinch (and the old whizz radius)
  passHear: SHOT.passHear, // m, a round passing the local player within this is heard (crack)
};

export const RULES = {
  winsNeeded: 5,         // duel: rounds to win the match
  quickWins: 3,          // duel Quick match (src/match_length.js): first to 3, best of 5 instead of best of 9
  roundTime: 90,
  countdown: 3,          // s of 3-2-1 before a duel's first round
  roundEnd: 2,           // s from the kill to the next spawn (slow motion easing out, the result on screen)
  nextCountdown: 1,      // s held at the spawn before every later round: with roundEnd, 3 s from kill to play
  grenades: 2,
  // duel, standard rules: a side `from` rounds or more behind takes this share of damage, one step per further
  // round (src/duel_underdog.js). taken: [] switches the underdog shield off
  underdog: { from: 2, taken: [0.8, 0.65, 0.55] },
};

// Loudness of sound events for AI hearing, ~audible radius in m (game.noise). A weapon's own `noise`
// field overrides the gunshot loudness (crossbow: barely audible; flamethrower: a roar, not a bang).
export const NOISE = { gunshot: 60, knife: 6, sprintStep: 14, walkStep: 7, slide: 12, reload: 9, land: 10, bounce: 12, crossbow: 4, flame: 22, launcher: 40, spin: 16 };

// dmg = body damage per pellet (hp); head/limb are multipliers. Times in s, angles in deg, distances in m.
// Bullet weapons (muzzleVel set) fly as simulated projectiles (src/ballistics.js):
//   Per-weapon flight and cover profiles live in config_ballistics.js. Falloff is by distance travelled.
// recoil: deterministic spray pattern (src/recoil.js). up/upEnd = climb of the first / settled shot,
//   ease = shots over which the climb eases off, side = horizontal drift amplitude, sidePeriod = shots per
//   left-right cycle, sideBias = constant drift, jitter = random part, recover = fraction of the spray the
//   view returns by itself, rate = recovery speed 1/s, reset = s of rest before the pattern starts over.
// sway = aim sway amplitude while aimed (deg). chamber = magazine-fed: tactical reloads keep one round
//   chambered (mag + 1); reload = tactical reload time, reloadEmpty = empty reload time.
// adsMul = multiplier on the sight's ADS time (a lighter rifle on the same optic). boltAction = a service rifle
//   that runs the LONGBOW's bolt cycle after each shot (src/weapon_timelines.js), throwing a boltCasing case.
// short = name on the HUD weapon slots. noise = loudness of a shot for AI hearing (default NOISE.gunshot).
// tracerEvery = only every n-th round draws a tracer (belt-fed guns).
// spinUp / spinDown = s for the barrels to reach / lose firing speed (src/spin_math.js); spinMoveMul =
//   movement speed multiplier while the barrels turn (and no sprinting).
// moveMul = movement multiplier of the carrier, hip and aimed (1 = the rifle standard, below 1 = heavy). The
//   minigun's spin multiplier stacks on it (src/weapons_special.js), and the loadout's Speed stat is derived
//   from it at the bottom of this file, so the menu cannot promise a speed the game does not deliver.
// Projectile weapons (projectile set, src/projectiles.js / src/grenades.js): speed m/s, gravity m/s^2 on the
//   projectile, radius m of the blast (dmg at the centre, linear falloff), selfMul = share of blast damage
//   the shooter takes; 'nade40' grenades also use fuse s, restitution and friction on each bounce;
//   'arrow' bolts stick in what they hit (stick). vapor = the round leaves a lingering vapour trail;
//   glint = the scope flashes towards whoever it is pointed at.
// flame (src/flame_math.js): range m, cone deg half-angle, speed m/s of the visual stream, particles per tick;
//   core sprites per tick laid along the stream at (i/core)^coreCurve of its length, sized coreNear..coreFar m;
//   dmg is per tick (interval s) and falls off with distance (falloffStart..falloffEnd); walls block it.
// cat = loadout menu group (WEAPON_CATS). Round-2 weapons (tesla, freeze, sticky, disc, homing): src/config_special.js.
const baseWeapons = {
  ar: {
    id: 'ar', cat: 'rifle', name: 'KR-7 CARBINE', short: 'CARBINE', cls: 'ASSAULT RIFLE', slot: 0, auto: true,
    dmg: 36, head: 2.0, limb: 0.6, pellets: 1, moveMul: 1.0,
    interval: 0.092, mag: 30, reserve: 120, reload: 2.1, reloadEmpty: 2.7, chamber: true,
    spreadHip: 1.4, spreadAds: 0.05, bloom: 0.1, bloomMax: 1.0, bloomRecover: 6, moveSpread: 1.6,
    recoil: { up: 0.62, upEnd: 0.22, ease: 7, side: 0.3, sidePeriod: 14, sideBias: 0.05, jitter: 0.07, recover: 0.4, rate: 6, reset: 0.32 },
    kick: 0.012, sway: 0.07,
    falloffStart: 45, falloffEnd: 130, falloffMin: 0.85,
    ...ROUNDS.ar,
    desc: 'Full-auto 5.56, 30 rounds. Learn the climb.',
    stats: { dmg: 0.6, rate: 0.9, range: 0.75 },
  },
  shotgun: {
    id: 'shotgun', cat: 'rifle', name: 'BREACHER 12', short: 'SHOTGUN', cls: 'SHOTGUN', slot: 0, auto: false,
    dmg: 17, head: 1.5, limb: 0.7, pellets: 9, moveMul: 0.97,
    interval: 0.78, mag: 6, reserve: 30, reload: 0.5, shellReload: true,
    spreadHip: 3.0, spreadAds: 1.9, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 0.5,
    recoil: { up: 3.6, upEnd: 3.6, ease: 1, side: 0.7, sidePeriod: 2, sideBias: 0, jitter: 0.5, recover: 0.55, rate: 5, reset: 0.9 },
    kick: 0.05, sway: 0.12,
    falloffStart: 10, falloffEnd: 35, falloffMin: 0.15,
    ...ROUNDS.shotgun,
    desc: 'Nine 00-buck pellets. Lethal inside 8 m.',
    stats: { dmg: 0.95, rate: 0.25, range: 0.25 },
  },
  sniper: {
    id: 'sniper', cat: 'rifle', name: 'LONGBOW .338', short: 'SNIPER', cls: 'SNIPER RIFLE', slot: 0, auto: false,
    dmg: 102, head: 2.5, limb: 0.65, pellets: 1, moveMul: 0.90,
    interval: 1.45, mag: 5, reserve: 20, reload: 2.8, reloadEmpty: 3.4, chamber: true,
    spreadHip: 5, spreadAds: 0.0, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 2.5,
    recoil: { up: 3.8, upEnd: 3.8, ease: 1, side: 0.8, sidePeriod: 2, sideBias: 0.2, jitter: 0.6, recover: 0.55, rate: 4, reset: 1.2 },
    kick: 0.06, scope: true, sway: 0.32,
    falloffStart: 200, falloffEnd: 400, falloffMin: 1,
    ...ROUNDS.sniper, vapor: true, glint: true,
    desc: 'Bolt action .338, 4/8/12x scope. Shift holds your breath.',
    stats: { dmg: 1.0, rate: 0.15, range: 1.0 },
  },
  bazooka: {
    id: 'bazooka', cat: 'heavy', name: 'GOLIATH LAUNCHER', short: 'LAUNCHER', cls: 'ROCKET LAUNCHER', slot: 0, auto: false,
    dmg: 125, head: 1, limb: 1, pellets: 1, moveMul: 0.88,
    interval: 1.1, mag: 1, reserve: 6, reload: 3.0,
    spreadHip: 1.2, spreadAds: 0.15, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 1.2,
    recoil: { up: 4.2, upEnd: 4.2, ease: 1, side: 0.8, sidePeriod: 2, sideBias: 0, jitter: 0.6, recover: 0.6, rate: 4, reset: 1 },
    kick: 0.09, sway: 0.15,
    falloffStart: 999, falloffEnd: 999, falloffMin: 1,
    projectile: 'rocket', speed: 42, gravity: 2.2, radius: 4.5, selfMul: 0.5, arm: 6, armDmg: 40,
    desc: 'One rocket, big blast. Mind the splash. Arms after six metres.',
    stats: { dmg: 1.0, rate: 0.1, range: 0.6 },
  },
  railgun: {
    id: 'railgun', cat: 'special', name: 'KESTREL RAILGUN', short: 'RAILGUN', cls: 'RAILGUN', slot: 0, auto: false,
    dmg: 92, head: 2.0, limb: 0.65, pellets: 1, moveMul: 0.90,
    interval: 1.7, mag: 3, reserve: 12, reload: 2.6,
    spreadHip: 2.6, spreadAds: 0.0, bloom: 0, bloomMax: 0, bloomRecover: 10, moveSpread: 2.5,
    recoil: { up: 4.0, upEnd: 4.0, ease: 1, side: 0.7, sidePeriod: 2, sideBias: 0, jitter: 0.5, recover: 0.6, rate: 4, reset: 1.2 },
    kick: 0.1, scope: true, beam: true, sway: 0.25,
    falloffStart: 999, falloffEnd: 999, falloffMin: 1,
    desc: 'Hitscan slug, lethal to the head. 6x scope.',
    stats: { dmg: 1.0, rate: 0.12, range: 1.0 },
  },
  plasma: {
    id: 'plasma', cat: 'special', name: 'ION PULSE RIFLE', short: 'PLASMA', cls: 'PLASMA RIFLE', slot: 0, auto: true,
    dmg: 25, head: 2.2, limb: 0.7, pellets: 1, moveMul: 0.95,
    interval: 0.105, mag: 36, reserve: 144, reload: 2.3,
    spreadHip: 0.9, spreadAds: 0.25, bloom: 0.12, bloomMax: 1.6, bloomRecover: 6, moveSpread: 0.9,
    recoil: { up: 0.35, upEnd: 0.15, ease: 6, side: 0.18, sidePeriod: 10, sideBias: -0.03, jitter: 0.05, recover: 0.6, rate: 6, reset: 0.32 },
    kick: 0.01, sway: 0.07,
    falloffStart: 999, falloffEnd: 999, falloffMin: 1,
    projectile: 'bolt', speed: 95, gravity: 0,
    desc: 'Rapid energy bolts. No drop, no falloff.',
    stats: { dmg: 0.6, rate: 1.0, range: 0.75 },
  },
  revolver: {
    id: 'revolver', cat: 'side', name: 'MARSHAL .44', short: 'REVOLVER', cls: 'REVOLVER', slot: 1, auto: false,
    dmg: 55, head: 2.4, limb: 0.6, pellets: 1, moveMul: 1.04,
    interval: 0.42, mag: 6, reserve: 36, reload: 1.9,
    spreadHip: 1.4, spreadAds: 0.1, bloom: 1.2, bloomMax: 3.2, bloomRecover: 5.5, moveSpread: 0.8,
    recoil: { up: 2.6, upEnd: 2.2, ease: 3, side: 0.5, sidePeriod: 3, sideBias: 0.15, jitter: 0.35, recover: 0.55, rate: 5, reset: 0.6 },
    kick: 0.035, sway: 0.12,
    falloffStart: 30, falloffEnd: 80, falloffMin: 0.8,
    ...ROUNDS.revolver,
    desc: '.44 Magnum six-shooter. Two body hits.',
    stats: { dmg: 0.75, rate: 0.45, range: 0.55 },
  },
  knife: {
    id: 'knife', cat: 'melee', name: 'COMBAT KNIFE', short: 'KNIFE', cls: 'MELEE', slot: 2, auto: false, melee: true,
    dmg: 55, head: 1.0, limb: 1.0, pellets: 1, moveMul: 1.08,
    interval: 0.5, range: 2.5, mag: 0, reserve: 0, reload: 0,
    kick: 0, falloffStart: 999, falloffEnd: 999, falloffMin: 1, moveSpread: 0, sway: 0,
    desc: 'Silent. A strike from behind is lethal.',
    stats: { dmg: 0.6, rate: 0.4, range: 0.05 },
  },  ...heavyWeapons(NOISE), ...SPECIAL_WEAPONS, ...SPECIALS_WEAPONS,
};

// The loadout's Speed stat is the movement multiplier, not a separate opinion (the picker reads
// stats.mobility through src/thumb_math.js statLevel): 1 = the knife, 0 = slower than anything in the
// catalogue. Derived here so a moveMul edit cannot leave the menu promising a speed the game does not give.
const MOBILITY_BAND = { slow: 0.80, fast: 1.08 };
const withMobility = ([id, w]) => {
  const t = ((w.moveMul ?? 1) - MOBILITY_BAND.slow) / (MOBILITY_BAND.fast - MOBILITY_BAND.slow);
  return [id, { ...w, stats: { ...w.stats, mobility: Math.min(1, Math.max(0, t)) } }];
};
export const WEAPONS = Object.fromEntries(Object.entries({ ...baseWeapons, ...serviceWeapons(baseWeapons) }).map(withMobility));

// Spread and recoil modifiers (multipliers unless stated).
export const AIM = {
  jumpSpread: 4.5,       // deg added while airborne
  adsMoveKeep: 0.35,     // fraction of move spread kept while fully aimed
  recoilAds: 0.8,        // recoil multiplier fully aimed
  recoilHip: 1.15,       // recoil multiplier from the hip
  recoilCrouch: 0.85,
  recoilMove: 0.2,       // added per walk-speed of movement
  recoilAir: 1.4,
  punch: 0.18,           // fraction of each kick also applied as a fast-settling visual punch
};

export const GRENADE = {
  name: 'Frag grenade', // shown where a weapon name is (its kills carry the weapon id 'grenade', not a WEAPONS entry)
  fuse: 2.3, radius: 7.5, dmg: 115, throwSpeed: 17, restitution: 0.42, friction: 0.72, gravity: 19.5, selfMul: 0.6,
  remoteGrace: 0.6,      // s a LAN grenade from the other player waits past its fuse for their 'boom'
};

// Look and feel of explosions, trails, flame and the special weapons (src/fx_heavy.js, src/flame.js,
// src/projectiles.js, src/scope_glint.js). Distances in m, times in s.
export const EFFECTS = {
  shakeNear: 2.8,        // camera shake (player.shake units) at the centre of a big blast
  shakeSmall: 2.4,       // ... of a frag / 40 mm blast
  shakeFar: 32,          // distance at which a blast stops shaking the camera
  shakeMax: 3,
  bigScorch: 5.2,        // m across, rocket scorch mark
  rocketTrail: 0.012,    // s between rocket smoke puffs
  nadeTrail: 0.02,       // s between 40 mm smoke puffs
  backBlast: 2.6,        // m behind the launcher where the back-blast cloud forms
  vaporLife: 1.1,        // s a sniper vapour trail lingers
  vaporWidth: 0.045,     // m
  vaporSkip: 2.5,        // m of the first streak left out at the muzzle
  vaporPool: 48,         // trail segments
  glintCone: 14,         // deg: the scope glint shows when the scope points this close to the viewer (its size: GLINT_SEEN, src/fx_look.js)
  stuckBolts: 12,        // crossbow bolts left stuck in the world at once
  boltSink: 0.14,        // m a bolt sinks into what it hits
  flameLight: 45,        // peak intensity of the flicker light at the nozzle
  flameSmoke: 0.35,      // chance per tick of a smoke puff in the stream
};

// AI tunables shared by every difficulty (see src/bot_*.js). Angles in deg, times in s, distances in m.
export const AI = {
  viewRange: 150,        // m, nothing further away is noticed (large maps have 120 m+ sightlines)
  movingMul: 0.7,        // noticing-time multiplier for a moving target
  crouchMul: 1.35,       // ... for a crouched target
  alertMul: 0.7,         // ... while the bot is alert (heard / felt something recently)
  noticeDecay: 0.5,      // per second the noticing progress fades while the target is out of sight
  loseSight: 2.5,        // s out of sight before combat awareness lapses into a memory
  recentWindow: 4,       // s within which a target counts as recently fought
  movingSpeed: 1.5,      // m/s target speed threshold for motion noticing bonus
  alertWindow: 8,        // s after sound/hit during which the bot stays alert
  glimpseNotice: 0.35,   // notice fraction at which a half-seen target draws a glance
  glimpseDelay: 0.15,    // s before glancing at a half-seen target
  glimpseHold: 1.5,      // s glance duration for a half-seen target
  loudShot: 30,          // loudness at or above which a sound counts as a gunshot
  soundShotDelayMul: 0.8,  // reaction multiplier for recognizing a gunshot
  soundQuietDelayMul: 1.4, // reaction multiplier for recognizing footsteps / quiet sounds
  soundShotConf: [0.55, 0.35],  // [base, audibilityGain] memory confidence of a gunshot
  soundQuietConf: [0.3, 0.3],   // [base, audibilityGain] memory confidence of a quiet sound
  ownNadeIgnore: 4,      // s after throwing own grenade to ignore unattributed bounce sounds
  hurtNotice: 0.55,      // minimum notice progress granted on taking damage from an enemy
  unseenHitConf: 0.8,    // memory confidence of an unseen-hit directional estimate
  unseenFireWindow: 2.2, // s window after an unseen hit that counts as under unseen fire
  unseenLookHold: 2.5,   // s glance duration toward an unseen hit or heard sound fallback
  lkpLeadMax: 1.0,       // s cap on perceived velocity projection after losing sight
  lkpLeadScale: 0.5,     // fraction of perceived velocity projected after losing sight
  hearTurnDoneDeg: 22,   // deg within which a bot is considered turned toward a heard sound
  investigateLookDist: 14,   // m distance inside which investigating bot looks at LKP instead of path
  investigateArrive: 1.8,    // m distance to LKP considered arrived
  investigateSlowDist: 8,    // m distance inside which investigating bot slows down
  investigateSlowMul: 0.55,  // speed multiplier close to LKP
  investigateMoveMul: 0.85,  // speed multiplier approaching LKP
  investigateRepathDist: 1.5, // m LKP shift required to re-path an ongoing investigation
  huntRadius: [2.5, 9],  // m [min, max] search radius around LKP once reached
  huntPause: [0.5, 1.5], // s pause between search legs while hunting
  huntSpeedMul: 0.7,     // speed multiplier while hunting around LKP
  evalPatrol: 0.08,
  evalInvestigateBase: 0.2,
  evalInvestigateConf: 0.45,
  evalHunt: 0.3,
  evalEngageVis: 0.7,
  evalEngageLkp: 0.62,
  evalCoverReload: 1.05,
  evalCoverFire: 1.04,
  evalCoverUnseen: 1.04,
  evalCoverHurt: 1.12,
  evalCoverWounded: 1.02,
  evalCoverWoundedHp: 0.78,
  evalCoverWoundedTime: 1.6,
  evalCoverMinSkill: 0.6,
  evalCoverExposed: 1.04,
  evalCoverExposedBursts: 2,
  evalCoverSuppressGain: 1.6,
  evalCoverFarMul: 0.3,
  evalCoverFarHurt: 3,
  evalPeekScore: 0.62,
  evalPeekAge: 10,
  evalPeekAmmo: 0.3,
  evalPeekSuppress: 0.45,
  evalRetreatLow: 0.92,
  evalRetreatUrgent: 1.2,
  evalHysteresis: 0.08,
  threatRecent: 6,       // s within which a seen memory counts as an active threat
  shotErr: [0.6, 0.06],  // m error of a heard gunshot: base + per metre of distance
  stepErr: [1.5, 0.16],  // m error of footsteps / handling noise
  hurtErr: [1.0, 0.08],  // m error of the shooter position felt from a hit
  memSeenTau: 9,         // s confidence time constant of a sighting
  memHeardTau: 6,        // s ... of a sound
  memForget: 0.06,       // confidence below which the memory is dropped
  settleTau: 0.45,       // s over which the aim settles on a newly acquired target
  angSpeedErr: 2.2,      // aim error per rad/s of target crossing speed
  scopedErr: 0.55,       // aim error multiplier with a settled scoped weapon
  moveErr: 0.12,         // aim error per m/s of own speed
  suppressRadius: 2.2,   // m, a bullet passing this close suppresses
  suppressShot: 0.15,    // suppression per near miss
  suppressHit: 0.55,     // suppression per hit taken
  suppressDecay: 0.6,    // per second
  suppressCover: 0.6,    // suppression above which incoming fire starts to push the bot into cover
  coverRange: 14,        // m, how far to look for cover
  thinkHz: 5,            // goal evaluations per second (scaled by D.think)
  eyeStand: 1.62, eyeCrouch: 1.0, // m eye heights
  crouchRate: 9,         // 1/s crouch transition
  flameRange: 9,         // m: the bot picks the flamethrower inside this (and fires only in its range)
  glMin: 9,              // m: closest the bot will fire the grenade launcher at you
  glMax: 32,             // m: furthest it will lob a 40 mm grenade
  blastSafe: 2,          // m beyond the blast radius that the line of fire must be clear before it fires
  minigunBurst: 4,       // burst-length multiplier with the minigun
  largeHearing: 2,       // gunshots carry this much further on the large maps (60 m -> 120 m before the hearing skill)
  approachFar: 1.5,      // VETERAN / ELITE close in beyond this x the weapon's AI_RANGE (bot_approach.js)...
  climbDy: 2.2,          // ...and climb towards an opponent this many m above them (close / mid-range weapons)
};
// m the AI likes to fight at with each weapon: sideways positioning aims for it, closing in heads for it
export const AI_RANGE = { m4a1: 16, ak12: 17, qbz191: 20, mp7: 10, m82: 42, qbu203: 40, benelli: 5, knife: 1.4, shotgun: 5, flamer: 6, revolver: 10, ar: 16, minigun: 14, gl: 18, tesla: 12, freeze: 16, disc: 15, sticky: 11, crossbow: 30, homing: 38, sniper: 42 };

// Per-round weapon kit for the bot on the non-simple difficulties (ROOKIE keeps the carbine only): one
// weapon per range band, picked at random each round. Rifles, shotguns and marksman rifles by default; with
// "Bots use arcade guns" on (settings.botArcade, the Mode panel) every gun is in the draw.
export const BOT_KITS = {
  close: ['shotgun', 'mp7', 'benelli'],
  mid: ['ar', 'm4a1', 'ak12', 'qbz191'],
  long: ['sniper', 'm82', 'qbu203'],
};
export const BOT_KITS_ARCADE = {
  close: [...BOT_KITS.close, 'flamer'],
  mid: [...BOT_KITS.mid, 'minigun', 'gl', 'tesla', 'freeze', 'disc', 'sticky'],
  long: [...BOT_KITS.long, 'crossbow', 'homing'],
};

// Bot difficulty. notice = s to notice a target in the central cone at point blank (grows with distance
// over noticeDist m, up to periph x at the edge of the peripheral cone, none behind fovPeriph);
// reaction = s from noticing to the first shot; aimSigma = deg of aim error; aimW/aimZeta = spring of the
// view (lag and overshoot); turn = deg/s max; lead = 0..1 of perfect lead; missFirst = shots thrown wide
// on purpose at the start of each engagement; recoilCtrl = 0..1 of the climb pulled down; cover / flank /
// crouch = 0..1 skill; retreatHp = hp under which it retreats (0 = never); huntTime = s it searches a
// last known position; switchTime = s to change weapons; think = goal evaluation rate multiplier;
// advance = 0..1 chance per positioning decision to close in / climb towards an opponent out of its range
// (ROOKIE too since round 5: at 0 it watched a player 25 m away on a terrace for minutes without a shot).
// TRAINEE (2026-12-26, below ROOKIE, for a new player): slower to notice and to turn, the first shots of every
// engagement thrown wide (missFirst 2), long pauses between short bursts, a wide aim error so its misses land near
// the player, and a soft hit. rank: the row it shares in tables keyed by level name (specials, streak answers).
// Taking this entry out removes the level everywhere (menu, lobby, co-op): nothing else names it but
// COOP.baseLevel / playerTaken, REAL_BOT_DMG and BOT_DRONEHUNT.levels, which then go unused.
export const DIFFICULTY = {
  trainee: {
    label: 'TRAINEE', rank: 'ROOKIE', notice: 0.5, noticeDist: 12, periph: 4.5, fovCentral: 36, fovPeriph: 80, reacquire: 1.0,
    reaction: 0.7, hearing: 0.75, aimSigma: 1.7, aimW: 9, aimZeta: 0.5, turn: 80, lead: 0, missFirst: 2,
    headBias: 0, settle: 1.6, burstMul: 0.55, burstPause: [0.7, 1.2], recoilCtrl: 0.5, suppressK: 1.2,
    grenades: 0, dmgMul: 0.26, cover: 0.6, flank: 0, crouch: 0, retreatHp: 35, huntTime: 6,
    steadyBias: 0, lateralStep: 0.6, bracePace: 1, openingBrace: 0, fightPace: 0.55, sightTime: 0.6, flinchPause: 0.35,
    suppressFire: false, switchTime: 1.2, speed: 3.2, strafe: 0.6, think: 0.7, pause: 3.0, simple: true, advance: 0.4,
    loseSight: 1.6, holdAimTime: 1.0, hearTurnPause: 0.8, hearLookHold: 2.6,
    unseenConeDeg: 34, unseenTurnDelay: 0.5, unseenReact: 0.9, unseenPenaltyTime: 2.4, unseenErrMul: 1.9,
    punchDeg: 2.8, hurtCoverHp: 0.48, hurtCoverTime: 2.8, velTau: 0.45,
  },
  easy: {
    label: 'ROOKIE', notice: 0.27, noticeDist: 16, periph: 3.5, fovCentral: 40, fovPeriph: 90, reacquire: 0.7,
    reaction: 0.48, hearing: 0.75, aimSigma: 1.3, aimW: 13, aimZeta: 0.5, turn: 110, lead: 0.15, missFirst: 1,
    headBias: 0, settle: 1.38, burstMul: 0.7, burstPause: [0.45, 0.8], recoilCtrl: 0.65, suppressK: 1.0,
    grenades: 0, dmgMul: 0.34, cover: 0.74, flank: 0, crouch: 0.15, retreatHp: 35, huntTime: 7,
    steadyBias: 0, lateralStep: 0.8, bracePace: 1, openingBrace: 0, fightPace: 0.68, sightTime: 0.4, flinchPause: 0.21,
    suppressFire: false, switchTime: 1.0, speed: 3.6, strafe: 0.78, think: 0.85, pause: 2.0, simple: true, advance: 0.4,
    loseSight: 2.0, holdAimTime: 1.4, hearTurnPause: 0.55, hearLookHold: 2.6,
    unseenConeDeg: 28, unseenTurnDelay: 0.32, unseenReact: 0.58, unseenPenaltyTime: 1.8, unseenErrMul: 1.7,
    punchDeg: 2.2, hurtCoverHp: 0.48, hurtCoverTime: 2.8, velTau: 0.36,
  },
  normal: {
    label: 'VETERAN', stepInterval: 0.8, notice: 0.1, noticeDist: 24, periph: 3, fovCentral: 50, fovPeriph: 100, reacquire: 0.5,
    reaction: 0.30, hearing: 1, aimSigma: 0.9, aimW: 20, aimZeta: 0.6, turn: 200, lead: 0.6, missFirst: 2,
    headBias: 0.33, settle: 1.22, burstMul: 1.5, burstPause: [0.26, 0.46], recoilCtrl: 0.8, suppressK: 0.56,
    calmPause: 1.6, // its pauses between bursts are this much longer until it has been hurt in this life: a slow player gets a moment to answer, one who hits it does not (2026-12-26; 1 or no key: off). With it missFirst 1 -> 2: its first two rounds of an engagement go wide
    grenades: 1, dmgMul: 0.36, cover: 0.82, flank: 0.4, crouch: 0.78, retreatHp: 25, huntTime: 14,
    steadyBias: 0.4, lateralStep: 3.2, bracePace: 0.45, openingBrace: 1.28, fightPace: 0.9, sightTime: 0.24, flinchPause: 0.10,
    suppressFire: false, switchTime: 0.25, speed: 5.0, strafe: 0.93, think: 1.2, pause: 1.0, simple: false, advance: 0.75,
    loseSight: 2.5, holdAimTime: 2.0, hearTurnPause: 0.35, hearLookHold: 2.2,
    unseenConeDeg: 20, unseenTurnDelay: 0.18, unseenReact: 0.36, unseenPenaltyTime: 1.2, unseenErrMul: 1.45,
    punchDeg: 1.6, hurtCoverHp: 0.45, hurtCoverTime: 2.5, velTau: 0.24,
  },
  hard: {
    label: 'ELITE', stepInterval: 0.95, triggerDelay: 0.26, notice: 0.07, noticeDist: 32, periph: 2.5, fovCentral: 55, fovPeriph: 105, reacquire: 0.4,
    reaction: 0.22, hearing: 1.15, aimSigma: 0.55, aimW: 26, aimZeta: 0.76, turn: 330, lead: 0.9, missFirst: 0,
    headBias: 0.72, settle: 1.12, burstMul: 1.3, burstPause: [0.12, 0.24], recoilCtrl: 0.9, suppressK: 0.48,
    grenades: 2, dmgMul: 0.5, cover: 0.85, flank: 1, crouch: 1, retreatHp: 0, huntTime: 22,
    steadyBias: 0.56, lateralStep: 4.2, bracePace: 0.16, openingBrace: 0.75, fightPace: 1, sightTime: 0.15, flinchPause: 0.09,
    suppressFire: true, switchTime: 0.14, speed: 5.8, strafe: 1, think: 1.8, pause: 0.6, simple: false, advance: 1,
    loseSight: 3.2, holdAimTime: 2.6, hearTurnPause: 0.22, hearLookHold: 1.8,
    unseenConeDeg: 14, unseenTurnDelay: 0.10, unseenReact: 0.22, unseenPenaltyTime: 0.85, unseenErrMul: 1.3,
    punchDeg: 1.1, hurtCoverHp: 0.40, hurtCoverTime: 2.2, velTau: 0.15,
  },
};

export const PRIMARIES = ['ar', ...SERVICE_IDS, 'shotgun', 'sniper', 'crossbow', 'bazooka', 'minigun', 'gl', 'homing', 'flamer', 'railgun', 'plasma', 'tesla', 'freeze', 'sticky', 'disc', ...SPECIALS_IDS];

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function gauss() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Large maps: pacing aids so two players on a 130 x 90 m map still find each other (src/seek.js).
// After `revealAfter` s with no contact (no line of sight, no damage either way) a compass pip shows
// roughly where the opponent was at the last ping; the pip refreshes every `pingEvery` s. The AI gets
// the same coarse hint as a memory of the player (error `hintErr` m). Small maps never use it.
export const PACING = {
  revealAfter: 12,       // s without contact before the first ping (2026-12-26: 12, was 25; first contact took 22-93 s on the large maps)
  pingEvery: 6,          // s between pings while there is still no contact
  contactHz: 4,          // line-of-sight checks per second
  hintErr: 7,            // m, radius of the position error of a ping (pip and AI memory alike)
  hintConf: 0.5,         // AI memory confidence of a ping
  pipFade: 0.6,          // s fade in / out of the compass pip
  stripFov: 180,         // deg of view covered by the compass strip (pip pinned to the edge beyond it)
  roundTimeLarge: 150,   // s per round on large maps (RULES.roundTime on the small ones)
  navMaxH: 12,           // m, highest walkable surface the nav grid charts on large maps
  navWeight: 1.5,        // A* heuristic weight on large maps (paths ~1-2% longer, 5-10x fewer expansions)
};

// Weather (src/weather*.js). The look of each preset lives in src/weather_presets.js; the numbers that
// change play are here. The AI notices the player only within `vis` m (and never beyond the distance at
// which the preset's fog leaves `fogContrast` of an object's contrast, so the player, looking through the
// same fog, sees about as far). Rain and wind cover quiet sounds: `hear` scales the audible radius of
// sounds quieter than `quietBelow` (footsteps, reloads); `shot` (default 1) scales louder ones (gunshots), for the
// AI and, through src/audio_world.js, for the player's ears alike. Ballistics never change.
// The AI never sees further than a player can: rain, storm and fog `vis` and `fogContrast` are set at or under the
// distance where a duel soldier keeps a tenth of his clear-weather contrast on screen, measured on Container Port
// and Harbour Pier.
export const WEATHER = {
  choices: ['clear', 'rain', 'storm', 'snow', 'fog', 'dusk', 'night', 'random'],
  // what RANDOM draws from; every entry must pass `lumFloor` (night: 23-30 % outdoors, all maps: test/fixtures/night_luma.js)
  randomPool: ['clear', 'rain', 'storm', 'snow', 'fog', 'dusk', 'night'],
  rules: {
    clear: { vis: Infinity, hear: 1 },
    rain: { vis: 100, hear: 0.75, shot: 0.9 },
    storm: { vis: 70, hear: 0.55, shot: 0.75 },
    snow: { vis: 95, hear: 0.85 },
    fog: { vis: 60, hear: 0.95 },
    dusk: { vis: 120, hear: 1 },
    night: { vis: 55, hear: 1 },
  },
  quietBelow: 30,        // loudness (m) under which `hear` applies (NOISE: steps 7-14, reload 9, land 10)
  noticeSlow: 0.8,       // noticing takes up to (1 + this) x longer toward the edge of the vision range
  fogContrast: 0.2,      // FogExp2 transmittance at which the vision range ends (fog: 37 m, the player's 37.5-40 m)
  quality: { low: 0.35, tablet: 0.6, medium: 0.6, high: 1, ultra: 1.25 }, // particle count multiplier per graphics preset
  rainDrops: 14000,      // streaks in the camera volume at density 1, quality high
  snowFlakes: 8000,
  splashes: 900,
  coverCell: 0.5,        // m, cell of the rain-cover height map
  coverMargin: 30,       // m beyond the play area the cover map reaches
  lightning: { gap: [10, 26], pulses: [1, 2], pulseGap: 0.22, pulseLen: 0.12, thunder: [0.7, 3.5] },
  // Readability floor: no preset in `randomPool` may have a mean screen luma (Y' of the sRGB frame, %)
  // below this at a map's outdoor spawn view (measured with the luminance probe, see the report).
  lumFloor: 20,
  nightLamps: 8,         // lamp pools lit at once near the camera at quality high (x `quality`, max 12)
  // [material in game.M, wetness, puddles]: how wet each surface class gets (1 = full, 0 = stays dry)
  wetClass: [['planks', 0.55, 0], ['wood', 0.55, 0], ['sand', 0.75, 0.35]],
};
