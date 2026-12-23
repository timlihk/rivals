// Tests for Item 7 (Tier F, OFF by default): time-based touch look acceleration.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createInputHarness, runControllerScenario, firstTraceDiff } from './helpers/movement_replay.mjs';

const { TOUCH, MOBILE } = await import('../src/config_touch.js');
const { Player } = await import('../src/player.js');
const { Physics } = await import('../src/physics.js');
const touchLookMod = await import('../src/touch_look.js');

const RAD2DEG = 180 / Math.PI;
const FLOOR = { minX: -120, minY: -1, minZ: -120, maxX: 120, maxY: 0, maxZ: 120, surface: 'stone' };
const SETTINGS = { fov: 80, sens: 1, invertY: false, autoLean: false, autoVault: false };
const noop = () => {};

function runSwipe(hz, acceleration, intervalsMs = null) {
  const dt = 1 / hz;
  const h = createInputHarness({ touch: true, touchPrefs: { acceleration } });
  try {
    const game = {
      physics: new Physics([FLOOR]),
      map: null,
      time: 0,
      state: 'live',
      audio: { jump: noop, land: noop, step: noop, tone: noop },
      noise: noop,
      onPlayerHurt: noop,
      onPlayerDeath: noop,
    };
    const p = new Player(game);
    p.reset(0, 0, 0, 0);
    for (let i = 0; i < Math.ceil(hz * 0.2); i++) {
      game.time += dt;
      p.update(dt, h.input, SETTINGS);
      h.input.endFrame();
    }
    const y0 = p.yaw;
    const lx = 700, ly = 250;
    h.touchStart(2, lx, ly);
    if (intervalsMs) {
      let cx = lx;
      for (const stepMs of intervalsMs) {
        h.advanceMs(stepMs);
        cx += 150 * (stepMs / 100);
        h.touchMove(2, cx, ly);
      }
      h.touchEnd(2, cx, ly);
    } else {
      const n = Math.round(0.1 * hz);
      const stepMs = 100 / n;
      for (let i = 1; i <= n; i++) {
        h.advanceMs(stepMs);
        h.touchMove(2, lx + (150 * i) / n, ly);
      }
      h.touchEnd(2, lx + 150, ly);
    }
    const rawDeg = h.input.mdx * 0.0021 * RAD2DEG;
    for (let i = 0; i < Math.ceil(hz * 0.5); i++) {
      game.time += dt;
      p.update(dt, h.input, SETTINGS);
      h.input.endFrame();
    }
    const settledDeg = Math.abs(p.yaw - y0) * RAD2DEG;
    return { rawDeg, settledDeg };
  } finally {
    h.restore();
  }
}

test('touch acceleration defaults to OFF in MOBILE.prefs', () => {
  assert.equal(MOBILE.prefs.acceleration, false);
});

test('150 px / 100 ms swipe with acceleration ON converges across 30/60/120 Hz (< 1 deg spread)', () => {
  const r30 = runSwipe(30, true);
  const r60 = runSwipe(60, true);
  const r120 = runSwipe(120, true);
  for (const r of [r30, r60, r120]) {
    assert.ok(Math.abs(r.rawDeg - 86.44) < 0.2, `rawDeg=${r.rawDeg} expected ~86.44`);
    assert.ok(Math.abs(r.settledDeg - 86.44) < 0.2, `settledDeg=${r.settledDeg} expected ~86.44`);
  }
  const spread = Math.max(r30.settledDeg, r60.settledDeg, r120.settledDeg) - Math.min(r30.settledDeg, r60.settledDeg, r120.settledDeg);
  assert.ok(spread < 1.0, `spread across 30/60/120 Hz was ${spread.toFixed(4)} deg`);
});

