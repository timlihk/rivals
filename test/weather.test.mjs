// Weather: preset resolution, seeded random pick, lightning timing, AI vision / hearing multipliers,
// and the rain-cover height map (synthetic boxes and every real map's colliders).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WEATHER } from '../src/config.js';
import { PRESETS, seeded, resolveChoice, pickWeather, lightningSchedule, flashAt } from '../src/weather_presets.js';
import { fogRange, visionRange, perceivedDist, hearMul } from '../src/weather_rules.js';
import { NONE, makeGrid, rasterColliders, buildCover, heightAt, isCovered, shelter, mergeMax, decodeTopDown, isBoundaryWall } from '../src/weather_cover.js';
import { Precipitation } from '../src/weather_particles.js';
import { Atmosphere } from '../src/weather_atmos.js';
import { WIND_U, setWindPreset, updateWind, flagHook, flagDepth } from '../src/weather_wind.js';
import { ATMOS, WIND } from '../src/config_world.js';
import { pierMaterials } from '../src/pier_materials.js';
import { sea } from '../src/pier_surface.js';
import * as weatherMod from '../src/weather.js';
import { STANDARD, matchRules } from '../src/rules.js';

const box = (minX, minY, minZ, maxX, maxY, maxZ) => ({ minX, minY, minZ, maxX, maxY, maxZ });

test('every menu choice resolves to a preset with gameplay rules', () => {
  for (const c of WEATHER.choices) {
    const k = resolveChoice(c, () => 0.5);
    assert.ok(PRESETS[k], c + ' -> ' + k);
    assert.ok(WEATHER.rules[k], 'rules for ' + k);
  }
  for (const k of WEATHER.randomPool) assert.ok(PRESETS[k] && WEATHER.rules[k], k);
  assert.equal(resolveChoice('rain', Math.random), 'rain');
  assert.equal(resolveChoice('bogus', Math.random), 'clear');
  assert.equal(resolveChoice(undefined, Math.random), 'clear');
});

test('presets stay in sane ranges', () => {
  for (const [k, p] of Object.entries(PRESETS)) {
    assert.ok(p.shadow >= 0 && p.shadow <= 1, k + ' shadow');
    assert.ok(p.wet >= 0 && p.wet <= 1 && p.snow >= 0 && p.snow <= 1, k + ' surfaces');
    assert.ok(p.sun > 0 && p.env > 0 && p.exposure > 0, k + ' light');
    if (p.precip) assert.ok(['rain', 'snow'].includes(p.precip.kind) && p.precip.density > 0 && p.precip.density <= 1, k + ' precip');
    if (p.veil) assert.ok(p.veil.a0 <= 1 && p.veil.a1 <= 1, k + ' veil');
  }
  assert.equal(PRESETS.clear.precip, null);
  assert.equal(PRESETS.clear.veil, null);
});

test('random pick is deterministic per seed and covers the pool', () => {
  const a = pickWeather('random', 12345), b = pickWeather('random', 12345);
  assert.deepEqual(a, b);
  const seen = new Set();
  for (let s = 1; s < 400; s++) seen.add(pickWeather('random', s * 7919).wx);
  assert.deepEqual([...seen].sort(), [...WEATHER.randomPool].sort());
  assert.equal(pickWeather('snow', 99).wx, 'snow');
  assert.equal(pickWeather('snow', 99).ws, 99);
  const r1 = seeded(7), r2 = seeded(7);
  for (let i = 0; i < 20; i++) { const v = r1(); assert.equal(v, r2()); assert.ok(v >= 0 && v < 1); }
});

test('lightning: same seed same strikes, spaced out, never strobing', () => {
  const L = WEATHER.lightning;
  const s1 = lightningSchedule(42, 0, 600), s2 = lightningSchedule(42, 0, 600);
  assert.deepEqual(s1, s2);
  assert.notDeepEqual(s1, lightningSchedule(43, 0, 600));
  assert.ok(s1.length >= 600 / L.gap[1] - 1 && s1.length <= 600 / L.gap[0] + 1, 'strike count ' + s1.length);
  for (let i = 1; i < s1.length; i++) assert.ok(s1[i].t - s1[i - 1].t >= L.gap[0] - 1e-9, 'gap');
  for (const s of s1) {
    assert.ok(s.pulses.length >= 1 && s.pulses.length <= L.pulses[1]);
    for (let i = 1; i < s.pulses.length; i++) assert.ok(s.pulses[i].t - s.pulses[i - 1].t >= L.pulseGap);
    assert.ok(s.thunder >= L.thunder[0] && s.thunder <= L.thunder[1]);
    // count rising edges above half brightness in any 1 s window: at most 3 (photosensitivity guideline)
    let edges = 0, prev = 0;
    for (let t = s.t - 0.5; t < s.t + 1.5; t += 0.005) {
      const f = flashAt(s, t);
      assert.ok(f >= 0 && f <= 1);
      if (f > 0.5 && prev <= 0.5) edges++;
      prev = f;
    }
    assert.ok(edges <= 3, 'flashes per strike ' + edges);
    assert.equal(flashAt(s, s.t - 0.1), 0);
    assert.equal(flashAt(s, s.t + 3), 0);
  }
});

