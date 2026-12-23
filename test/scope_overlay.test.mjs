// Scope overlay maths (src/scope_overlay_math.js): the eye-box / scope-shadow model, reticle-image parallax,
// the ADS blend, the illuminated/etched look and the guarantees the renderer relies on - every uniform is a
// finite, bounded number for any input the game can hand it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCOPE_CFG, SCOPE_TIERS, SCOPE_TIER_IDS, adsTransition, etchLook, illumBrightness, nextGunHidden,
  parallaxOffset, pupilRadius, reticleUniforms, scopeState, scopeTier, scopeUniforms, shadowOffset,
} from '../src/scope_overlay_math.js';
import { scopeFragment } from '../src/scope_overlay_shaders.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);

// deterministic pseudo-random input, so a failure is reproducible
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NON_NUMERIC = new Set(['hasBlur', 'tier']); // flags and ids that legitimately ride along in the state
const finiteDeep = (obj, path = '') => {
  for (const [k, v] of Object.entries(obj)) {
    if (NON_NUMERIC.has(k)) continue;
    if (Array.isArray(v)) v.forEach((x, i) => assert.ok(Number.isFinite(x), path + k + '[' + i + '] = ' + x));
    else if (v && typeof v === 'object') finiteDeep(v, path + k + '.');
    else assert.ok(Number.isFinite(v), path + k + ' = ' + v);
  }
};

test('the scope shadow follows the sway, opposite to it, and stays bounded', () => {
  const max = SCOPE_CFG.shadow.maxFrac;
  close(shadowOffset({ xMrad: 0, yMrad: 0 }).len, 0, 0);
  const right = shadowOffset({ xMrad: 2, yMrad: 0 });
  close(right.x, -2 * SCOPE_CFG.shadow.perMrad, 1e-12); // aim drifts right: shadow slides left
  assert.ok(right.x < 0);
  const up = shadowOffset({ xMrad: 0, yMrad: 2 });
  close(up.y, -2 * SCOPE_CFG.shadow.perMrad, 1e-12);
  // a still hold already shows a crescent, and walking saturates it
  const still = shadowOffset({ xMrad: 1.6, yMrad: 0 }).len;
  assert.ok(still > 0.03 && still < 0.12, 'standing sway offsets the pupil by ' + still.toFixed(3));
  assert.ok(shadowOffset({ xMrad: 12, yMrad: 0 }).len > 0.28, 'a run closes most of the eye box');
  // monotone until it saturates, and never past maxFrac on either axis or on the length
  let prev = 0;
  for (let m = 0; m <= 200; m += 0.5) {
    for (const s of [{ xMrad: m, yMrad: 0 }, { xMrad: 0, yMrad: m }, { xMrad: m, yMrad: m }, { xMrad: -m, yMrad: m * 0.3 }]) {
      const o = shadowOffset(s);
      assert.ok(Math.abs(o.x) <= max + 1e-12 && Math.abs(o.y) <= max + 1e-12);
      assert.ok(o.len <= max + 1e-12, 'len ' + o.len);
      close(o.len, Math.hypot(o.x, o.y), 1e-12);
    }
    const l = shadowOffset({ xMrad: m, yMrad: 0 }).len;
    assert.ok(l >= prev - 1e-12);
    prev = l;
  }
  close(prev, max, 0); // a wild sway saturates instead of closing the scope
  // garbage in, still bounded and finite
  for (const bad of [undefined, null, {}, { xMrad: NaN, yMrad: Infinity }, { xMrad: 1e9, yMrad: -1e9 }]) {
    const o = shadowOffset(bad);
    assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.len));
    assert.ok(o.len <= max + 1e-12);
  }
  // a red dot (eyeBox 0) has no tube shadow at all, whatever the sway does
  const dot = scopeState({ sway: { xMrad: 30, yMrad: -30 }, eyeBox: 0, ads: 1 });
  close(dot.shadowX, 0, 0); close(dot.shadowY, 0, 0); close(dot.pupil, 1, 0);
});

