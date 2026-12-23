// Pure rules of the touch "auto" full-screen retry (src/fullscreen_auto.js): which gestures ask again, the
// retry-once rule, and the deliberate-exit rule. No DOM — a fake document answers the full-screen API checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutoState, autoStateOnChange, shouldAutoRetry, markRetried } from '../src/fullscreen_auto.js';

function fakeDoc({ can = true, full = false } = {}) {
  return {
    fullscreenEnabled: can, webkitFullscreenEnabled: false,
    fullscreenElement: full ? {} : null, webkitFullscreenElement: null,
    documentElement: { requestFullscreen: can ? () => Promise.resolve() : undefined },
  };
}

test('createAutoState: fresh per-match flags', () => {
  assert.deepEqual(createAutoState(), { deliberate: false, retried: false });
});

test('autoStateOnChange: leaving mid-match is deliberate; entering keeps; out of match resets', () => {
  assert.deepEqual(autoStateOnChange({ deliberate: false, retried: true }, false, true), { deliberate: true, retried: true });
  assert.deepEqual(autoStateOnChange({ deliberate: true, retried: false }, true, true), { deliberate: true, retried: false });
  assert.deepEqual(autoStateOnChange({ deliberate: true, retried: true }, false, false), { deliberate: false, retried: false }, 'between matches resets');
  assert.deepEqual(autoStateOnChange(null, true, true), { deliberate: false, retried: false });
});

test('shouldAutoRetry: touch + Auto + able + in match + not deliberate + not retried', () => {
  const doc = fakeDoc();
  const base = { touch: true, settings: { fullscreen: 'auto' }, doc, inMatch: true };
  assert.equal(shouldAutoRetry(createAutoState(), base), true);
  assert.equal(shouldAutoRetry(createAutoState(), { ...base, touch: false }), false, 'not touch');
  assert.equal(shouldAutoRetry(createAutoState(), { ...base, settings: { fullscreen: 'off' } }), false, 'Off setting');
  assert.equal(shouldAutoRetry(createAutoState(), { ...base, inMatch: false }), false, 'in the menu');
  assert.equal(shouldAutoRetry(createAutoState(), { ...base, doc: fakeDoc({ can: false }) }), false, 'no API');
  assert.equal(shouldAutoRetry(createAutoState(), { ...base, doc: fakeDoc({ full: true }) }), false, 'already full screen');
  assert.equal(shouldAutoRetry({ deliberate: true, retried: false }, base), false, 'deliberate exit');
  assert.equal(shouldAutoRetry({ deliberate: false, retried: true }, base), false, 'already retried');
  assert.equal(shouldAutoRetry(null, base), true, 'no state yet');
});

test('retry-once rule: markRetried stops the next gesture', () => {
  const doc = fakeDoc();
  const base = { touch: true, settings: { fullscreen: 'auto' }, doc, inMatch: true };
  assert.equal(shouldAutoRetry(createAutoState(), base), true);
  const s1 = markRetried(createAutoState());
  assert.deepEqual(s1, { deliberate: false, retried: true });
  assert.equal(shouldAutoRetry(s1, base), false);
});

test('deliberate-exit rule: leaving full screen mid-match stops the retry for that match', () => {
  const doc = fakeDoc();
  const base = { touch: true, settings: { fullscreen: 'auto' }, doc, inMatch: true };
  let s = createAutoState();
  s = autoStateOnChange(s, false, true); // left full screen while the match runs
  assert.equal(shouldAutoRetry(s, base), false);
  s = autoStateOnChange(s, false, false); // the match ended
  assert.equal(shouldAutoRetry(s, { ...base, inMatch: false }), false, 'not in a match now');
  s = autoStateOnChange(s, true, true); // a fresh match
  assert.equal(shouldAutoRetry(s, base), true, 'a new match retries again');
});
