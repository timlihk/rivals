// Desktop dynamic resolution of the world (src/post.js setWorldScale, src/upscale_pass.js, controller in
// src/dynres_controller.js). The world, its AO and the air are drawn at `scale` of the
// chain; an edge-adaptive upscale plus a contrast-adaptive sharpen (src/upscale_shader.js) brings them back to
// the chain size before the first-person weapon, the bloom, the camera response and the final pass, which all
// stay at full resolution (the HUD and the scope overlay are never touched).
//
// Fixed levels: every size the world targets can take is one of these (no reallocation per frame, and a step
// is a small, known change). The floor is the lowest level, or the map's own (mapFloor).
export const DYNRES = {
  tiers: ['high', 'medium'], // desktop presets that use it (ultra keeps its own governor, touch the chain scale)
  levels: [1, 0.92, 0.85, 0.78, 0.7],
  // Floors from the FASTRES second pass: the lowest level per map where the
  // map's crop kept >= 90% of native sharpness, its slow pan <= 125% of native shimmer and the pier soldiers
  // (10 m running, 30 m standing) >= 90%, each at the map's sharpen strength (UPSCALE).
  floor: 0.7,
  // DYNRES2 second pass: Peak at 1 (no world scale): at 0.92 it passed the numbers only with the strongest sharpen,
  // and its foliage looked crunchy next to native.
  mapFloor: { namwai: 0.78, town: 0.85, school: 0.85, peak: 1 },
  // Controller (src/dynres_controller.js). A browser locked to the display's refresh reports 16.7, 33.3,
  // 50 ms intervals: a frame is judged "late" when it missed a refresh, and a window by its share of late frames.
  window: 0.5,        // s per decision window
  late: 1.25,         // a frame over target * late missed a refresh (20.8 ms at 60 Hz)
  overShare: 0.04,    // late frames over the last downWindows (5 of 120 at 60 Hz) that put the frame over budget
  downWindows: 4,     // windows judged together for a step down (2 s); all but one must hold a late frame
  farShare: 0.5,      // ... two levels at once when this share is late
  farMean: 1.35,      // ... and the mean interval is over target * farMean
  settleWindows: 1,   // windows after a change that are not judged (the change's own frames)
  verifyWindows: 4,   // windows after a step down that judge it ...
  verifyReadings: 8,  // ... and, with a working probe, the GPU readings at the new level it waits for ...
  verifyMaxWindows: 16, // ... for at most this many windows (8 s)
  downCost: 1.0,      // with a probe: a step down needs the level's median GPU reading at target x this or over ...
  farCost: 1.4,       // ... and, below the first step, downDwell s at the level unless the reading is this far over ...
  downDwell: 8,
  worldShare: 0.6,    // the first step from full: share of the GPU cost taken to follow the world's pixels ...
  fitUnder: 0.95,     // ... aiming for the highest level predicted under target x this
  minSaving: 0.1,     // ... and a predicted saving (a + b * scale^2 through two levels' readings) of at least this
  costGainMin: 0,     // with readings: kept when the GPU cost fell at all (the step was predicted to save minSaving first)
  gainMin: 0.05,      // a step down is kept when the GPU cost (else the mean interval) fell by this share, or frames are on time
  noGainHold: 60,     // s without another step down after a step that bought nothing (doubles on repeat, cap below)
  noGainMax: 480,
  cpuBound: 0.8,      // a synced GPU cost under target * cpuBound: the frame is not GPU-limited, no step down
  upDwell: 30,        // s at a level since the last change before a step up is considered (x the back-off)
  upCalm: 10,         // s of calm windows right before a step up
  calmShare: 0.035,   // a window with fewer late frames than this share (at most 1 of 30) is calm
  costUnder: 0.75,    // the GPU cost predicted at the level above must be under target * costUnder
  costReadings: 3,    // ... the median of at least this many readings taken at this level
  costKeep: 12,       // readings kept per level (their median judges a step)
  upNoCost: 90,       // s of calm before a step up when the browser gives no cost reading at all
  failWithin: 20,     // s: a step down this soon after a step up means the step up failed (the dwell doubles)
  upBackoffMax: 8,
  graceOver: 2.5,     // a frame over target x this right after a calm window is a hitch ...
  graceSecs: 1,       // ... and the late frames of the next second (its catch-up, measured on pier) do not count
  hitchMs: 250,       // longer frames (tab switch, load hitch) say nothing about the GPU
  // What limits a late frame is read from the frame itself: the main
  // thread's share of it (the time from the frame's start to the end of its drawing). The GPU reading cannot say:
  // on a desktop GPU its median was 13 to 19 ms on maps that held 60 and on maps that did not.
  cpuBusy: 0.75,      // a late frame whose main-thread work took target x this or more is the CPU's: it ends a calm
                      // stretch but counts toward no step down (fewer pixels would not have made it on time)
  lateGainMin: 0.3,   // with the frames' busy time: a step down is also kept when the share of late frames fell by this much
  stuckSecs: 6,       // s of late, GPU-limited windows with no level left (the floor, or held) before the controller
                      // reports it is stuck: resolution has nothing more to give and the preset's extras go next
  stuckHold: 20,      // ... and s after a report before the next one (the change it caused is judged first)
  okSecs: 10,         // s of calm windows that prove a level holds the frame rate (the step back up to it needs no reading)
  upDwellKnown: 12,   // s at a level before a step back up to a proven level (upDwell for an unproven one)
  probeEvery: 0.5,  // s between GPU cost readings on desktop (a pair of fences: cheap; one reading is noisy, about 12%)
  minRefreshMs: 6,  // a display interval below this (a broken reading) is ignored when the target is chosen
};

// The upscale (src/upscale_pass.js). Chosen on the FASTRES second pass to keep
// slow-pan shimmer near native while texture keeps its detail:
//   aa      edge anti-alias of the small world before the upscale [contrast floor, relative contrast, edge blend]:
//           stair-steps are softened at their source instead of being enlarged and sharpened (0.7: bridge pan
//           175% -> 103% of native shimmer together with the edge limiter)
//   edge    RCAS edge limiter [lo, hi] of the cross's luma range: the sharpen fades out on geometric edges and
//           stays on low-contrast texture
//   byLevel RCAS strength in stops per level (0 = strongest, each stop halves it): a lower scale needs more
// A negative mip bias was measured and left out: +0-3 points of sharpness for +6 points of town pan shimmer.
export const UPSCALE = {
  aa: [0.05, 0.125, 0.15],
  edge: [0.04, 0.12],
  byLevel: { 0.92: 0.5, 0.85: 0.25, 0.78: 0.25, 0.7: 0.125 },
  // maps whose textures crawl under the default strength (town brick, school concrete: 130-150% pan shimmer),
  // and Peak, whose foliage needs the strongest sharpen to hold 90% at 0.92
  // and bridge, whose far crop kept 88.5% at 0.7 under the default (DYNRES2 second pass)
  byMap: { town: { 0.92: 0.5, 0.85: 0.375 }, school: { 0.92: 0.5, 0.85: 0.375 }, peak: { 0.92: 0 }, bridge: { 0.7: 0 } },
  figureStops: 0,     // RCAS strength on tagged soldier pixels (negative scene alpha, >= ~14 m): the strongest
  kernel: 'easu',   // 'easu' (edge-adaptive) or 'cr' (Catmull-Rom), the A/B alternative
  denoise: false,   // RCAS noise damping: grain is sharpened half as much as an edge
};