test('the exit pupil shrinks with the offset and never collapses', () => {
  close(pupilRadius(0), 1, 0);
  close(pupilRadius(SCOPE_CFG.shadow.maxFrac), 1 - SCOPE_CFG.shadow.shrink, 1e-12);
  let prev = 1;
  for (let l = 0; l <= SCOPE_CFG.shadow.maxFrac; l += 0.01) {
    const p = pupilRadius(l);
    assert.ok(p <= prev + 1e-12 && p > 0.4 && p <= 1);
    prev = p;
  }
  close(pupilRadius(1e9), 1 - SCOPE_CFG.shadow.shrink, 1e-12);
  assert.ok(Number.isFinite(pupilRadius(NaN)));
});

test('parallax is 0 for a still aim, symmetric, bounded', () => {
  const max = SCOPE_CFG.parallax.maxFrac;
  close(parallaxOffset(0).x, 0, 0);
  close(parallaxOffset(120).x, -parallaxOffset(-120).x, 0);
  for (const r of [-1e9, -300, -1, 0, 1, 300, 1e9, NaN, undefined]) {
    const p = parallaxOffset(r);
    assert.ok(Math.abs(p.x) <= max + 1e-12 && Number.isFinite(p.x) && Number.isFinite(p.y));
  }
  close(parallaxOffset(1e9).x, max, 0);
});

test('the ADS ramp: monotone, no pop, reticle before tube', () => {
  let prev = { scopeAlpha: 0, reticleAlpha: 0 };
  for (let a = 0; a <= 1.0001; a += 0.01) {
    const t = adsTransition(a);
    assert.ok(t.scopeAlpha >= prev.scopeAlpha - 1e-12 && t.scopeAlpha <= 1);
    assert.ok(t.reticleAlpha >= prev.reticleAlpha - 1e-12 && t.reticleAlpha <= 1);
    prev = t;
  }
  close(adsTransition(0).scopeAlpha, 0, 0);
  close(adsTransition(SCOPE_CFG.ads.scopeIn).scopeAlpha, 0, 1e-12);
  close(adsTransition(SCOPE_CFG.ads.scopeFull).scopeAlpha, 1, 1e-12);
  close(adsTransition(1).reticleAlpha, 1, 1e-12);
  // the reticle is already up when the tube starts to close, so the eye never loses the aim point
  assert.ok(adsTransition(SCOPE_CFG.ads.scopeIn + 0.01).reticleAlpha > 0.6);
  close(adsTransition(-3).ads, 0, 0);
  close(adsTransition(9).ads, 1, 0);
  close(adsTransition(NaN).ads, 0, 0);
  close(adsTransition(0.5).fovRamp, 0.5, 0);
});

test('the first-person gun hides behind black, with hysteresis', () => {
  assert.equal(nextGunHidden(0.5, false), false);
  assert.equal(nextGunHidden(SCOPE_CFG.ads.gunHide, false), true);
  // between the thresholds the decision is sticky: no flicker on a 1-frame wobble
  assert.equal(nextGunHidden(0.92, true), true);
  assert.equal(nextGunHidden(0.92, false), false);
  assert.equal(nextGunHidden(SCOPE_CFG.ads.gunShow - 1e-9, true), false);
  for (let a = 0; a <= 1; a += 0.002) {
    const hidden = nextGunHidden(a, false);
    assert.equal(nextGunHidden(a, hidden), hidden);
  }
});

