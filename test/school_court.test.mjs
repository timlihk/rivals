// Markings painted on the Hillside School terrace court (src/school_court.js): the set is derived from the
// court's own dimensions, fits the playing area, is only compiled into the court materials on the full
// form of the lamp shader, and the tiers whose surface has no markings keep their lines as geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bodies } from '../src/namwai_surface.js';
import '../src/school_surface.js';
import { loadMaps } from './helpers/map_harness.mjs';
import { SC_COURT, SC_COURT_MARKS } from '../src/school_config.js';
import { SC_COURT_PLAY, SC_COURT_MARKS_GLSL } from '../src/school_court.js';
import { SC_LIGHT_GLSL, SC_LIGHT_FULL_GLSL } from '../src/school_light.js';
import { scTierCopies } from '../src/school_tier.js';

const M = SC_COURT_MARKS, { hx, hz, zc } = SC_COURT_PLAY;

test('court marks: the playing area is the court rect less its metre of surround', () => {
  const [x0, x1, z0, z1] = SC_COURT.rect;
  assert.deepEqual(SC_COURT_PLAY, { hx: (x1 - x0) / 2 - 1, hz: (z1 - z0) / 2 - 1, zc: (z0 + z1) / 2 });
});

test('court marks: every line of the set fits the playing area', () => {
  assert.ok(M.ring < hx && M.ring > hx - 1, 'the ring centre is just inside the end line');
  assert.ok(M.ring - M.charge > hx - M.keyL, 'the no-charge arc stays inside the key');
  assert.ok(M.three > hz, 'the three-point arc is wider than the court: it runs out through the sidelines');
  assert.ok(Math.abs(M.free - M.keyW) < 0.2, 'the free-throw circle meets the sides of the key');
  assert.ok(M.keyL + M.free < hx - M.centre, 'the free-throw circle clears the centre circle');
  assert.ok(M.ghost[0] < hx && M.ghost[1] < hz, 'the older court lies inside this one');
  assert.ok(M.line > 0.02 && M.line < 0.1, 'a line is a hand wide, not a stripe');
});

test('court marks: the shader code carries the configured numbers and nothing undefined', () => {
  for (const v of [hx, hz, zc, M.ring, M.three, M.charge, M.free, M.centre, ...M.ghost]) assert.ok(SC_COURT_MARKS_GLSL.includes(v.toFixed(2)), 'number ' + v);
  assert.ok(!/NaN|undefined|Infinity/.test(SC_COURT_MARKS_GLSL));
  assert.ok(SC_COURT_MARKS_GLSL.includes('vec3 scCourtMarks(vec2 q,float pix)'));
  assert.ok(SC_COURT_MARKS_GLSL.includes('float scCourtIn(vec2 q)'));
});

test('court marks: only the court surface calls them, and only where SC_COURT_MARKS is defined', () => {
  const src = bodies.sccourt, [head, rest] = src.split('#ifdef SC_COURT_MARKS'), [marked, tail] = rest.split('#endif');
  assert.ok(!/scCourtMarks|scCourtIn/.test(head + tail), 'the tiers without the define compile the plain surface');
  assert.ok(marked.includes('scCourtMarks(q,nwPix)') && marked.includes('scCourtIn(q)'));
  assert.ok(!/scCourtMarks|scCourtIn/.test(SC_LIGHT_GLSL + SC_LIGHT_FULL_GLSL), 'the other lamp materials do not carry the code');
});

test('court marks: the tiers without them draw their lines as geometry', async () => {
  const { build } = await loadMaps();
  const { wb } = build('school');
  const { hi, lo } = scTierCopies();
  // the line paint is the only finish of this pale cream (src/school_look.js courtLine)
  const pieces = (set) => set.filter((m) => m.color.getHexString() === 'dbdbcc').reduce((n, m) => n + (wb.batches.get(m) || []).length, 0);
  assert.equal(pieces(lo), 9, 'boundary, centre line and the two sides of each key');
  assert.equal(pieces(hi), 0, 'the high tier draws them in its surface and none as geometry');
});
