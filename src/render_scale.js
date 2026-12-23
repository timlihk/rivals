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
// (60 Hz normally, 30 Hz in the battery saver). The 2 ms slack keeps a 60 Hz display at exactly 60.
export function createFrameGate(fpsCap) {
  let acc = 0;
  return {
    get cap() { return fpsCap; },
    reset() { acc = 0; },
    due(dt) {
      acc += dt;
      if (acc + 0.002 < 1 / fpsCap) return false;
      acc = 0;
      return true;
    },
  };
}

// Scale controller with two inputs, because a vsync-locked display only ever reports 16.7 ms or a
// multiple of it and so says nothing about headroom:
//   feed(ms)     the frame interval of every rendered frame. A window whose mean is over
//                budget * over steps the scale down (two steps when far over).
//   measure(ms)  the synced cost of one frame (render + readPixels, src/render_bench.js syncCost). Only
//                a cost measurement may step the scale up, and only with real headroom (cost under
//                budget * under); two costly measurements in a row also step down.
// A step down starts a cool-down before the next step up, and the cool-down doubles every time a
// step up has to be undone, so a level that failed is not retried every few seconds (no oscillation).
// The neutral band between the thresholds resets the streaks, so noise around the budget costs nothing.
export function createScaleController(cfg = {}) {
  const C = { ...RENDER.scale, ...cfg };
  let scale = Math.min(C.max, Math.max(C.min, C.start));
  let t = 0, n = 0, sum = 0, bad = 0, good = 0, costBad = 0, cool = 0, backoff = 1, changes = 0, cost = null;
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
    reset(s) { scale = Math.min(C.max, Math.max(C.min, s ?? C.start)); t = 0; n = 0; sum = 0; bad = 0; good = 0; costBad = 0; cool = 0; backoff = 1; cost = null; },
    // ms: interval since the previous rendered frame
    feed(ms) {
      if (!(ms > 0) || ms > C.hitchMs) return null; // a hitch or a hidden tab says nothing about the GPU
      t += ms / 1000; n++; sum += ms;
      if (cool > 0) cool = Math.max(0, cool - ms / 1000);
      if (t < C.window) return null;
      const mean = sum / n;
      t = 0; n = 0; sum = 0;
      if (mean > C.budgetMs * C.over) {
        good = 0;
        if (++bad >= C.dropWindows && scale > C.min) return down(mean > C.budgetMs * C.over * C.farK ? C.step * C.step : C.step);
      } else {
        bad = 0;
        // every window inside the budget counts; whether there is room to grow is the cost probe's call
        if (++good >= C.raiseWindows && cool <= 0 && scale < C.max - 1e-4 && cost !== null && cost < C.budgetMs * C.costUnder) { good = 0; scale = step(scale, 1 / C.step); changes++; return scale; }
      }
      return null;
    },
    // ms: synced cost of one frame's rendering
    measure(ms) {
      if (!(ms > 0) || ms > C.hitchMs) return null;
      cost = ms;
      if (ms > C.budgetMs * C.over) {
        if (++costBad >= C.costDrop && scale > C.min) return down(C.step);
      } else costBad = 0;
      return null;
    },
  };
}

// The desktop world-scale controller lives in src/dynres_controller.js.