test('fog range follows FogExp2 and caps the AI vision range', () => {
  const d = fogRange(0.03, 0.1);
  assert.ok(Math.abs(Math.exp(-((d * 0.03) ** 2)) - 0.1) < 1e-9);
  assert.equal(fogRange(0), Infinity);
  assert.equal(visionRange('clear', 0), Infinity);
  for (const k of WEATHER.randomPool) {
    const p = PRESETS[k], fd = p.fog || 0.003;
    const r = visionRange(k, fd);
    assert.ok(r <= fogRange(fd) + 1e-9, k);
    assert.ok(r <= WEATHER.rules[k].vis, k);
  }
  assert.ok(visionRange('fog', PRESETS.fog.fog) < 60, 'fog is short-sighted');
  assert.ok(visionRange('fog', PRESETS.fog.fog) > 25, 'but still playable');
  assert.ok(visionRange('storm', PRESETS.storm.fog) < visionRange('rain', PRESETS.rain.fog));
});

test('perceived distance: unchanged in clear air, slower toward the edge, blind beyond it', () => {
  assert.equal(perceivedDist(40, Infinity), 40);
  assert.equal(perceivedDist(50, 45), Infinity);
  assert.equal(perceivedDist(45, 45), Infinity);
  let prev = 0;
  for (let d = 0; d < 45; d += 1) { const p = perceivedDist(d, 45); assert.ok(p >= d && p >= prev); prev = p; }
  assert.ok(perceivedDist(5, 45) < 5 * 1.02, 'close range barely affected');
});

test('rain covers quiet sounds but not gunshots', () => {
  assert.equal(hearMul('clear', 7), 1);
  assert.equal(hearMul('storm', 7), WEATHER.rules.storm.hear);
  assert.ok(hearMul('storm', 9) < hearMul('rain', 9));
  assert.equal(hearMul('storm', 60), WEATHER.rules.storm.shot);
  assert.ok(hearMul('storm', 60) < 1 && hearMul('clear', 60) === 1);
  assert.equal(hearMul('unknown', 7), 1);
});

test('cover map: ground, roof, container, boundary wall', () => {
  const cols = [
    box(-20, -8, -20, 20, 0, 20),          // ground slab
    box(-2, 0, -2, 2, 2.6, 2),             // container
    box(5, 3, -3, 9, 3.2, 3),              // roof on posts
    box(5, 0, -3, 5.2, 3, -2.8),           // post
    box(19.6, -2, -20, 20, 20, 20),        // invisible boundary wall
  ];
  const g = buildCover({ minX: -20, maxX: 20, minZ: -20, maxZ: 20 }, cols, 0.5, 4);
  assert.equal(g.nx, 96); assert.equal(g.nz, 96);
  assert.equal(heightAt(g, 10, 10), 0);
  assert.ok(Math.abs(heightAt(g, 0, 0) - 2.6) < 1e-5);
  assert.ok(Math.abs(heightAt(g, 7, 0) - 3.2) < 1e-5);
  assert.equal(heightAt(g, -23, 0), NONE, 'margin beyond the ground has no surface');
  assert.equal(heightAt(g, 19.8, 0), 0, 'boundary wall ignored');
  assert.equal(heightAt(g, 500, 0), NONE);
  assert.ok(isCovered(g, 7, 1.6, 0), 'under the roof');
  assert.ok(!isCovered(g, 7, 3.4, 0), 'standing on the roof');
  assert.ok(!isCovered(g, 12, 1.6, 0), 'in the open');
  assert.ok(isBoundaryWall(cols[4]) && !isBoundaryWall(cols[1]));
  assert.equal(shelter(g, 7, 1.6, 0), 1);
  assert.equal(shelter(g, 14, 1.6, 0), 0);
  const s = shelter(g, 9.4, 1.6, 0);
  assert.ok(s > 0 && s < 1, 'partly sheltered at the roof edge ' + s);
});

