// Night sky (task NIGHTSKY): stars spread evenly on the sphere with a real brightness distribution, the moon
// where the moonlight comes from, light pollution per map, and the night readability floor on every map.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { NIGHT_SKY, NIGHT_MAP_PRESET, NIGHT_METER_REF } from '../src/config_night.js';
import { cubeCell, starAt, starFlux, starsAbove, moonFrame, litFraction, pollutionFor, nightUniforms, configureNight, NIGHT_DECL, NIGHT_MAIN } from '../src/weather_night_sky.js';
import { PRESETS } from '../src/weather_presets.js';
import { WEATHER } from '../src/config.js';
import { MAP_ORDER } from '../src/maps.js';
import { NIGHT_LUMA } from './fixtures/night_luma.js';

const S = NIGHT_SKY.stars;
const allStars = (() => {
  const out = [];
  for (let f = 0; f < 6; f++) for (let y = 0; y < S.cells; y++) for (let x = 0; x < S.cells; x++) {
    const s = starAt(f, x, y);
    if (s) out.push({ ...s, f, x, y });
  }
  return out;
})();

test('stars: one candidate per cell, spread evenly over the sphere (no pinch at the zenith)', () => {
  const n = 6 * S.cells * S.cells;
  assert.ok(allStars.length > n * 0.75 && allStars.length < n * 0.9, `${allStars.length} of ${n} cells keep a star`);
  // uniform on a sphere <=> the height y is uniform in [-1, 1]: 20 bands of equal area
  const bins = new Array(20).fill(0);
  for (const s of allStars) bins[Math.min(19, Math.floor((s.dir[1] + 1) * 10))]++;
  const e = allStars.length / 20;
  for (const b of bins) assert.ok(Math.abs(b / e - 1) < 0.08, `band ${b} vs ${e}`);
  // a 6 degree cap round the zenith holds its share (the old latitude grid had about 9x too many there)
  const cap = 1 - Math.cos(6 * Math.PI / 180);
  const near = allStars.filter((s) => s.dir[1] > 1 - cap).length;
  const want = allStars.length * cap / 2;
  assert.ok(near / want > 0.75 && near / want < 1.3, `zenith cap ${near} vs ${want.toFixed(0)}`);
  // and round the horizon in azimuth (12 sectors)
  const az = new Array(12).fill(0);
  for (const s of allStars) if (s.dir[1] > 0) az[Math.floor(((Math.atan2(s.dir[2], s.dir[0]) / (2 * Math.PI)) + 1) % 1 * 12)]++;
  const ea = az.reduce((a, b) => a + b, 0) / 12;
  for (const v of az) assert.ok(Math.abs(v / ea - 1) < 0.1, `sector ${v} vs ${ea}`);
});

test('stars: every star lies in its own cell of the equal-angle cube map', () => {
  for (let i = 0; i < allStars.length; i += 97) {
    const { f, x, y } = allStars[i];
    const c = cubeCell(allStars[i].dir);
    assert.equal(c.face, f);
    assert.equal(Math.floor(c.u * S.cells), x);
    assert.equal(Math.floor(c.v * S.cells), y);
  }
});

test('stars: brightness follows the star counts (few bright, many faint)', () => {
  const F = allStars.map((s) => s.flux);
  const above = (l) => F.filter((v) => v >= l).length;
  const n1 = above(S.limit), n4 = above(S.limit * 4), n16 = above(S.limit * 16);
  // N(> F) ~ F^-1.5: each factor 4 in flux has 8x fewer stars
  assert.ok(Math.abs(n1 / n4 / 8 - 1) < 0.2, `${n1} / ${n4}`);
  assert.ok(Math.abs(n4 / n16 / 8 - 1) < 0.35, `${n4} / ${n16}`);
  assert.ok(Math.abs(n1 / starsAbove(S.limit, F.length) - 1) < 0.1);
  // a dark site shows on the order of two thousand stars above the horizon, a few dozen of them bright
  const up = allStars.filter((s) => s.dir[1] > 0.07 && s.flux >= S.limit).length;
  assert.ok(up > 900 && up < 3500, `visible ${up}`);
  assert.ok(above(S.limit * 30) > 5 && above(S.limit * 30) < 120);
  assert.equal(starFlux(1), 1);
});

