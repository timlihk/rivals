// Iron Bridge structural detail: sizes in metres. The truss figures mirror the truss() call in
// src/map_bridge.js (x0, x1, panels, arch height, chord base), so the added members land on its nodes.
export const BRIDGE_GEO = Object.freeze({
  truss: Object.freeze({
    x0: -34, x1: 34, panels: 14, h: 9, base: 1.2, chordY: 1.0, zOff: 0.9,
    post: 0.3, chord: 0.45, lowChord: 0.4,
    diagW: 0.26, diagD: 0.22,            // diagonal: out of plane x in plane
    flange: 0.04, flangeW: 0.42, chordFlangeW: 0.62, diagFlangeW: 0.36,
    gussetTop: [1.05, 0.95], gussetLow: [1.0, 0.7], gussetT: 0.025,
  }),
  // overhead ties on the nodes high enough for a lorry (node top >= tieMinTop), knee braces, plan bracing,
  // portal plates on the outermost pair
  ties: Object.freeze({ size: 0.4, kneeReach: 1.7, knee: 0.17, brace: 0.18, portalDepth: 0.75, portalT: 0.05, tieMinTop: 6.5 }),
  lamps: Object.freeze({ nodes: Object.freeze([4, 6, 8, 10]), y: 6.1, reach: 1.55, rise: 0.35, arm: 0.06 }),
  cables: Object.freeze({ seg: 10, sheathK: 1.45, socketK: 2.4, socketLen: 1.1, damperK: 1.8, damperLen: 1.4, damperAt: 2.6 }),
  under: Object.freeze({
    slabBottom: -1.3, slabEdge: 14.2, floorBeam: [0.35, 0.9], stringerZ: Object.freeze([4.5, 9.5]), stringer: [0.3, 0.6],
    pipeZ: 12.4, pipeR: 0.22, pipeY: -1.85, hangerEvery: 3.4, railZ: 11.6, gantryX: 9.5,
  }),
  piers: Object.freeze({ xs: Object.freeze([-22, 0, 22]), w: 3.2, half: 13.0, top: -0.6, base: -14, tide: 1.7, capH: 0.8, capOver: 0.4 }),
  parapet: Object.freeze({ z: 12.88, y0: 1.0, top: 1.38, mid: 1.2, every: 2, rail: 0.04 }),
  deck: Object.freeze({
    conduitY: 1.0,
    grime: Object.freeze([[-29, 1, 1.3, 0.4], [-20.5, -1, 1.1, 1.2], [-22.6, 1, 0.9, 2.1], [-9, 1, 1.4, 0.2], [-3.5, -1, 1.0, 2.6],
      [5, 1, 1.2, 1.0], [12.5, -1, 1.5, 0.7], [21.6, -1, 1.0, 1.9], [22.8, 1, 1.2, 0.3], [28, -1, 1.1, 2.9], [16, 1, 0.9, 1.4]]),
    patches: Object.freeze([[10.5, -4.4, 1.1, 8.6], [-11, 6.2, 3.4, 1.6], [3, -8.2, 6, 0.9], [-24, -2.5, 2.2, 2.0], [26, 3.5, 1.4, 5.5], [-3, 2.2, 0.9, 4.2]]),
  }),
  skyline: Object.freeze({ modelled: 110, crownAbove: 24, crownK: 0.6, crownFloors: 2, tankR: 1.3, tankH: 2.2, tankLegs: 1.6 }),
  covers: Object.freeze({ xs: Object.freeze([-26, -14, -2, 10, 22]), size: [0.9, 0.6] }),
});
// The map's sun direction (world, towards the sun): src/bridge_sky.js lights the map from it, and the office
// fronts of src/props_bridge.js cast their reveal shadows by it.
export const BRIDGE_SUN_DIR = Object.freeze([0.76, 0.24, -0.60]);
