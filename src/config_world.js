// Tunables for the living world: wind (src/weather_wind.js), wind-driven props (src/props_wind*.js),
// atmosphere (src/weather_atmos*.js) and destructibles (src/destruct_*.js).

// Wind per weather preset: speed (m/s at flag height), compass heading (rad, direction the wind blows
// toward, measured from +x toward +z), gust (0..1 how much the speed swings), flutter (cloth frequency x).
export const WIND = {
  presets: {
    clear: { speed: 3.2, dir: 0.5, gust: 0.45 },
    rain: { speed: 6.5, dir: 0.46, gust: 0.55 },
    storm: { speed: 12, dir: 0.41, gust: 0.7 },
    snow: { speed: 3.5, dir: 0.46, gust: 0.4 },
    fog: { speed: 0.9, dir: 0.6, gust: 0.25 },
    dusk: { speed: 2.4, dir: 0.7, gust: 0.4 },
    night: { speed: 1.6, dir: 0.55, gust: 0.35 },
  },
  ref: 10,           // m/s at which the sway reaches its full amplitude (stronger winds saturate)
  gustPeriod: [7.3, 3.1], // s, two incommensurate gust cycles
  timeWrap: 600,     // s, keeps shader time small enough for float precision
  sea: {
    tau: 2.5,        // s, inertial smoothing time constant for sea wind direction and strength
    ampMin: 0.65,    // short-wave amplitude multiplier in calm air
    ampMax: 1.35,    // short-wave amplitude multiplier in storm wind
    foamDelta: 0.06, // +/- shift on foam onset threshold with wind strength
    advBase: 0.22,   // m/s base surface drift
    advWind: 0.78,   // m/s additional drift at full wind
    advWrap: 1024,   // m, keeps GPU noise coordinates bounded
    phaseBase: 0.75, // phase rate at calm wind
    phaseWind: 0.55, // additional phase rate at full wind
  },
  sway: { weed: 0.09, shrub: 0.12 }, // m the top of a plant moves at full wind
  flag: { w: 1.5, h: 0.95, segU: 12, segV: 4, pole: 0.05, rise: 3.2, minWall: 1.5, out: 0.35 }, // m; poles stand `rise` above the boundary wall
  flags: { pier: 3, bridge: 2, port: 4, town: 4 }, // poles per map, spread along the boundary
  flagColors: [[0.72, 0.1, 0.08], [0.95, 0.75, 0.1], [0.1, 0.25, 0.6], [0.92, 0.92, 0.88], [0.1, 0.45, 0.2]],
};

// Atmosphere (src/weather_atmos.js). Counts are at quality 'high' and scale with WEATHER.quality; an effect
// below its minQuality is not drawn at all. `maps` lists the maps an effect fits; chimneys and ship
// funnels register smoke sources while the map is built (src/destruct_registry.js).
export const ATMOS = {
  maps: { pier: {}, bridge: {}, port: { motes: true }, namwai: {}, town: { motes: true, smokeAlpha: 0.14 } },
  // dust motes in indoor light shafts: only under a roof the sun still reaches (any map with interiors)
  motes: { count: 260, radius: 7, size: 0.012, shelterMin: 0.25, sunRays: 4, drift: 0.05, glow: 0.82 },
  // low dust blowing along dry open ground (fades out with wind below minWind and with wetness)
  ground: { count: 90, radius: 18, size: [0.6, 1.6], minWind: 1.6, maxWet: 0.25, maps: ['bridge'], height: 0.55, alpha: 0.22 },
  // chimney smoke / funnel steam: one emitter = perEmitter puffs, each living life[0]..life[1] s
  smoke: { perEmitter: 22, life: [5, 9], rise: 0.9, size: [0.6, 3.0], alpha: 0.5, maxEmitters: 24 },
  // leaves and paper tumbling along the ground
  litter: { count: 46, radius: 14, size: [0.07, 0.16], minWind: 2.6, maps: ['town'], colors: [[0.42, 0.28, 0.11], [0.62, 0.56, 0.44]] },
  // a few birds circling high above the map centre
  birds: { flock: 7, size: 0.8, speed: [7, 10], radius: [52, 92], height: [22, 38] },
  minQuality: { motes: 'medium', ground: 'low', smoke: 'low', litter: 'low', birds: 'medium' },
};

