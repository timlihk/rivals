// Lamp facades (src/vehicle_fascia.js, src/vehicle_lamps.js): unlit headlamp housings carry a bright
// reflector floor behind a clear lens, tail lenses stay red and carry internal light guides, and
// the truck's clear lamp lenses use the lens flag in the glass shader.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
const { FACE } = await import('../src/vehicle_fascia.js');
const { headLamp, tailLamp, fogLamp } = await import('../src/vehicle_lamps.js');
const { lens } = await import('../src/vehicle_heavy_wear.js');
const { lin } = await import('../src/vehicle_mesh.js');

test('headlamp reflector floor and lens remain bright, not a black slot', () => {
  const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  assert.ok(lum(FACE.lamp[1]) > lum(lin([0.25, 0.25, 0.25])), 'lamp floor is a bright reflector');
  assert.ok(FACE.lamp[2][1] > 0.3, 'reflector floor is partly metallic');
  assert.ok(lum(FACE.tail[1]) > lum(lin([0.28, 0.03, 0.03])), 'tail lamp backing is red and visible');
});

test('lamp builders emit reflector and light-guide pieces in trim, lenses in glass', async () => {
  const an = { q: [[2.15, 0.5, 0.5], [2.15, 0.5, 0.8], [2.15, 0.62, 0.8], [2.15, 0.62, 0.5]], n: [1, 0, 0], s: 1 };
  const P = { paint: [], trim: [], glass: [], plate: [], tyre: [] };
  headLamp(P, an, 0, 0.05); tailLamp(P, an, 0, 0.016); fogLamp(P, an);
  assert.ok(P.trim.length >= 10 && P.glass.length === 0, 'internals are trim pieces');
  const T = { trim: [], glass: [], paint: [], plate: [], tyre: [] };
  lens(T, new THREE.BoxGeometry(0.01, 0.1, 0.3), 0.25);
  assert.equal(T.glass.length, 1);
  assert.ok(T.glass[0].attributes.aux.getZ(0) > 0.5, 'clear lamp lens is flagged as a lens');
});
