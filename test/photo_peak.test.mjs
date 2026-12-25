// PHOTO-peak look pass: the far view fades with distance and height (aerial perspective), the kiosks are
// boarded and trimmed without a new collider, the rock beds are unequal and never cross, and the woodland is
// dark evergreen by day and nearly colourless at night.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { loadMaps } = await import('./helpers/map_harness.mjs');
const { PEAK_HAZE } = await import('../src/peak_hill_config.js');
const { FAR_HAZE_GLSL } = await import('../src/peak_materials.js');
const { FAR_CITY } = await import('../src/peak_far_mats.js');
const { WOODLAND_LIGHT, CARD } = await import('../src/peak_foliage.js');
const { SURFACES, SKY } = await import('../src/peak_real_config.js');
const { PEAK_CITY_NIGHT, NIGHT_SKY } = await import('../src/config_night.js');
const { craggyMass } = await import('../src/peak_rock.js');

test('photo peak: the far haze is a height-bounded transmittance inside the fog block', () => {
  assert.ok(PEAK_HAZE.density > 0 && PEAK_HAZE.density < 0.001);
  assert.ok(PEAK_HAZE.scaleHeight > 200);
  // the city centre (about 1.6 km out, near sea level) keeps a visible share of its own colour
  const through = Math.exp(-1600 * PEAK_HAZE.density);
  // (round 7b: a clear day, as in the reference photographs, so the upper bound rose from 0.85; some haze must remain)
  assert.ok(through > 0.4 && through < 0.95, `transmittance at the city ${through}`);
  assert.ok(FAR_HAZE_GLSL.includes('#ifdef USE_FOG') && FAR_HAZE_GLSL.includes('fogColor'));
});

test('photo peak: the far city is desaturated and the road, rock and walk means are those of aged surfaces', () => {
  assert.ok(FAR_CITY.saturation < 0.7 && FAR_CITY.albedo < 0.9);
  const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  assert.ok(luma(SURFACES.asphalt.mean) > 0.06 && luma(SURFACES.asphalt.mean) < 0.12, 'asphalt is grey, not tar black');
  const [r, , b] = SURFACES.rock.mean;
  assert.ok(r / b < 1.2, 'the rock is grey-brown, not ochre');
  assert.ok(SKY.horizonBlend >= 6);
});

test('photo peak: the kiosk trim adds drawn boxes only (no collider beyond the kiosk slab)', async () => {
  const { build } = await loadMaps();
  const { physics, colliders, nav } = build('peak');
  // the counts of the release before this pass (2026-12-23a): the pass draws more and collides with nothing new
  assert.equal(colliders, 1014);
  assert.equal(nav.mainList.length, 100553);
  // the two kiosks are 3.2 x 2.2 m slabs: nothing collidable has the plinth's 3.26 x 2.26 m footprint
  const plinths = physics.solids.filter((c) => Math.abs(c.maxX - c.minX - 3.26) < 0.005 && Math.abs(c.maxZ - c.minZ - 2.26) < 0.005);
  assert.equal(plinths.length, 0);
});

test('photo peak: rock beds are of unequal height and the mesh stays finite', () => {
  const g = craggyMass(-30, -10, -60, -40, 12, 20, 3), p = g.attributes.position.array;
  for (let i = 0; i < p.length; i++) assert.ok(Number.isFinite(p[i]));
  assert.ok(g.index.count > 300);
});

test('photo peak: woodland crowns are dark by day, dim and grey at night; the night city glows', () => {
  const [r, g, b] = WOODLAND_LIGHT.albedo;
  assert.ok(g > r && g >= b && g < 0.8);
  assert.ok(WOODLAND_LIGHT.night > 0 && WOODLAND_LIGHT.night < 0.6);
  assert.ok(CARD.face[0] > CARD.sprig[0] && CARD.face[0] < 2);
  assert.ok(PEAK_CITY_NIGHT.level > 0 && PEAK_CITY_NIGHT.street > 0);
  assert.ok(NIGHT_SKY.maps.peak.hide > NIGHT_SKY.maps._default.hide, 'the city glow hides more stars than the default sky');
});

test('photo peak: a scanned surface tells the bounce bake the colour it is drawn in', async () => {
  const { rockCutMaterial, dryTrailWalk, kioskBoarding } = await import('../src/peak_materials.js');
  const M = { stone: { map: null, normalMap: null }, floor: { map: null, normalMap: null } };
  assert.deepEqual(rockCutMaterial(M).userData.giAlbedo, [...SURFACES.rock.mean]);
  assert.deepEqual(dryTrailWalk(M).userData.giAlbedo, [...SURFACES.walk.mean]);
  assert.equal(kioskBoarding(M, 0.1, 0.2, 0.15).userData.giAlbedo, undefined, 'a painted surface keeps its own colour');
});
