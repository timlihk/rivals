// Numbers of The Peak's hillside, city and woodland backdrop (src/peak_hill.js, src/peak_city.js,
// src/peak_woods.js). Heights are relative to the summit plaza (y = 16); the harbour lies 380 m below play.
export const PEAK_HILL = Object.freeze({
  harbourY: -380,
  landY: -376,          // reclaimed waterfront land of Central and Kowloon
  seaFloorY: -387,
  ridgeY: 16,           // the ridge the play area sits on
  edgeSink: 0.8,        // terrain under a terrace edge sits this far below the terrace
  blend: 26,            // m over which the terrain leaves the terrace edge level
  northRun: 960,        // m from the north play edge to the foot of the slope (Central's waterfront land)
  northPow: 1.75,       // steep first, easing to the waterfront
  shoreZ: -1470,        // mean line of the Central shore
  southFrom: 250,       // m south of the play area where the far slope starts down to the south sea
  southRun: 820,
  islandHalfW: 2500,    // the island ends in the sea beyond |x| of this
  spur: 58,             // amplitude of the spurs and gullies on the north face
  rough: 16,            // ridged detail on all slopes
  gorgeX: 55,           // tram line centre
  gorgeHalf: 6,         // hill cells within this of the tram line are left for the gorge walls
  // grid spacing: near the play area, mid slope, far
  grid: { near: 8, nearReach: 210, mid: 20, midReach: 720, far: 60, coast: 16 },
  extent: { x0: -2700, x1: 2700, z0: -1720, z1: 1350 },
});

export const PEAK_WOODS = Object.freeze({
  ringReach: 95,        // m beyond the play edge filled with close woodland
  ringStep: 6.5,        // jittered grid step of the close woodland
  edgeClear: 4.5,       // no woodland trunk closer than this to a play edge
  slopeReach: 420,      // farther woodland on the north face (sparser; the canopy shader carries the rest)
  slopeStep: 17,
  extraShare: 0.55,     // share of the woodland the tablet and low tiers leave out
  lodOut: 30,           // trees further than this outside the play area use the light LOD prototype
  extraDropR: 240,      // beyond this distance from the centre the extra share is not planted at all
  viewHalfW: 34,        // the lookout's view cone: trees here stay below the railing
  viewTopY: 12.5,
});

export const PEAK_CITY = Object.freeze({
  central: { x0: -1500, x1: 1500, z0: -1440, z1: -1000 },
  core: { x0: -380, x1: 420 },       // Central / Admiralty: the tallest towers
  midLevels: { x0: -1250, x1: 900, z0: -900, z1: -330, count: 120 },
  kowloon: { x0: -2600, x1: 2600, shoreZ: -2720, z1: -3700, count: 1500 },
  ridges: [
    { z: -3950, h: 330, amp: 120, x0: -5200, x1: 5200, seed: 3 },
    { z: -4700, h: 470, amp: 170, x0: -6500, x1: 6500, seed: 7 },
    { z: -6200, h: 560, amp: 220, x0: -8500, x1: 8500, seed: 11 },
    { z: -8200, h: 640, amp: 260, x0: -10000, x1: 10000, seed: 19 },
  ],
});

// Aerial perspective of the backdrop (src/peak_materials.js FAR_HAZE_GLSL): density per metre at sea level
// (Central's towers at 1.5 km keep about three quarters of their contrast, Kowloon at 3.3 km half, the ridges
// behind it a quarter), the height over which the haze thins to 1/e, the haze's brightness against the scene
// fog colour, and the share of the sun's light scattered toward an eye looking at it.
export const PEAK_HAZE = Object.freeze({ density: 0.00026, scaleHeight: 900, level: 1.0, sun: 0.012 });
