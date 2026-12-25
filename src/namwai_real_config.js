// Nam Wai scanned surfaces (round 4). Pure data: no THREE, no DOM. Registered in src/real_maps.js; sampled by the
// map's own material bodies (src/namwai_surface.js, src/namwai_pack.js) through src/namwai_real.js.
//
// As on Hillside School, a scan here is a DETAIL over the procedural colour, not a replacement: forty houses each
// keep their own paint, age and stains, the paths their bays and patches, the turf its worn ground. Each scan's
// albedo is divided by its own measured mean (mean [1, 1, 1]) and `detail` of that ratio multiplies the colour the
// body made, so nothing changes its mean brightness in sun, shade or rain. Collision, navigation and light are
// never touched, and without the pack (single-file page, low, ?real=0) every body draws what it drew before.

// Pack layout per tier, in load order: the house walls first (they fill the first view), then the ground.
export const NW_REAL_GROUPS = Object.freeze({
  walls: ['nwrender'],
  ground: ['nwgrass', 'nwconc'],
});

// Per surface: tile (m one repeat covers), mean / hue (see src/peak_real_glsl.js pkKCol), normal strength, roughness
// range (the scan's roughness mapped into it), parallax depth (none), detail (share of the scan's albedo variation
// laid over the procedural colour), rk (share of the procedural roughness handed to the scan's).
export const NW_SURFACES = Object.freeze({
  nwrender: { tile: 1.8, mean: [1, 1, 1], hue: 0.1, normal: 0.55, rough: [0.6, 0.95], depth: 0, detail: 0.55, rk: 0.5 },
  nwgrass: { tile: 2.0, mean: [1, 1, 1], hue: 0.0, normal: 0.9, rough: [0.7, 1.0], depth: 0, detail: 1.0, rk: 0.6 },
  nwconc: { tile: 3.0, mean: [1, 1, 1], hue: 0.1, normal: 0.6, rough: [0.65, 0.98], depth: 0, detail: 0.8, rk: 0.6 },
});

// Which scans each Nam Wai body kind samples. One per body: the ground programs are close to the 16 texture units
// a tablet GPU gives a fragment shader (site field, noise field, mirror, rain cover, shadow maps, light volume).
export const NW_REAL_KINDS = Object.freeze({
  pkplaster: ['nwrender'],
  ground: ['nwgrass'],
  conc: ['nwconc'],
  lane: ['nwconc'],
});
