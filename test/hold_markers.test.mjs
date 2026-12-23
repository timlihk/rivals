// The point column used to face inward. From inside the ring that tinted the whole view.
import test from 'node:test';
import assert from 'node:assert/strict';
import { markerFaces } from '../src/hold_markers.js';

test('hold marker faces: ring up, column outward', () => {
  const faces = markerFaces();
  assert.equal(faces.ringUp, true);
  assert.equal(faces.columnOut, true);
});
