// Desktop world-scale controller (config src/config_dynres.js DYNRES, used by main.js _dynRes). The
// world is drawn at one of DYNRES.levels and upscaled (src/upscale_pass.js). A vsync-locked browser reports frame
// intervals of 16.7, 33.3, 50 ms ..., so the controller judges frames by whether they missed a refresh ("late":
// over target x late), not by a mean a single hitch can drag over budget.
//   down   when the last `downWindows` windows (2 s) together hold at least `overShare` late frames and all but one
//          of them hold a late frame (a hitch, or a burst of them, cannot do it); two levels at once when far over. Not while the synced GPU cost (render_probe.js) says the frame
//          is not GPU-limited (cost under target x cpuBound): fewer pixels would buy nothing. Every step down is
//          judged over `verifyWindows`: kept when the synced GPU cost fell by `gainMin` (when there are readings
//          from both levels; a vsync-locked interval may not move until the cost is under the refresh), else when
//          the mean interval fell by `gainMin` or the late share fell under `overShare`; otherwise it is undone and
//          no step down is tried for `noGainHold` s (doubling on repeat).
//   up     only after `upDwell` s at the level since the last change, `upCalm` s of calm windows (under
//          `calmShare` late), and a cost that predicts the level above holds the target: the median of at least
//          `costReadings` readings at this level, times the pixel ratio of the two levels, under target x costUnder.
//          Without any reading (no timer in the browser), after `upNoCost` s of calm. A step down within
//          `failWithin` s of a step up means it failed: the dwell before the next step up doubles (to upBackoffMax x).
// So in steady play a level change needs either a sustained miss (down) or 30 s of measured headroom (up), and the
// two cannot alternate: no down / up pairs, at most about one change per 30 s once settled.
// Pure: no three.js, no clock (tests: test/dynres_controller.test.mjs).
import { DYNRES } from './config_dynres.js';

const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[(s.length - 1) >> 1] : null; };

