// Dynamic resolution: a pure controller that moves the render scale in small steps to hold a frame
// budget (60 Hz by default; ProMotion is not chased), plus the pixel-budget helper that turns a device
// profile and a preset into a pixel ratio. No three.js here: unit-tested in test/render_scale.test.mjs.
import { RENDER } from './config_render.js';

// Pixel ratio that keeps `cssW x cssH` at or below `budget` pixels, never above the device's own ratio
// or the preset's cap. Returns the cap when no budget is set.
export function pixelRatioForBudget(cssW, cssH, dpr, budget, cap = dpr) {
  const ratio = Math.min(dpr || 1, cap || dpr || 1);
  if (!budget || budget <= 0) return ratio;
  return Math.max(0.25, Math.min(ratio, Math.sqrt(budget / Math.max(1, cssW * cssH))));
}

// Frame gate for the frame cap: due(dt) is true when the drawing may run, given the time since the
// previous tick. The simulation and the input run on every tick; only the drawing waits for its turn
// (60 Hz normally, 30 Hz in the battery saver).
// A tick is due once RENDER.fps.slack short of the cap's interval has passed, so the gate settles on a steady
// whole number of display refreshes per drawn frame: every one at 50, 60 and 75 Hz, every second one at 120 and
// 144 Hz (60 and 72 frames a second). The old fixed 2 ms of slack drew a 75 Hz display at 37.5 and a 144 Hz one at 48.
// A display at about the cap's own rate can report a late frame as a long interval followed by a short one
// (22 ms, then 11 ms); the short one is still that display's next refresh and must be drawn, or one late frame
// shows as two repeated ones. So the lateness of a tick that was due by itself is carried into the next.
export function createFrameGate(fpsCap) {
  const interval = 1 / fpsCap, need = interval * (1 - RENDER.fps.slack);
  let acc = 0;
  return {
    get cap() { return fpsCap; },
    reset() { acc = 0; },
    due(dt) {
      acc += dt;
      if (acc < need) return false;
      acc = dt >= need ? Math.min(interval / 2, Math.max(0, acc - interval)) : 0;
      return true;
    },
  };
}

// Scale controller with two inputs, because a vsync-locked display only ever reports 16.7 ms or a
// multiple of it and so says nothing about headroom:
//   feed(ms)     the frame interval of every rendered frame. A window whose mean is over
//                budget * over steps the scale down (two steps when far over).
//   measure(ms)  the synced cost of one frame (the GPU probe, src/render_probe.js). Only a cost measurement
//                may step the scale up, and only with real headroom (cost under budget * under); two
//                costly measurements in a row also step down, but only when a frame came late since the
//                reading before: the fence probe can read 17-25 ms while every frame is on time.
// A step down starts a cool-down before the next step up, and the cool-down doubles every time a
// step up has to be undone, so a level that failed is not retried every few seconds (no oscillation).
// The neutral band between the thresholds resets the streaks, so noise around the budget costs nothing.
// Slow intervals step down only while the GPU is not known to have room: with a fresh cost reading under
// budget * costUnder the frames are slow for another reason (game logic on a slow CPU, a collection, a late
// compile), fewer pixels would not help, and every step re-creates the whole chain's targets.
// Frames fed as strict (a countdown: the match is being set up on the CPU, with long single frames between
// frames that are on time) step down only in a window where at least half of the frames were late, and a
// costly reading taken then is kept but steps nothing.
export function createScaleController(cfg = {}) {
  const C = { ...RENDER.scale, ...cfg };
  let scale = Math.min(C.max, Math.max(C.min, C.start));
  let t = 0, n = 0, sum = 0, bad = 0, good = 0, costBad = 0, cool = 0, backoff = 1, changes = 0, cost = null, age = 0, late = 0, lateW = 0, strictW = false;
  const roomy = () => cost !== null && age <= C.costFresh && cost < C.budgetMs * C.costUnder;
  const step = (s, k) => Math.min(C.max, Math.max(C.min, s * k));
  const down = (k) => {
    cool = C.coolDown * backoff;
    backoff = Math.min(C.maxBackoff, backoff * 2);
    bad = 0; good = 0; costBad = 0;
    scale = step(scale, k);
    changes++;
    return scale;
  };
  return {
    get scale() { return scale; },
    get changes() { return changes; },
    get cooling() { return cool > 0; },
    get cost() { return cost; },
    reset(s) { scale = Math.min(C.max, Math.max(C.min, s ?? C.start)); t = 0; n = 0; sum = 0; bad = 0; good = 0; costBad = 0; cool = 0; backoff = 1; cost = null; age = 0; late = 0; lateW = 0; strictW = false; },
    // ms: interval since the previous rendered frame
    feed(ms, strict = false) {
      if (!(ms > 0) || ms > C.hitchMs) return null; // a hitch or a hidden tab says nothing about the GPU
      t += ms / 1000; n++; sum += ms; age += ms / 1000;
      if (ms > C.budgetMs * C.lateK) { late++; lateW++; }
      if (strict) strictW = true;
      if (cool > 0) cool = Math.max(0, cool - ms / 1000);
      if (t < C.window) return null;
      const mean = sum / n, hitchy = strictW && lateW * 2 < n;
      t = 0; n = 0; sum = 0; lateW = 0; strictW = false;
      if (hitchy) { bad = 0; return null; } // neither a slow window nor a good one
      if (mean > C.budgetMs * C.over) {
        good = 0;
        if (roomy()) bad = 0;
        else if (++bad >= C.dropWindows && scale > C.min) return down(mean > C.budgetMs * C.over * C.farK ? C.step * C.step : C.step);
      } else {
        bad = 0;
        // every window inside the budget counts; whether there is room to grow is the cost probe's call
        if (++good >= C.raiseWindows && cool <= 0 && scale < C.max - 1e-4 && cost !== null && cost < C.budgetMs * C.costUnder) { good = 0; scale = step(scale, 1 / C.step); changes++; return scale; }
      }
      return null;
    },
    // ms: synced cost of one frame's rendering
    measure(ms, strict = false) {
      if (!(ms > 0) || ms > C.hitchMs) return null;
      cost = ms; age = 0;
      const missed = late > 0;
      late = 0;
      if (strict) return null;
      if (ms > C.budgetMs * C.over && missed) {
        if (++costBad >= C.costDrop && scale > C.min) return down(C.step);
      } else costBad = 0;
      return null;
    },
  };
}

// The desktop world-scale controller lives in src/dynres_controller.js.
