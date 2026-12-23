// tools/smooth-veil.mjs: smooth-play / smooth-table count a frame as seen only once the loading overlay was gone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { firstSeen, seenPhases } from '../tools/smooth-veil.mjs';

const row = (dt, phase, veil) => (veil === undefined ? [0, dt, 1, phase, 1, 0, 9, 0] : [0, dt, 1, phase, 1, 0, 9, 0, veil]);

test('frames under the veil hold are deploy frames, the first frame after it is seen', () => {
  const f = [row(16, 0, 1), row(300, 1, 1), row(16, 1, 1), row(16, 1, 1), row(90, 1, 0), row(16, 1, 0), row(16, 2, 0)];
  // the overlay went inside frame 4 (its row is the first with veil 0): frame 5's interval is the first seen
  assert.equal(firstSeen(f), 5);
  assert.deepEqual(seenPhases(f), [0, 0, 0, 0, 0, 1, 2]);
});

test('older traces without the veil field keep the two-frame rule', () => {
  const f = [row(16, 0), row(300, 1), row(40, 1), row(16, 1), row(16, 2)];
  assert.equal(firstSeen(f), 3);
  assert.deepEqual(seenPhases(f), [0, 0, 0, 1, 2]);
});

test('a trace that never leaves the deploy has no seen frame', () => {
  const f = [row(16, 0, 1), row(16, 0, 1)];
  assert.equal(firstSeen(f), -1);
  assert.deepEqual(seenPhases(f), [0, 0]);
});