export function createWorldScaleController(cfg = {}) {
  const C = { ...DYNRES, ...cfg };
  const L = C.levels;
  let last = L.length - 1; // the floor's level (setFloor)
  let target = C.targetMs > 0 ? C.targetMs : 1000 / 60;
  let idx = 0, changes = 0, ups = 0, downs = 0, undos = 0;
  // the window being filled, the last judged windows ([frames, late frames]), the calm streak (s)
  let t = 0, n = 0, sum = 0, late = 0, raw = 0, recent = [], calm = 0, grace = 0, wasCalm = true;
  // time at the current level, since the last step up, hold after a step that bought nothing, up back-off
  let atLevel = 0, sinceUp = Infinity, hold = 0, holdNext = C.noGainHold, backoff = 1;
  let settle = 0, verify = null, costs = [], cost = null, lastWin = null, probing = false;
  let levelCost = {}, lost = false; // median GPU cost of each level when it was left (for the predicted saving of a step down)

  const clearWindow = () => { t = 0; n = 0; sum = 0; late = 0; raw = 0; };
  const moved = (to) => {
    if (costs.length >= C.costReadings) levelCost[idx] = median(costs);
    idx = Math.min(last, Math.max(0, to));
    changes++; atLevel = 0; recent = []; calm = 0; costs = []; settle = C.settleWindows;
    return L[idx];
  };
  const stepDown = (mean, share) => {
    const far = share >= C.farShare && mean > target * C.farMean;
    if (sinceUp < C.failWithin) backoff = Math.min(C.upBackoffMax, backoff * 2); // the last step up failed
    verify = { from: idx, mean, share, sum: 0, late: 0, k: 0, cost: costs.length ? median(costs) : null };
    downs++;
    // leaving full scale adds the upscale passes at full resolution, which a one-level step barely pays for
    // (measured: 0.92 saved about 3% of the GPU time at hkcentral 1080p and pier dpr 2): the first step goes two
    return moved(nextDown(far));
  };
  // The first step from full aims at once for the highest level predicted to fit, taking worldShare of the cost as
  // following the world's pixels (so one change, not two, settles a GPU-limited start); at least two levels.
  const firstTarget = () => {
    const med = costs.length >= C.costReadings ? median(costs) : null;
    let k = Math.min(last, 2);
    if (med === null) return k;
    const fit = (lv) => med * (1 - C.worldShare + C.worldShare * L[lv] * L[lv]) <= target * C.fitUnder;
    while (k < last && !fit(k)) k++;
    return k;
  };
  const nextDown = (far) => (idx === 0 ? firstTarget() : Math.min(last, idx + (far ? 2 : 1)));
  // GPU cost predicted at level k from this level's median and the nearest higher level's: cost = a + b * scale^2
  // (the part that follows the world's pixels and the part that does not); null without a higher level's reading
  const predictedAt = (k, med) => {
    let j = idx - 1;
    while (j >= 0 && levelCost[j] === undefined) j--;
    if (j < 0) return null;
    const b = (levelCost[j] - med) / (L[j] * L[j] - L[idx] * L[idx]);
    if (!(b > 0)) return med; // the higher level was no dearer: fewer pixels buy nothing
    return med - b * (L[idx] * L[idx] - L[k] * L[k]);
  };
  // With a working probe a step down is taken only when it will hold: the GPU at or over budget at this level
  // (median of costReadings readings), a level below the first only after downDwell s at this one (unless far over),
  // and a predicted saving of at least minSaving (a smaller one would be undone, or not worth a change).
  const downReady = (far) => {
    if (!probing) return true;
    if (costs.length < C.costReadings) return false;
    const med = median(costs);
    if (med < target * C.downCost) return false;
    const veryFar = med >= target * C.farCost;
    if (idx > 0 && atLevel < C.downDwell && !veryFar) return false;
    const p = predictedAt(nextDown(far), med);
    return p === null || 1 - p / med >= C.minSaving;
  };
  // the windows after a step down: kept when the interval fell or the frames are on time now
  const judge = (mean, share) => {
    verify.sum += mean; verify.late += share; verify.k++;
    if (verify.k < C.verifyWindows) return null;
    // with a working probe, wait for verifyReadings readings at the new level (at most verifyMaxWindows): one
    // reading is too noisy, and a vsync-locked interval barely moves for a small step
    const byCost = verify.cost !== null && probing;
    // still far over budget and already cheaper: kept at once, so the next step is not held up (GPU far over)
    if (byCost && costs.length >= C.costReadings && median(costs) >= target * C.farCost && median(costs) < verify.cost) { verify = null; return null; }
    if (byCost && costs.length < C.verifyReadings && verify.k < C.verifyMaxWindows) return null;
    const avg = verify.sum / verify.k, lateAvg = verify.late / verify.k, v = verify;
    verify = null;
    if (lateAvg < C.overShare) return null; // on time now
    if (byCost && costs.length) { if (median(costs) <= v.cost * (1 - C.costGainMin)) return null; }
    else if (avg <= v.mean * (1 - C.gainMin)) return null;
    hold = holdNext; holdNext = Math.min(C.noGainMax, holdNext * 2);
    undos++;
    return moved(v.from);
  };
  // cost readings at this level predict the level above: cost x (pixels above / pixels here)
  const predictedUp = () => {
    if (costs.length < C.costReadings || idx === 0) return null;
    const k = L[idx - 1] / L[idx];
    return median(costs) * k * k;
  };
  // whether the frame is known not to be GPU-limited; with a working probe, a step down waits for one reading at
  // the level (at most probeEvery s), so a CPU-limited frame is never stepped at all
  const gpuIdle = () => (probing && !costs.length) || (costs.length > 0 && median(costs) < target * C.cpuBound);

  const windowDone = (w) => {
    const mean = sum / n, share = late / n, nn = n, ll = late, ms = sum, rawShare = raw / n;
    lastWin = { mean, share };
    clearWindow();
    wasCalm = rawShare < C.calmShare; // the raw count: a burst under grace still ends the calm
    atLevel += w;
    if (settle > 0) { settle--; return null; }
    recent.push([nn, ll, ms]); // the 2 s history fills during a verify too: a GPU far over takes its next step soon
    if (recent.length > C.downWindows) recent.shift();
    if (verify) return judge(mean, share);
    const frames = recent.reduce((a, r) => a + r[0], 0), lateN = recent.reduce((a, r) => a + r[1], 0);
    const lateWins = recent.reduce((a, r) => a + (r[1] > 0 ? 1 : 0), 0);
    if (recent.length === C.downWindows && lateN >= frames * C.overShare && lateWins >= C.downWindows - 1) {
      calm = 0;
      if (idx >= last || hold > 0 || gpuIdle()) return null;
      const mean2 = recent.reduce((a, r) => a + r[2], 0) / frames, share2 = lateN / frames; // the 2 s window
      if (!downReady(share2 >= C.farShare && mean2 > target * C.farMean)) return null;
      return stepDown(mean2, share2);
    }
    calm = wasCalm ? calm + w : 0;
    if (idx === 0 || atLevel < C.upDwell * backoff || calm < C.upCalm) return null;
    const up = predictedUp();
    if (up === null ? atLevel < C.upNoCost * backoff || costs.length > 0 : up >= target * C.costUnder) return null;
    ups++; sinceUp = 0;
    return moved(idx - 1);
  };

  return {
    get scale() { return L[idx]; },
    get level() { return idx; },
    get changes() { return changes; },
    get counts() { return { ups, downs, undos }; },
    get cost() { return cost; },
    get holding() { return hold > 0; },
    get cooling() { return settle > 0 || !!verify; },
    get target() { return target; },
    get window() { return lastWin; },
    setTarget(ms) { if (ms > 0) { target = ms; clearWindow(); recent = []; calm = 0; costs = []; } },
    // the lowest scale allowed (a map's floor); returns the new scale when the current one was below it
    setFloor(s) {
      let k = L.length - 1;
      while (k > 0 && L[k] < s - 1e-6) k--;
      if (k === last) return null;
      last = k;
      if (idx <= last) return null;
      verify = null;
      return moved(last);
    },
    reset(s = 1) {
      let best = 0;
      for (let i = 1; i < L.length; i++) if (Math.abs(L[i] - s) < Math.abs(L[best] - s)) best = i;
      idx = Math.min(best, last); clearWindow(); recent = []; calm = 0; atLevel = 0; sinceUp = Infinity;
      hold = 0; holdNext = C.noGainHold; backoff = 1; settle = 0; verify = null; costs = []; cost = null; lastWin = null; probing = false; levelCost = {};
    },
    // ms: interval since the previous drawn frame. Returns the new scale on a change, else null.
    feed(ms) {
      if (!(ms > 0) || ms > C.hitchMs) return null; // a hitch or a hidden tab says nothing about the GPU
      const s = ms / 1000;
      t += s; n++; sum += ms;
      // a long frame out of calm play is a hitch: the catch-up frames after it are not counted (graceSecs)
      if (ms > target * C.graceOver && wasCalm && grace <= 0 && raw === 0 && !verify) { grace = C.graceSecs; recent = []; }
      if (ms > target * C.late) { raw++; if (grace <= 0) late++; }
      grace = Math.max(0, grace - s);
      hold = Math.max(0, hold - s); sinceUp += s;
      if (t < C.window) return null;
      return windowDone(t);
    },
    // the probe gave up (a browser error): judge by the intervals from here on
    probeLost() { probing = false; lost = true; costs = []; },
    // a probe is running but has not read yet (the start of a match): wait for its readings before a step down
    expectProbe() { if (!lost) probing = true; },
    get probing() { return probing; },
    // ms: synced GPU cost of one frame (render_probe.js), at the current level
    measure(ms) {
      if (!(ms > 0) || ms > C.hitchMs) return;
      cost = ms; probing = true;
      costs.push(ms);
      if (costs.length > C.costKeep) costs.shift();
    },
  };
}
