// Hillside School scanned surfaces (design decision 2026-12-18: roll the Peak pilot out to the School). Pure
// data: no THREE, no DOM. Registered in src/real_maps.js; sampled by the School's own material bodies
// (src/school_surface.js through src/school_real_glsl.js), bound per body kind by src/school_real.js.
//
// The School's finishes are one body each with many colours (three plaster paints, two vinyls, a dozen painted
// fittings), so a scan here is a DETAIL over the procedural colour, not a replacement colour: its albedo is
// divided by its own measured mean (mean [1, 1, 1] below: src/peak_real_glsl.js pkKCol then returns a ratio
// whose mean is 1), and `detail` of that ratio is kept. Every finish keeps its own mean colour in sun, shade
// and lamp light, indoors and out, by construction; the procedural joints, stains, wear and lamp pools stay on
// top. Collision, navigation and the light are never touched.

// Pack layout per tier, in load order: the interiors the match starts in first (walls and the vinyl and tile
// floors), then the timber, then the outdoor concrete and paving.
export const SC_REAL_GROUPS = Object.freeze({
  rooms: ['scpaint', 'sclino', 'sctile'],
  wood: ['scoak'],
  outside: ['sccast', 'scslab'],
  grounds: ['scrub', 'scsoil'],   // photo pass 2026-12-23: the court and the planter beds, last
});

// Per surface: tile (m the scan covers, its real-world size), mean (see above), hue (share of the scan's own
// hue kept in the ratio), normal strength, roughness range (ORH green mapped into it), parallax depth (m; 0:
// none on these flat finishes), detail (share of the scan's albedo variation laid over the procedural colour:
// kept low on the painted walls so a room is no noisier than before), rk (share of the procedural roughness
// handed to the scan's).
export const SC_SURFACES = Object.freeze({
  scpaint: { tile: 2.4, mean: [1, 1, 1], hue: 0.1, normal: 0.35, rough: [0.5, 0.9], depth: 0, detail: 0.5, rk: 0.4 },
  sclino: { tile: 2.0, mean: [1, 1, 1], hue: 0.15, normal: 0.3, rough: [0.07, 0.3], depth: 0, detail: 0.6, rk: 0.6 },
  sctile: { tile: 2.3, mean: [1, 1, 1], hue: 0.15, normal: 0.6, rough: [0.3, 0.7], depth: 0, detail: 0.75, rk: 0.5 },
  scoak: { tile: 1.83, mean: [1, 1, 1], hue: 0.5, normal: 0.4, rough: [0.3, 0.6], depth: 0, detail: 0.9, rk: 0.5 },
  sccast: { tile: 2.0, mean: [1, 1, 1], hue: 0.1, normal: 0.45, rough: [0.7, 0.95], depth: 0, detail: 0.3, rk: 0.6 },
  scslab: { tile: 2.0, mean: [1, 1, 1], hue: 0.1, normal: 0.55, rough: [0.7, 0.95], depth: 0, detail: 0.5, rk: 0.6 },
  scrub: { tile: 1.2, mean: [1, 1, 1], hue: 0, normal: 0.7, rough: [0.55, 0.9], depth: 0, detail: 0.55, rk: 0.6 },
  scsoil: { tile: 1.6, mean: [1, 1, 1], hue: 0.6, normal: 0.8, rough: [0.75, 1.0], depth: 0, detail: 0.9, rk: 0.8 },
});

// The scan's own tile grid where a body samples one tile of it per procedural tile: granite_tile is 5 x 5
// tiles of 0.46 m; `inset` keeps a sampled tile clear of the scan's joints (the procedural joints are drawn).
export const SC_TILE_GRID = Object.freeze({ cells: 5, inset: 0.05 });

// Which scans each School body kind samples (the packed '<kind>m' copies take the same). At most two per
// body: test/school_real_units.test.mjs keeps every program within 16 texture units with one spare.
export const SC_REAL_KINDS = Object.freeze({
  scroom: ['scpaint'],
  scprop: ['sclino', 'scoak'],
  scfloor: ['scoak'],
  scconc: ['sccast'],
  scpave: ['scslab'],
  scpavein: ['sctile'],
  sccourt: ['scrub'],
  scmulch: ['scsoil'],
});
