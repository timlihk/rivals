// GEO-town: the geometric detail pass on Old Town (roof clutter, facade services, weeds and litter at the wall
// foot). Every tuning number lives here. Pure data: no THREE, no DOM. Nothing in this pass collides.

// Where the wall foot is looked for (src/town_geo_ground.js): solid colliders standing on the ground (minY within
// `foot` of 0) at least `minH` tall and `minLen` long; points every `step` m along each face, `out` m clear of it,
// that are inside `bounds`, outside every collider and not under a roof (no collider above `roof` m).
export const GEO_FOOT = Object.freeze({
  foot: 0.06, minH: 0.9, minLen: 1.2, step: 0.55, out: 0.05, roof: 2.2, probe: 0.3,
  bounds: Object.freeze({ minX: -64.4, maxX: 64.4, minZ: -44.4, maxZ: 44.4 }),
  surfaces: Object.freeze(['concrete', 'stone']),
});

// Weeds at the wall foot: share of foot points that get a tuft (desktop tiers), leaves per tuft, leaf length (m),
// how far the tuft reaches out from the wall; grass blades per tuft and their length.
// clump: tufts per chosen point (spread along the wall by clumpGap m); kerbShare: share of kerb points with a tuft.
export const GEO_WEEDS = Object.freeze({
  share: 0.2, leaves: [5, 10], len: [0.1, 0.26], reach: 0.2, blades: [5, 11], bladeLen: [0.18, 0.5],
  clump: [1, 2], clumpGap: 0.22, kerbShare: 0.06, size: [0.7, 1.5],
  green: Object.freeze([0.15, 0.23, 0.07]), straw: Object.freeze([0.34, 0.29, 0.14]), dry: 0.3,
});

// Kerbs as a weed source: low stone colliders this tall (m) and at least this long.
export const GEO_KERB = Object.freeze({ h: [0.08, 0.2], minLen: 3, surface: 'stone' });

// Piers on the long stone walls: spacing along the wall (m), width, projection, cap overhang; walls at least
// minLen long and minH tall.
export const GEO_PIER = Object.freeze({ gap: 4.6, w: 0.56, out: 0.11, cap: 0.05, minLen: 7, minH: 2.0, end: 0.9 });

// The gutter of dressed stone along each carriageway edge (m wide), laid flush at the kerb.
export const GEO_GUTTER = Object.freeze({ w: 0.34, y: 0.004 });

// Litter where two wall faces meet (concave corners) and in drifts along the foot: leaves per drift, spread (m).
export const GEO_LITTER = Object.freeze({
  corner: [16, 26], drift: [5, 10], driftShare: 0.07, spread: 0.55, len: [0.05, 0.11],
  colours: Object.freeze([[0.33, 0.2, 0.08], [0.42, 0.3, 0.12], [0.24, 0.15, 0.07], [0.36, 0.33, 0.17]]),
  grit: [2, 4], gritSize: [0.025, 0.07],
});

// The tiled roof drawn over each playable house's parapet: eaves `lift` m above the parapet top and `lip` m out past
// the walls, rising `pitch` of the depth to at most riseMax m (the closed blocks' roofs: 0.18, 2.1).
export const GEO_HOUSE_ROOF = Object.freeze({ lift: 0.1, lip: 0.42, pitch: 0.17, riseMax: 1.9 });

// Roofs of the eight playable houses: TV mast height (m), dish radius (m), water tank radius and height (m).
export const GEO_ROOF = Object.freeze({
  mast: [2.6, 3.8], dish: [0.3, 0.42], tank: [0.42, 1.05], hatch: [0.9, 0.35, 0.8], vent: [0.07, 0.9],
  // share of pitched roofs (closed blocks, the far rows) with a mast on the ridge; with a dish under the eave
  ridgeMast: 0.55, ridgeDish: 0.25,
  // the world yaw every dish faces (one satellite for the whole town) and its elevation (rad)
  dishYaw: 2.55, dishTilt: 0.62,
});

// Services on the facades: the yellow gas main and its meter boxes (height of the main, box size), split air
// conditioners on upper floors (share of closed-block windows that get one, unit size).
export const GEO_FACADE = Object.freeze({
  gasY: 2.62, gasR: 0.022, meter: [0.42, 0.52, 0.22], gasPaint: Object.freeze([0.78, 0.6, 0.16]),
  ac: 0.13, acSize: [0.78, 0.55, 0.26], acPaint: Object.freeze([0.84, 0.83, 0.79]),
});
