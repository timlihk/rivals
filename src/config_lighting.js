// Tunables for reactive lighting (Items 1, 8, 4 of the realism audit):
//   LAMP_DARK: breakable lamp matching, electrical spark/flicker and shader masks (src/lamp_dark.js)
// Kept separate from src/config_render.js so parallel workstreams stay conflict-free.
export const LAMP_DARK = Object.freeze({
  matchRadius: 1.6,          // m, max distance from a broken lampFit/globe centre to its shader lamp slot
  nightMatchRadius: 2.4,     // m, max distance from a broken lamp to a NightLights wxLamp cluster
  schoolOutRadius: 1.4,      // m, max distance to a Hillside School outdoor lamp point
  schoolGridSize: 64,        // texels per side of the School lamp mask DataTexture
  schoolUpperY: 13.0,        // m, height separating lower-floor ceilings from the upper atrium ceiling
  schoolCanopyMaxY: 15.5,    // m, max soffit height for 4 m grid canopy lamps
  flickerSecs: 0.14,         // s, brief sputter duration when a lamp breaks (non-silent)
  flickerHz: 42,             // Hz, sputter oscillation rate
  sparkCount: 8,             // electrical spark particles emitted on lamp break
  sparkColor: [3.2, 2.5, 1.4], // HDR colour of breaking-lamp electrical sparks
  sparkFlashPeak: 5.0,       // brief local spark pop light intensity
  sparkFlashDist: 3.5,       // m, spark pop radius
  sparkFlashLife: 0.055,     // s, spark pop lifetime
  minRoomFillShare: 0.18,    // minimum ambient bounce fill retained when all Peak room lamps are shot out
  hkDeadRadius: 3.2,         // m, radius around a broken HK Central arcade/bridge soffit lamp to darken
  hkDeadMax: 24,             // max dead soffit lamp positions tracked in HK Central shaders
  hkSoffitMaxY: 10.0,        // m, max height of HK Central arcade/bridge soffit lamps
  nwPoolRadius: 4.0,         // m, horizontal match radius from broken Nam Wai street lamp head to its ground pool
  nwDeadMax: 16,             // max dead Nam Wai lamp pools tracked in shader
});

// Item 8: physically plausible muzzle flash, rocket motor light, and explosion flash tuning.
export const MUZZLE_LIGHT_TUNE = Object.freeze({
  refExposure: 0.9,          // reference daylight toneMappingExposure (higher indoor exposure scales down flash)
  expPower: 0.95,            // exposure compensation exponent for world muzzle light
  minExpScale: 0.28,         // minimum exposure scale so dark interiors still show a crisp warm flash
  clearanceProbe: 2.8,       // m, probe reach around the muzzle to detect tight indoor walls
  clearanceRef: 2.6,         // m, wall distance at which full muzzle light is allowed
  clearancePower: 1.35,      // inverse-square wall proximity damping
  minClearanceScale: 0.24,   // floor so very close walls catch warm golden light without clipping flat white
  maxPeak: 33,               // world PointLight cap for conventional firearms
  maxLauncherPeak: 42,       // world PointLight cap for heavy launchers
  firstPersonScale: 1.15,    // modest first-person emphasis (was 1.35)
  pierWorldScale: 1.08,      // subtle wet-surface emphasis on Pier (was 1.32)
  warmTint: [1.0, 0.62, 0.26], // warm amber-orange conventional propellant flash colour
  warmBlend: 0.45,           // blend toward warmTint for non-energy firearms
  vmExpPower: 0.72,          // exposure compensation exponent on the first-person weapon flash light
  vmMinScale: 0.42,          // minimum viewmodel flash scale indoors
});

export const ROCKET_LIGHT = Object.freeze({
  color: 0xff8c2e,           // warm rocket motor exhaust orange
  peak: 28,                  // base PointLight intensity at reference exposure
  dist: 11,                  // m, inverse-square reach onto nearby walls & ground
  flickerAmp: 0.18,          // motor plume flicker amplitude (fraction of peak)
  flickerHz: 28,             // Hz, motor plume flicker frequency
  tailOffset: -0.35,         // m behind rocket body at the exhaust nozzle
  expPower: 0.85,            // indoor exposure compensation
  minExpScale: 0.35,
  prio: 2,                   // above bullet sparks / remote shots, below explosions
});

export const BLAST_LIGHT = Object.freeze({
  fragPeak: 420,             // frag detonation warm flash peak at reference exposure
  fragDist: 20,              // m, frag flash radius
  fragLife: 0.42,            // s, pulse dying with the fireball (falls with the square of the time left)
  fragColor: 0xffa84c,
  bigPeak: 900,              // rocket / heavy detonation strong flash peak at reference exposure
  bigDist: 34,               // m, rocket blast flash radius
  bigLife: 0.65,             // s, rocket blast flash duration
  bigColor: 0xff9b38,
  expPower: 0.85,            // prevents indoor blast flashes from clipping walls to flat white
  minExpScale: 0.30,
  prio: 3,                   // highest priority in the fixed point-light pool
});

// Item 4: indoor reflection occlusion, outdoor fog suppression, and viewmodel indoor tinting.
export const INTERIOR_LIGHT = Object.freeze({
  specVisLo: 0.04,           // baked sky visibility below which outdoor sky IBL reflection hits indoor floor
  specVisHi: 0.38,           // baked sky visibility above which normal outdoor specOcc applies
  specReflWeight: 0.65,      // weight of reflected-ray sky visibility vs surface sky visibility
  specIndoorFloor: 0.03,     // residual specular IBL inside closed rooms (down from 0.28)
  fogVisLo: 0.05,            // baked sky visibility below which outdoor FogExp2 is suppressed
  fogVisHi: 0.38,            // baked sky visibility above which full outdoor FogExp2 applies
  fogIndoorFloor: 0.06,      // small indoor air floor so enclosed rooms never fill with street fog
  airIndoorVisLo: 0.06,      // AirVolumePass indoor fog suppression lower ramp
  airIndoorVisHi: 0.42,      // AirVolumePass indoor fog suppression upper ramp
  airIndoorDensityFloor: 0.08, // residual ambient air extinction inside closed rooms (sunbeams through windows stay intact)
  airIndoorAmbScale: 0.08,   // share of outdoor blue sky haze left inside closed rooms
  airIndoorSunDust: 0.28,    // modest dust gain only where real sunlight enters a window (lit > 0)
  vmIndoorVisLo: 0.04,       // eye sky visibility below which viewmodel drops blue sky PMREM floor
  vmIndoorVisHi: 0.35,       // eye sky visibility above which outdoor shade VM_FILL.env applies unchanged
  vmIndoorEnvScale: 0.20,    // share of outdoor VM_FILL.env kept inside closed rooms
  vmIndoorWarmBoost: 0.32,   // warm local room ambient compensation replacing lost cool sky PMREM indoors
  vmIndoorWarmTint: [1.0, 0.90, 0.78], // neutral-warm fallback room tint when giAmb is very dark
});
