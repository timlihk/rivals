// Aim / optics maths (src/aim_optics.js): fov <-> magnification, focal-length sensitivity, zoom steps,
// mil ranging, the sway + breath reducer and the first-shot spread multiplier.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OPTICS, SIGHT_IDS, adsFov, createSway, firstShotSpread, fovForMagnification, getReticle, getSight,
  holdOverMils, magnificationForFov, milsFromRange, rangeFromMils, scaledSensitivity, sensitivityScale,
  sightFov, sightMagnification, stepZoom, swayStep, swayTargetMrad,
} from '../src/aim_optics.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b} (eps ${eps})`);
const DEG = Math.PI / 180;

// run the sway reducer for a number of 60 Hz frames with one fixed input
function run(steps, input, state = createSway(), dt = 1 / 60) {
  for (let i = 0; i < steps; i++) state = swayStep(state, input, dt);
  return state;
}

test('fov <-> magnification round-trips on several base views', () => {
  for (const base of [60, 80, 103]) {
    for (const mag of [1, 1.25, 4, 6, 12]) {
      close(magnificationForFov(fovForMagnification(mag, base), base), mag, 1e-9);
    }
    close(fovForMagnification(1, base), base, 1e-12);
    // double the magnification halves tan(fov / 2)
    close(Math.tan((fovForMagnification(2, base) * DEG) / 2), Math.tan((base * DEG) / 2) / 2, 1e-12);
  }
  close(fovForMagnification(1), OPTICS.baseFovDeg, 1e-12);
  // more magnification never widens the view
  for (let mag = 1; mag < 12; mag += 0.5) assert.ok(fovForMagnification(mag + 0.5) < fovForMagnification(mag));
});

test('sensitivity scale is 1/mag at coef 1, 1 at coef 0', () => {
  for (const mag of [1, 1.25, 4, 6, 12]) close(sensitivityScale(fovForMagnification(mag)), 1 / mag, 1e-9);
  for (const fov of [30, 60, 100]) close(sensitivityScale(fov, 80, 0), 1, 1e-12);
  // partial scaling sits between no scaling and full focal-length matching
  const fov = fovForMagnification(4), part = sensitivityScale(fov, 80, 0.5);
  assert.ok(part > 1 / 4 && part < 1);
  close(scaledSensitivity(2, OPTICS.baseFovDeg), 2, 1e-12);
});

test('the same hand movement moves the crosshair the same distance on screen at any zoom', () => {
  const px = 120, radPerPx = 0.0002;
  // share of the half-screen a look of `angle` rad covers at this field of view
  const screen = (fovDeg) => Math.tan(radPerPx * px * sensitivityScale(fovDeg)) / Math.tan((fovDeg * DEG) / 2);
  const ref = screen(OPTICS.baseFovDeg);
  for (const mag of [1.25, 4, 6, 12]) {
    close(screen(fovForMagnification(mag)) / ref, 1, 1e-3);
  }
});

test('optic table: fixed and variable powers, side data present', () => {
  assert.deepEqual(SIGHT_IDS, ['iron', 'reddot', 'holo', 'prism3', 'acog', 'dmr', 'sniper']);
  assert.deepEqual(getSight('sniper').mags, [4, 8, 12]);
  assert.equal(getSight('iron').mags[0], 1.25);
  assert.equal(getSight('reddot').mags[0], 1.35);
  assert.equal(getSight('holo').mags[0], 1.5);
  assert.equal(getSight('acog').mags[0], 4);
  assert.equal(getSight('dmr').mags[0], 6);
  assert.equal(getSight('sniper').overlay, true);
  assert.equal(getSight('acog').overlay, true);
  for (const id of SIGHT_IDS) {
    const s = getSight(id);
    assert.ok(s.mags.length >= 1 && s.mags.every((m) => m >= 1), id + ' mags');
    assert.ok(s.adsTime > 0 && s.eyeRelief > 0, id + ' times / relief');
    assert.ok(s.scopeShadow >= 0 && s.scopeShadow <= 1, id + ' shadow');
    assert.equal(typeof s.overlay, 'boolean');
    assert.equal(getReticle(s.reticle).id, s.reticle);
  }
  close(getSight('sniper').eyeRelief >= getSight('iron').eyeRelief ? 1 : 0, 1);
});

