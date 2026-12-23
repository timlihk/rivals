// REALTOWN: Old Town's scanned surfaces (design decision 2026-12-18: roll the Peak pilot out to Old Town). Every
// number the town's scans tune lives here. Pure data: no THREE, no DOM.
//
// The pipeline is the shared one (src/real_maps.js registry, src/peak_real_loader.js, src/peak_real_state.js,
// src/peak_real_glsl.js): optional packs 'real-town-<tier>-<group>' fade each surface from the procedural plate to
// the scan. The scan takes the place of the plate's colour, roughness and relief at the point where the plate is
// read (src/town_real_glsl.js), so every procedural layer drawn after it (limewash history and its peeling, stains,
// joints, lamp light, rain, the building-damage marks) stays on top, unchanged.

// Pack groups in load order: the ground the player stands on, then the walls, then roofs and timber, then bark.
export const TOWN_REAL_GROUPS = Object.freeze({
  ground: ['tsetts'],
  walls: ['tplaster', 'tashlar', 'tbrick'],
  roofs: ['troof', 'ttimber'],
  flora: ['tbark'],
});

// Per surface (the src/peak_real_config.js SURFACES fields): tile (m the scan covers), mean (linear RGB the scan is
// brought to: the mean of the procedural plate it replaces, measured from the plate itself and checked by
// test/town_real.test.mjs, so the map is no brighter or darker than before in sun, shade, dusk and night), hue
// (share of the scan's own hue kept against that mean), normal strength, roughness range, parallax depth (m).
// Sett and flag relief is walked by the paving program (src/town_history.js pavingTop) on the scan's own height.
export const TOWN_SURFACES = Object.freeze({
  tplaster: { tile: 1.5, mean: [0.6554, 0.5887, 0.4593], hue: 0.08, normal: 0.35, rough: [0.86, 0.99], depth: 0 },
  tsetts: { tile: 2.4, mean: [0.2577, 0.2238, 0.1773], hue: 0.35, normal: 1.0, rough: [0.62, 0.96], depth: 0 },
  tashlar: { tile: 2.0, mean: [0.4515, 0.3829, 0.2821], hue: 0.2, normal: 0.25, rough: [0.84, 0.97], depth: 0 },
  tbrick: { tile: 1.4, mean: [0.324, 0.1392, 0.0725], hue: 0.55, normal: 1.0, rough: [0.72, 0.98], depth: 0.012 },
  troof: { tile: 2.5, mean: [0.3719, 0.1219, 0.0609], hue: 0.5, normal: 1.0, rough: [0.66, 0.95], depth: 0 },
  ttimber: { tile: 2.0, mean: [0.3015, 0.1794, 0.0862], hue: 0.3, normal: 0.9, rough: [0.7, 0.96], depth: 0 },
  tbark: { tile: 1.0, mean: [0.3015, 0.1794, 0.0862], hue: 0.25, normal: 1.1, rough: [0.8, 1.0], depth: 0 },
});

// Which scan each procedural plate takes (src/town_surface.js finish keys). The joinery's paint keeps the colour
// its plate had (mean ratio below); only the boards' grain and relief come from the timber scan.
export const PLATE_SCAN = Object.freeze({
  limewash: 'tplaster', plaster: 'tplaster', setts: 'tsetts', flags: 'tashlar', ashlar: 'tashlar',
  brick: 'tbrick', tiles: 'troof', timber: 'ttimber', joinery: 'ttimber',
});

// How the scan meets the plate. contrast: share of the scan's own light and dark kept around the mean (paint and
// render hide some of it); plate: share of the plate's own tone kept on top (the ashlar keeps each stone's tone and
// its joints from the plate, which the high tiers redraw analytically); hex: hex tiling on the desktop tiers (big
// walls where a 2 m repeat would show); ratio: the plate mean relative to the scan's own (joinery: paint).
// rough: share of the scan's roughness taken (default all of it). Flags keep the plate's slab layout, joints, tone
// and sheen and take the jointless ashlar stone as surface detail only (a paving scan's own joints fought the
// plate's layout and read as pale sand from a distance).
// keep: share of the plate's own relief normal (joints, stone faces, peel edges) kept under the scan's, which is
// then added as detail; without it the scan's normal replaces the plate's (its own joints are in register).
export const PLATE_MIX = Object.freeze({
  limewash: { contrast: 0.85, plate: 0, hex: true, keep: 1 },
  plaster: { contrast: 0.85, plate: 0, hex: true, keep: 1 },
  setts: { contrast: 1, plate: 0, hex: false },
  flags: { contrast: 0.5, plate: 0.9, hex: true, keep: 1, rough: 0.25 },
  ashlar: { contrast: 0.9, plate: 0.75, hex: true, keep: 1 },
  brick: { contrast: 1, plate: 0, hex: false },
  tiles: { contrast: 1, plate: 0, hex: false },
  timber: { contrast: 1, plate: 0, hex: false },
  joinery: { contrast: 0.35, plate: 0, hex: false, ratio: [2.1818, 3.8082, 7.0244] },
});

// The brick scan (red_brick, 1.4 m) is a regular stretcher bond: 20 courses of 6 bricks, every other course half a
// brick along. Measured on its height map: course joints at v = v0 + k / 20,
// brick joints at u = u0[course parity] + j / 6, both joint centres. Each procedural brick (src/town_history.js
// BRICK grid) shows one scanned brick picked by its hash, stretched from joint centre to joint centre, so the
// scan's mortar lies on the procedural joints at every tier.
export const BRICK_SCAN = Object.freeze({ courses: 20, bricks: 6, v0: -0.00146, u0: [0.1165, 0.0332] });

// Brick bared where the render has fallen (src/town_history.js limewashHistory): the bond there is laid in metres of
// wall (coatUV) at this many bricks per metre (along, up), the same as the procedural bond it replaces; the scan is
// brought to that bond's clay colour.
export const HOLE_BRICK = Object.freeze({ bond: [3.9, 13.2], clay: [0.30, 0.165, 0.10] });

// The market trees' bark is a colour of the timber batch (src/town_landscape.js): the timber program tells it from
// the boards by that colour (sRGB hex) and samples the bark scan triplanar on the world position instead.
export const BARK_TINT = 0x7a6c5b;
