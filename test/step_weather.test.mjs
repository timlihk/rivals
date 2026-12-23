// Footstep variation and weather, rendered offline from the same synthesis the
// page plays (tools/step_render.mjs). Loudness of the original nine surfaces is
// compared to the pre-change 4-seed average, in dB under the own rifle shot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { renderStep, STEP_SR } from '../tools/step_render.mjs';
import { measureStep, powerSpectrum } from '../tools/footstep-metrics.mjs';
import { stepPart, stepSurface } from '../src/audio_synth_steps.js';
import { step } from '../src/audio_events.js';
import { colourStep } from '../src/step_colour.js';
import { stepClimate, puddleAt, resolveGait, landScale } from '../src/step_climate.js';
import { townFoot, hkFoot, schoolRoadFoot, schoolRoadRects } from '../src/step_ground.js';
import { STEP_ACTIONS, STEP_WEATHER, STEP_VARIANTS } from '../src/config_steps.js';
import { MIX, STEPS, GUNS_AUDIO } from '../src/config_audio.js';
import { rng } from '../src/audio_dsp.js';

const SR = STEP_SR;
const shot = 20 * Math.log10((GUNS_AUDIO.ar.body + 1 + 1) * MIX.sfx);

function hf(x) {
  const { pw, hz } = powerSpectrum(x, SR, 1024, Math.round(SR * 0.015), Math.round(SR * 0.065));
  let s = 0;
  for (let k = 1; k < pw.length; k++) if (k * hz >= 3000) s += pw[k];
  return s;
}

function specDist(a, b) {
  const A = powerSpectrum(a, SR, 1024).pw, B = powerSpectrum(b, SR, 1024).pw;
  let sa = 0, sb = 0;
  for (let k = 1; k < A.length; k++) { sa += A[k]; sb += B[k]; }
  let d = 0;
  for (let k = 1; k < A.length; k++) d += Math.abs(A[k] / sa - B[k] / sb);
  return d / 2;
}

const dry = (surface, variant, seed) => renderStep({ surface, variant, seed });
const wetAt = (x, z) => stepClimate({ wet: 1, snow: 0, shelter: 0, x, z, puddles: 1 });
const snowAt = (snow, shelter = 0) => stepClimate({ wet: 0, snow, shelter, x: 2, z: 5, puddles: 0 });

test('consecutive steps differ in spectrum and stay within 1.5 dB', () => {
  for (const surface of ['concrete', 'wood', 'metal', 'grass', 'asphalt']) {
    let prev = null, prevDb = 0;
    for (let i = 0; i < STEP_VARIANTS.length; i++) {
      const x = dry(surface, i, 11 + i * 17);
      const db = measureStep(x, SR).rms100Db;
      if (prev) {
        const d = specDist(prev, x);
        assert.ok(d > 0.12, `${surface} step ${i} distance ${d.toFixed(3)}`);
        assert.ok(Math.abs(db - prevDb) < 1.5, `${surface} step ${i} ${db.toFixed(2)} vs ${prevDb.toFixed(2)}`);
      }
      prev = x; prevDb = db;
    }
  }
});

