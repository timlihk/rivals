// The start bar is honest (owner's report of 2026-12-18: "my progress bar is still at 96 %" when the match began).
// prepareMatch had a 'wait' stage nothing ever completed, so it stopped at 0.98 x 0.98 = 96 %. Now the stages it
// runs are the stages it counts, it reports 1 when it is done, and every start maps its parts (prepare, wait for
// the other players, draw the first frames) into one monotonic bar that reaches 100 % only when the overlay goes.
// (prepareMatch itself ending at 1: test/lobbyfreeze.test.mjs, which has the asset import hooks.)
import test from 'node:test';
import assert from 'node:assert/strict';

const { STAGE_WEIGHTS, createLoadProgress, START_BAR, prepShare, waitShare, presentShare } = await import('../src/load_progress.js');

test('no preset counts a stage that preparation never runs (the old "wait")', () => {
  for (const [name, w] of Object.entries(STAGE_WEIGHTS)) assert.equal('wait' in w, false, name);
});

test('every stage done is the whole pre-playable bar, not 96 %', () => {
  for (const preset of Object.keys(STAGE_WEIGHTS)) {
    const prog = createLoadProgress({ preset, maxBeforePlayable: 0.98 });
    for (const id of Object.keys(STAGE_WEIGHTS[preset])) prog.setStage(id, 1);
    assert.ok(Math.abs(prog.state().pct - 0.98) < 1e-9, `${preset}: ${prog.state().pct}`);
  }
});

test('the start bar: prepare, wait, present in order, monotonic, 100 % only at the end', () => {
  const steps = [prepShare(0), prepShare(0.5), prepShare(1), waitShare(0, 3), waitShare(2, 3), waitShare(3, 3)];
  let floor = steps[steps.length - 1];
  for (let i = 1; i <= 3; i++) { floor = presentShare(i, 3, floor); steps.push(floor); }
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i] >= steps[i - 1], `step ${i}: ${steps.join(', ')}`);
  assert.ok(steps.every((s) => s < 1), 'never 100 % before the start is complete');
  assert.equal(prepShare(1), START_BAR.prepared);
  assert.equal(waitShare(3, 3), START_BAR.waited);
  assert.equal(waitShare(0, 0), START_BAR.waited, 'nobody to wait for');
  assert.ok(presentShare(1, 2, 0.5) > 0.5 && presentShare(2, 2, 0.5) < 1);
});
