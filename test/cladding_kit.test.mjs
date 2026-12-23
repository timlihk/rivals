// The cladding's shop-front kit (Central on, School off) is a compile-time constant, so a map without the kit
// does not carry the kit's shader code (src/hk_cladding.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { centralMaterial, claddingUniforms, kitShader } from '../src/hk_cladding.js';

test('kitShader defines hkKit as a constant ahead of the source and the uniform list no longer declares it', () => {
  const fs = 'uniform float hkRooms, hkFarDetail;\nvoid main() { if (hkKit>.5) x(); }';
  assert.equal(kitShader(fs, 1).split('\n')[0], '#define hkKit 1.0');
  assert.equal(kitShader(fs, 0).split('\n')[0], '#define hkKit 0.0');
});

test('the cladding fragment no longer declares hkKit as a uniform', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/hk_cladding.js', import.meta.url), 'utf8');
  assert.ok(!/uniform float [^;]*\bhkKit\b/.test(src));
});

test('the program key carries the kit, so Central and other maps never share a program', () => {
  const central = centralMaterial({ hkCentral: true, stone: { map: null } });
  assert.match(central.customProgramCacheKey(), /-k1$/);
  centralMaterial({ hkCentral: false, stone: { map: null } });
  assert.equal(claddingUniforms.hkKit.value, 0);
  assert.match(central.customProgramCacheKey(), /-k0$/);
});