test('stars: light pollution leaves a city sky with far fewer stars than a dark site', () => {
  const visible = (key) => {
    const P = pollutionFor(key), lim = S.limit * (1 + P.hide * 0.25 * 0.5); // the zenith: pol / k = 0.25
    return allStars.filter((s) => s.dir[1] > 0.5 && s.flux >= lim).length;
  };
  assert.ok(visible('hkcentral') * 4 < visible('bridge'), `${visible('hkcentral')} vs ${visible('bridge')}`);
  assert.ok(visible('peak') < visible('town'));
  for (const k of MAP_ORDER) {
    const P = pollutionFor(k);
    assert.ok(P.k >= 0 && P.k < 0.5 && P.mw >= 0 && P.mw <= 1 && P.colour.length === 3, k);
    assert.ok(NIGHT_SKY.maps[k], `map ${k} has its own light pollution entry`);
  }
  assert.ok(pollutionFor('hkcentral').k > pollutionFor('bridge').k * 2);
  assert.equal(pollutionFor('hkcentral').mw, 0, 'no Milky Way over Central');
});

test('moon: the disc sits where the moonlight (the preset sun) comes from, lit limb toward the sun', () => {
  const u = nightUniforms();
  const sun = new THREE.Vector3(0.6, 0.6, -0.5).normalize();
  configureNight(u, true, 'town', sun.toArray(), 0.4, 'high');
  assert.ok(u.uMoonDir.value.distanceTo(sun) < 1e-9);
  const { x, y, lit } = moonFrame(sun.toArray());
  assert.ok(Math.abs(x.dot(sun)) < 1e-9 && Math.abs(y.dot(sun)) < 1e-9 && Math.abs(x.dot(y)) < 1e-9);
  assert.ok(y.y > 0, 'frame y is up on the sky');
  assert.ok(lit.y < 0 && lit.z > 0, 'gibbous, lit from below the horizon');
  const f = litFraction(NIGHT_SKY.moon.phase);
  assert.ok(f > 0.6 && f < 0.95, `lit ${f}`);
  // the moon is near the zenith on some maps: the frame stays finite
  const top = moonFrame([0, 1, 0]);
  assert.ok(Number.isFinite(top.x.x) && Math.abs(top.x.length() - 1) < 1e-9);
  configureNight(u, false, 'town', sun.toArray(), 0.4, 'high');
  assert.equal(u.uNight.value, 0);
  configureNight(u, true, 'hkcentral', sun.toArray(), 0.4, 'tablet');
  assert.equal(u.uCheap.value, 1, 'cheaper star layer on the tablet');
  assert.equal(u.uMwK.value, 0);
});

test('night shader: one cube cell per tier step, a pixel-sized point spread, no latitude grid', () => {
  assert.ok(NIGHT_MAIN.includes('fwidth(d)'), 'star size follows the pixel');
  assert.ok(NIGHT_DECL.includes('uCheap < 0.5'), 'neighbour cells skipped on cheap tiers');
  assert.ok(!NIGHT_MAIN.includes('asin(d.y)') && !NIGHT_MAIN.includes('atan(d.z, d.x)'), 'no longitude / latitude grid');
  assert.ok(NIGHT_SKY.cheapTiers.includes('tablet'));
});

test('night preset: darker, contrasty scene that keeps its readability lights', () => {
  const n = PRESETS.night;
  assert.ok(n.veil.stars > 0 && n.veil.a1 >= 1);
  assert.ok(n.shadow >= 0.8, 'moon shadows read');
  assert.ok(n.env < 2, 'the sky fill no longer flattens the scene');
  assert.ok(n.night.fillK > 0 && n.night.fillK <= 1);
  assert.ok(n.night.fill[0] >= 0.25, 'map shaders read night from the fill colour (clamp(r * 4))');
  assert.ok(n.night.lamp[1] >= 2, 'lit windows read night from the lamp colour (clamp(g * 0.5))');
  assert.ok(NIGHT_METER_REF > 0 && NIGHT_METER_REF < 1);
  for (const [k, o] of Object.entries(NIGHT_MAP_PRESET)) {
    assert.ok(MAP_ORDER.includes(k), k);
    for (const key of Object.keys(o)) assert.ok(key in n, `${k}.${key}`);
  }
});

test('readability floor: measured night luma passes WEATHER.lumFloor on every map', () => {
  for (const k of MAP_ORDER) {
    const m = NIGHT_LUMA[k];
    assert.ok(m, `no night measurement for ${k}`);
    assert.ok(m.out >= WEATHER.lumFloor, `${k} outdoor mean ${m.out} < ${WEATHER.lumFloor}`);
  }
});
