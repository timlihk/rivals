import test from 'node:test';
import assert from 'node:assert/strict';
import { WET_RES, WET_XF, sampleWetFields, wetFieldTexture, kerbDist } from '../src/hk_wet_field.js';
import { CENTRAL_SKY } from '../src/hk_sky.js';
import { centralEffects } from '../src/hk_tiers.js';

test('hk_wet_field bakes deterministically into a 256x256 RGBA8 texture', () => {
  const a = sampleWetFields(12.5, 25.0);
  const b = sampleWetFields(12.5, 25.0);
  assert.deepEqual(a, b);
  for (const v of a) assert.ok(v >= 0 && v <= 1);
  const tex = wetFieldTexture();
  assert.equal(tex.image.width, WET_RES);
  assert.equal(tex.image.height, WET_RES);
  assert.equal(tex.image.data.length, WET_RES * WET_RES * 4);
  assert.equal(WET_XF.length, 4);
  assert.equal(wetFieldTexture(), tex);
});

test('kerb gutters dip the water level lower than mid-carriageway', () => {
  assert.ok(kerbDist(0, 21.3) < 0.2);
  assert.ok(kerbDist(0, 26.0) > 4.0);
  const [gutter] = sampleWetFields(10, 21.3);
  const [crown] = sampleWetFields(10, 26.5);
  assert.ok(gutter < crown);
});

test('CENTRAL_SKY and centralEffects enable pilot features with tablet savings', () => {
  assert.ok(CENTRAL_SKY.meter && CENTRAL_SKY.meter.ref > 0);
  assert.ok(CENTRAL_SKY.glare > 0 && CENTRAL_SKY.aoAmbient > 0);
  assert.ok(CENTRAL_SKY.curve > 0.25 && CENTRAL_SKY.toe > 1.5);
  const high = centralEffects('high'), tablet = centralEffects('tablet');
  assert.equal(high.mirrorEvery, 2);
  assert.equal(tablet.mirrorEvery, 2);
  assert.equal(high.mirrorMips, 1);
  assert.equal(high.ripples, 1);
  assert.equal(high.lens, 2);
  assert.equal(tablet.mirrorMips, 0);
  assert.equal(tablet.ripples, 0);
  assert.equal(tablet.wetTaps, 1);
  assert.equal(tablet.lens, 1);
  // every tier that keeps close road detail (detail: 1) must say so for the grain switch as well, or its uniform is undefined
  for (const t of ['high', 'medium', 'ultra']) assert.equal(centralEffects(t).grain, 1);
  assert.equal(tablet.grain, 0);
  assert.equal(centralEffects('low').grain, 0);
  // the far field of a tower (striped floors, mottled panes) is new detail and stays off the tablet and the basic tier
  for (const t of ['high', 'medium', 'ultra']) assert.equal(centralEffects(t).farDetail, 1);
  assert.equal(tablet.farDetail, 0);
  assert.equal(centralEffects('low').farDetail, 0);
  // close structural detail (stair rails, footbridge soffit, arcade beams) is a high-tier copy only
  for (const t of ['high', 'ultra']) assert.equal(centralEffects(t).highDetail, 1);
  for (const t of ['tablet', 'medium', 'low']) assert.equal(centralEffects(t).highDetail, 0);
});
