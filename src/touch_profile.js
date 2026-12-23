import { MOBILE as M, TOUCH } from './config_touch.js';

const key = 'rivals.touch.controls.v1';
export const order = ['pro', 'standard', 'assisted'];
export function effectivePreset(preset, cap) {
  return order[Math.min(Math.max(0, order.indexOf(preset)), Math.max(0, order.indexOf(cap)))];
}
const choices = {
  preset: order,
  cap: order,
  strength: ['off', 'low', 'medium'],
  gyro: ['off', 'ads', 'always'],
  extra: ['phone', 'on', 'off'],
};
export function readProfile(storage) {
  let data;
  try {
    data = JSON.parse(storage.getItem(key));
  } catch {
    /* storage unavailable */
  }
  const p = { ...M.prefs, layout: {} };
  for (const [k, value] of Object.entries(M.prefs)) {
    const v = data?.[k];
    if (choices[k]?.includes(v) || (typeof value === 'boolean' && typeof v === 'boolean')) p[k] = v;
    if (typeof value === 'number' && Number.isFinite(v))
      p[k] = k === 'hints' ? Math.max(0, Math.floor(v)) : Math.min(3, Math.max(0.25, v));
  }
  if (data?.layout && typeof data.layout === 'object')
    for (const [id, r] of Object.entries(data.layout)) {
      if (r && [r.x, r.y, r.scale].every(Number.isFinite)) p.layout[id] = { x: r.x, y: r.y, scale: r.scale };
    }
  return p;
}
export function saveProfile(p) {
  try {
    localStorage.setItem(key, JSON.stringify(p));
  } catch {
    /* private browsing */
  }
}
export function isDoubleTap(last, x, y, time) {
  return !!last && time - last.t <= M.doubleMs && Math.hypot(x - last.x, y - last.y) <= M.doubleRadius;
}
export function placeButton(r, bounds, custom, mirror) {
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const scale = clamp(custom?.scale ?? 1, M.scaleMin, M.scaleMax);
  const w = Math.min(bounds.w, Math.max(TOUCH.minTarget, r.w * scale));
  const h = Math.min(bounds.h, Math.max(TOUCH.minTarget, r.h * scale));
  let x = custom ? bounds.x + clamp(custom.x, 0, 1) * (bounds.w - w) : r.x;
  if (mirror) x = bounds.x * 2 + bounds.w - x - w;
  const y = custom ? bounds.y + clamp(custom.y, 0, 1) * (bounds.h - h) : r.y;
  return { x: clamp(x, bounds.x, bounds.x + bounds.w - w), y: clamp(y, bounds.y, bounds.y + bounds.h - h), w, h };
}
