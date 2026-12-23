// Tunables of the Hillside School geometry pass (src/school_geo_*.js), in metres. Everything the pass adds is
// drawn on the high and ultra tiers only and has no collider; desk: the one change every tier sees.
export const SC_GEO = {
  desk: { dx: 0.03, dz: 0.04, yaw: 0.04 },     // how far a desk or canteen table is drawn off its collider (m, rad)
  trim: {
    skirt: { h: 0.1, t: 0.014 },               // painted skirting at the foot of the room walls
    switch: { w: 0.086, t: 0.012, y: 1.3, sock: 0.32, c: 0.022, off: 0.22 }, // plates, their heights, conduit width, distance from the door
    exit: { w: 0.36, h: 0.14, t: 0.05, y: 2.95, wall: 0.3 },   // exit sign over a room door on the corridor side; wall: the partition
    wideDoor: 3.2,                             // openings wider than this get no switch
    nosing: { grip: 0.028, lip: 0.035, inset: 0.06 },
    tactile: { back: 0.3, deep: 0.6, t: 0.005 },  // warning strips at the outdoor stairs: set back, depth, thickness
  },
  out: {
    // weed strips [x0, x1, ground y, wall-side z, depth (signed, away from the wall)]: lower deck and court terrace wall feet
    weeds: { seed: 13, step: 0.55, strips: [[-59.5, -57.3, 0, 17.02, 0.12], [-51.7, -41.5, 0, 17.02, 0.12], [-18.7, -3.4, 0, 17.02, 0.12], [3.4, 18.7, 0, 17.02, 0.12],
      [41.5, 51.7, 0, 17.02, 0.12], [57.3, 59.5, 0, 17.02, 0.12], [-12.4, -3.4, 4, -2.98, 0.12], [3.4, 12.4, 4, -2.98, 0.12], [-59.5, -52.4, 4, -2.98, 0.12], [52.4, 59.5, 4, -2.98, 0.12]] },
    cover: { arris: 0.03, plinth: 0.14, proud: 0.012, cope: 0.09, over: 0.035 }, // cover blocks: bevel, plinth course, coping
    roof: { post: 1.8, railH: 1.1, rod: 6, rodH: 0.7, stand: 1.1, tank: 1.5, mast: 5.5 },
    sill: 0.07, hood: 0.45,                    // window sill and sun hood, how far they stand out from the wall
    seam: 0.6,                                 // standing seams of the canopy roofs, centre to centre
    // [x, ground y, z] of the manhole covers (open paving, clear of props)
    manholes: [[-10, 0, 19.6], [12.5, 0, 43.2], [-51.5, 0, 41], [51.8, 0, 29.5], [-20, 4, 0.6], [19.4, 4, 15.6], [-52, 4, 9.2],
      [-50.6, 8, -12.4], [50.2, 8, -23.6], [-25.5, 12, -30.4], [30.5, 12, -40.6], [-44.5, 12, -40.2]],
    // [x, y, z, w, d] patches of newer paving
    patches: [[-6.2, 0, 21.4, 1.6, 0.9], [27.4, 0, 19.3, 2.4, 0.7], [-35.6, 4, 14.8, 1.2, 1.8], [36.4, 12, -29.6, 2.2, 1.1], [-17.4, 8, -5.1, 1.1, 0.8]],
    // [x, y, z, spread w, spread d, count] leaf litter in corners and along wall feet
    litter: [[-59.2, 0, 18.2, 1.2, 1.4, 9], [58.9, 0, 44.1, 1.4, 1.2, 8], [-23.4, 4, -2.3, 2.2, 0.6, 7], [45.6, 4, 15.9, 1.4, 0.8, 6],
      [-59.3, 12, -44.2, 1.4, 1.2, 9], [12.0, 12, -26.4, 3.2, 0.5, 8], [-46.6, 8, -3.9, 1.6, 0.7, 6], [21.0, 0, 17.5, 3.0, 0.4, 8]],
  },
};
