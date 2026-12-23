// Ocean Park (Headland Park) scanned surfaces. Pure data: no THREE, no DOM. Registered in src/real_maps.js;
// sampled by the park's own material bodies (src/oceanpark_surface*.js, src/oceanpark_water.js) through the
// snippets of src/oceanpark_real_glsl.js, bound per family by src/oceanpark_materials.js.
// Until a pack arrives (and always under ?real=0, on low and in the single-file build) every family draws its
// procedural look. Collision, navigation and the light never depend on a scan.

// Pack layout per tier, in load order: the ground the match starts on, then the walls and the painted steel.
export const OP_REAL_GROUPS = Object.freeze({
  ground: ['opgrass', 'oppebble'],
  built: ['opwall', 'oppaint'],
});

// Per surface: tile (m the scan covers), mean (linear colour the scan's albedo is brought to: its brightness
// always, its own hue by `hue`; [1, 1, 1] makes it a detail ratio over the family's own colour), normal
// strength, roughness range (ORH green mapped into it), parallax depth (m).
export const OP_SURFACES = Object.freeze({
  opgrass: { tile: 2.0, mean: [0.135, 0.205, 0.052], hue: 0.3, normal: 0.9, rough: [0.62, 0.95], depth: 0 },
  oppebble: { tile: 2.16, mean: [0.21, 0.20, 0.17], hue: 0.7, normal: 0.8, rough: [0.3, 0.7], depth: 0 },
  opwall: { tile: 3.0, mean: [0.36, 0.335, 0.295], hue: 0.45, normal: 1.0, rough: [0.72, 0.98], depth: 0.035 },
  oppaint: { tile: 2.5, mean: [1, 1, 1], hue: 0, normal: 0.35, rough: [0.3, 0.75], depth: 0 },
});

// Which scan each park family samples (src/oceanpark_materials.js). One per family: the park's programs already
// hold the library scan, the noise, the cover map, the light volume and the shadow maps.
export const OP_REAL_FAMILY = Object.freeze({
  grass: ['opgrass'],
  wall: ['opwall'],
  lagoon: ['oppebble'],
  paint: ['oppaint'],
});

// Share of the paint scan's albedo variation laid over each paint colour, and of the family's roughness
// handed to the scan's.
export const OP_PAINT_REAL = Object.freeze({ detail: 0.55, rk: 0.6 });