test('cover map samples cell centres like a downward ray', () => {
  const g = makeGrid({ minX: 0, maxX: 2, minZ: 0, maxZ: 1 }, 0.5, 0);
  rasterColliders(g, [box(0.3, 0, 0, 0.7, 1, 1)]);   // covers the centre 0.25? no; 0.75? no -> none
  assert.equal(Math.max(...g.h), NONE);
  rasterColliders(g, [box(0.2, 0, 0, 0.8, 1, 1)]);   // covers centres 0.25 and 0.75
  assert.equal(heightAt(g, 0.1, 0.1), 1);
  assert.equal(heightAt(g, 0.6, 0.6), 1);
  assert.equal(heightAt(g, 1.1, 0.6), NONE);
  const other = new Float32Array(g.h.length).fill(NONE); other[3] = 5;
  mergeMax(g, other);
  assert.equal(heightAt(g, 1.9, 0.1), 5);
  assert.equal(heightAt(g, 0.1, 0.1), 1);
});

test('top-down read-back decodes in grid order', () => {
  const nx = 3, nz = 2, lo = -20, hi = 100;
  const px = new Uint8Array(nx * nz * 4);
  const put = (row, i, y) => { const v = Math.round(((y - lo) / (hi - lo)) * 65535), p = (row * nx + i) * 4; px[p] = v >> 8; px[p + 1] = v & 255; px[p + 2] = 255; };
  put(0, 0, 7.5);     // pixel row 0 = +z edge = grid row nz - 1
  put(1, 2, 2.25);    // pixel row 1 = grid row 0
  const h = decodeTopDown(px, nx, nz, lo, hi);
  assert.ok(Math.abs(h[1 * nx + 0] - 7.5) < 0.01);
  assert.ok(Math.abs(h[0 * nx + 2] - 2.25) < 0.01);
  assert.equal(h[0], NONE);
});

// Real-map rain-cover grid checks run in test/maps.test.mjs (via test/helpers/map_suites/weather_maps.mjs).

// ---------------------------------------------------------------- realism package A: Item 1 (weather motion)
const stormGust = (t) => 0.5 + 0.5 * Math.sin(t * 0.31) * Math.sin(t * 0.117 + 1.3);
const unwrapDelta = (cur, prev, period) => {
  let d = cur - prev;
  if (d > period * 0.5) d -= period;
  if (d < -period * 0.5) d += period;
  return d;
};

