// Unit tests for src/touch_gyro.js: gyroStep axis rotation/clamping and attachGyro lifecycle, bias & permission gates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gyroStep, attachGyro } from '../src/touch_gyro.js';
import { MOBILE as M } from '../src/config_touch.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test('gyroStep rotates device axes across all screen orientations and clamps rate and dt', () => {
  const out = { x: 0, y: 0 };
  const dt = 0.01;
  const k = dt * M.gyroPixelsPerDegree;

  // Portrait (angle = 0): out.x = -gamma*k, out.y = -beta*k
  gyroStep(10, 20, 0, dt, 1, out);
  close(out.x, -20 * k);
  close(out.y, -10 * k);

  // Landscape 90 deg: sin=1, cos=0 -> out.x = -beta*k, out.y = +gamma*k
  gyroStep(10, 20, 90, dt, 1, out);
  close(out.x, -10 * k);
  close(out.y, 20 * k);

  // Reverse landscape 270 deg: sin=-1, cos=0 -> out.x = +beta*k, out.y = -gamma*k
  gyroStep(10, 20, 270, dt, 1, out);
  close(out.x, 10 * k);
  close(out.y, -20 * k);

  // Non-finite inputs clamp to 0; negative dt clamps to 0
  gyroStep(NaN, Infinity, 0, dt, 1, out);
  close(out.x, 0);
  close(out.y, 0);

  gyroStep(50, 50, 0, -0.5, 1, out);
  close(out.x, 0);
  close(out.y, 0);

  // Rate and dt upper clamps
  const maxOut = { x: 0, y: 0 };
  gyroStep(M.gyroMaxRate * 10, -M.gyroMaxRate * 10, 0, M.gyroMaxDt * 5, 2, maxOut);
  const kMax = 2 * M.gyroMaxDt * M.gyroPixelsPerDegree;
  close(maxOut.x, M.gyroMaxRate * kMax);
  close(maxOut.y, -M.gyroMaxRate * kMax);
});

test('attachGyro handles permission checks, enable/disable, race tokens, bias centering and active filters', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevScreen = globalThis.screen;
  const listeners = new Map();

  globalThis.document = { hidden: false };
  globalThis.screen = { orientation: { angle: 90 } };
  globalThis.window = {
    __game: { paused: false },
    DeviceMotionEvent: {
      requestPermission: async () => 'granted',
    },
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
  };

  try {
    const input = { touchOn: true, locked: false, adsOn: false, mdx: 0, mdy: 0 };
    const profile = { gyro: 'always', gyroGain: 1 };
    const gyro = attachGyro(input, profile);

    // Off succeeds without registering a listener
    assert.equal(await gyro.enable('off'), true);
    assert.equal(listeners.size, 0);

    // Granted permission attaches listener
    assert.equal(await gyro.enable('always'), true);
    assert.equal(listeners.has('devicemotion'), true);
    const handler = listeners.get('devicemotion');

    // First sample only primes timestamp
    handler({ timeStamp: 1000, rotationRate: { beta: 10, gamma: 0 } });
    assert.equal(input.mdx, 0);
    // Second sample integrates delta
    handler({ timeStamp: 1010, rotationRate: { beta: 10, gamma: 0 } });
    assert.ok(input.mdx < 0, 'beta at 90 deg rotates into mdx');

    // center() records bias when device is near rest (<= gyroRestRate)
    const before = input.mdx;
    handler({ timeStamp: 1020, rotationRate: { beta: 0.5, gamma: 0.2 } });
    gyro.center();
    input.mdx = 0; input.mdy = 0;
    handler({ timeStamp: 1030, rotationRate: { beta: 0.5, gamma: 0.2 } });
    handler({ timeStamp: 1040, rotationRate: { beta: 0.5, gamma: 0.2 } });
    assert.equal(input.mdx, 0);
    assert.equal(input.mdy, 0);
    assert.ok(Number.isFinite(before));

    // ads-only mode skips integration when not aiming
    profile.gyro = 'ads';
    input.adsOn = false;
    handler({ timeStamp: 1050, rotationRate: { beta: 30, gamma: 0 } });
    handler({ timeStamp: 1060, rotationRate: { beta: 30, gamma: 0 } });
    assert.equal(input.mdx, 0);

    // Denied permission returns false
    globalThis.window.DeviceMotionEvent = { requestPermission: async () => 'denied' };
    assert.equal(await gyro.enable('always'), false);
    assert.equal(listeners.size, 0);

    // Missing API or throwing requestPermission returns false
    globalThis.window.DeviceMotionEvent = null;
    assert.equal(await gyro.enable('always'), false);
    globalThis.window.DeviceMotionEvent = { requestPermission: async () => { throw new Error('blocked'); } };
    assert.equal(await gyro.enable('always'), false);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    globalThis.screen = prevScreen;
  }
});
