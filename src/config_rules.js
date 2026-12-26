// Rule presets. The host picks one per match with the other match options; 'standard' is the
// game as it always was and every table below is read only when the match runs 'realistic'. Movement,
// gravity on bodies, jump, slide, stamina and weapon handling times are the same in both presets.
// Units: hp, m, s, m/s, mrad (milliradians) and mm of mild-steel equivalent for penetration.
export const RULE_IDS = Object.freeze(['standard', 'realistic']);
export const RULE_DEFAULT = 'standard';
export const RULE_LABELS = Object.freeze({
  standard: { en: 'STANDARD', zh: '标准', desc: 'Arcade pace, hit markers, aim cone' },
  realistic: { en: 'REALISTIC', zh: '写实', desc: 'Two-hit rifles, no HUD aids, real ballistics' },
});

// Realistic lethality for the bullet weapons (anything with a calibre). dmg = body hp per round, head / limb
// multipliers, distance falloff as in the standard table (linear from falloffStart to falloffEnd down to
// falloffMin). Every weapon not listed (railgun, energy, launchers, knife, specials) keeps its standard table.
const rifle = (dmg, falloffStart, falloffEnd) => ({ dmg, head: 3, limb: 0.6, falloffStart, falloffEnd, falloffMin: 0.75 });
export const REAL_DAMAGE = Object.freeze({
  ar: rifle(58, 60, 250),
  m4a1: rifle(56, 50, 220),
  ak12: rifle(60, 70, 260),
  qbz191: rifle(57, 60, 250),
  minigun: { dmg: 30, head: 3.5, limb: 0.6, falloffStart: 30, falloffEnd: 100, falloffMin: 0.96 },
  sniper: { dmg: 120, head: 3, limb: 0.7, falloffStart: 300, falloffEnd: 600, falloffMin: 0.85 },
  m82: { dmg: 150, head: 3, limb: 0.6, falloffStart: 400, falloffEnd: 800, falloffMin: 0.9 },
  qbu203: { dmg: 104, head: 3, limb: 0.6, falloffStart: 250, falloffEnd: 600, falloffMin: 0.8 },
  revolver: { dmg: 52, head: 2.5, limb: 0.6, falloffStart: 25, falloffEnd: 80, falloffMin: 0.7 },
  mp7: { dmg: 34, head: 3, limb: 0.6, falloffStart: 20, falloffEnd: 100, falloffMin: 0.6 },
  shotgun: { dmg: 24, head: 2, limb: 0.6, falloffStart: 15, falloffEnd: 55, falloffMin: 0.25 },
  benelli: { dmg: 22, head: 2, limb: 0.6, falloffStart: 14, falloffEnd: 50, falloffMin: 0.22 },
});

// Realistic flight per calibre: muzzle velocity (m/s), ballistic coefficient bc = m / (Cd * A) in kg/m^2 for
// the quadratic drag a = -(rho / (2 bc)) |v - w| (v - w), and the range (m) the sight is zeroed at.
export const REAL_FLIGHT = Object.freeze({
  gravity: 9.81,         // m/s^2, every round
  rho: 1.225,            // kg/m^3, sea-level air
  calibres: {
    '5.56': { muzzleVel: 880, bc: 484, zero: 100 },
    '5.45': { muzzleVel: 880, bc: 470, zero: 100 },
    '5.8': { muzzleVel: 895, bc: 540, zero: 100 },
    '7.62': { muzzleVel: 840, bc: 545, zero: 100 },
    '.338': { muzzleVel: 900, bc: 1285, zero: 100 },
    '.50 BMG': { muzzleVel: 853, bc: 1543, zero: 100 },
    smg: { muzzleVel: 720, bc: 336, zero: 25 },
    pistol: { muzzleVel: 440, bc: 377, zero: 25 },
    '12-gauge pellet': { muzzleVel: 400, bc: 134, zero: 25 },
  },
  life: 2.4,             // s before a round is retired (the standard pool uses BALLISTICS.life)
});

