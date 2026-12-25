// Container Port scanned surfaces. Pure data: no THREE, no DOM. Registered in src/real_maps.js; laid over copies
// of the shared library materials by src/port_real.js (layers of src/scan_layer.js). Until a pack arrives (and
// always under ?real=0, on low and in the single-file page) every material draws the library's photo look.
// Collision, navigation and the light never depend on a scan.

// Pack layout per tier, in load order: the ground the match starts on, then the steel around it.
export const PORT_REAL_GROUPS = Object.freeze({
  ground: ['ptyard', 'ptlane', 'ptwall'],
  steel: ['ptbox', 'ptrust', 'ptplate'],
});

// Per surface: tile (m the scan covers), mean (linear colour the scan's albedo is brought to; [1, 1, 1] makes it
// a ratio over the material's own colour), hue (share of the scan's own hue kept), normal strength, roughness
// range (ORH green mapped into it), parallax depth (m; none here).
// The ground scans take the place of the library photo, so each is brought to that photo's own mean.
export const PORT_SURFACES = Object.freeze({
  ptyard: { tile: 3.0, mean: [0.215, 0.207, 0.196], hue: 0.35, normal: 0.9, rough: [0.5, 0.95], depth: 0 },
  ptlane: { tile: 4.04, mean: [0.057, 0.052, 0.047], hue: 0.3, normal: 1.0, rough: [0.55, 0.98], depth: 0 },
  ptwall: { tile: 2.0, mean: [0.2, 0.188, 0.166], hue: 0.4, normal: 0.9, rough: [0.6, 0.97], depth: 0 },
  ptbox: { tile: 1.94, mean: [1, 1, 1], hue: 0, normal: 1.0, rough: [0.3, 0.75], depth: 0 },
  ptrust: { tile: 2.0, mean: [0.107, 0.075, 0.058], hue: 1, normal: 0.7, rough: [0.55, 0.98], depth: 0 },
  ptplate: { tile: 2.0, mean: [1, 1, 1], hue: 0, normal: 0.8, rough: [0.35, 0.85], depth: 0 },
});

// Linear means of the library photos a layer divides out (assets/tex/<set>_col.webp, measured 2026-12-25).
export const PHOTO_MEAN = Object.freeze({ corr: [0.538, 0.531, 0.529], paint: [0.648, 0.645, 0.643] });

// ptbox is a real container side: seven pressed flutes across its 1.94 m, laid over seven of the box sheet's own
// 0.25 m flutes (src/props_container.js). phase: where the scan's first flute starts, in flutes.
export const PORT_BOX = Object.freeze({ flutes: 7, pitch: 0.25, phase: 0.05, tier: 2.59 });

// Paint of the port's boxes (src/map_port.js): every colour leans this far toward a dull slate before its own
// drift and fading, so a block of boxes reads as weathered steel and not as a colour chart. Linear colour. On every tier.
export const PORT_PAINT = Object.freeze({ slate: [0.12, 0.125, 0.125], share: 0.24, gain: 0.95 });

// The harbour water beyond the quays (src/water_layer.js): a short harbour chop. `shoal` is the distance to the
// quay walls (the yard is 74 x 46.8 m half extents). Boxes for the reflection: the two ships, their deck cargo
// and the quay walls.
export const PORT_WATER = Object.freeze({
  waves: [[1, 0.35, 5.6, 0.16, 1.1], [0.2, 1, 3.1, 0.09, 0.9], [-0.7, 0.6, 1.8, 0.05, 0.7], [0.9, -0.5, 1.1, 0.03, 0.6]],
  drift: 5, lanes: [0.02, 0.09], scatter: 1.1, mirror: 3.2,
  deep: [0.014, 0.034, 0.038], shallow: [0.04, 0.07, 0.06], shoal: 'max(abs(p.x)-74.,abs(p.y)-46.8)', shoalFade: 6, // p: world (x, z)
  boxes: [
    { min: [-102, -2.1, 53], max: [66, 6, 77], col: [0.022, 0.03, 0.045] },            // north ship's hull
    { min: [-66, -2.1, -77], max: [102, 6, -53], col: [0.022, 0.03, 0.045] },          // south ship's hull
    { min: [-74, -2.1, -46.8], max: [74, 0, 46.8], col: [0.07, 0.068, 0.062] },        // quay walls
    { min: [-80, 6, 55], max: [54, 14, 75], col: [0.09, 0.05, 0.04], k: 0.85 },        // deck cargo, north
    { min: [-54, 6, -75], max: [80, 14, -55], col: [0.09, 0.05, 0.04], k: 0.85 },      // deck cargo, south
  ],
});
