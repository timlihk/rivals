// PEAKREAL: the Peak pilot of scanned materials, scanned models and a photographed sky (design decision
// 2026-12-18). Every number the pilot tunes lives here. Pure data: no THREE, no DOM.
//
// The packs are optional: the map is built and played on its procedural look, and each pack that arrives
// fades its surfaces over to the scans (src/peak_real_loader.js). Collision, navigation and the sun are
// never touched; only what is drawn changes.

// The map registry (src/real_maps.js) lists The Peak with the groups, surfaces and leaves below.

// Pack layout per tier ('full' | 'tablet'), in load order: the sky first (biggest visual change), then the
// ground and rock the player stands on, then the walls, then the models and leaf atlas when they exist. The codec
// (KTX2 loader + Basis transcoder) is one shared pack ahead of them all (REAL_CODEC in src/real_maps.js).
export const REAL_GROUPS = Object.freeze({
  sky: ['sky'],
  ground: ['rock', 'granite', 'asphalt', 'walk', 'litter'],
  walls: ['masonry', 'concrete'],
  flora: ['bark', 'leaves'],
});
export const SURFACE_KEYS = Object.freeze(['rock', 'granite', 'masonry', 'concrete', 'asphalt', 'walk', 'litter', 'bark']);
// The leaf textures (one map each, colour + cut-out): the woodland atlas, the near trees' and the shrubs' cards.
export const LEAF_KEYS = Object.freeze(['wood', 'broad', 'shrub']);

// Per surface: tile (m the texture covers, from the scan's real-world size), mean (linear RGB the scan's
// albedo is brought to: the mean of the procedural colour it replaces at the same point of the shader, worked
// out from the library photo each body multiplied in, so the map is no brighter or darker than before),
// hue (share of the scan's own hue kept against that mean), normal strength, roughness range, parallax
// depth (m). The asphalt mean is that of an aged road (0.08; PHOTO-peak: at 0.034 it still read as wet tar),
// the rock and the walk keep less of their scans' ochre (the cuts and the path read orange in the shade).
// The litter mean and its procedural colour were lifted 1.6x (GEO-peak): at 0.08 the woodland floor read as a
// black sheet between the trees from the lower road and from the drone.
export const SURFACES = Object.freeze({
  rock: { tile: 3.0, mean: [0.15, 0.143, 0.13], hue: 0.35, normal: 1.15, rough: [0.70, 0.98], depth: 0.045 },
  granite: { tile: 1.8, mean: [0.21, 0.20, 0.185], hue: 0.45, normal: 0.6, rough: [0.62, 0.88], depth: 0.004 },
  masonry: { tile: 1.5, mean: [0.45, 0.435, 0.41], hue: 0.15, normal: 1.0, rough: [0.72, 0.95], depth: 0.02 },
  concrete: { tile: 2.0, mean: [0.36, 0.35, 0.335], hue: 0.12, normal: 0.8, rough: [0.70, 0.95], depth: 0.006 },
  asphalt: { tile: 3.0, mean: [0.082, 0.082, 0.084], hue: 0.4, normal: 0.9, rough: [0.72, 0.96], depth: 0 },
  walk: { tile: 2.5, mean: [0.2, 0.196, 0.182], hue: 0.3, normal: 0.7, rough: [0.72, 0.95], depth: 0 },
  litter: { tile: 1.26, mean: [0.128, 0.12, 0.072], hue: 0.8, normal: 1.0, rough: [0.75, 1.0], depth: 0 },
  bark: { tile: 1.6, mean: [0.089, 0.074, 0.060], hue: 0.4, normal: 1.0, rough: [0.78, 1.0], depth: 0 },
});

// The granite scan is a 1.8 m square of 3 x 2 flags, each 0.6 m wide and 0.9 m tall (the plaza's 0.9 x 0.6
// flags turned a quarter): `inset` keeps a sampled flag clear of the scan's own joints.
export const GRANITE_FLAGS = Object.freeze({ cols: 3, rows: 2, inset: 0.035 });

// Seconds a surface takes to fade from the procedural look to the scan once its maps are on the GPU.
// Shader level of detail: footprint (texture tiles per screen pixel) past which a hex-tiled surface takes one
// fetch per map and the parallax step is skipped; triMin: triplanar weight below which a projection is
// dropped (the rock then samples one or two projections, not three). Measured cost: see the PEAKREAL report.
export const REAL_LOD = Object.freeze({ hexFar: 0.004, parallaxFar: 0.003, triMin: 0.12 });

export const FADE_S = 1.6;
// GPU uploads of transcoded maps once play runs: at most one map every `every` frames, and only after a frame
// that took no more than `frameMs` (so an upload never lands on a frame that is already late). Before the
// match goes live (loading screen, countdown) the gate is open.
export const UPLOAD_GATE = Object.freeze({ every: 4, frameMs: 17.5 });

// The photographed sky (kloofendal 38d, decoded radiance x = e / (1 - e) / k of the 8-bit Reinhard encoding).
// gain: the scale that gives the photo's sky (sun left out) the same irradiance on level ground as the
// generated Peak plate it replaces, so the map is lit as brightly as before (tools/peakreal-calibrate.mjs:
// plate 0.948, photo at its own sun-to-sky ratio 2.977 with scale 2.059 -> 2.059 * 0.318 = 0.655).
// haze: strength of the warm tint toward the sun on the low sky. horizonBlend: degrees above the horizon over
// which the photo fades into the map's fog colour (PEAK_LOOK.fog), so the sky meets the hazy sea and city with
// no light band; below the horizon the dome is the fog colour.
// Sun elevation: the photo's sun stands at about 38 deg, PEAK_SUN at 33 deg. The photo is rotated so its sun
// sits at PEAK_SUN's azimuth; its elevation is left as shot, because tilting an equirect tilts its horizon
// and changing PEAK_SUN would move every gameplay shadow. 5 deg higher reads the same in frame (the sun is
// off-screen in nearly every view); no CC0 clear-ish sky at 30-35 deg without mist was found.
// Weather: every preset whose veil is opaque at the zenith (rain, storm, snow, fog, night) hides the dome and
// lights with its own overcast environment (src/weather.js), so it falls back to the procedural look by
// construction; dusk keeps the photo under its partial veil and warm sun tint.
export const SKY = Object.freeze({ gain: 0.655, haze: 0.35, horizonBlend: 9 }); // 3 before PHOTO-peak: the hazed city and sea now end in the fog colour, and a 3 degree fade left a pale band under a darker sky