test('snow is duller and longer, rain adds splash, shelter stays dry', () => {
  assert.equal(puddleAt(-30, -29.3), 1);
  const shed = stepClimate({ wet: 1, snow: 0, shelter: 1, x: -30, z: -29.3, puddles: 1 });
  assert.deepEqual(shed, { wet: 0, snow: 0, thin: 0, puddle: 0 });
  for (const surface of ['concrete', 'metal', 'wood', 'grass']) {
    const x = dry(surface, 0, 11);
    const plain = measureStep(x, SR);
    assert.equal(colourStep(x, SR, shed, surface, false), x, surface + ' shelter');
    const deep = measureStep(renderStep({ surface, seed: 11, climate: snowAt(1) }), SR);
    const half = measureStep(renderStep({ surface, seed: 11, climate: snowAt(0.5) }), SR);
    const thin = measureStep(renderStep({ surface, seed: 11, climate: snowAt(0.85, 1) }), SR);
    assert.ok(deep.centroidHz < plain.centroidHz - 150, `${surface} snow centroid ${deep.centroidHz} vs ${plain.centroidHz}`);
    assert.ok(deep.t20Ms > plain.t20Ms + 40, `${surface} snow T20 ${deep.t20Ms} vs ${plain.t20Ms}`);
    assert.ok(half.centroidHz > deep.centroidHz + 30 && half.centroidHz < plain.centroidHz - 30, `${surface} half snow ${half.centroidHz}`);
    assert.ok(Math.abs(deep.rms100Db - plain.rms100Db) < 1, `${surface} snow level ${deep.rms100Db - plain.rms100Db}`);
    assert.ok(thin.centroidHz > deep.centroidHz + 80, `${surface} thin snow ${thin.centroidHz} vs deep ${deep.centroidHz}`);
  }
  const hard = dry('concrete', 0, 11);
  const puddle = renderStep({ surface: 'concrete', seed: 11, climate: wetAt(-30, -29.3) });
  const damp = renderStep({ surface: 'concrete', seed: 11, climate: wetAt(2, 5) });
  const hfDry = hf(hard), hfP = hf(puddle), hf0 = hf(damp);
  assert.ok(hfP > hfDry * 1.4, `puddle splash ${ (hfP / hfDry).toFixed(2) }`);
  assert.ok(hf0 > hfDry * 1.08, `wet splash ${ (hf0 / hfDry).toFixed(2) }`);
  assert.ok(hfP > hf0, 'a puddle splashes more than wet ground');
  const wetDb = measureStep(puddle, SR).rms100Db - measureStep(hard, SR).rms100Db;
  assert.ok(Math.abs(wetDb) < 1, `wet level ${wetDb.toFixed(2)} dB`);
});

test('snow covers the steel stair ring; a dry stair still rings', () => {
  const x = dry('metal', 0, 11);
  const ring = renderStep({ surface: 'metal', seed: 11, stair: true, climate: { wet: 0, snow: 0, thin: 0, puddle: 0 } });
  assert.ok(specDist(x, ring) > 0.01, 'dry stair adds a ring');
  assert.ok(Math.abs(measureStep(ring, SR).rms100Db - measureStep(x, SR).rms100Db) < 1);
  const covered = snowAt(1);
  const a = renderStep({ surface: 'metal', seed: 11, climate: covered, stair: true });
  const b = renderStep({ surface: 'metal', seed: 11, climate: covered, stair: false });
  let d = 0;
  for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
  assert.equal(d, 0, 'deep snow plays no stair ring');
});

test('weather eases toward the preset instead of switching in one frame', () => {
  let w = 0;
  const dt = 1 / 60, k = 1 - Math.exp(-STEP_WEATHER.follow * dt);
  w += (1 - w) * k;
  assert.ok(w < 0.05, 'one frame ' + w);
  for (let i = 0; i < 180; i++) w += (1 - w) * k;
  assert.ok(w > 0.95, 'three seconds ' + w);
});

