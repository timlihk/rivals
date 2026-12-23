// Device classification (src/device_profile.js): realistic navigator / window fixtures, including the
// iPadOS Safari build that reports itself as a Macintosh, and the GPU-tier estimate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyDevice, estimateGpuTier, startPreset, createDeviceProfile } from '../src/device_profile.js';
import { RENDER } from '../src/config_render.js';

// A window whose matchMedia answers the two pointer queries.
const win = (w, h, dpr, { coarse = true, fine = false, screen = null } = {}) => ({
  innerWidth: w, innerHeight: h, devicePixelRatio: dpr,
  screen: screen || { width: w, height: h },
  matchMedia: (q) => ({ matches: q.includes('coarse') ? coarse : q.includes('fine') ? fine : false }),
});

const SAFARI_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const SAFARI_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const CHROME_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

// name: [navigator, window, expected class, expected os]
const FIXTURES = {
  // iPad Pro 12.9 (M-series): 2732 x 2048 physical, Safari in desktop mode reports Macintosh
  'iPad Pro M-series': [{ platform: 'MacIntel', userAgent: SAFARI_MAC, maxTouchPoints: 5 }, win(1366, 1024, 2, { screen: { width: 1024, height: 1366 } }), 'tablet', 'ipados'],
  // iPad Air (M-series): 1640 x 2360
  'iPad Air': [{ platform: 'MacIntel', userAgent: SAFARI_MAC, maxTouchPoints: 5 }, win(1180, 820, 2), 'tablet', 'ipados'],
  // iPad 9th generation (A13): 2160 x 1620
  'iPad 9th gen': [{ platform: 'MacIntel', userAgent: SAFARI_MAC, maxTouchPoints: 5 }, win(1080, 810, 2), 'tablet', 'ipados'],
  // iPad 10th generation (A14): 2360 x 1640
  'iPad 10th gen': [{ platform: 'MacIntel', userAgent: SAFARI_MAC, maxTouchPoints: 5 }, win(1180, 820, 2), 'tablet', 'ipados'],
  // iPad (A16): 2360 x 1640, 6 GB
  'iPad A16': [{ platform: 'MacIntel', userAgent: SAFARI_MAC, maxTouchPoints: 5 }, win(1180, 820, 2), 'tablet', 'ipados'],
  // iPad mini: 1488 x 2266
  'iPad mini': [{ platform: 'MacIntel', userAgent: SAFARI_MAC, maxTouchPoints: 5 }, win(1133, 744, 2), 'tablet', 'ipados'],
  // iPadOS asking for the mobile site: the platform string says iPad
  'iPad mobile site': [{ platform: 'iPad', userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1', maxTouchPoints: 5 }, win(1180, 820, 2), 'tablet', 'ipados'],
  'iPhone': [{ platform: 'iPhone', userAgent: SAFARI_IOS, maxTouchPoints: 5 }, win(844, 390, 3), 'phone', 'ios'],
  'Mac Safari': [{ platform: 'MacIntel', userAgent: SAFARI_MAC, maxTouchPoints: 0 }, win(1728, 1117, 2, { coarse: false, fine: true }), 'desktop', 'macos'],
  'Mac Chrome': [{ platform: 'MacIntel', userAgent: CHROME_MAC, maxTouchPoints: 0, userAgentData: { platform: 'macOS' } }, win(1728, 1117, 2, { coarse: false, fine: true }), 'desktop', 'macos'],
  // a touchscreen laptop with a mouse: touch points, but the primary pointer is fine
  'Windows touch laptop': [{ platform: 'Win32', userAgent: CHROME_WIN, maxTouchPoints: 10 }, win(1920, 1080, 1, { coarse: false, fine: true }), 'desktop', 'windows'],
  'Android phone': [{ platform: 'Linux armv8l', userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36', maxTouchPoints: 5 }, win(915, 412, 2.625), 'phone', 'android'],
  'Android tablet': [{ platform: 'Linux armv8l', userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X810) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36', maxTouchPoints: 5 }, win(1280, 800, 2), 'tablet', 'android'],
};

test('every fixture is classified by platform and touch points, not by the user agent', () => {
  for (const [name, [nav, w, cls, os]] of Object.entries(FIXTURES)) {
    const d = classifyDevice(nav, w);
    assert.equal(d.cls, cls, name + ' class');
    assert.equal(d.os, os, name + ' os');
  }
});

test('the iPad line is recognised in desktop mode and keeps its screen facts', () => {
  for (const name of ['iPad Pro M-series', 'iPad Air', 'iPad 9th gen', 'iPad 10th gen', 'iPad A16', 'iPad mini']) {
    const [nav, w] = FIXTURES[name];
    const d = classifyDevice(nav, w);
    assert.ok(d.ipad && !d.phone && d.touch && d.coarse, name);
  }
  const pro = classifyDevice(...FIXTURES['iPad Pro M-series']);
  assert.equal(pro.physicalW, 2732);
  assert.equal(pro.physicalH, 2048);
  assert.equal(pro.megapixels, 5.6, 'a full-resolution canvas would shade 5.6 MP');
  const a16 = classifyDevice(...FIXTURES['iPad A16']);
  assert.equal(a16.megapixels, 3.87, '2360 x 1640');
});

test('an iPad user agent on a machine without a touch screen is not an iPad', () => {
  const d = classifyDevice({ platform: 'MacIntel', userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X)', maxTouchPoints: 0 }, win(1440, 900, 2, { coarse: false, fine: true }));
  assert.equal(d.cls, 'desktop');
  assert.equal(d.ipad, false);
});

test('a Mac with a touch screen reported by a browser extension stays a desktop when the pointer is fine', () => {
  // maxTouchPoints > 0 alone must not make a Mac an iPad when the platform is not Apple-like
  const d = classifyDevice({ platform: 'Win32', userAgent: CHROME_WIN, maxTouchPoints: 10 }, win(1920, 1080, 1, { coarse: false, fine: true }));
  assert.equal(d.ipad, false);
  assert.equal(d.cls, 'desktop');
});

test('a phone is a phone even when the pointer query is missing', () => {
  const d = classifyDevice({ platform: 'iPhone', userAgent: SAFARI_IOS, maxTouchPoints: 5 }, { innerWidth: 390, innerHeight: 844, devicePixelRatio: 3 });
  assert.equal(d.cls, 'phone');
  assert.equal(d.os, 'ios');
});

test('GPU tier: baseline is subtracted and the thresholds pick weak / mid / fast', () => {
  const G = RENDER.device.gpu;
  const weak = estimateGpuTier(40, 2.0e6, 4);
  assert.equal(weak.tier, 'weak');
  assert.equal(weak.ms, 36);
  assert.equal(weak.msPerMP, 18);
  assert.equal(estimateGpuTier(G.weakMs - 1, 2.0e6, 0).tier, 'mid');
  assert.equal(estimateGpuTier(G.fastMs - 0.5, 2.0e6, 0).tier, 'fast');
  assert.equal(estimateGpuTier(3, 2.0e6, 4).tier, 'fast', 'a busy CPU does not make the GPU look slow');
  assert.equal(estimateGpuTier(0, 2.0e6, 0).msPerMP, 0);
});

test('start preset: phones and weak tablets on low, tablets on tablet, desktops unchanged', () => {
  const tablet = classifyDevice(...FIXTURES['iPad A16']);
  assert.equal(startPreset(tablet, null), 'tablet', 'no benchmark: the class decides');
  assert.equal(startPreset(tablet, { tier: 'weak' }), 'low');
  assert.equal(startPreset(tablet, { tier: 'mid' }), 'tablet');
  assert.equal(startPreset(tablet, { tier: 'fast' }), 'tablet', 'fast may step up later, never straight to medium');
  assert.equal(startPreset(classifyDevice(...FIXTURES['iPhone']), { tier: 'fast' }), 'low');
  assert.equal(startPreset(classifyDevice(...FIXTURES['Mac Chrome']), { tier: 'weak' }), 'high');
});

test('the profile carries class, screen and GPU estimate in one object', () => {
  const [nav, w] = FIXTURES['iPad 9th gen'];
  const p = createDeviceProfile(nav, w, { tier: 'mid', ms: 12, msPerMP: 12 });
  assert.equal(p.cls, 'tablet');
  assert.equal(p.preset, 'tablet');
  assert.equal(p.dpr, 2);
  assert.equal(p.cssW, 1080);
  assert.equal(p.gpu.tier, 'mid');
  assert.equal(p.standalone, false);
});