// Material presets for breakable debris and resting rubble (src/destruct_fx.js, src/fx.js).
// All PBR, shape, lifetime and glass-sparkle tunables live here so no magic numbers sit in code.
export const DEBRIS_MATERIALS = {
  wood: {
    col: [0.46, 0.32, 0.20], rubbleCol: [0.71, 0.60, 0.49],
    roughness: 0.85, metalness: 0.0, grain: 1.0, glint: 0.0,
    life: [0.8, 0.65], shape: 'plank', chip: false,
    rubbleCount: 7, rubbleLen: [0.4, 0.6], rubbleTh: [0.022, 0.02], rubbleWd: [0.08, 0.05], tilt: 0.25,
  },
  metal: {
    col: [0.60, 0.62, 0.66], rubbleCol: [0.66, 0.69, 0.73],
    roughness: 0.32, metalness: 0.82, grain: 0.0, glint: 0.35,
    life: [1.5, 1.0], shape: 'panel', chip: false,
    rubbleCount: 7, rubbleLen: [0.24, 0.34], rubbleTh: [0.014, 0.012], rubbleWd: [0.16, 0.22], tilt: 0.42,
  },
  concrete: {
    col: [0.50, 0.48, 0.45], rubbleCol: [0.54, 0.52, 0.49],
    roughness: 0.92, metalness: 0.0, grain: 0.0, glint: 0.0,
    life: [1.6, 1.0], shape: 'chunk', chip: true,
    rubbleCount: 7, rubbleLen: [0.14, 0.18], rubbleTh: [0.07, 0.09], rubbleWd: [0.12, 0.15], tilt: 0.55,
  },
  ceramic: {
    col: [0.72, 0.66, 0.56], rubbleCol: [0.74, 0.68, 0.58],
    roughness: 0.22, metalness: 0.02, grain: 0.0, glint: 0.25,
    life: [1.7, 1.1], shape: 'shard', chip: true,
    rubbleCount: 5, rubbleLen: [0.08, 0.11], rubbleTh: [0.012, 0.010], rubbleWd: [0.06, 0.08], tilt: 0.36,
  },
  plastic: {
    col: [0.80, 0.32, 0.10], rubbleCol: [0.82, 0.34, 0.10],
    roughness: 0.38, metalness: 0.0, grain: 0.0, glint: 0.12,
    life: [1.4, 0.9], shape: 'shell', chip: false,
    rubbleCount: 6, rubbleLen: [0.16, 0.24], rubbleTh: [0.018, 0.014], rubbleWd: [0.12, 0.18], tilt: 0.38,
  },
  rubber: {
    col: [0.08, 0.08, 0.09], rubbleCol: [0.10, 0.10, 0.11],
    roughness: 0.90, metalness: 0.0, grain: 0.0, glint: 0.0,
    life: [1.2, 0.8], shape: 'chunk', chip: true,
    rubbleCount: 5, rubbleLen: [0.14, 0.16], rubbleTh: [0.035, 0.025], rubbleWd: [0.10, 0.12], tilt: 0.30,
  },
  glass: {
    col: [0.34, 0.48, 0.56], rubbleCol: [0.34, 0.48, 0.56],
    roughness: 0.04, metalness: 0.15, opacity: 0.38, envMapIntensity: 2.0,
    sparklePower: 96, sparkleGain: 5.5, fresnelGain: 0.95,
    life: [3.4, 2.2], impactLife: [2.4, 1.4], shape: 'glass', chip: true,
  },
};