test('luminance drives the dot brightness and the etch lift, both bounded', () => {
  close(illumBrightness(0), SCOPE_CFG.illum.min, 0);
  close(illumBrightness(1), SCOPE_CFG.illum.max, 1e-12);
  let prev = 0;
  for (let l = 0; l <= 1; l += 0.05) {
    const b = illumBrightness(l);
    assert.ok(b >= prev - 1e-12 && b >= SCOPE_CFG.illum.min && b <= SCOPE_CFG.illum.max);
    prev = b;
  }
  assert.ok(illumBrightness(NaN) > 0);
  const day = etchLook(1), night = etchLook(0);
  // an etched stadia is never pure black: a small grey lift keeps it visible against a dark scene too
  assert.ok(day.lift >= 0.05 && day.lift <= 0.12, 'daylight etch lift ' + day.lift);
  assert.ok(night.lift > day.lift * 2 && night.lift <= 0.35, 'night etch lift ' + night.lift);
  assert.ok(day.darken > 0.8 && day.darken <= 1);
});

test('scopeState heals anything the game can throw at it', () => {
  const bad = [
    undefined, null, {}, { ads: NaN }, { sway: null }, { sway: { xMrad: NaN, yMrad: 'x' } },
    { ads: Infinity, luma: -Infinity, rateMrad: NaN, blur: 1e9, illumGain: NaN, eyeBox: 7 },
    { ads: 0.5, luma: 'bright', tier: 'ultra', lensRadius: 0 },
  ];
  for (const b of bad) {
    const st = scopeState(b);
    finiteDeep(st);
    assert.ok(st.ads >= 0 && st.ads <= 1);
    assert.ok(st.luma >= 0 && st.luma <= 1);
    assert.ok(Math.abs(st.shadowX) <= SCOPE_CFG.shadow.maxFrac && Math.abs(st.shadowY) <= SCOPE_CFG.shadow.maxFrac);
    assert.ok(st.pupil > 0.4 && st.pupil <= 1);
    assert.ok(st.lensRadius > 0.05 && st.lensRadius <= 3);
    assert.ok(st.peripheryDark >= 0 && st.peripheryDark <= 1);
    assert.ok(SCOPE_TIER_IDS.includes(st.tier));
    finiteDeep(scopeUniforms(st, st.tier));
    finiteDeep(reticleUniforms(st));
  }
  const st = scopeState({ ads: 0.5, luma: 0.1, eyeBox: 1, lensRadius: 0.3 });
  close(st.scopeAlpha, adsTransition(0.5).scopeAlpha, 0);
  close(st.illumGain, illumBrightness(0.1), 1e-12);
  close(st.lensRadius, 0.3, 0);
});

test('uniforms are finite and in range across a random sweep', () => {
  const rand = rng(0x5c0de);
  for (let i = 0; i < 400; i++) {
    const f = {
      ads: rand() * 1.4 - 0.2,
      sway: { xMrad: (rand() - 0.5) * 200, yMrad: (rand() - 0.5) * 200 },
      rateMrad: (rand() - 0.5) * 4000,
      luma: rand() * 1.2 - 0.1,
      blur: rand() * 0.02,
      illumGain: rand() * 3,
      eyeBox: rand(),
      lensRadius: 0.1 + rand(),
      peripheryDark: rand(),
      tier: SCOPE_TIER_IDS[Math.floor(rand() * 3)],
    };
    const st = scopeState(f);
    const u = scopeUniforms(st, f.tier);
    finiteDeep(u);
    assert.ok(Math.abs(u.shadow[0]) <= SCOPE_CFG.shadow.maxFrac + 1e-12);
    assert.ok(Math.abs(u.shadow[1]) <= SCOPE_CFG.shadow.maxFrac + 1e-12);
    assert.ok(Math.abs(u.parallax[0]) <= SCOPE_CFG.parallax.maxFrac + 1e-12);
    assert.ok(u.pupil > 0.4 && u.pupil <= 1);
    assert.ok(u.alpha >= 0 && u.alpha <= 1);
    assert.ok(u.radius > 0.05 && u.radius <= 3);
    assert.ok(u.edgeSoft > 0 && u.dirt >= 0 && u.blur >= 0);
    assert.ok(u.tint.every((c) => c > 0 && c <= 1));
    const r = reticleUniforms(st);
    finiteDeep(r);
    assert.ok(r.alpha >= 0 && r.alpha <= 1 && r.illumGain >= 0 && r.illumGain <= 8);
    assert.ok(r.etchLift >= 0 && r.etchLift <= 1 && r.etchDarken >= 0 && r.etchDarken <= 1);
  }
});