test('zoom steps step and clamp at both ends', () => {
  assert.equal(stepZoom('sniper', 0, 1), 1);
  assert.equal(stepZoom('sniper', 1, 1), 2);
  assert.equal(stepZoom('sniper', 2, 1), 2, 'clamped at the top');
  assert.equal(stepZoom('sniper', 0, -1), 0, 'clamped at the bottom');
  assert.equal(stepZoom('sniper', 1, -1), 0);
  assert.equal(stepZoom('sniper', 1, 0), 1);
  assert.equal(stepZoom('iron', 0, 1), 0, 'a fixed optic has one step');
  assert.equal(sightMagnification('sniper', 1), 8);
  assert.equal(sightMagnification('sniper', 9), 12, 'out-of-range steps clamp');
  close(sightFov('sniper', 2), fovForMagnification(12), 1e-12);
  assert.ok(sightFov('sniper', 2) < sightFov('sniper', 0));
  close(adsFov('acog', 0, 0), OPTICS.baseFovDeg, 1e-12);
  close(adsFov('acog', 0, 1), sightFov('acog', 0), 1e-12);
  const half = adsFov('acog', 0, 0.5);
  assert.ok(half > sightFov('acog', 0) && half < OPTICS.baseFovDeg);
  // a partially raised 4x zoom sits at about 2.5x, not at the linear fov midpoint (a narrower view)
  close(fovForMagnification(magnificationForFov(half)), half, 1e-9);
});

test('reticle data is in mrad around the aiming point', () => {
  const r = getReticle('mildot');
  assert.equal(r.unit, 'mrad');
  for (const l of r.lines) {
    assert.ok(l.fromMrad <= l.toMrad, 'ordered stadia');
    assert.ok(Math.abs(l.atMrad) <= 9 && Math.abs(l.fromMrad) <= 9 && Math.abs(l.toMrad) <= 9);
    assert.ok(l.weight > 0);
  }
  assert.ok(r.marks.some((m) => m.xMrad === 0 && m.yMrad === 1 && m.sizeMrad > 0), 'one dot per mil');
  assert.ok(r.marks.some((m) => m.xMrad === -3 && m.yMrad === 0), 'windage dots both ways');
  const bdc = getReticle('bdc');
  assert.ok(bdc.lines.some((l) => l.axis === 'x' && l.atMrad === -4), 'stadia 4 mils below the centre');
  assert.ok(bdc.lines.every((l) => l.atMrad <= 0), 'the BDC ladder hangs below the centre');
  assert.equal(getReticle('dot').marks[0].xMrad, 0);
});

test('ranging and hold-over against hand-computed cases', () => {
  close(rangeFromMils(0.5, 2), 250);          // half a metre spanning 2 mil: 250 m
  close(rangeFromMils(1.8, 3), 600);          // standing man, 3 mil: 600 m
  close(rangeFromMils(0.75, 1.5), 500);
  close(milsFromRange(1.8, 600), 3);
  close(rangeFromMils(1.8, milsFromRange(1.8, 420)), 420);
  close(holdOverMils(1.2, 400), 3);           // 1.2 m of drop at 400 m: 3 mil up
  close(holdOverMils(0, 300), 0);
  close(holdOverMils(-0.5, 250), -2);         // still rising: hold under
  assert.ok(rangeFromMils(0.5, 4) < rangeFromMils(0.5, 2), 'a bigger target on the reticle is nearer');
});

test('sway is bounded, finite and continuous across postures', () => {
  const inputs = [
    { stance: 'stand', speed: 0, stamina: 1 },
    { stance: 'stand', speed: 5, stamina: 0.2 },
    { stance: 'prone', speed: 0, stamina: 1, holdBreath: true },
  ];
  let s = createSway(), maxJump = 0;
  for (let i = 0; i < 3000; i++) {
    const px = s.xMrad, py = s.yMrad;
    s = swayStep(s, inputs[Math.floor(i / 1000)], 1 / 60);
    for (const k of ['t', 'breathT', 'recoverT', 'ampMrad', 'xMrad', 'yMrad']) {
      assert.ok(Number.isFinite(s[k]), k + ' finite at frame ' + i);
    }
    assert.ok(Math.abs(s.xMrad) <= OPTICS.sway.maxMrad && Math.abs(s.yMrad) <= OPTICS.sway.maxMrad);
    maxJump = Math.max(maxJump, Math.abs(s.xMrad - px), Math.abs(s.yMrad - py));
  }
  // the only visible steps come from a posture switch (a big sway amplitude dropped at once), never more
  assert.ok(maxJump < 2, 'frame-to-frame jump ' + maxJump.toFixed(3) + ' mrad');
  // with a steady posture the offsets glide: the oscillator cannot move faster than amp * 2pi*frequency
  let steady = createSway(), glide = 0;
  for (let i = 0; i < 600; i++) {
    const px = steady.xMrad, py = steady.yMrad;
    steady = swayStep(steady, { stance: 'stand', stamina: 1 }, 1 / 60);
    glide = Math.max(glide, Math.abs(steady.xMrad - px), Math.abs(steady.yMrad - py));
  }
  assert.ok(glide < 0.15, 'steady frame-to-frame move ' + glide.toFixed(3) + ' mrad');
});