// Destructibles: damage (same units as player damage) to reach each state. Levels: 0 intact; glass 1
// cracked, 2 shattered; props 1 broken; tyres 1 flat; lamps 1 out. Blasts hurt objects in their radius
// with a linear falloff; cover lets `blastCover` of it through.
export const DESTRUCT = {
  glass: { crack: 1, shatter: 85 },
  vglass: { crack: 1, shatter: 55 },
  crate: { break: 110 },
  pallet: { break: 45 },
  tyre: { flat: 20 },
  lamp: { out: 10 },
  // light props drawn in the shared batches (src/destruct_registry.js light): break strength, debris look
  bin: { break: 70, look: { col: [0.18, 0.36, 0.24], bits: true, material: 'metal' } },
  tyreStack: { break: 140, look: { col: [0.08, 0.08, 0.09], bits: true, material: 'rubber' } },
  pot: { break: 25, look: { col: [0.64, 0.34, 0.22], ceramic: true, material: 'ceramic' } },
  crockery: { break: 12, look: { col: [0.76, 0.71, 0.59], ceramic: true, material: 'ceramic' } },
  can: { break: 20, look: { col: [0.24, 0.32, 0.22], bits: true, material: 'metal' } },
  sign: { break: 55, look: { col: [0.52, 0.55, 0.58], bits: true, material: 'metal' } },
  cone: { break: 20, look: { col: [0.85, 0.27, 0.05], bits: true, material: 'plastic' } },
  chair: { break: 35, look: { col: [0.46, 0.34, 0.22], bits: true, material: 'wood' } },
  smallTable: { break: 65 },
  fruitCrate: { break: 40 },
  marketGoods: { break: 30, look: { col: [0.68, 0.56, 0.38], bits: true, material: 'wood' } },
  // non-structural building parts (no collider, nothing stands on them): louvred shutters break to bullets too;
  // blastOnly parts only to a blast (src/destruct.js skips them for bullets). Town shutters cost one twin batch
  // (draw call) on town; hkcentral's condensers none (test/building_parts_maps.test.mjs)
  shutter: { break: 45, look: { col: [0.42, 0.5, 0.46], bits: true, material: 'wood' } },
  acUnit: { break: 70, blastOnly: true, look: { col: [0.72, 0.72, 0.7], bits: true, material: 'metal' } },
  screen: { break: 25, look: { shards: true } },
  lampFit: { break: 12, look: { shards: true } },
  // any other glass object that is not a flat pane: bottles, jars, lamp globes, display cases (src/destruct_glass.js)
  glassware: { break: 6, maxSize: 2.6 },
  paneThin: 0.1,           // m, a glass piece thinner than this across is a pane
  paneMin: 0.1,            // m, ... and at least this wide and tall
  glassRuns: 32,           // a glass piece whose triangles lie in more separate runs of its geometry is not handled
  paneFill: 0.9,           // a pane covering less of its rectangle is odd-shaped: vehicle glass opens a hole, other
  vehicleGlass: /\b(car|vehicle|van|bus|tram|truck|taxi)\b/i, // odd-shaped glass (a porthole, an oculus set in a
                           // wall) keeps the card, shrunk to fit inside the shape
  wareParts: 0.03,         // m: small non-glass pieces inside a glassware's box (a cork, a label) go with it
  glassMaxTris: 60000,     // a glass geometry with more triangles is not split into pieces (merged far facades)
  maxObjects: 4000,        // breakable objects per map at most (the full-set 'dx' message carries 4096: src/config_net.js)
  glassReach: 40,          // m beyond the map bounds: glass farther out is backdrop (skyline, far ships) and stays whole
  blastMul: 2.2,           // a blast hits objects this much harder than a soldier (frag 115 -> breaks crates at ~2.8 m)
  blastCover: 0.15,
  maxCrateSize: 1.0,       // m, larger crates are map cover and stay solid
  supportGap: 0.03,        // m, an object resting within this of a prop's top makes the prop load-bearing (solid)
  crackDecals: 160,        // pooled crack stars
  rubblePerProp: 7,        // low planks left where a prop broke
  shards: 14,              // flying glass shards per square metre of pane (capped)
  shardsMax: 26,
  debrisTier: { low: 0.25, tablet: 0.5, medium: 0.5, high: 0.8, ultra: 1 },
  flyingLimit: { low: 48, tablet: 96, medium: 96, high: 160, ultra: 220 },
  glassLife: [3.2, 2.2], woodLife: [0.8, 0.65], // base + random spread, seconds
  materials: DEBRIS_MATERIALS,
  planks: 9,               // flying debris pieces per broken crate
  tyreDrop: 0.1,           // m a flat corner settles
  tyreSpring: {
    omega: 18,             // rad/s natural suspension frequency (~0.35 s bounce period)
    zeta: 0.42,            // damping ratio (1-2 damped rebounds before settling)
    kickVy: -0.42,         // m/s initial drop kick when a tyre blows
    kickRot: 2.2,          // rad/s rotational kick per rad of target tilt change
    epsPos: 1e-4,          // m / rad settle tolerance
    epsVel: 1e-3,          // m/s / rad/s settle tolerance
    maxSubStep: 1 / 60,    // s sub-step cap for frame-rate independence
  },
  wreckSmoke: {
    emberDur: 14,          // s of thick dark rising smoke + embers
    totalDur: 36,          // s total smoke lifetime (thins from emberDur -> totalDur)
    lateStartFrac: 0.55,   // where a silent late-joiner wreck begins in the timeline
    smokeRate: { low: 1.8, tablet: 3.0, medium: 4.2, high: 6.5, ultra: 7.5 },
    emberRate: { low: 0, tablet: 1.5, medium: 2.5, high: 3.8, ultra: 4.5 },
    maxCars: { low: 1, tablet: 2, medium: 3, high: 4, ultra: 6 },
    poolReserve: 0.85,     // stop spawning wreck smoke when particle pool exceeds this share
    thinRateMul: 0.22,
    thinAlphaMul: 0.30,
    smokeColor: [0.09, 0.085, 0.08],
    emberColor: [5.2, 2.0, 0.40],
    smokeLife: [2.4, 1.6],
    smokeSize: [0.55, 2.6],
    smokeAlpha: 0.82,
    smokeRise: [1.55, 1.0],
    smokeSpread: 0.36,
    smokeDrag: 1.05,
    smokeBuoyancy: -0.35,
    smokeWarm: 0.85,
    smokeWarmDur: 0.55,
    emberLife: [0.95, 0.70],
    emberSize: [0.11, 0.03],
    emberRise: [2.1, 1.6],
    emberSpread: 0.45,
    emberDrag: 0.6,
    emberGravity: 1.6,
    hoodLift: 0.1,
  },
  navMargin: 0.6,          // m around a broken prop whose nav cells are recomputed
  // Heavy blasts (src/destruct_heavy.js, src/destruct_wreck.js): a rocket wrecks what bullets and frag cannot.
  // Every other explosive keeps the behaviour above.
  heavy: {
    weapons: ['bazooka', 'homing'], // blast weapon ids (src/blast.js o.weapon) that count as heavy
    crateMax: 2.0,           // m, longest side: crates above maxCrateSize up to this are heavy cover
    // heavy prop kinds: damage to break (a heavy blast's falloff damage: dmg x blastMul x (1 - d / radius)),
    // the sound it makes (a recipe of src/audio_synth_break.js) and the debris look (src/destruct_fx.js)
    props: {
      heavyCrate: { break: 120, sound: 'crate', look: { material: 'wood' } },
      bench: { break: 110, sound: 'crate', look: { col: [0.42, 0.31, 0.20], material: 'wood' } },
      planter: { break: 130, sound: 'bin', look: { col: [0.50, 0.48, 0.44], material: 'concrete' } },
      vending: { break: 130, sound: 'bin', look: { col: [0.76, 0.79, 0.83], material: 'metal' } },
      booth: { break: 120, sound: 'bin', look: { col: [0.64, 0.16, 0.13], material: 'metal' } },
      cart: { break: 120, sound: 'bin', look: { col: [0.56, 0.52, 0.46], material: 'metal' } },
      shelter: { break: 130, sound: 'bin', look: { col: [0.44, 0.47, 0.50], material: 'metal' } },
      barrierWater: { break: 90, sound: 'bin', look: { col: [0.84, 0.30, 0.08], material: 'plastic' } },
    },
    pinPad: 0.05,            // m around a wind-cloth cargo wrap: a heavy crate under one stays solid
    carryPad: 0.05,          // m: a collider-less light prop centred over a heavy prop's footprint (this much
    carryGap: 0.1,           // round it) with its base inside it or up to carryGap above its top breaks with it
    routeSearch: 6000,       // nav nodes a route check may visit; a prop whose neighbours are not joined
                             // again within it is kept solid (src/destruct_heavy.js routeCritical)
    wreckFrac: 0.5,          // a car with any part within this share of the blast radius is wrecked
    char: 0.85,              // how dark a wrecked car's body and trim get (0 clean .. 1 black)
    shock: 1.6,              // x radius: panes the blast sees within it shatter (shock wave)
    shockDmg: 1000,          // damage the shock wave deals a pane it reaches (above every pane strength)
    maxObjects: 4000,        // breakable objects per map, all kinds (test/destruct_heavy_maps.test.mjs)
    maxNewBatches: 2,        // twin batches (draw calls) a map may add for heavy props alone
  },
  wreck: { burnt: 1 },       // a wrecked car (one per car, after its parts): level 1 = charred
};

