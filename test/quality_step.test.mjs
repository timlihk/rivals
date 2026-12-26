// A mid-match quality step-down must not swap the texture tier. On a device that is already
// dropping frames, re-decoding the map's photo set (asset_loading.js prepareMapAssets) is the last
// thing it should do, so only the cheap switches drop at once: the post chain (ratios, AO, bloom,
// shadows, sky detail, MSAA) and the effect pools, which follow game.qualityLevel on their next
// update. The smaller tier waits for the next arena load or a round break.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { QUALITY, QUALITY_ORDER, RENDER } from '../src/config_render.js';
import { applyCheapQuality, isShaderRecompileStep, nextQualityDown, perfStep, stuckStep, takeDeferredQuality, takeDeferredTier } from '../src/quality_step.js';

// The parts of Game that the step-down touches, plus counters for the two things that matter.
function fakeGame(level = 'medium') {
  const g = {
    autoQuality: true, paused: false, inMatch: true,
    qualityLevel: level, perf: { t: 0, n: 0 },
    applied: [], opts: [], prepares: 0, syncs: 0, _lastWarmedKey: 'k',
    _inMatch() { return this.inMatch; },
    post: { setQuality: (l, o) => { g.applied.push(l); g.opts.push(o); } },
    hud: { syncSettings: () => { g.syncs++; } },
  };
  return g;
}
const frames = (g, dt, seconds) => {
  let level = null;
  for (let t = 0; t < seconds - 1e-9; t += dt) { const r = perfStep(g, dt); if (r) level = r; }
  return level;
};
const prepare = (g) => { g.prepares++; };

test('a slow window drops one preset and touches only the cheap switches', () => {
  const g = fakeGame('medium');
  const level = frames(g, 1 / 20, RENDER.auto.window + 0.2); // 20 fps, well under the threshold
  assert.equal(level, 'tablet');
  assert.deepEqual(g.applied, ['tablet']);
  assert.deepEqual(g.opts, [{ prewarm: false }]);
  assert.equal(g.qualityLevel, 'tablet');
  assert.equal(g.prepares, 0, 'no texture re-decode mid-match');
  assert.equal(g.textureTierStale, true);
  assert.equal(frames(g, 1 / 20, RENDER.auto.window + 0.2), 'low');
  assert.deepEqual(g.applied, ['tablet', 'low']);
  assert.deepEqual(g.opts, [{ prewarm: false }, { prewarm: false }]);
});

test('a fast window leaves the preset alone, and so do the menu and the pause screen', () => {
  const g = fakeGame('medium');
  assert.equal(frames(g, 1 / 60, RENDER.auto.window + 0.2), null);
  g.inMatch = false;
  assert.equal(frames(g, 1 / 20, RENDER.auto.window + 0.2), null);
  g.inMatch = true; g.paused = true;
  assert.equal(frames(g, 1 / 20, RENDER.auto.window + 0.2), null);
  g.paused = false; g.autoQuality = false;
  assert.equal(frames(g, 1 / 20, RENDER.auto.window + 0.2), null);
  assert.deepEqual(g.applied, []);
});

test('the step-down walks the preset order and stops at the cheapest', () => {
  assert.equal(nextQualityDown('high'), 'medium');
  assert.equal(nextQualityDown('tablet'), 'low');
  assert.equal(nextQualityDown('low'), null);
  assert.equal(nextQualityDown('nonsense'), null);
  const g = fakeGame('low');
  assert.equal(frames(g, 1 / 20, RENDER.auto.window + 0.2), null);
  assert.deepEqual(g.applied, []);
  g.qualityLevel = 'ultra';
  assert.equal(frames(g, 1 / 20, RENDER.auto.window + 0.2), null, 'ultra delegates step-down to ultra.govern');
  assert.deepEqual(g.applied, []);
});

test('the deferred tier is prepared once, at the safe moment the caller picks', () => {
  const g = fakeGame('high');
  assert.equal(takeDeferredTier(g, prepare), false, 'nothing pending at boot');
  applyCheapQuality(g, 'tablet');
  assert.equal(takeDeferredTier(g, prepare), true);
  assert.equal(g.prepares, 1);
  assert.equal(g.textureTierStale, false);
  assert.equal(takeDeferredTier(g, prepare), false);
  assert.equal(g.prepares, 1, 'a second break does not redo the work');
});

test('every preset the order can step to is a real preset with a tablet tier', () => {
  for (const level of QUALITY_ORDER) assert.ok(QUALITY[level], level);
  assert.ok(QUALITY.tablet.aniso < QUALITY.high.aniso, 'the tablet tier samples fewer photo textures');
  assert.ok(RENDER.auto.stepFps > 0 && RENDER.auto.window > 0);
});

