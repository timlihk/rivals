// Tuning constants and presets for accessibility and comfort options (src/access_*.js).
// Every gameplay-visible threshold, palette colour, scale bound and aim-assist curve number lives here.

export const COLOR_PRESET_IDS = Object.freeze(['standard', 'deutan', 'tritan', 'contrast']);

// Team and marker palettes in sRGB [0..1] plus CSS hex accents for hit markers, minimap and damage cues.
//   blue / red : Team 0 / Team 1 3D cloth, rim outline, Hold capture points, HUD and minimap colours.
//   you / foe  : Duel HUD accents (standard preserves shipped cyan/red; colour-blind presets follow team 0/1).
//   hit / head / kill : Hit-marker colours (normal, headshot, killing blow) chosen to stay distinct per preset.
//   dmg        : Directional hurt-arc colour.
//   textLift   : Share mixed toward white for dark-background HUD labels (same formula as hud_team.js).
export const ACCESS_PALETTES = Object.freeze({
  standard: Object.freeze({
    id: 'standard',
    blue: Object.freeze([0.10, 0.38, 1.00]),
    red: Object.freeze([1.00, 0.12, 0.08]),
    you: '#62d6ff',
    foe: '#ff5b3a',
    hit: '#ffffff',
    head: '#ffd34d',
    kill: '#ff4a3a',
    dmg: 'rgba(255,60,40,0.95)',
    enemyRing: '#ff6e5a',
    textLift: 0.35,
    highContrast: false,
  }),
  // Protanopia / deuteranopia (red-green colour blindness): Okabe-Ito sky-blue vs vivid amber-orange.
  deutan: Object.freeze({
    id: 'deutan',
    blue: Object.freeze([0.05, 0.48, 0.96]),
    red: Object.freeze([0.96, 0.56, 0.02]),
    you: '#4db8ff',
    foe: '#ff9d1a',
    hit: '#ffffff',
    head: '#56d4ff',
    kill: '#ff9d1a',
    dmg: 'rgba(255,157,26,0.95)',
    enemyRing: '#ffbc4d',
    textLift: 0.32,
    highContrast: false,
  }),
  // Tritanopia (blue-yellow colour blindness): crisp teal-cyan vs vivid crimson-magenta.
  tritan: Object.freeze({
    id: 'tritan',
    blue: Object.freeze([0.00, 0.74, 0.70]),
    red: Object.freeze([0.96, 0.16, 0.42]),
    you: '#2ee6dc',
    foe: '#ff3b77',
    hit: '#ffffff',
    head: '#2ee6dc',
    kill: '#ff3b77',
    dmg: 'rgba(255,59,119,0.95)',
    enemyRing: '#ff6b98',
    textLift: 0.28,
    highContrast: false,
  }),
  // High contrast: electric cyan vs bright yellow-gold with strong dark outlines on tags and markers.
  contrast: Object.freeze({
    id: 'contrast',
    blue: Object.freeze([0.00, 0.90, 1.00]),
    red: Object.freeze([1.00, 0.88, 0.00]),
    you: '#00f0ff',
    foe: '#ffe600',
    hit: '#ffffff',
    head: '#00f0ff',
    kill: '#ffe600',
    dmg: 'rgba(255,230,0,0.98)',
    enemyRing: '#fff066',
    textLift: 0.18,
    highContrast: true,
  }),
});

// HUD scale (80% to 150%, step 5%). Large text sets fixed sizes in src/access_css.js.
export const HUD_SCALE = Object.freeze({
  min: 0.8,
  max: 1.5,
  step: 0.05,
  def: 1.0,
});

// Reduced-motion visual multipliers (applied on top of camera_comfort.js Reduced tier).
// Camera shake and weapon bob are toned down; explosion and lightning full-screen flashes drop to zero.
export const REDUCED_MOTION = Object.freeze({
  shakeMul: 0.25,           // camera shake multiplier (hits, blasts, recoil punch)
  bobMul: 0.20,             // weapon viewmodel bob multiplier
  swayMul: 0.35,            // weapon look-sway and landing-dip multiplier
  screenFlashMul: 0.30,     // hurt vignette flash and muzzle flash intensity multiplier
  lowHpSteady: 0.35,        // non-pulsing low-health edge alpha under reduced motion
  deadTint: 0.45,           // death screen tint alpha under reduced motion (base 0.9)
  explosionFlashMul: 0,     // zero full-screen blast flash, core flare and concussion blur
  lightningFlashMul: 0,     // zero full-screen storm lightning flash
});

// Crosshair customisation bounds, shapes and colours.
export const CROSSHAIR_SHAPES = Object.freeze(['cross', 'dot', 'circle', 'crossCircle']);
export const CROSSHAIR_COLORS = Object.freeze({
  white: '#ffffff',
  green: '#4dff73',
  cyan: '#38e8ff',
  yellow: '#ffe838',
  magenta: '#ff4fd8',
  red: '#ff483b',
});
export const CROSSHAIR_COLOR_IDS = Object.freeze(Object.keys(CROSSHAIR_COLORS));
export const CROSSHAIR = Object.freeze({
  sizeMin: 0.6,
  sizeMax: 2.0,
  sizeStep: 0.1,
  sizeDef: 1.0,
  baseArmLen: 9,          // px arm length at size 1.0 (matches shipped index.html)
  baseThick: 2,           // px arm thickness at size 1.0
  baseDot: 2,             // px dot diameter in cross mode at size 1.0
  dotOnlySize: 5,         // px dot diameter when shape === 'dot' at size 1.0
  circleMinR: 7,          // px minimum circle radius at size 1.0
});

// Vertical field of view, deg (at 16:9: 50 = 79 across, 60 = 91, 90 = 121). max is what a saved choice may still
// hold; the slider (menu_settings.js) stops at sliderMax. The default per screen shape: src/view_fov.js.
export const FOV_BOUNDS = Object.freeze({ min: 50, max: 110, sliderMax: 90, def: 60 });

// Player comfort profile ids (beginner enables gentle aim assist on desktop too).
export const PROFILE_IDS = Object.freeze(['standard', 'beginner']);

// Gentle aim assist (slows look speed near a visible hostile target; never snaps, never works through walls).
export const GENTLE_ASSIST = Object.freeze({
  coneDeg: 6.5,           // outer angular cone (degrees) where look slowdown begins
  innerDeg: 1.5,          // inner angular core (degrees) where slowdown reaches full strength
  adsConeScale: 0.72,     // narrower angular cone while aiming down sights
  maxSlow: 0.45,          // maximum look-speed reduction (0.45 -> minimum look multiplier 0.55)
  rangeFadeStart: 25,     // m: full assist strength up to this distance
  maxRange: 45,           // m: assist smoothly tapers to 0 at this distance
  minRange: 0.5,          // m: ignore degenerate zero-distance overlaps
  targetRadiusM: 0.35,    // m: torso half-width allowance when computing angular offset
});
