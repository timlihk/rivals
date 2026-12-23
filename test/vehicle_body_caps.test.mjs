// Body end walls above the fascia beltline (src/vehicle_body.js): the van's high tail and the pickup's
// tailgate close the shell instead of showing the far side through an open cross-section.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBody, bodyShape } from '../src/vehicle_body.js';
import { CAR_TYPES } from '../src/vehicle_types.js';
import { CLEAN } from '../src/vehicle_look.js';

const lookFor = (spec) => ({
  paintFn: () => ({ c: [0.4, 0.4, 0.4], a: [0, 0, 0] }), broken: [], crazed: [], lit: 0,
  glassAux: [0, 0, 0], warp: null,
});

test('van tail is closed with paint above the rear fascia', () => {
  const spec = CAR_TYPES.van, body = buildBody(bodyShape(spec), 'near', lookFor(spec));
  let top = -Infinity;
  for (const g of body.paint) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) + spec.L / 2) < 1e-3) top = Math.max(top, p.getY(i));
  }
  assert.ok(top > 1.5, `van tail cap reaches only y=${top}`);
});

test('pickup tailgate end closes above the rear fascia', () => {
  const spec = CAR_TYPES.pickup, body = buildBody(bodyShape(spec), 'far', lookFor(spec));
  let top = -Infinity;
  for (const g of body.paint) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i) + spec.L / 2) < 1e-3) top = Math.max(top, p.getY(i));
  }
  assert.ok(top > 0.9, `pickup tail cap reaches only y=${top}`);
});
