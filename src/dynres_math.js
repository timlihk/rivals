// Pure helpers of the desktop dynamic resolution (src/post.js setWorldScale, src/upscale_pass.js, main.js
// _dynRes): the frame-time target, the world target size per level, the URL override and when the world
// scale applies at all. No three.js here (tests: test/dynres_math.test.mjs).
import { DYNRES, UPSCALE } from './config_dynres.js';

// The frame time the controller holds. The frame gate (render_scale.js createFrameGate) never draws faster than
// the cap (60 Hz, 30 in the battery saver), so on a 60, 120 or 144 Hz display the target is the cap's interval.
// A display slower than the cap (a 50 Hz screen) can only be held at its own interval: pass it as refreshMs when
// it is known. Without a reading the controller's no-gain rule keeps such a display from sinking (a step down
// that does not shorten the interval is undone).
export function targetFrameMs(capFps, refreshMs = null, cfg = DYNRES) {
  const capMs = 1000 / Math.max(1, capFps || 60);
  if (!(refreshMs >= cfg.minRefreshMs)) return capMs;
  return Math.max(capMs, refreshMs);
}

// Size of the world targets at scale s of a w x h chain: whole pixels, at least 1, the chain itself at 1.
export function worldSize(w, h, s) {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  if (!(s > 0) || s >= 1 - 1e-6) return [W, H];
  return [Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s))];
}

// The level nearest to s (the controller and the override both land on DYNRES.levels).
export function snapLevel(s, levels = DYNRES.levels) {
  let best = 0;
  for (let i = 1; i < levels.length; i++) if (Math.abs(levels[i] - s) < Math.abs(levels[best] - s)) best = i;
  return best;
}

// URL switches for tests and measurement:
//   ?scale=0.7          the world at 0.7 with the upscale, the controller off (any value in [0.3, 1])
//   ?scale=0.7&up=plain the old whole-chain render scale instead (bilinear in the final pass), for A/B images
//   ?up=cr / ?up=easu   the upscale kernel (src/upscale_shader.js)
//   ?rcas=0.5           sharpen strength in stops (0 strongest); ?rcas=off draws the upscale without it
//   ?rcasnz=1 / 0       the sharpen's noise damping on / off
// n comma-separated finite numbers, or null
const nums = (v, n) => { if (!v) return null; const a = v.split(',').map(Number); return a.length === n && a.every(Number.isFinite) ? a : null; };

export function parseScaleParam(search = '') {
  const q = new URLSearchParams(search || '');
  const raw = q.get('scale');
  const v = raw === null || raw === '' ? NaN : Number(raw);
  const scale = Number.isFinite(v) && v > 0 ? Math.min(1, Math.max(0.3, v)) : null;
  const r = q.get('rcas');
  const rn = r === null || r === '' ? NaN : Number(r);
  return {
    scale,
    plain: q.get('up') === 'plain',
    kernel: q.get('up') === 'cr' || q.get('up') === 'easu' ? q.get('up') : null,
    rcas: r === 'off' ? 'off' : Number.isFinite(rn) && rn >= 0 ? Math.min(4, rn) : null,
    denoise: q.get('rcasnz') === null ? null : q.get('rcasnz') !== '0',
    edge: nums(q.get('rcasedge'), 2),   // ?rcasedge=lo,hi   RCAS edge limiter
    aa: nums(q.get('preaa'), 3),        // ?preaa=floor,rel,blend   edge AA before the upscale
    fig: q.get('rcasfig') === 'off' ? 'off' : nums(q.get('rcasfig'), 1)?.[0] ?? null, // ?rcasfig=stops  soldier pixels
    mipb: nums(q.get('mipb'), 1)?.[0] ?? null, // ?mipb=-0.5   mip bias of non-cut-out world materials
  };
}

// The Resolution setting (Picture tab): 'on' = dynamic, 'off' = always full (the default since a smoothness pass). Any
// other value is off: 18g stored 'auto' as its default in every player's saved settings, and that player never
// chose dynamic resolution.
export const DYNRES_SETTINGS = ['off', 'on'];
export const dynResSetting = (v) => (v === 'on' ? 'on' : 'off');

// Whether the world scale may run: a desktop profile, a preset in DYNRES.tiers, the setting on.
export function worldScaleAllowed({ cls, quality, setting }, cfg = DYNRES) {
  return cls === 'desktop' && dynResSetting(setting) === 'on' && cfg.tiers.includes(quality);
}

// The lowest scale the world may take on a map (DYNRES.mapFloor, else DYNRES.floor, else the last level).
export function worldFloor(mapKey, cfg = DYNRES) {
  const f = cfg.mapFloor?.[mapKey];
  if (f > 0) return f;
  return cfg.floor > 0 ? cfg.floor : cfg.levels[cfg.levels.length - 1];
}

// The sharpen strength (stops) for a world scale: the entry of the nearest level in `table`.
export function sharpStops(s, table = UPSCALE.byLevel) {
  let best = null;
  for (const k of Object.keys(table)) if (best === null || Math.abs(+k - s) < Math.abs(+best - s)) best = k;
  return best === null ? 0 : table[best];
}

// The sharpen table of a map: UPSCALE.byLevel with the map's own entries (UPSCALE.byMap) on top.
export function mapSharpTable(mapKey, cfg = UPSCALE) {
  return { ...cfg.byLevel, ...(cfg.byMap?.[mapKey] || {}) };
}