test('sway is smaller crouched, prone and with the breath held, larger tired or moving', () => {
  const stand = run(600, { stance: 'stand', stamina: 1 });
  const crouch = run(600, { stance: 'crouch', stamina: 1 });
  const prone = run(600, { stance: 'prone', stamina: 1 });
  assert.ok(crouch.ampMrad < stand.ampMrad * 0.75, 'crouched ' + crouch.ampMrad);
  assert.ok(prone.ampMrad < crouch.ampMrad, 'prone ' + prone.ampMrad);
  const held = run(90, { stance: 'stand', stamina: 1, holdBreath: true });
  assert.equal(held.breath, 'holding');
  assert.ok(held.ampMrad < stand.ampMrad * 0.3, 'breath held ' + held.ampMrad);
  const tired = run(600, { stance: 'stand', stamina: 0 });
  assert.ok(tired.ampMrad > stand.ampMrad * 2, 'out of stamina ' + tired.ampMrad);
  const moving = run(600, { stance: 'stand', speed: 5 });
  assert.ok(moving.ampMrad > stand.ampMrad, 'on the move ' + moving.ampMrad);
  assert.ok(swayTargetMrad({ stance: 'crouch' }) < swayTargetMrad({ stance: 'stand' }));
  assert.ok(swayTargetMrad({ stance: 'stand', stamina: 0 }) > swayTargetMrad({ stance: 'stand', stamina: 1 }));
  assert.ok(swayTargetMrad({ stance: 'stand', breath: 'holding' }) < swayTargetMrad({ stance: 'stand' }));
  assert.ok(swayTargetMrad({ stance: 'stand', breath: 'exhausted' }) > swayTargetMrad({ stance: 'stand' }));
});

test('sway is deterministic: the same state and input give the same state', () => {
  const a = run(37, { stance: 'crouch', speed: 2.5, stamina: 0.4 });
  const b = run(37, { stance: 'crouch', speed: 2.5, stamina: 0.4 });
  assert.deepEqual(a, b);
});

test('the breath holds for maxHold, exhausts, then recovers', () => {
  const hold = { stance: 'stand', holdBreath: true };
  let s = swayStep(createSway(), hold, 1 / 60);
  assert.equal(s.breath, 'holding');
  s = run(Math.round((OPTICS.breath.maxHold - 0.2) * 60), hold, s);
  assert.equal(s.breath, 'holding', 'steady until the hold runs out');
  const heldAmp = s.ampMrad;
  s = run(Math.round(0.4 * 60), hold, s);
  assert.equal(s.breath, 'exhausted', 'a full hold runs out');
  assert.ok(s.recoverT > 0 && s.recoverT <= OPTICS.breath.recoverMax);
  const afterAmp = run(60, hold, s).ampMrad;
  assert.ok(afterAmp > heldAmp, 'the aim is worse once the breath is gone');
  s = run(Math.ceil((OPTICS.breath.recoverMax + 0.1) * 60), hold, s);
  assert.equal(s.breath, 'ready');
});

test('a short hold costs a short recovery, a full one the longest', () => {
  const hold = { stance: 'stand', holdBreath: true };
  let short = run(30, hold);                    // half a second
  const shortT = swayStep(short, { stance: 'stand' }, 1 / 60).recoverT;
  let full = run(Math.round(OPTICS.breath.maxHold * 60) + 2, hold);
  const fullT = full.recoverT;
  assert.ok(shortT >= OPTICS.breath.recoverMin && shortT <= OPTICS.breath.recoverMax);
  assert.ok(fullT > shortT, `short ${shortT} full ${fullT}`);
  close(fullT, OPTICS.breath.recoverMax, 0.1);
});

test('the hold key must be released before another hold', () => {
  let s = run(Math.round((OPTICS.breath.maxHold + 0.2) * 60), { holdBreath: true });
  assert.equal(s.breath, 'exhausted');
  // keep the key down through the whole recovery: exhausted -> ready, but no new hold
  s = run(Math.ceil((OPTICS.breath.recoverMax + 0.2) * 60), { holdBreath: true }, s);
  assert.equal(s.breath, 'ready', 'recovered while the key was still down');
  s = run(10, { holdBreath: true }, s);
  assert.equal(s.breath, 'ready', 'a held key does not start a second hold');
  s = swayStep(s, { holdBreath: false }, 1 / 60);
  s = swayStep(s, { holdBreath: true }, 1 / 60);
  assert.equal(s.breath, 'holding', 'released, so it can hold again');
});