test('item 1: rain and splash shaders integrate horizontal wind drift without time-amplified reversals over 610 s', () => {
  const sc = new THREE.Scene();
  const pr = PRESETS.storm.precip;
  const p = new Precipitation(sc, 32, 32);
  p.configure(pr, [32, 32]);
  const dropVs = p.drops.material.vertexShader;
  const splashVs = p.splashes.material.vertexShader;
  assert.ok(/uniform\s+vec2\s+uDrift/.test(dropVs) && !dropVs.includes('vel * uTime'), 'DROP_VS uses uDrift instead of vel * uTime');
  assert.ok(dropVs.includes('normalize(vel)'), 'DROP_VS keeps uWind for streak orientation');
  assert.ok(/uniform\s+vec2\s+uDrift/.test(splashVs) && /uniform\s+vec2\b[^;]*uWindRate/.test(splashVs) && !splashVs.includes('uWind.y)*uTime'), 'SPLASH_VS uses uDrift and uWindRate');

  const seeds = Array.from({ length: 32 }, (_, i) => [(i * 0.6180339) % 1, ((i + 7) * 0.381966) % 1, ((i + 13) * 0.754877) % 1, (i + 0.5) / 32]);
  const boxX = 30, boxZ = 30;
  const dt = 1 / 60, cam = new THREE.Vector3(0, 1.6, 0), fogCol = new THREE.Color(0.5, 0.5, 0.5);
  const wl = Math.hypot(pr.wind[0], pr.wind[1]) || 1;
  const windAt = (t) => {
    const g = stormGust(t), w = 1 + (pr.gust / wl) * (g - 0.5) * 2;
    return [pr.wind[0] * w, pr.wind[1] * w];
  };
  const evalHorizontal = (seed, u) => {
    const dx = u.uDrift ? u.uDrift.value.x : u.uWind.value.x * u.uTime.value;
    const dz = u.uDrift ? u.uDrift.value.y : u.uWind.value.y * u.uTime.value;
    return [((seed[0] * boxX + dx) % boxX + boxX) % boxX, ((seed[2] * boxZ + dz) % boxZ + boxZ) % boxZ];
  };

  let prevW = windAt(0);
  p.update(0, cam, prevW[0], prevW[1], 0.016, fogCol, 0.001, dt);
  let prevPos = seeds.map((s) => evalHorizontal(s, p.dropU));
  let expectedIntX = 0, expectedIntZ = 0;
  const unwrapped = seeds.map(() => [0, 0]);
  const probes = new Set([600, 3600, 7200, 18000, 35999, 36000, 36001, 36600]); // 10, 60, 120, 300, ~600, 610 s
  for (let step = 1; step <= 36600; step++) {
    const t = step * dt;
    const w = windAt(t);
    expectedIntX += 0.5 * (prevW[0] + w[0]) * dt;
    expectedIntZ += 0.5 * (prevW[1] + w[1]) * dt;
    p.update(t % 600, cam, w[0], w[1], 0.016, fogCol, 0.001, dt);
    const curPos = seeds.map((s) => evalHorizontal(s, p.dropU));
    for (let i = 0; i < seeds.length; i++) {
      const dx = unwrapDelta(curPos[i][0], prevPos[i][0], boxX);
      const dz = unwrapDelta(curPos[i][1], prevPos[i][1], boxZ);
      unwrapped[i][0] += dx; unwrapped[i][1] += dz;
      if (probes.has(step)) {
        const vx = dx / dt, vz = dz / dt;
        assert.ok(Math.abs(vx - w[0]) < 0.15, `step=${step} (t=${t.toFixed(2)}s) seed=${i} vx=${vx.toFixed(3)} expected=${w[0].toFixed(3)}`);
        assert.ok(Math.abs(vz - w[1]) < 0.15, `step=${step} (t=${t.toFixed(2)}s) seed=${i} vz=${vz.toFixed(3)} expected=${w[1].toFixed(3)}`);
      }
    }
    prevPos = curPos; prevW = w;
  }
  for (let i = 0; i < seeds.length; i++) {
    assert.ok(Math.abs(unwrapped[i][0] - expectedIntX) < 1e-2, `seed ${i} integrated X mismatch`);
    assert.ok(Math.abs(unwrapped[i][1] - expectedIntZ) < 1e-2, `seed ${i} integrated Z mismatch`);
  }
  // Quadratic SPLASH_VS contact reconstruction matches exact integrated wind over [t-elapsed, t] better than linear
  const pSplash = new Precipitation(sc, 4, 4);
  pSplash.configure(pr, [4, 4]);
  const wRamp = (t) => [2.0 + 4.0 * t, 1.0 + 1.5 * t];
  let driftX = 0, driftZ = 0, prevWr = wRamp(0);
  pSplash.update(0, cam, prevWr[0], prevWr[1], 0.016, fogCol, 0.001, dt);
  for (let s = 1; s <= 30; s++) {
    const t = s * dt, w = wRamp(t);
    driftX += 0.5 * (prevWr[0] + w[0]) * dt;
    driftZ += 0.5 * (prevWr[1] + w[1]) * dt;
    pSplash.update(t, cam, w[0], w[1], 0.016, fogCol, 0.001, dt);
    prevWr = w;
  }
  const elapsed = 0.4; // s since contact at t = 0.5 - 0.4 = 0.1
  let contactDriftX = 0, contactDriftZ = 0, pc = wRamp(0);
  for (let s = 1; s <= 6; s++) {
    const w = wRamp(s * dt);
    contactDriftX += 0.5 * (pc[0] + w[0]) * dt;
    contactDriftZ += 0.5 * (pc[1] + w[1]) * dt;
    pc = w;
  }
  const uW = pSplash.splashU.uWind.value, uR = pSplash.splashU.uWindRate.value;
  const quadX = driftX - (uW.x * elapsed - 0.5 * uR.x * elapsed * elapsed);
  const linX = driftX - uW.x * elapsed;
  assert.ok(Math.abs(quadX - contactDriftX) < 1e-3, `quadratic splash contact err=${Math.abs(quadX - contactDriftX)}`);
  assert.ok(Math.abs(quadX - contactDriftX) < Math.abs(linX - contactDriftX) * 0.05);

  // NaN / negative / Infinity dt must keep uDrift and uWindRate finite and unchanged
  const driftBefore = p.u.uDrift.value.toArray();
  const rateBefore = p.splashU.uWindRate.value.toArray();
  for (const badDt of [NaN, -0.5, Infinity]) p.update(1, cam, 3, 1, 0.016, fogCol, 0.001, badDt);
  assert.deepEqual(p.u.uDrift.value.toArray(), driftBefore);
  assert.deepEqual(p.splashU.uWindRate.value.toArray(), rateBefore);
});

