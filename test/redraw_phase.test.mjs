// The turn of a periodically redrawn reflection against the sun shadow map's cadence (src/redraw_phase.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRedrawPhase } from '../src/redraw_phase.js';

// frames 0..n-1: [shadow redrawn, reflection redrawn], the shadow map every `shadowEvery` frames from frame 0
const run = (n, every, shadowEvery) => {
  const p = createRedrawPhase(), out = [];
  for (let f = 0; f < n; f++) { const busy = shadowEvery > 1 && f % shadowEvery === 0; out.push([busy, p.due(every, busy)]); }
  return out;
};

test('2 and 2: after the first frame the shadow map and the reflection never share a frame', () => {
  const frames = run(60, 2, 2);
  assert.deepEqual(frames[0], [true, true], 'the first frame draws both: the reflection has no picture yet');
  const both = frames.slice(1).filter(([s, m]) => s && m).length;
  assert.equal(both, 0);
  assert.equal(frames.slice(1).filter(([, m]) => m).length, 29, 'still one redraw in two frames');
  assert.ok(frames.slice(2).every(([s, m]) => s !== m), 'once apart, every frame carries exactly one of the two');
});

test('3 and 2 (tablet): no shared frame, and never more than 3 frames between redraws', () => {
  const frames = run(120, 2, 3);
  assert.equal(frames.slice(1).filter(([s, m]) => s && m).length, 0);
  let gap = 0, worst = 0;
  for (const [, m] of frames) { gap = m ? 0 : gap + 1; worst = Math.max(worst, gap); }
  assert.ok(worst <= 2, `at most 2 frames without a redraw, saw ${worst}`);
});

test('every frame: never deferred; a shadow map redrawn every frame defers nothing', () => {
  assert.ok(run(20, 1, 2).every(([, m]) => m));
  const p = createRedrawPhase();
  const hits = Array.from({ length: 20 }, () => p.due(2, false)).filter(Boolean).length;
  assert.equal(hits, 10);
});

test('a busy stretch cannot starve it: at most 2 * every - 1 frames old', () => {
  const p = createRedrawPhase();
  const out = Array.from({ length: 30 }, () => p.due(3, true));
  let gap = 0, worst = 0;
  for (const m of out.slice(1)) { gap = m ? 0 : gap + 1; worst = Math.max(worst, gap); }
  assert.equal(worst, 4, 'redrawn on the 5th frame (2 * 3 - 1) under a constant busy signal');
  p.reset();
  assert.equal(p.due(3, true), true, 'after a reset the next frame draws');
});