// Realistic penetration. budget: mm of mild steel a round defeats at full muzzle energy; it scales with the
// kinetic energy left ((v / v0)^2). factor: mm of steel equivalent per mm of collider path (collider boxes of
// wood, plasterboard and sheet metal include their air gaps, so those factors are small). Infinity stops.
export const REAL_PEN = Object.freeze({
  budget: { '5.56': 40, '5.45': 38, '5.8': 42, '7.62': 50, '.338': 70, '.50 BMG': 110, smg: 9, pistol: 6, '12-gauge pellet': 2.5 },
  factor: {
    glass: 0.02, plasterboard: 0.01, 'thin wood': 0.012, 'sheet metal': 0.02, rubber: 0.03, 'sandbag/dirt': 0.05,
    brick: 0.09, concrete: 0.11, stone: 0.13, 'steel plate': Infinity, water: Infinity, ground: Infinity,
  },
  bend: 0.05,            // rad of exit deflection at a full loss of energy (scaled by the share lost)
  groundDepth: 1,        // m: a box this thick in every direction is ground or a building core, never pierced
});

// Realistic aim: no random cone. The muzzle moves on a figure-eight whose amplitude (mrad) grows with movement,
// air time, sustained fire and low stamina and settles when still or crouched. Aimed, the sight (and the
// camera) carries it; from the hip only the weapon does, and the shot follows the weapon.
export const REAL_AIM = Object.freeze({
  hip: 12,                // mrad, standing, still, rested, from the hip
  iron: 0.6,             // mrad, aimed through iron / reflex sights
  scoped: 1.6,           // mrad, aimed through a magnified scope (breath hold still applies)
  crouch: 0.6,           // stance multiplier
  move: 1.6,             // extra share per walk speed (5 m/s), capped at moveCap walks
  moveCap: 2,
  air: 25,               // mrad added while airborne (not sliding)
  heatShot: 0.25,        // share added per shot fired ...
  heatMax: 1.5,          // ... up to this
  heatDecay: 3,          // per second
  lowStamina: 1.2,       // share added at empty stamina
  rate: 4,               // 1/s amplitude smoothing (how fast it grows and settles)
  freqHz: 0.6,           // figure-eight frequency
  bob: 0.6,              // vertical share
  phase: 0.7,            // rad
  pellets: true,         // shotgun pellets keep their choke pattern (spreadAds) around the swayed line
});

const STANDARD_HUD = Object.freeze({ numbers: true, markers: true, medals: true, foeHealth: true, minimapEnemies: true, seek: true, crosshair: 'always', ammo: 'always', tagDist: Infinity, enemyTags: true });
const REAL_HUD = Object.freeze({ numbers: false, markers: false, medals: false, foeHealth: false, minimapEnemies: false, seek: false, crosshair: 'throwable', ammo: 'peek', tagDist: 25, enemyTags: false });
export const AMMO_PEEK = 2; // s the ammo counter stays after a reload, a weapon switch or a manual check

// The AI's damage scale per difficulty (DIFFICULTY key) under Realistic, in place of the difficulty's own dmgMul
// (0.34 / 0.53 / 0.9): ROOKIE and VETERAN bots hit softer, ELITE at full Realistic damage. Design decision
// 2026-12-09, option B2 of the design notes.
export const REAL_BOT_DMG = Object.freeze({ trainee: 0.4, easy: 0.55, normal: 0.75, hard: 1 });

// botDmgMul: null = each difficulty's own dmgMul (src/config.js DIFFICULTY), else a table by difficulty key.
export const RULE_PRESETS = Object.freeze({
  standard: Object.freeze({
    id: 'standard', damage: null, flight: null, pen: null, aim: null, hud: STANDARD_HUD,
    botDmgMul: null, eyeHitbox: false, respawnMul: 1, reflectFF: false,
  }),
  realistic: Object.freeze({
    id: 'realistic', damage: REAL_DAMAGE, flight: REAL_FLIGHT, pen: REAL_PEN, aim: REAL_AIM, hud: REAL_HUD,
    botDmgMul: REAL_BOT_DMG, eyeHitbox: true, respawnMul: 0.6, reflectFF: false,
  }),
});
