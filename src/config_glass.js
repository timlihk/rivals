// How breaking glass looks (src/destruct_fx.js, src/destruct_shards.js, src/destruct_pane_mat.js). Looks only:
// what breaks, when, and what a round or a sight line passes is DESTRUCT in src/config_world.js.
export const GLASS = {
  // flying pieces of a pane (their own pool, not the shared debris pool: a large pane needs hundreds)
  pool: { low: 90, tablet: 150, medium: 240, high: 420, ultra: 600 },   // pieces alive at once, per shape
  burst: { low: 48, tablet: 80, medium: 130, high: 240, ultra: 340 },   // pieces one pane may throw
  perM2: { plate: 30, tempered: 80 },   // pieces per square metre before the cap
  shardMax: 0.4,                        // m, the longest side of any piece
  plate: { min: 0.05, slim: [0.3, 0.85], spin: [2, 9] },                // ordinary (annealed) glass: blades
  dice: { one: [0.016, 0.032], clump: [0.035, 0.075], clumps: 0.25, sheets: 0.6, sheet: [0.06, 0.24], sheetRest: 0.12, spin: [4, 14] }, // tempered glass: cubes, some still stuck together
  rest: { low: [1.6, 0.8], tablet: [2.0, 1.0], medium: [2.6, 1.4], high: [3.2, 1.8], ultra: [3.6, 2.2] }, // s on the ground: base, spread
  fade: 0.45,                           // s a resting piece takes to go
  flight: 4,                            // s at most in the air
  delay: { base: 0.015, perM: 0.03, max: 0.22, jitter: 0.05 },          // s before a piece lets go, by distance from the hit
  speed: { near: [2, 5], far: [0.15, 1.1], blast: [4, 9], nearR: 0.38 },
  hitBits: { low: 2, tablet: 3, medium: 4, high: 6, ultra: 7 },         // pieces a further round knocks out of a cracked pane
  glints: { low: 3, tablet: 5, medium: 8, high: 12, ultra: 14 },        // sparkles of one burst
  col: [0.42, 0.58, 0.62],              // the green-blue of a glass edge
  // tempered: vehicle glass, glass that collides (balustrades, shelters) and tall panes standing on the floor (shopfronts)
  tempered: { tall: 1.9, area: 2.5, sill: 0.6 },
  // what stays in the frame of a broken pane, in metres whatever the pane's size
  fringe: { depth: 0.3, share: 0.22, blast: 0.2, tempered: 0.055, nearHit: [0.25, 1.3] },
  // cracks on a pane that still holds
  star: { size: [0.34, 0.5], near: 0.1, run: [0.9, 2.8], runGrow: 1.3, runAlpha: [0.55, 1] },
  blastMemory: 0.7,                     // s a burst and a pane breaking may lie apart and still belong together
};
