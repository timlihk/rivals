// Pure helpers of the ultra tier (tests: test/render_ultra.test.mjs): TAA jitter, the feature step-down
// governor and the boot benchmark's decision.

// Halton low-discrepancy pair for jitter index i (bases 2 and 3), centred on 0 (range -0.5..0.5 px).
export function halton(i) {
  const h = (n, b) => { let f = 1, r = 0; for (let k = n + 1; k > 0; k = Math.floor(k / b)) { f /= b; r += f * (k % b); } return r; };
  return [h(i, 2) - 0.5, h(i, 3) - 0.5];
}

// Shifts a perspective camera's projection by (jx, jy) pixels of a w x h target (sub-pixel TAA jitter).
export function jitterProjection(cam, jx, jy, w, h) {
  const e = cam.projectionMatrix.elements;
  e[8] -= (jx * 2) / w; // multiplies view z (negative in front of the camera)
  e[9] -= (jy * 2) / h;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}

// Frame-time governor: feed it frame times (ms); after `window` s whose mean exceeds `budgetMs` it returns
// the next feature of `order` to switch off (once per window), or null. Paused / unfocused frames (dt over
// 250 ms) are ignored so a hitch from tabbing away never costs a feature.
export function createGovernor({ budgetMs, window, order }) {
  let t = 0, n = 0, sum = 0, next = 0;
  return {
    get stepsTaken() { return next; },
    reset() { t = 0; n = 0; sum = 0; },
    restore() { next = 0; t = 0; n = 0; sum = 0; },
    feed(ms) {
      if (!(ms > 0) || ms > 250) return null;
      t += ms / 1000; n++; sum += ms;
      if (t < window) return null;
      const mean = sum / n;
      t = 0; n = 0; sum = 0;
      if (mean <= budgetMs || next >= order.length) return mean > budgetMs && next >= order.length ? 'tier' : null;
      return order[next++];
    },
  };
}

// Boot benchmark: median of synced frame times at high, scaled to the reference 1600 x 900 by pixel count.
// Returns 'ultra' when there is headroom, else 'high'.
export function benchPick(times, pixels, { highMs }) {
  if (!times.length) return 'high';
  const s = [...times].sort((a, b) => a - b), med = s[s.length >> 1];
  const scaled = med * (1600 * 900) / Math.max(1, pixels);
  return scaled <= highMs ? 'ultra' : 'high';
}