// Featured static cargo and the ends of service wires, in the original layouts' world coordinates.
// Cargo is mirrored with its map. Pallet wrap covers only the load-bearing base of the stack.
export const WIND_PROPS = {
  cable: { segments: 24, radius: 0.029, sag: 0.83, motion: 0.28 },
  containerEaves: { pier: [-9, 2.59, 16.03, 2.4] },
  spans: {
    pier: [-30.6, -20.6, -30.6, 20.6, 7.35],
    port: [-56, 41.6, -28, 41.6, 12.4], town: [-52, 5.5, -36, 5.5, 6.55],
  },
  // x, z, support top, width, depth, skirt, material
  cargo: {
    pier: [[-16, 0.5, 1.2, 1.26, 1.26, 0.42, 'canvas'], [-12.4, 6, 0.54, 1.45, 1.36, 0.36, 'film']],
    port: [[-54, 9, 1.2, 1.26, 1.26, 0.42, 'canvas']],
  },
  cloth: { columns: 16, rows: 8, motion: 0.16, hem: 0.14, bannerDrop: 0.44 },
  colors: { canvas: [0.045, 0.105, 0.087], film: [0.60, 0.66, 0.65], wire: [0.065, 0.07, 0.07] },
};
export const RAIN_DETAIL = { perEdge: 10, range: 23, gravity: 9.8, period: 1.48, rippleCell: 0.68, rippleSlope: 0.32 };