test('item 1: airborne dust motes drift via integrated uOff without time-amplified velocity', () => {
  const a = new Atmosphere(new THREE.Scene());
  a.onMap('town', { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }, []);
  a.setQuality('high');
  const moteVs = a.motes.material.vertexShader;
  assert.ok(/uniform\s+vec2\s+uOff/.test(moteVs) && !moteVs.includes('wxWind.z) * uTime'), 'MOTE_VS uses uOff');
  assert.ok(a.motes.material.uniforms.uOff, 'motes exposes uOff uniform');

  setWindPreset('storm');
  const dt = 1 / 60, cam = new THREE.Vector3(0, 2, 0), sun = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color(1, 1, 1);
  const period = ATMOS.motes.radius * 2;
  let prevOff = a.motes.material.uniforms.uOff.value.toArray();
  for (let step = 1; step <= 36600; step++) {
    const speed = updateWind(dt);
    a.update(dt, (step * dt) % 600, cam, speed, 0, 1, sun, c, c, 0.01, 0.001);
    const curOff = a.motes.material.uniforms.uOff.value.toArray();
    if (step === 600 || step === 3600 || step === 18000 || step === 36000 || step === 36600) {
      const w = WIND_U.wxWind.value;
      const vx = unwrapDelta(curOff[0], prevOff[0], period) / dt;
      const vz = unwrapDelta(curOff[1], prevOff[1], period) / dt;
      assert.ok(Math.abs(vx - w.x * 0.25 * w.z) < 0.02, `step=${step} vx=${vx}`);
      assert.ok(Math.abs(vz - w.y * 0.25 * w.z) < 0.02, `step=${step} vz=${vz}`);
    }
    prevOff = curOff;
  }
  a.update(Infinity, 1, cam, 5, 0, 1, sun, c, c, 0.01, 0.001);
  assert.ok(Number.isFinite(a.motes.material.uniforms.uOff.value.x) && Number.isFinite(a.motes.material.uniforms.uOff.value.y));
});