test('gaits: direction, first step, scuff, turn, landing scale', () => {
  assert.equal(resolveGait(false, true, { fromRest: true, vx: 4, vz: 0, yaw: 0 }), 'crouch');
  assert.equal(resolveGait(true, false, { fromRest: true }), 'sprint');
  assert.equal(resolveGait(false, false, { scuff: true }), 'scuff');
  assert.equal(resolveGait(false, false, { turn: true }), 'turn');
  assert.equal(resolveGait(false, false, { fromRest: true, vx: 0, vz: -2, yaw: 0 }), 'first');
  assert.equal(resolveGait(false, false, { vx: 3, vz: 0, yaw: 0 }), 'strafe');
  assert.equal(resolveGait(false, false, { vx: 0, vz: 2, yaw: 0 }), 'back');
  assert.equal(resolveGait(false, false, null), 'walk');
  assert.equal(landScale(6), 1);
  assert.equal(landScale(3), 0.75);
  assert.equal(landScale(12), 1.35);
  assert.ok(STEP_ACTIONS.scuff.gain < STEP_ACTIONS.walk.gain);
  assert.ok(STEP_ACTIONS.turn.gain < STEP_ACTIONS.scuff.gain);
  const calls = [];
  let s = 7;
  const sys = {
    calls, live: () => true,
    rnd: () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; },
    ctx: { currentTime: 0 }, wet: 0, snow: 0,
    world: { map: { ground: 'gravel' }, indoor: 0, place() {} },
    voices: { hrtf: false, open: () => ({ o: {} }), layer: (v, buf, gain) => calls.push({ buf, gain }) },
    bank: { step: (surf, part, i) => ({ surf, part, i }), gear: (i) => ({ part: 'gear', i }) },
  };
  step(sys, { x: 0, y: 0, z: 0 }, 'walk', '', '', 'own', 1, 0, { vx: 3, vz: 0, yaw: 0 });
  assert.equal(calls.find((c) => c.buf.part === 'heel').gain, STEP_ACTIONS.strafe.heel);
});

// Ground the five maps actually walk on, and the foot tag that names the step.
// Bullet surfaces stay as they were; only the foot changes the sound.
const GROUND = [
  ['pier deck', 'wood', 'wood', '', 'wood'],
  ['pier steel', 'metal', 'steel', '', 'metal'],
  ['pier stone', 'concrete', 'stone', '', 'flags'],
  ['town setts', 'concrete', 'concrete', 'setts', 'setts'],
  ['town flags', 'concrete', 'concrete', 'flags', 'flags'],
  ['hk asphalt', 'concrete', 'concrete', 'asphalt', 'asphalt'],
  ['hk flags', 'concrete', 'concrete', 'flags', 'flags'],
  ['namwai road', 'asphalt', 'asphalt', 'asphalt', 'asphalt'],
  ['namwai lane', 'concrete', 'concrete', 'flags', 'flags'],
  ['namwai yard', 'gravel', 'gravel', 'gravel', 'gravel'],
  ['namwai water', 'concrete', 'concrete', 'water', 'water'],
  ['namwai earth', 'grass', 'grass', 'grass', 'grass'],
  ['school terrace', 'concrete', 'concrete', '', 'concrete'],
  ['school road', 'concrete', 'concrete', 'asphalt', 'asphalt'],
  ['school pool', 'concrete', 'concrete', 'tile', 'tile'],
  ['school gallery', 'concrete', 'concrete', 'interior', 'interior'],
  ['school planter', 'concrete', 'concrete', 'earth', 'earth'],
  ['school grass', 'concrete', 'concrete', 'grass', 'grass'],
];

test('every mapped ground resolves to a step, and the old tag rules hold', () => {
  for (const [name, material, tag, foot, want] of GROUND) {
    assert.equal(stepSurface(material, tag, foot), want, name);
  }
  assert.equal(stepSurface('concrete', 'concrete', townFoot(0, 0)), 'setts');
  assert.equal(stepSurface('concrete', 'concrete', townFoot(0, 30)), 'flags');
  assert.equal(stepSurface('concrete', 'concrete', hkFoot(0, 30)), 'asphalt');
  assert.equal(stepSurface('concrete', 'concrete', hkFoot(10, 0)), 'flags');
  const road = schoolRoadRects()[0];
  const mx = (road[0] + road[1]) / 2, mz = (road[2] + road[3]) / 2;
  assert.equal(stepSurface('concrete', 'concrete', schoolRoadFoot(mx, mz)), 'asphalt');
  assert.equal(stepSurface('concrete', 'concrete', schoolRoadFoot(0, 0)), 'concrete');
  assert.equal(stepSurface('dirt', 'sand'), 'sand');
  assert.equal(stepSurface('dirt', 'gravel'), 'gravel');
  assert.equal(stepSurface('dirt', 'dirt'), 'gravel');
  assert.equal(stepSurface('metal', 'steel'), 'metal');
  assert.equal(stepSurface('wood', ''), 'wood');
  assert.equal(stepSurface('', 'water'), 'water');
  assert.equal(stepSurface('flesh', 'flesh'), 'concrete');
  assert.equal(stepSurface('dirt', 'grass'), 'grass');
});

