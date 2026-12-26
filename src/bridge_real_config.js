// Iron Bridge scanned surfaces. Pure data: no THREE, no DOM. Registered in src/real_maps.js; laid over copies of
// the shared library materials by src/bridge_real.js (layers of src/scan_layer.js). Until a pack arrives (and
// always under ?real=0, on low and in the single-file page) every material draws the library's photo look.
// Collision, navigation and the light never depend on a scan.

// Pack layout per tier, in load order: the deck the match starts on, the steel over it, then the far banks.
export const BRIDGE_REAL_GROUPS = Object.freeze({
  deck: ['bgroad', 'bgconc'],
  steel: ['bgsteel', 'bgrust'],
  banks: ['bgbank'],
});

// Per surface: tile (m the scan covers), mean (linear colour the scan's albedo is brought to; [1, 1, 1] makes it
// a ratio over the material's own colour), hue (share of the scan's own hue kept), normal strength, roughness
// range (ORH green mapped into it), parallax depth (m; none here).
// The road and concrete scans take the place of the library photo, so each is brought to that photo's own mean.
export const BRIDGE_SURFACES = Object.freeze({
  bgroad: { tile: 3.0, mean: [0.06, 0.056, 0.051], hue: 0.3, normal: 1.0, rough: [0.55, 0.98], depth: 0 },
  bgconc: { tile: 3.0, mean: [0.215, 0.203, 0.18], hue: 0.4, normal: 0.9, rough: [0.6, 0.97], depth: 0 },
  bgsteel: { tile: 1.0, mean: [1, 1, 1], hue: 0, normal: 0.8, rough: [0.35, 0.85], depth: 0 },
  bgrust: { tile: 2.0, mean: [0.107, 0.075, 0.058], hue: 1, normal: 0.7, rough: [0.55, 0.98], depth: 0 },
  bgbank: { tile: 15.0, mean: [0.297, 0.221, 0.127], hue: 0.5, normal: 1.0, rough: [0.8, 1.0], depth: 0 },
});

// Rust on the bridge's painted steel: share of each face where blooms may gather, and how much of the scanned
// paint's wear is laid over the paint colour.
export const BRIDGE_RUST = Object.freeze({ share: 0.75, wear: 0.85 });

// The river under the bridge (src/water_layer.js). Wave trains [dirX, dirZ, length m, height m, speed m/s] run
// down-river (z) with a cross chop; `shoal` is the distance to the nearer bank (they stand at |x| = 41.2). Boxes
// are what stands over the water, for its reflection: [min], [max], linear colour as lit, strength, lattice pitch.
export const BRIDGE_WATER = Object.freeze({
  waves: [[0.25, 1, 11, 0.3, 1.5], [-0.5, 1, 6.2, 0.17, 1.2], [1, 0.3, 3.4, 0.09, 0.9], [0.6, -1, 1.9, 0.05, 0.7]],
  drift: 16, lanes: [0.012, 0.22], scatter: 1.2, mirror: 3.2,
  deep: [0.014, 0.03, 0.03], shallow: [0.1, 0.105, 0.062], shoal: '41.2-abs(p.x)', shoalFade: 12,
  boxes: [
    { min: [-34, -1.6, -13.6], max: [34, 0.2, 13.6], col: [0.018, 0.016, 0.015] },                    // deck, seen from below
    { min: [-34, 0.2, 13.2], max: [34, 10.2, 14.2], col: [0.16, 0.055, 0.035], lattice: 4.86 },     // south truss
    { min: [-34, 0.2, -14.2], max: [34, 10.2, -13.2], col: [0.16, 0.055, 0.035], lattice: 4.86 },   // north truss
    { min: [-23.7, -14, -14.6], max: [-20.3, -1.6, 14.6], col: [0.12, 0.115, 0.1] },                // west pier
    { min: [20.3, -14, -14.6], max: [23.7, -1.6, 14.6], col: [0.12, 0.115, 0.1] },                  // east pier
    { min: [36, -14, -3.4], max: [38, 27, 3.4], col: [0.13, 0.13, 0.125], k: 0.8 },                 // east pylon
    { min: [-38, -14, -3.4], max: [-36, 27, 3.4], col: [0.13, 0.13, 0.125], k: 0.8 },               // west pylon
    { min: [41.2, -14, -260], max: [50, -11.6, 260], col: [0.1, 0.097, 0.088] },                    // east quay wall
    { min: [35.2, -14, 45], max: [40.9, -11.2, 71], col: [0.02, 0.022, 0.025] },                    // the barge
    { min: [50, -7.2, -300], max: [64, 5, 300], col: [0.03, 0.04, 0.02], k: 0.9 },                  // east slope and its trees
    { min: [-64, -12.4, -300], max: [-49.7, 5, 300], col: [0.04, 0.048, 0.03], k: 0.9 },            // west wall, slope and trees
  ],
});