test('item 1: flag angular phase integrates smoothly across 600 s wrap and matches shadow depth shader', () => {
  assert.ok(WIND_U.wxFlagPhase, 'WIND_U.wxFlagPhase exists');
  const flagSh = { uniforms: {}, vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>' };
  flagHook(flagSh);
  assert.equal(flagSh.uniforms.wxFlagPhase, WIND_U.wxFlagPhase);
  assert.ok(!flagSh.vertexShader.includes('wxWind.w * (6.0 + 9.0 * wxWind.z)'), 'FLAG_VS uses wxFlagPhase');
  const depthMat = flagDepth();
  const depthSh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>' };
  depthMat.onBeforeCompile(depthSh);
  assert.equal(depthSh.uniforms.wxFlagPhase, WIND_U.wxFlagPhase);
  assert.ok(depthSh.vertexShader.includes('wxFlagPhase'));

  setWindPreset('storm');
  const dt = 1 / 60, wrap = 20 * Math.PI;
  updateWind(dt);
  let prevPh = WIND_U.wxFlagPhase.value;
  let prevSp = WIND_U.wxWind.value.z;
  for (let step = 2; step <= 36600; step++) {
    updateWind(dt);
    const ph = WIND_U.wxFlagPhase.value, sp = WIND_U.wxWind.value.z;
    const dPh = unwrapDelta(ph, prevPh, wrap);
    const dPhDt = dPh / dt;
    const expectedRate = 6 + 9 * 0.5 * (prevSp + sp);
    assert.ok(dPhDt >= 5.9 && dPhDt <= 15.1, `step=${step} dPhDt=${dPhDt}`);
    assert.ok(Math.abs(dPhDt - expectedRate) < 0.05, `step=${step} dPhDt=${dPhDt} expected=${expectedRate}`);
    assert.ok(Math.abs(Math.sin(ph) - Math.sin(prevPh)) < 0.35, `sin(ph) jump at step=${step}`);
    assert.ok(Math.abs(Math.sin(ph * 1.7 + 1.2) - Math.sin(prevPh * 1.7 + 1.2)) < 0.5, `sin(1.7*ph) jump at step=${step}`);
    assert.ok(Math.abs(sp - prevSp) < 0.05, `gust speed jump at step=${step} (t=${(step * dt).toFixed(2)}s)`);
    prevPh = ph; prevSp = sp;
  }
});

// ---------------------------------------------------------------- realism package A: Item 2 (harbour water)
test('item 2: pierMaterials binds wind uniforms only on sea shader and sea GLSL preserves swell, AA and reflection', () => {
  const m = () => new THREE.MeshStandardMaterial();
  const base = { wood: m(), rubber: m(), glass: m(), lampOff: m() };
  const lib = pierMaterials(base);
  const mkShader = () => ({
    uniforms: {},
    vertexShader: '#include <common>\n#include <uv_vertex>',
    fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <opaque_fragment>',
  });
  const seaSh = mkShader();
  lib.water.onBeforeCompile(seaSh);
  assert.equal(seaSh.uniforms.wxWind, WIND_U.wxWind);
  assert.ok(WIND_U.wxSeaWind && seaSh.uniforms.wxSeaWind === WIND_U.wxSeaWind, 'sea binds wxSeaWind');
  assert.ok(WIND_U.wxSeaDrift && seaSh.uniforms.wxSeaDrift === WIND_U.wxSeaDrift, 'sea binds wxSeaDrift');
  assert.match(seaSh.fragmentShader, /uniform\s+vec4\s+wxWind,\s*wxSeaWind;/);
  assert.match(seaSh.fragmentShader, /uniform\s+vec2\s+wxSeaDrift;/);
  assert.ok(seaSh.fragmentShader.includes('seaReflection'), 'preserves reflectSurface lookup');

  const wallSh = mkShader();
  lib.wall.onBeforeCompile(wallSh);
  assert.equal(wallSh.uniforms.wxSeaWind, undefined);
  assert.equal(wallSh.uniforms.wxSeaDrift, undefined);
  assert.doesNotMatch(wallSh.fragmentShader, /wxSeaWind|wxSeaDrift/);

  assert.ok(!sea.includes('vec2 wind=vec2(.81,.59);'), 'replaces hardcoded wind vector');
  assert.ok(sea.includes('.22*longWave+.06*swell'), 'keeps authored long swell');
  assert.ok(sea.includes('fwidth(p)'), 'attenuates high-frequency components with screen footprint');
  assert.ok(sea.includes('mix(.65,1.35,wStr)'), 'scales short-wave amplitude across 0.65..1.35');
  assert.ok(sea.includes('mix(.06,-.06,wStr)'), 'shifts foam threshold by +/-0.06');
  assert.ok(sea.includes('pierWet=.78*(1.-.85*foam);') && sea.includes('pierRough=mix(.22+.14*(1.-fade),.74,foam);'));
});

test('item 2: WIND.sea smooths sea wind, phase and advective drift continuously across presets and 600 s wrap', () => {
  assert.ok(WIND.sea && WIND.sea.tau > 0, 'WIND.sea config exists');
  assert.equal(WIND.sea.ampMin, 0.65);
  assert.equal(WIND.sea.ampMax, 1.35);
  assert.equal(WIND.sea.foamDelta, 0.06);
  assert.ok(WIND_U.wxSeaWind && WIND_U.wxSeaDrift);

  const dt = 1 / 60;
  const steady = {};
  for (const k of ['fog', 'clear', 'rain', 'storm']) {
    setWindPreset(k);
    for (let i = 0; i < 60; i++) updateWind(dt);
    const sw = WIND_U.wxSeaWind.value;
    const len = Math.hypot(sw.x, sw.y);
    assert.ok(Math.abs(len - 1) < 1e-5, `${k} unit direction len=${len}`);
    assert.ok(Math.abs(sw.x - Math.cos(WIND.presets[k].dir)) < 1e-4, `${k} dirX`);
    assert.ok(Math.abs(sw.y - Math.sin(WIND.presets[k].dir)) < 1e-4, `${k} dirZ`);
    steady[k] = sw.z;
  }
  assert.ok(steady.fog < steady.clear && steady.clear < steady.rain && steady.rain < steady.storm, JSON.stringify(steady));

  setWindPreset('storm');
  updateWind(dt);
  let prevSw = WIND_U.wxSeaWind.value.toArray();
  let prevWxZ = WIND_U.wxWind.value.z;
  let prevDrift = WIND_U.wxSeaDrift.value.toArray();
  let maxSeaStep = 0, maxWindStep = 0;
  const wrapPh = 20 * Math.PI, wrapAdv = WIND.sea.advWrap;
  for (let step = 2; step <= 36600; step++) {
    updateWind(dt);
    const sw = WIND_U.wxSeaWind.value.toArray();
    const dr = WIND_U.wxSeaDrift.value.toArray();
    maxSeaStep = Math.max(maxSeaStep, Math.abs(sw[2] - prevSw[2]));
    maxWindStep = Math.max(maxWindStep, Math.abs(WIND_U.wxWind.value.z - prevWxZ));
    const dPh = unwrapDelta(sw[3], prevSw[3], wrapPh);
    assert.ok(dPh > 0 && dPh < 0.1, `step=${step} sea phase dPh=${dPh}`);
    for (const freq of [1.7, 2.1, 2.4]) {
      assert.ok(Math.abs(Math.sin(sw[3] * freq) - Math.sin(prevSw[3] * freq)) < 0.1, `sea wave freq=${freq} jump at step=${step}`);
    }
    const ddx = unwrapDelta(dr[0], prevDrift[0], wrapAdv);
    const ddz = unwrapDelta(dr[1], prevDrift[1], wrapAdv);
    const dotDir = ddx * sw[0] + ddz * sw[1];
    assert.ok(dotDir > 0, `step=${step} drift advances downwind dot=${dotDir}`);
    prevSw = sw; prevWxZ = WIND_U.wxWind.value.z; prevDrift = dr;
  }
  assert.ok(maxSeaStep < maxWindStep * 0.25, `smoothed sea wind maxStep=${maxSeaStep} raw=${maxWindStep}`);

  const swSave = WIND_U.wxSeaWind.value.toArray(), drSave = WIND_U.wxSeaDrift.value.toArray();
  for (const bad of [NaN, -1, Infinity]) updateWind(bad);
  assert.deepEqual(WIND_U.wxSeaWind.value.toArray(), swSave);
  assert.deepEqual(WIND_U.wxSeaDrift.value.toArray(), drSave);
});

// ---------------------------------------------------------------- realism package A: Item 3 (view vs body shelter)
test('item 3: stepShelter separates body and view shelter with a smooth 220 ms camera-switch transition', () => {
  assert.equal(typeof weatherMod.createShelterState, 'function', 'createShelterState exported from weather.js');
  assert.equal(typeof weatherMod.stepShelter, 'function', 'stepShelter exported from weather.js');
  const st = weatherMod.createShelterState();
  const dt = 1 / 60;
  for (let i = 0; i < 60; i++) weatherMod.stepShelter(st, dt, 1, 1, 'player');
  assert.ok(st.body > 0.99 && st.view > 0.99);

  // Switch to outdoor drone camera while body stays indoors
  weatherMod.stepShelter(st, dt, 1, 0, 'drone');
  assert.ok(st.body > 0.99 && st.view > 0.9, `no 1-frame snap on camera switch: view=${st.view}`);
  for (let i = 0; i < 6; i++) weatherMod.stepShelter(st, dt, 1, 0, 'drone');
  assert.ok(st.view > 0.3 && st.view < 0.7, `midpoint transition at ~117ms: view=${st.view}`);
  for (let i = 0; i < 8; i++) weatherMod.stepShelter(st, dt, 1, 0, 'drone');
  assert.ok(st.view < 0.02 && st.body > 0.99, `settled by 250ms: view=${st.view} body=${st.body}`);

  // Continuous drone flight into cover damps at normal rate (6 / s)
  for (let i = 0; i < 6; i++) weatherMod.stepShelter(st, dt, 1, 1, 'drone');
  assert.ok(st.view > 0.3 && st.view < 0.7, `continuous motion damps smoothly: view=${st.view}`);
  for (let i = 0; i < 40; i++) weatherMod.stepShelter(st, dt, 1, 1, 'drone');
  assert.ok(st.view > 0.98);

  // Spectator target switch triggers smooth transition
  weatherMod.stepShelter(st, dt, 1, 0, 'spectate:101');
  assert.ok(st.view > 0.9, `spectate target switch starts smooth: view=${st.view}`);
  for (let i = 0; i < 14; i++) weatherMod.stepShelter(st, dt, 1, 0, 'spectate:101');
  assert.ok(st.view < 0.02);
  weatherMod.stepShelter(st, dt, 1, 1, 'spectate:102');
  assert.ok(st.view < 0.1, `spectate 101->102 starts smooth: view=${st.view}`);
  for (let i = 0; i < 14; i++) weatherMod.stepShelter(st, dt, 1, 1, 'spectate:102');
  assert.ok(st.view > 0.98);

  // Return to sheltered player body
  weatherMod.stepShelter(st, dt, 1, 0, 'drone');
  for (let i = 0; i < 15; i++) weatherMod.stepShelter(st, dt, 1, 0, 'drone');
  weatherMod.stepShelter(st, dt, 1, 1, 'player');
  assert.ok(st.view < 0.1, `return to player starts smooth: view=${st.view}`);
  for (let i = 0; i < 15; i++) weatherMod.stepShelter(st, dt, 1, 1, 'player');
  assert.ok(st.view > 0.98 && st.body > 0.99);

  // Bad dt ignored
  const snap = { ...st };
  for (const bad of [NaN, 0, -1, Infinity]) weatherMod.stepShelter(st, bad, 0, 0, 'player');
  assert.deepEqual(st, snap);
});

test('item 3: Weather.frame uses active-view shelter in Realistic and preserves body shelter in Standard', () => {
  const cols = [box(-20, -8, -20, 20, 0, 20), box(5, 3, -3, 9, 3.2, 3)];
  const grid = buildCover({ minX: -20, maxX: 20, minZ: -20, maxZ: 20 }, cols, 0.5, 4);
  const mkRenderer = () => ({
    toneMappingExposure: 1,
    capabilities: { isWebGL2: true },
    extensions: { has: () => true },
    compile: () => {},
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    state: { buffers: { color: { setClear: () => {} } } },
    toneMapping: 0,
    xr: { enabled: false },
  });
  const runCase = ({ rules, drone, spec }) => {
    const prevWin = globalThis.window;
    globalThis.window = { innerHeight: 900 };
    try {
      const scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x808890, 0.016);
      const cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 100);
      cam.position.set(14, 1.6, 0);
      const game = {
        scene,
        vmScene: new THREE.Scene(),
        renderer: mkRenderer(),
        camera: cam,
        lighting: {
          sun: { intensity: 1, color: new THREE.Color(1, 1, 1), shadow: { intensity: 1 } },
          sunDir: new THREE.Vector3(0, 1, 0),
          grade: new THREE.Vector4(1, 1, 1, 1),
        },
        audio: { ctx: {} },
        settings: { lensFx: true },
        qualityLevel: 'high',
        paused: false,
        matchRules: rules,
        _inMatch: () => true,
        player: { eyePos: (out) => out.set(7, 1.6, 0) }, // body is indoors
        specials: { feedActive: () => drone, _holdCam: false },
        spectate: { active: spec, target: spec ? 101 : 0 },
      };
      const w = new weatherMod.Weather(game);
      w.grid = grid;
      w.base = { sunI: 1, fogC: new THREE.Color(0.5, 0.5, 0.5) };
      w.p = PRESETS.storm;
      w.expBase = 1.7;
      const soundCalls = [], thunderCalls = [], lightEyes = [], atmosShelters = [];
      w.sound = {
        update: (...a) => soundCalls.push(a),
        thunder: (...a) => thunderCalls.push(a),
        silence: () => {},
      };
      const origLights = w.lights.update.bind(w.lights);
      w.lights.update = (dt, eye, p, q) => { lightEyes.push(eye.x); return origLights(dt, eye, p, q); };
      const origAtmos = w.atmos.update.bind(w.atmos);
      w.atmos.update = (...a) => { atmosShelters.push(a[5]); return origAtmos(...a); };

      for (let i = 0; i < 30; i++) w.frame(1 / 60);
      w.thunders.push({ t: w.t, d: 0.2 });
      w.frame(1 / 60);
      return {
        w,
        soundShelter: soundCalls.at(-1)[2],
        thunderLoud: thunderCalls.at(-1)[1],
        lightEyeX: lightEyes.at(-1),
        atmosShelter: atmosShelters.at(-1),
        lensRain: w.lens.u.uRain.value,
        exposure: game.renderer.toneMappingExposure,
      };
    } finally {
      if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    }
  };

  for (const mode of [{ drone: true, spec: false }, { drone: false, spec: true }]) {
    const r = runCase({ rules: matchRules('realistic'), ...mode });
    assert.ok(r.w.bodyShelter > 0.9, `realistic bodyShelter=${r.w.bodyShelter}`);
    assert.ok(r.w.viewShelter < 0.05, `realistic viewShelter=${r.w.viewShelter}`);
    assert.equal(r.w.shelter, r.w.viewShelter);
    assert.ok(r.soundShelter < 0.05, `realistic soundShelter=${r.soundShelter}`);
    assert.ok(r.atmosShelter < 0.05, `realistic atmosShelter=${r.atmosShelter}`);
    assert.ok(r.lensRain > 0.95, `realistic lensRain=${r.lensRain}`);
    assert.ok(r.thunderLoud > 0.95, `realistic thunderLoud=${r.thunderLoud}`);
    assert.equal(r.lightEyeX, 14, 'realistic lights follow active camera');
  }

  const std = runCase({ rules: STANDARD, drone: true, spec: false });
  assert.ok(std.w.bodyShelter > 0.9, `standard bodyShelter=${std.w.bodyShelter}`);
  assert.ok(std.w.viewShelter < 0.05, `standard viewShelter=${std.w.viewShelter}`);
  assert.equal(std.w.shelter, std.w.bodyShelter);
  assert.ok(std.soundShelter > 0.9, `standard soundShelter=${std.soundShelter}`);
  assert.ok(std.atmosShelter > 0.9, `standard atmosShelter=${std.atmosShelter}`);
  assert.ok(std.lensRain < 0.1, `standard lensRain=${std.lensRain}`);
  assert.ok(std.thunderLoud < 0.4, `standard thunderLoud=${std.thunderLoud}`);
  assert.equal(std.lightEyeX, 7, 'standard lights keep body eye');
});
