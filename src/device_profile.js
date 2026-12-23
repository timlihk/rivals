// Device profile: one object every quality decision reads (src/main.js boot, src/post.js, src/render_bench.js).
// Detection never trusts the user agent alone: iPadOS Safari reports itself as a Macintosh, so the
// platform string together with navigator.maxTouchPoints and the primary pointer type decides.
// Pure functions over plain objects (navigator-like / window-like), so the rules are unit-tested
// (test/device_profile.test.mjs) with realistic fixtures instead of being checked on one machine.
import { RENDER } from './config_render.js';

const APPLE_PLATFORM = /^(Mac|iPad|iPhone|iPod)/i;
const PHONE_PLATFORM = /^(iPhone|iPod)/i;
const IPAD_PLATFORM = /^iPad/i;

// navigator-like: { platform, userAgent, maxTouchPoints, userAgentData?, standalone? }
// window-like:    { innerWidth, innerHeight, devicePixelRatio, screen: { width, height }, matchMedia? }
export function classifyDevice(nav = {}, win = {}) {
  const D = RENDER.device;
  const touch = (nav.maxTouchPoints | 0) > 0;
  const platform = String((nav.userAgentData && nav.userAgentData.platform) || nav.platform || '');
  const ua = String(nav.userAgent || '');
  const coarse = !!(win.matchMedia && win.matchMedia('(pointer: coarse)').matches);
  const fine = !!(win.matchMedia && win.matchMedia('(pointer: fine)').matches);
  // a phone is the only Apple device that says so in its platform string; the UA is only a second opinion
  const phone = PHONE_PLATFORM.test(platform) || (touch && /iPhone|iPod/.test(ua) && !/iPad/.test(ua));
  // iPadOS: 'iPad' in platform, or a Mac-like platform that still has a touch screen (desktop-mode Safari)
  const ipad = !phone && (IPAD_PLATFORM.test(platform) || (APPLE_PLATFORM.test(platform) && touch));
  const cssW = Math.max(1, win.innerWidth || (win.screen && win.screen.width) || 1024);
  const cssH = Math.max(1, win.innerHeight || (win.screen && win.screen.height) || 768);
  const dpr = Math.max(1, +win.devicePixelRatio || 1);
  const minSide = Math.min(cssW, cssH);
  let cls;
  if (phone) cls = 'phone';
  else if (ipad) cls = 'tablet';
  else if (touch && coarse && minSide >= D.phoneMaxSide) cls = 'tablet';
  else if (touch && coarse) cls = 'phone';
  else cls = 'desktop';
  const os = ipad ? 'ipados' : phone ? 'ios' : APPLE_PLATFORM.test(platform) ? 'macos'
    : /Win/i.test(platform) ? 'windows' : /Android/i.test(ua) && touch ? 'android' : 'other';
  return {
    cls, os, ipad, phone, touch, coarse, fine, platform,
    cssW, cssH, dpr, minSide,
    screenW: (win.screen && win.screen.width) || cssW,
    screenH: (win.screen && win.screen.height) || cssH,
    physicalW: Math.round(cssW * dpr), physicalH: Math.round(cssH * dpr),
    megapixels: +(cssW * dpr * cssH * dpr / 1e6).toFixed(2), // what a full-resolution canvas would shade
    standalone: !!(nav.standalone || (win.matchMedia && win.matchMedia('(display-mode: standalone)').matches)),
  };
}

// Startup GPU estimate. `ms` is the cost of one synced frame of the probe scene at `pixels` shaded
// pixels; `baseline` is the same measurement with nothing drawn, subtracted so a slow CPU submit does
// not look like a slow GPU. Robust to a busy machine: the caller passes the best of several bursts.
export function estimateGpuTier(ms, pixels, baseline = 0) {
  const G = RENDER.device.gpu;
  const net = Math.max(0, ms - baseline);
  const perMP = net / Math.max(0.05, pixels / 1e6);
  const tier = net > G.weakMs ? 'weak' : net < G.fastMs ? 'fast' : 'mid';
  return { ms: +net.toFixed(2), msPerMP: +perMP.toFixed(2), tier };
}

// The preset a profile starts on. A weak GPU (or a phone) starts on 'low'; a tablet on 'tablet'; a
// desktop keeps the existing 'auto' behaviour (high, then the ultra benchmark in src/render_bench.js).
// `gpu` is the estimateGpuTier() result, or null when no benchmark could run.
export function startPreset(profile, gpu) {
  if (profile.cls === 'phone') return 'low';
  if (profile.cls === 'desktop') return 'high';
  if (gpu && gpu.tier === 'weak') return 'low';
  return 'tablet';
}

// One object for the whole game: class, screen, pixel ratio and the estimated GPU tier.
export function createDeviceProfile(nav, win, gpu = null) {
  const device = classifyDevice(nav, win);
  return { ...device, gpu, preset: startPreset(device, gpu) };
}