// 4-seed average, variant 0, dB under the own rifle shot. Frozen from the
// synthesis before weather colour. Variant 0 is still that buffer.
const OLD = {
  walk: { concrete: -41.06, gravel: -41.43, sand: -39.16, grass: -39.38, wood: -40.73, metal: -38.66, water: -38.06, rubber: -40.86, glass: -41.61 },
  sprint: { concrete: -34.91, gravel: -35.43, sand: -33.28, grass: -33.43, wood: -34.28, metal: -32.63, water: -32.01, rubber: -35.38, glass: -35.43 },
  crouch: { concrete: -49.47, gravel: -49.70, sand: -47.17, grass: -47.52, wood: -49.07, metal: -46.97, water: -46.35, rubber: -48.95, glass: -50.10 },
  land: { concrete: -35.86, gravel: -36.26, sand: -33.69, grass: -34.04, wood: -35.31, metal: -33.56, water: -32.66, rubber: -35.66, glass: -36.34 },
};

test('original surfaces stay within 1 dB of the old loudness, per gait', () => {
  for (const [action, table] of Object.entries(OLD)) {
    const A = STEP_ACTIONS[action];
    for (const [surface, was] of Object.entries(table)) {
      let r = 0;
      for (let v = 0; v < 4; v++) r += measureStep(renderStep({ surface, action, seed: 11 + v }), SR).rms100Db / 4;
      const d = r + 20 * Math.log10(A.gain * STEPS.own * MIX.sfx) - shot;
      assert.ok(Math.abs(d - was) < 1, `${action} ${surface}: ${d.toFixed(2)} vs ${was}`);
    }
  }
});

test('variant 0 of the original nine surfaces is unchanged', () => {
  // Sums, not a byte hash: Math.sin and friends differ in the last bit between
  // Node versions, so a hash of the float buffers only holds on one machine.
  const nine = ['concrete', 'gravel', 'sand', 'grass', 'wood', 'metal', 'water', 'rubber', 'glass'];
  const got = nine.map((s) => {
    let sum = 0, energy = 0;
    for (const part of ['heel', 'toe', 'land']) {
      for (let v = 0; v < 4; v++) {
        const seed = 11 + v + (part === 'toe' ? 80 : part === 'land' ? 200 : 0);
        const x = stepPart(SR, rng(seed), s, part, 0);
        for (let i = 0; i < x.length; i++) { sum += Math.abs(x[i]) * ((i % 7) + 1); energy += x[i] * x[i]; }
      }
    }
    return [sum, energy];
  });
  const want = [[10173.842810107026,575.4555534403095],
    [12255.640420368221,541.9979606650558],
    [17087.15857402722,940.8970943322879],
    [16134.819180607345,864.2307581394016],
    [12051.767678259961,640.2128756761814],
    [15621.208171878758,982.5165615051822],
    [24759.776897108444,1292.26473094075],
    [12150.880391438986,587.2405514072026],
    [9742.281321232957,519.5733320328915]];
  got.forEach(([sum, energy], i) => {
    assert.ok(Math.abs(sum - want[i][0]) <= 1e-6 * want[i][0], `${nine[i]} weighted sum ${sum} vs ${want[i][0]}`);
    assert.ok(Math.abs(energy - want[i][1]) <= 1e-6 * want[i][1], `${nine[i]} energy ${energy} vs ${want[i][1]}`);
  });
});