test('the quality order has one definition, imported by every consumer', () => {
  const src = fs.readFileSync(new URL('../src/weather_atmos.js', import.meta.url), 'utf8');
  assert.match(src, /import\s*\{[^}]*QUALITY_ORDER[^}]*\}\s*from\s*'\.\/config_render\.js'/);
  assert.ok(!/const\s+QUALITY_ORDER\s*=/.test(src), 'no local copy of the order');
});

test('isShaderRecompileStep flags ultra or MSAA sample changes only', () => {
  assert.equal(isShaderRecompileStep('ultra', 'high'), true);
  assert.equal(isShaderRecompileStep('high', 'medium'), true);
  assert.equal(isShaderRecompileStep('medium', 'tablet'), false);
  assert.equal(isShaderRecompileStep('tablet', 'low'), false);
  assert.equal(isShaderRecompileStep('high', 'unknown'), false);
});

test('high -> medium and non-live / hitch frames never trigger synchronous shader recompiles mid-match', () => {
  const g = fakeGame('high');
  g.state = 'countdown';
  assert.equal(frames(g, 1 / 20, RENDER.auto.window + 0.2), null, 'ignored during countdown');
  g.state = 'roundEnd';
  assert.equal(frames(g, 1 / 20, RENDER.auto.window + 0.2), null, 'ignored during roundEnd');

  g.state = 'live';
  assert.equal(perfStep(g, 0.35), null, 'hitch frames >= 0.25s are ignored');
  assert.equal(g.perf.t, 0);

  assert.equal(frames(g, 1 / 20, RENDER.auto.window + 0.2), null, 'high -> medium deferred instead of mid-match recompile');
  assert.equal(g.deferredQuality, 'medium');
  assert.equal(g.textureTierStale, true);
  assert.equal(g.qualityLevel, 'high');
  assert.deepEqual(g.applied, []);

  // Once deferredQuality is queued, perfStep stays idle
  assert.equal(perfStep(g, 1 / 20), null);
  assert.equal(g.perf.t, 0);

  // Applying outside combat switches tier with prewarm: false and invalidates warm key cleanly
  assert.equal(takeDeferredQuality(g), 'medium');
  assert.equal(g.qualityLevel, 'medium');
  assert.equal(g.deferredQuality, null);
  assert.deepEqual(g.applied, ['medium']);
  assert.deepEqual(g.opts, [{ prewarm: false }]);
  assert.equal(g.syncs, 1);
  assert.equal(g._lastWarmedKey, null);
  assert.equal(takeDeferredQuality(g), null, 'idempotent second call');
});

// ---- the GPU is late with the resolution at its floor (src/dynres_controller.js takeStuck)

test('stuck on Auto: one preset down, by the cheap switches or deferred like the frame-rate step', () => {
  const g = fakeGame('medium');
  g.state = 'live';
  assert.deepEqual(stuckStep(g), { level: 'tablet', from: 'medium', deferred: false });
  assert.equal(g.qualityLevel, 'tablet');
  assert.equal(g.loweredFrom, undefined, 'Auto has no pick to remember');
  const h = fakeGame('high');
  const r = stuckStep(h);
  assert.equal(r.level, 'medium');
  if (isShaderRecompileStep('high', 'medium')) { assert.equal(r.deferred, true); assert.equal(h.deferredQuality, 'medium'); assert.equal(h.qualityLevel, 'high'); }
  if (r.deferred) assert.equal(stuckStep(h), null, 'nothing more while a step is waiting');
});

test('stuck with a preset the player picked: one step at most, his pick remembered, never when he keeps it', () => {
  const g = fakeGame('high');
  g.autoQuality = false; g.settings = { quality: 'high', keepQuality: false };
  const r = stuckStep(g);
  assert.equal(r.level, 'medium');
  assert.equal(g.loweredFrom, 'high');
  if (r.deferred) assert.equal(takeDeferredQuality(g), 'medium');
  assert.equal(g.qualityLevel, 'medium');
  assert.equal(stuckStep(g), null, 'not a second step below his choice');
  assert.equal(g.qualityLevel, 'medium');
  const k = fakeGame('high');
  k.autoQuality = false; k.settings = { quality: 'high', keepQuality: true };
  assert.equal(stuckStep(k), null);
  assert.equal(k.qualityLevel, 'high');
  assert.equal(k.deferredQuality, undefined);
});

test('stuck outside live play, on Ultra or at the cheapest preset: nothing', () => {
  const g = fakeGame('high');
  g.paused = true;
  assert.equal(stuckStep(g), null);
  g.paused = false; g.state = 'countdown';
  assert.equal(stuckStep(g), null);
  g.state = 'live'; g.qualityLevel = 'ultra';
  assert.equal(stuckStep(g), null);
  g.qualityLevel = 'low';
  assert.equal(stuckStep(g), null);
});