test('tiers: lens maths off on low, everything on high', () => {
  for (const id of SCOPE_TIER_IDS) {
    const t = scopeTier(id);
    assert.ok(t.edgeSoft > 0 && t.rim >= 0 && t.peripheryDark > 0 && t.peripheryDark < 1 && t.tubeDark >= 0);
    assert.notEqual(t, SCOPE_TIERS[id], 'scopeTier returns a copy');
  }
  const low = scopeTier('low');
  assert.equal(low.ca, 0, 'no chromatic fringe on low');
  assert.equal(low.distort, 0, 'no barrel distortion on low');
  assert.equal(low.dirt, 0, 'no coating/dust on low');
  assert.equal(low.blur, 0, 'no periphery blur on low');
  const high = scopeTier('high');
  assert.ok(high.ca > 0 && high.distort > 0 && high.dirt > 0 && high.blur > 0 && high.steps >= 5);
  assert.ok(high.ca > scopeTier('medium').ca);
  assert.throws(() => scopeTier('ultra'), RangeError);
  const st = scopeState({ tier: 'low' });
  const u = scopeUniforms(st, 'low');
  assert.deepEqual([u.ca, u.distort, u.dirt, u.blur], [0, 0, 0, 0]);
  assert.throws(() => scopeState({ tier: 'nope' }) && scopeUniforms(scopeState({}), 'nope'), RangeError);
});

test('the frame path writes into pre-allocated objects (no per-frame allocation)', () => {
  const out = {}, scratch = { ads: {}, shadow: {}, parallax: {}, etch: {} };
  const uni = { shadow: [0, 0], parallax: [0, 0], tint: [0, 0, 0] };
  const ret = {};
  const a = scopeState({ ads: 0.5, sway: { xMrad: 3, yMrad: 1 } }, out, scratch);
  const b = scopeState({ ads: 0.9, sway: { xMrad: -12, yMrad: 4 }, luma: 0.1 }, out, scratch);
  assert.equal(a, out, 'scopeState reuses its output object');
  assert.equal(b, out);
  assert.equal(a, b);
  close(out.ads, 0.9, 0);
  const u1 = scopeUniforms(out, 'high', uni);
  const u2 = scopeUniforms(out, 'low', uni);
  assert.equal(u1, uni);
  assert.equal(u2, uni);
  assert.equal(u1.shadow, u2.shadow, 'the arrays are written in place, not replaced');
  assert.equal(scopeUniforms(out, 'high').shadow.length, 2, 'and it still allocates when asked to');
  const r1 = reticleUniforms(out, ret), r2 = reticleUniforms(out, ret);
  assert.equal(r1, ret);
  assert.equal(r2, ret);
  finiteDeep(out);
  finiteDeep(uni);
  finiteDeep(ret);
  // the scratch results are the same objects every frame
  const s1 = scratch.shadow, p1 = scratch.parallax;
  scopeState({ sway: { xMrad: 1, yMrad: 1 } }, out, scratch);
  assert.equal(scratch.shadow, s1);
  assert.equal(scratch.parallax, p1);
});

test('every tier has its own precompiled shader source', () => {
  assert.throws(() => scopeFragment('nope'), Error);
  const seen = [];
  for (const id of SCOPE_TIER_IDS) {
    const src = scopeFragment(id);
    assert.ok(src.includes('#define QUALITY ' + (id === 'low' ? 0 : id === 'medium' ? 1 : 2)));
    assert.ok(src.includes('texture2D(tScene'), 'samples the frame');
    assert.ok(src.includes('uShadow') && src.includes('uPupil'), 'has the eye-box shadow');
    assert.ok(src.includes('gl_FragColor'));
    seen.push(src);
  }
  assert.equal(new Set(seen).size, 3, 'the three tiers compile different programs');
});
