// Tuning for the geometric detail pass of The Peak (src/peak_geo_*.js). Everything here is drawn only: no
// collider, nav node or spawn depends on it. Lengths in metres.
export const PEAK_GEO = Object.freeze({
  // Retaining walls (src/peak_geo_walls.js)
  weepStep: 2.6,        // spacing of the PVC weep pipes along a wall
  weepJitter: 0.5,      // +- along-wall jitter of a pipe
  weepOut: 0.07,        // how far a pipe stands proud of the face
  weepR: 0.045,         // pipe radius (75 mm pipe)
  courseOut: 0.045,     // string course under the parapet: projection from the face
  courseH: 0.16,        // string course height
  drainW: 0.34,         // width of the open drain along the foot of a wall
  rootClusters: 20,      // clusters of fig roots hanging over the retaining walls (rich tiers)
  rootClustersLite: 6,  // fewer on the tablet and low tiers
  plateW: 0.46,         // slope registration plate: width (it is half as high)
  plateMinRun: 12,      // only wall runs at least this long carry one
  // Rockfall catch fence on the lower road's toe wall (src/peak_catch_fence.js)
  catchH: 2.0,          // height above the cope
  catchPost: 2.9,       // post spacing
  catchCell: 0.075,     // mesh diamond, metres
  // Scanned boulders in the woodland strip (src/peak_boulders.js)
  boulderStep: 11,      // mean spacing along the edge
  boulderSize: [0.7, 1.5], // height in metres: least, spread
  // Lower and upper road (src/peak_geo_road.js)
  postStep: 9.0,        // delineator posts along the outer verge of the lower road
  stepChannel: 15.0,    // spacing of the stepped drainage channels down a netted slope
  // Ground litter (src/peak_geo_litter.js)
  branches: 34,         // fallen branches in the woodland edge strip and at the walk sides (rich tiers)
  branchesLite: 0,
  rootFlare: 6,         // surface roots round the foot of each street-side tree
  // South bank above the lower road's toe wall (src/peak_geo_ground.js, rich tiers only)
  bankDepth: 11.0,      // m of the bank behind the wall that gets undergrowth
  bankStep: 2.4,        // spacing of the shrubs on the bank
});