test('a corrupted sway state is healed to finite values (never NaN)', () => {
  const bad = { t: NaN, breath: 'nope', breathT: NaN, recoverT: NaN, armed: 'x', ampMrad: NaN, xMrad: NaN, yMrad: NaN };
  const s = swayStep(bad, { stance: 'stand' }, 1 / 60);
  for (const k of ['t', 'breathT', 'recoverT', 'ampMrad', 'xMrad', 'yMrad']) assert.ok(Number.isFinite(s[k]), k);
  assert.equal(s.breath, 'ready');
  // a huge dt does not blow up either
  const big = swayStep(null, { stance: 'stand' }, 10);
  for (const k of ['t', 'breathT', 'recoverT', 'ampMrad', 'xMrad', 'yMrad']) assert.ok(Number.isFinite(big[k]), k);
});

test('swayStep does not mutate its input state or input record', () => {
  const state = Object.freeze({ ...createSway(), t: 1.5, breath: 'holding', breathT: 0.4, ampMrad: 0.2, xMrad: 0.1, yMrad: -0.05 });
  const input = Object.freeze({ stance: 'crouch', speed: 2, stamina: 0.5, holdBreath: true });
  const stateCopy = JSON.stringify(state), inputCopy = JSON.stringify(input);
  const out = swayStep(state, input, 1 / 60);
  assert.equal(JSON.stringify(state), stateCopy);
  assert.equal(JSON.stringify(input), inputCopy);
  assert.notEqual(out, state);
  assert.equal(out.breath, 'holding');
});

test('first-shot spread: tighter aimed, crouched and settled, wider moving and spraying', () => {
  const settled = firstShotSpread({ ads: 1 });
  close(settled, OPTICS.spread.ads * OPTICS.spread.firstShot, 1e-12);
  close(firstShotSpread({}), OPTICS.spread.hip * OPTICS.spread.firstShot, 1e-12);
  const spray = firstShotSpread({ ads: 1, sinceLastShot: 0 });
  assert.ok(spray > settled * 2, 'a shot in a string is much wider: ' + spray);
  assert.ok(firstShotSpread({ ads: 1, speed: 5 }) > settled, 'moving is wider');
  assert.ok(firstShotSpread({ ads: 0, speed: 5 }) > firstShotSpread({ ads: 0 }), 'moving is wider at the hip');
  assert.ok(firstShotSpread({ ads: 1, stance: 'crouch' }) < settled, 'crouched is tighter');
  assert.ok(firstShotSpread({ ads: 1, stance: 'prone' }) < firstShotSpread({ ads: 1, stance: 'crouch' }));
  const mid = firstShotSpread({ ads: 0.5 });
  assert.ok(mid < firstShotSpread({ ads: 0 }) && mid > settled, 'partial ADS is in between');
  assert.ok(firstShotSpread({ ads: 1, sinceLastShot: Infinity }) === settled, 'settled is the floor in time');
  let last = Infinity;
  for (const t of [0, 0.05, 0.1, 0.2, 0.5, 1, 3, 10]) {
    const v = firstShotSpread({ ads: 1, sinceLastShot: t });
    assert.ok(v <= last + 1e-12, 'monotone in time since the last shot');
    last = v;
  }
  assert.ok(firstShotSpread({ ads: 1, speed: 99, sinceLastShot: 0 }) >= OPTICS.spread.min);
});

test('non-finite and out-of-range input is rejected', () => {
  assert.throws(() => fovForMagnification(NaN), TypeError);
  assert.throws(() => fovForMagnification(0), RangeError);
  assert.throws(() => fovForMagnification(4, Infinity), TypeError);
  assert.throws(() => fovForMagnification(4, 180), RangeError);
  assert.throws(() => magnificationForFov(NaN), TypeError);
  assert.throws(() => magnificationForFov(-10), RangeError);
  assert.throws(() => sensitivityScale(Infinity), TypeError);
  assert.throws(() => scaledSensitivity(NaN, 80), TypeError);
  assert.throws(() => rangeFromMils(0.5, 0), RangeError);
  assert.throws(() => rangeFromMils(NaN, 2), TypeError);
  assert.throws(() => milsFromRange(1.8, Infinity), TypeError);
  assert.throws(() => holdOverMils(1, NaN), TypeError);
  assert.throws(() => swayStep(createSway(), {}, NaN), TypeError);
  assert.throws(() => swayStep(createSway(), {}, -1), RangeError);
  assert.throws(() => swayStep(createSway(), { speed: NaN }, 1 / 60), TypeError);
  assert.throws(() => swayStep(createSway(), { stamina: Infinity }, 1 / 60), TypeError);
  assert.throws(() => swayStep(createSway(), { stance: 'swimming' }, 1 / 60), RangeError);
  assert.throws(() => swayTargetMrad({ speed: NaN }), TypeError);
  assert.throws(() => firstShotSpread({ ads: NaN }), TypeError);
  assert.throws(() => firstShotSpread({ sinceLastShot: NaN }), TypeError);
  assert.throws(() => getSight('nope'), RangeError);
  assert.throws(() => getReticle('nope'), RangeError);
  assert.throws(() => stepZoom('sniper', NaN, 1), TypeError);
});
