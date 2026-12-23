// Night sky and night scene settings (task NIGHTSKY). Pure data, read by src/weather_night_sky.js (the sky
// shader's uniforms), src/weather.js (per-map night overrides of the NIGHT preset) and the tests.
//
// Stars: one candidate star per cell of an equal-angle cube map (`cells` per face edge), so they are spread
// evenly over the whole sphere with no pinch at the zenith. Each star's flux follows the counts of real
// stars, N(> F) ~ F^-1.5 (`slope`): a few bright ones, many faint. A star shows when its flux is above the
// sky's limit (`limit`, in units of the faintest candidate), which light pollution and the moon raise, so a
// city sky keeps only its brightest stars. On screen a star is a point spread of `sigma` pixels (constant in
// pixels, so it looks the same at every resolution and never shimmers when the camera turns).
// Values in "display" units are linear levels after the exposure (1 = white before tone mapping).
export const NIGHT_SKY = {
  stars: {
    cells: 150,            // cells per cube-face edge (6 x 150^2 = 135,000 candidates)
    slope: 1.5,            // cumulative flux slope of the star counts
    limit: 10,             // visible above this flux at a dark site (about 4,700 candidates above it, half over the horizon)
    gain: 0.11,            // display level of a star at twice the limit
    compress: 0.72,        // flux to display power (keeps Sirius from being a searchlight)
    maxLevel: 3.2,         // display level cap at the centre of the brightest star
    sigma: 0.6,            // px, point spread of a faint star
    sigmaBright: 0.22,     // px of extra spread per decade of flux above the limit
    pxScale: 0.62,         // length(fwidth(ray)) to the angle of one pixel
    colour: 0.55,          // 0 = all white, 1 = full black-body spread (blue-white to orange)
    twinkle: [0.1, 0.55],  // scintillation amplitude at the zenith / at the horizon
    twinkleHz: [2.1, 5.3], // two sine rates mixed per star
    extinction: 0.3,       // magnitudes-like dimming per extra airmass
    horizonFade: [0.0, 0.07], // sine of elevation: no stars below / full above (haze bank)
    milkyBoost: 0.55,      // the limit drops this much inside the Milky Way (denser star field)
  },
  milkyWay: {
    pole: [0.38, 0.52, -0.76], // galactic north pole in world space (the band crosses the sky diagonally)
    centre: [-0.62, 0.12, -0.78], // brightest part of the band (galactic centre), near the plane
    width: 0.2,            // rad, half-width of the glow
    level: 0.07,           // display level at the centre of the band (dark site, no moon)
    core: 1.4,             // extra brightness toward the centre
    dust: 0.65,            // depth of the dark lanes
    colour: [0.92, 0.9, 1.0],
  },
  moon: {
    radius: 0.0095,        // rad, apparent radius (about 2 x the real moon: it reads at game field of view)
    phase: 0.95,           // rad, sun-earth-moon angle (0 = full; 0.95 = gibbous, about 80 % lit)
    level: 14,             // display level of the lit disc (blooms like an over-exposed moon in a photograph)
    colour: [1.0, 0.96, 0.88],
    earthshine: 0.012,     // dark side as a fraction of the lit side
    maria: 0.32,           // depth of the darker seas
    halo: [0.11, 0.022],   // display level of the tight / wide glow at the disc edge
    haloWidth: [0.035, 0.32], // rad, e-folding widths of the tight / wide glow
    starHide: 6,           // the star limit rises by this times the glow (no stars beside the moon)
    envRadius: 4,          // radius multiplier of the moon in the image-based light bake (a sub-texel disc vanishes)
  },
  airglow: { level: 0.018, height: 0.09, width: 0.1, colour: [0.55, 0.78, 0.62] },
  clouds: {
    cover: [0.44, 0.8],    // cloud noise from which a patch starts / is opaque
    dark: 0.72,            // cloud body against the sky background
    pollution: 1.6,        // how much the city glow lights the cloud base
    silver: 0.9,           // moonlit cloud edges (display level at full glow)
  },
  // Light pollution per map: k = strength (display level at the horizon), dir = [x, z] toward the brightest
  // part of the city or null (all round), top = share of the glow that reaches the zenith (humid city air), spread = how tight the glow is around dir, hide = how much it raises
  // the star limit, mw = Milky Way visibility, colour = sodium / LED mix of the glow.
  maps: {
    _default: { k: 0.05, top: 0.25, dir: null, spread: 2, hide: 3, mw: 0.7, colour: [1.0, 0.62, 0.34] },
    pier: { k: 0.09, dir: [0.4, -0.9], spread: 2, hide: 6, mw: 0.35, colour: [1.0, 0.64, 0.38] },
    port: { k: 0.11, top: 0.35, dir: [0.5, -0.85], spread: 2, hide: 8, mw: 0.25, colour: [1.0, 0.66, 0.42] },
    bridge: { k: 0.045, dir: null, spread: 2, hide: 2.5, mw: 0.8, colour: [1.0, 0.6, 0.32] },
    town: { k: 0.05, dir: null, spread: 2, hide: 3, mw: 0.75, colour: [1.0, 0.58, 0.3] },
    hkcentral: { k: 0.32, top: 0.75, dir: null, spread: 2, hide: 22, mw: 0, colour: [1.0, 0.66, 0.5] },
    namwai: { k: 0.07, dir: [0.0, -1.0], spread: 1.6, hide: 4, mw: 0.5, colour: [1.0, 0.64, 0.4] },
    oceanpark: { k: 0.08, dir: [0.0, -1.0], spread: 2, hide: 5, mw: 0.45, colour: [1.0, 0.66, 0.44] },
    school: { k: 0.08, dir: null, spread: 2, hide: 5, mw: 0.4, colour: [1.0, 0.64, 0.4] },
    peak: { k: 0.2, top: 0.2, dir: [0.0, -1.0], spread: 2.2, hide: 34, mw: 0, colour: [1.0, 0.6, 0.36] }, // PHOTO-peak: an amber dome over the city, a dark zenith, next to no stars
  },
  // Cheaper star layer (one cell instead of the nearest four, one noise octave for the Milky Way).
  cheapTiers: ['low', 'tablet'],
};

// Per-map overrides merged over the NIGHT preset by src/weather.js (keys as in src/weather_presets.js).
// The city maps keep a warmer, brighter fog (the glow of the streets in the haze).
// exposure: Town has no exposure meter and the darkest grade of the nine (it needs a little more to stay
// above the readability floor); The Peak and the school adapt strongly on their own and stay brighter.
export const NIGHT_MAP_PRESET = {
  hkcentral: { fogTint: [0.62, 0.52, 0.56], fogBright: 0.15 },
  peak: { fogTint: [0.47, 0.43, 0.44], fogBright: 0.09, exposure: 2.4, fog: null }, // the map's own clear-air fog: the lit city below reads
  port: { fogTint: [0.45, 0.47, 0.62] },
  town: { exposure: 3.3 },
  school: { exposure: 2.4 },
};

// Night meter: the exposure meter's reference brightness is multiplied by this at night, so it does not
// open the dark scene back up to day level (it still adapts between lamp light and shade).
export const NIGHT_METER_REF = 0.34; // 0.26 before the camera layer: with the shelter exposure lift gone (src/weather.js _indoorExp) the meter alone keeps sheltered night views 2 points over WEATHER.lumFloor

// The Peak's city below at night (src/peak_far_mats.js): share of windows lit, colours, emitted level.
export const PEAK_CITY_NIGHT = { share: 0.3, warm: [1.0, 0.7, 0.4], cool: [0.8, 0.88, 1.0], level: 0.4, street: 0.06 };