test('irregular touch sample timings match uniform 60 Hz within 0.5 deg', () => {
  const uniform = runSwipe(60, true);
  const irregular = runSwipe(60, true, [5, 28, 8, 25, 11, 23]);
  assert.ok(Math.abs(irregular.rawDeg - uniform.rawDeg) < 0.5, `irregular=${irregular.rawDeg} uniform=${uniform.rawDeg}`);
  assert.ok(Math.abs(irregular.settledDeg - uniform.settledDeg) < 0.5);
});

test('slow tracking (0.2 px/ms), fast reversal, long pause, and zero-allocation out', () => {
  assert.equal(typeof touchLookMod.touchLookStep, 'function', 'touchLookStep must be exported');
  const { touchLookStep } = touchLookMod;
  const out = { x: 0, y: 0 };

  // Slow tracking stays 1:1 regardless of sample rate
  for (const hz of [30, 60, 120]) {
    const n = Math.round(0.2 * hz), dt = 200 / n, dx = 40 / n; // 0.2 px/ms
    const st = { v: 0 };
    let tot = 0;
    for (let i = 0; i < n; i++) {
      const ret = touchLookStep(dx, 0, dt, st, TOUCH.look, out);
      assert.equal(ret, out);
      tot += out.x;
    }
    assert.ok(Math.abs(tot - 40 * TOUCH.look.gain) < 1e-6);
  }

  // Fast swipe + immediate reversal is rate-independent across 30/60/120 Hz (< 0.1 deg spread)
  const revDegs = [];
  for (const hz of [30, 60, 120]) {
    const n = Math.round(0.1 * hz), dt = 100 / n, dx = 150 / n;
    const st = { v: 0 };
    let tot = 0;
    for (let i = 0; i < n; i++) { touchLookStep(dx, 0, dt, st, TOUCH.look, out); tot += out.x; }
    for (let i = 0; i < n; i++) { touchLookStep(-dx, 0, dt, st, TOUCH.look, out); tot += out.x; }
    revDegs.push(tot * 0.0021 * RAD2DEG);
  }
  const revSpread = Math.max(...revDegs) - Math.min(...revDegs);
  assert.ok(revSpread < 0.1, `reversal spread across 30/60/120 Hz was ${revSpread}`);

  // Long pause decays filter state cleanly without spiking slow drag
  const stPause = { v: 2.0 };
  touchLookStep(0, 0, 500, stPause, TOUCH.look, out);
  assert.equal(out.x, 0);
  assert.ok(stPause.v < 0.01);
  touchLookStep(2, 0, 16.67, stPause, TOUCH.look, out);
  assert.ok(Math.abs(out.x - 2 * TOUCH.look.gain) < 1e-6);

  // maxStep & NaN safety
  const stSafe = { v: 0 };
  touchLookStep(NaN, Infinity, 0, stSafe, TOUCH.look, out);
  assert.equal(out.x, 0);
  assert.equal(out.y, 0);
});

test('acceleration OFF keeps ads_look_touch bit-exact against Standard baseline at 30/60/120 Hz', () => {
  const baseline = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/movement_standard_baseline.json.gz', import.meta.url))));
  for (const hz of [30, 60, 120]) {
    const expected = baseline.scenarios[String(hz)].ads_look_touch.trace;
    const actual = runControllerScenario({
      scenario: 'ads_look_touch',
      hz,
      touch: true,
      touchPrefs: { acceleration: false },
      frames: expected.length,
      stepFn({ frame, h }) {
        const lx = 700, ly = 250;
        if (frame === 0) {
          h.input._act('ads', true);
          h.touchStart(2, lx, ly);
        } else if (frame <= Math.round(0.1 * hz)) {
          const frac = frame / Math.round(0.1 * hz);
          h.touchMove(2, lx + 150 * frac, ly);
        } else if (frame === Math.round(0.1 * hz) + 1) {
          h.touchEnd(2, lx + 150, ly);
        }
      },
    });
    assert.equal(firstTraceDiff(expected, actual, { exact: true }), null, `diff at ${hz} Hz`);
  }
});
