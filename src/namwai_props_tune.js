// Tunables and placement tables for the props and vegetation of the Nam Wai map (src/namwai_props.js,
// src/namwai_plants.js).
// OpenStreetMap maps no tree, street lamp, bus stop, bench, wall or vehicle inside the play area: the only
// mapped point feature is the public toilet (amenity=toilets at x -52.6, z 13.1, without a footprint).
// Everything below is generic New Territories village furniture (no names, house numbers or plates),
// placed to form authentic village lanes, courtyards and waist/chest-high cover every 8-12 m.
export const NW_PROPS = {
  seed: 4107,
  clear: { house: 0.45, corridor: 0.15, edge: 1.0, wallEdge: 1.2, nullah: 0.6, flight: 0.35, wallEnd: 0.8 },
  vehicle: {
    lite: false,   // matches baseline 14 m LOD bubble on tablet while staying lush along Nam Wai Road
    // just after a shower: the dust is washed off, road film stays low on the sills and behind the wheels
    looks: [
      { type: 'hatch', rgb: [0.60, 0.62, 0.64], age: 0, dirt: 0.12, dust: 0.03 },       // silver
      { type: 'sedan', rgb: [0.035, 0.12, 0.085], age: 0.02, dirt: 0.12, dust: 0.03 }, // deep green
      { type: 'van', rgb: [0.76, 0.76, 0.73], age: 0, dirt: 0.14, dust: 0.03 },         // white van, coat intact
      { type: 'sedan', rgb: [0.03, 0.07, 0.17], age: 0.02, dirt: 0.14, dust: 0.03 },   // dark blue
      { type: 'pickup', rgb: [0.42, 0.03, 0.03], age: 0.28, dirt: 0.25, dust: 0.06 },   // red
      { type: 'hatch', rgb: [0.80, 0.80, 0.78], age: 0, dirt: 0.10, dust: 0.02 },       // white hatchback
      { type: 'sedan', rgb: [0.22, 0.23, 0.25], age: 0.02, dirt: 0.12, dust: 0.03 },   // metallic grey saloon
      { type: 'hatch', rgb: [0.06, 0.22, 0.44], age: 0.04, dirt: 0.12, dust: 0.03 },   // bright blue compact
    ],
    spots: [
      { look: 0, route: 0, x: -85, z: -2, side: -1 },
      { look: 2, route: 0, x: -73.2, z: -2, side: -1 },
      { look: 6, route: 0, x: -64, z: -2, side: -1 },
      { look: 3, route: 0, x: -28.5, z: -1, side: -1 },
      { look: 1, route: 0, x: -13, z: -2, side: -1 },
      { look: 2, route: 0, x: -7, z: -2, side: -1 },
      { look: 1, route: 0, x: 4.5, z: -3, side: -1 },
      { look: 3, route: 2, x: 38.0, z: 2, side: -1 },
      { look: 2, route: 2, x: 64, z: 4, side: -1 },
      { look: 4, x: -51.6, z: 27.7, ax: 'x', face: 1 },
      { look: 6, x: -66.5, z: 6.4, ax: 'x', face: 1 },
    ],
  },
  lamp: {
    h: 7.4,
    // Street lamps along Nam Wai Road (outreach over carriageway) + central & south village lanes
    spots: [
      [-90, -5.9, 'z', 1], [-70, -4.6, 'z', 1], [-50, -4.1, 'z', 1], [-25.5, -4.4, 'z', 1],
      [-4.0, -5.6, 'z', 1], [12, -6.3, 'z', 1], [32, -3.2, 'z', 1], [52, -0.4, 'z', 1], [72, 1.4, 'z', 1],
      [-45.6, 30, 'x', 1], [-22.9, 22.4, 'x', 1], [11.5, 22.0, 'z', 1], [-15.5, 44.5, 'x', 1],
      [25.5, 43.0, 'x', -1], [-56.5, 47.3, 'x', 1],
    ],
  },
  stop: { x: -42.5, z: 4.85, ax: 'x', open: -1, len: 3.4, depth: 1.5, h: 2.45 },
  toilet: { x: -53.35, z: 15.5, w: 3.6, d: 5.5, h: 2.9 },
  nullah: { inset: 0.15, z0: 44.3, z1: 65.5 },
  sign: [{ x: -88.2, z: -6.2 }, { x: 72, z: 6.5 }],
  // Village plot boundary walls, metal-topped garden fences ('fence') and pedestrian rails ('rail').
  // Turns open grass between houses into authentic NT village lanes with cover every 8-12 m.
  // --- overhead services on the road's lamp poles (src/namwai_poles.js). count: the first lamps of lamp.spots (the
  // road's); high / low / tel: heights (m) of the conductor arm, the low-voltage arm and the telephone bundle
  pole: { count: 9, high: 6.5, low: 5.7, tel: 5.0, arm: 1.3, span: 30, sag: 0.55, seg: 10, t: 0.016, drop: 19, eave: 5.6, transformer: [2, 6] },
  // --- the concrete parking apron under the vehicles along the road (src/namwai_parking.js). gap: vehicles
  // closer than this share one apron; pad / end: its margin beside and beyond them; line: bay line width (m)
  parking: { gap: 9, pad: 0.45, end: 1.1, line: 0.1, lift: 0.035, step: 1, slab: [0.55, 0.54, 0.50], paint: [0.86, 0.85, 0.78] },
  // --- the stream's dressing (src/namwai_stream.js): stones and silt bars in the trough, reeds at its edges
  stream: { stones: 64, r: [0.1, 0.28], bars: 7, reeds: 60, reedH: 0.8, reedW: 0.045, stone: [0.42, 0.40, 0.36], sill: [0.40, 0.41, 0.37], reed: [0.27, 0.36, 0.15] },
  wallRgb: [0.90, 0.89, 0.85],   // crisp weathered white/cream rendered plot walls matching Nam Wai yards
  wall: [
    // Front plot walls along the south side of Nam Wai Road (breaks up road sightlines, defines yards)
    { ax: 'x', at: 3.6, a0: -88, a1: -80, h: 1.15, kind: 'fence', gate: 1 },
    { ax: 'x', at: 3.8, a0: -68, a1: -61, h: 1.15, gate: 1 },
    { ax: 'x', at: 3.1, a0: -25, a1: -16, h: 1.2, kind: 'fence', gate: 1 },
    { ax: 'x', at: 3.9, a0: -11, a1: -5.5, h: 1.15 },
    { ax: 'x', at: 4.2, a0: 7, a1: 17, h: 1.2, kind: 'fence', gate: 1 },
    { ax: 'x', at: 6.2, a0: 30, a1: 37, h: 1.15, gate: 1 },
    { ax: 'x', at: 8.2, a0: 50, a1: 57, h: 1.15, kind: 'fence' },
    // North verge of the east road: the carriageway here had no cover within 12 m.
    { ax: 'x', at: -6, a0: 28, a1: 36, h: 1.1, kind: 'fence' },
    { ax: 'x', at: -4.5, a0: 38, a1: 46, h: 1.1 },
    { ax: 'x', at: -4.5, a0: 48, a1: 56, h: 1.15, kind: 'fence' },
    { ax: 'x', at: -5.2, a0: 58, a1: 66, h: 1.1 },
    // West village courtyard & lane walls
    { ax: 'z', at: -55.6, a0: 5.5, a1: 11.5, h: 1.15, gate: 1 },
    { ax: 'x', at: -8.5, a0: -88, a1: -80, h: 1.05 },
    { ax: 'x', at: 12.5, a0: -82, a1: -73, h: 1.15, kind: 'fence' },
    { ax: 'z', at: -62.5, a0: 30, a1: 39, h: 1.15, gate: 1 },
    { ax: 'z', at: -41.5, a0: 7, a1: 14.5, h: 1.2 },
    { ax: 'z', at: -46, a0: 28, a1: 36, h: 1.2, kind: 'fence' },
    // Central cluster alley walls (core duel / 2v2 / 4v4 fight zone — cover every 8-10 m)
    { ax: 'z', at: -23.5, a0: 16.5, a1: 22.0, h: 1.2 },
    { ax: 'z', at: -24.0, a0: 29.0, a1: 35.5, h: 1.15, kind: 'fence' },
    { ax: 'x', at: 20.5, a0: -13.5, a1: -6.5, h: 1.2 },
    { ax: 'z', at: -8.5, a0: 24.5, a1: 29.5, h: 1.15 },
    { ax: 'z', at: 7.5, a0: 10.0, a1: 18.5, h: 1.2, kind: 'fence' },
    { ax: 'x', at: 19.5, a0: 10.5, a1: 17.5, h: 1.2 },
    { ax: 'z', at: 18.5, a0: 8.5, a1: 15.0, h: 1.15 },
    { ax: 'x', at: 27.5, a0: 20.5, a1: 26.5, h: 1.2 },
    { ax: 'z', at: 32.5, a0: 14.0, a1: 22.0, h: 1.2, kind: 'fence' },
    // East approach to the wide B spawns: the nav route was bare for 13 m.
    { ax: 'z', at: 34, a0: 9, a1: 15, h: 1.15 },
    { ax: 'z', at: 43, a0: 10, a1: 16, h: 1.15, kind: 'fence' },
    { ax: 'z', at: 41.5, a0: 28.5, a1: 36.5, h: 1.15 },
    { ax: 'x', at: 45, a0: 36, a1: 44, h: 1.15 },
    // South flank & nullah approach lanes (guide fights across both nullah bridges)
    { ax: 'x', at: 44.5, a0: -48, a1: -39, h: 1.15 },
    { ax: 'x', at: 54.0, a0: -21, a1: -11, h: 1.15, kind: 'fence' },
    { ax: 'x', at: 52.0, a0: 4, a1: 13, h: 1.15 },
    { ax: 'x', at: 48.0, a0: 19, a1: 27, h: 1.15, kind: 'fence' },
    { ax: 'z', at: 14.0, a0: 47.0, a1: 53.5, h: 1.15 },
    // East village lane walls
    { ax: 'z', at: 51.0, a0: 29.0, a1: 37.5, h: 1.2 },
    { ax: 'x', at: 33.5, a0: 54.0, a1: 62.5, h: 1.15 },
  ],
  // Waist/chest-high roadside & courtyard hard cover blocks: 'planter' (brick/concrete + shrub) or 'box' (green CLP cabinet)
  cover: [
    { x: -75, z: 3.4, w: 2.6, d: 0.9, h: 0.95, kind: 'planter' },
    { x: -58, z: -5.4, w: 1.6, d: 0.9, h: 1.55, kind: 'box' },
    { x: -34, z: 3.3, w: 2.8, d: 0.9, h: 0.95, kind: 'planter' },
    { x: -2, z: -6.2, w: 1.7, d: 0.95, h: 1.6, kind: 'box' },
    { x: 18, z: -6.8, w: 2.6, d: 0.9, h: 0.95, kind: 'planter' },
    { x: 35, z: -3.2, w: 1.6, d: 0.9, h: 1.55, kind: 'box' },
    { x: 52, z: 6.2, w: 2.6, d: 0.9, h: 0.95, kind: 'planter' },
    { x: 12, z: 12.5, w: 2.4, d: 1.0, h: 1.0, kind: 'planter' },
    { x: -16, z: 38.5, w: 2.2, d: 0.95, h: 0.95, kind: 'planter' },
    { x: 5, z: 44.0, w: 1.6, d: 0.95, h: 1.5, kind: 'box' },
    { x: 24, z: 38.0, w: 2.4, d: 0.95, h: 0.95, kind: 'planter' },
    { x: -39, z: 53.5, w: 2.4, d: 0.95, h: 0.95, kind: 'planter' },
    { x: -18, z: 58.0, w: 2.4, d: 0.95, h: 0.95, kind: 'planter' },
  ],
  // Parked village bicycles leaning along walls and house edges: [x, z, yaw] (visual, no colliders)
  bikes: [
    [-38.3, 12.0, 1.55], [-25.0, 14.5, 0.1], [-12.0, 13.0, 1.6], [4.8, 14.2, 1.5],
    [-3.9, 28.5, 1.55], [9.2, 33.5, 1.6], [19.4, 21.5, 1.5], [29.4, 20.8, 1.55],
    [-54.1, 19.5, 1.55], [-41.0, 31.5, 1.55], [-11.5, 42.2, 0.05], [14.5, 42.0, 0.1],
    [39.8, 23.0, 1.55], [-50.5, 48.8, 0.1],
    [-76.0, -13.3, 0.08], [-74.5, -13.3, 0.12], [-44.5, 4.6, 0.04], [-40.2, 4.5, -0.06],
    [-21.0, 3.0, 0.05], [-19.4, 3.0, -0.05], [8.5, 4.1, 0.04], [10.0, 4.1, -0.04],
    [31.5, 6.0, 0.06], [44.0, -4.3, 0.08], [-58.0, -13.3, 0.1], [-8.0, -13.3, -0.08],
  ],
  banners: [
    { x: -72, z: -14.88, yaw: 0, cell: 0 },
    { x: -32, z: -14.88, yaw: 0, cell: 1 },
    { x: 8, z: -14.88, yaw: 0, cell: 2 },
    { x: 48, z: -14.88, yaw: 0, cell: 3 },
    { x: -20.5, z: 2.94, yaw: Math.PI, cell: 4 },
  ],
  bin: [[-46.4, 5.0], [-56.8, 7.4], [-55.6, -4.7], [6.2, 4.4], [28.2, 6.4]],
  bollard: [[-39.5, -3.9], [-31.5, -4.2], [-54.6, 3.9], [-50.0, 3.9], [16.5, 4.4], [22.0, 4.4]],
  // The banyan at the bridge stood between the low sun and the house that closes the long north lane, and a figure at
  // the lane's end was a dark shape on a shaded door. Its crown is lifted (h: fork height, the lower limbs gone) so the
  // sun reaches the ground storey behind the lane end; trunk and collider are where they were.
  banyan: [{ x: -21, z: 46, ring: true, h: 5.8, R: 5.4 }, { x: 30, z: 42, ring: false }],
  bamboo: [{ x: -90, z: 58 }, { x: -44, z: 60 }, { x: -16, z: 60 }, { x: 10, z: 62 }, { x: 28, z: 62 }, { x: 78, z: 60 }],
  banana: [[-80, 30], [-48, 27], [-22, 24], [10, 22], [36, 46]],
  papaya: [[-84, 28], [-70, 34], [-46.7, 31], [16, 24], [48, 36]],
  shrub: [[-88, 46], [-84, 52], [-70, 40], [-40, 46], [-36, 52], [-20, 56], [-8, 58], [6, 56], [22, 58], [34, 48], [44, 52], [52, 46], [62, 60], [-62, 40],
    [-82, 4.2], [-66, 4.4], [-22, 3.6], [-8, 4.5], [12, 4.8], [33, 6.8], [52, 8.8], [-55, 22], [-34, 28], [-10, 26], [14, 25], [26, 28], [-44, 44], [18, 45]],
  plot: [{ x: -89, z: 42, ax: 'x' }, { x: -18, z: 47, ax: 'z' }, { x: 42, z: 48, ax: 'z' }],
};
