// Pure HUD scale (80% to 150%) maths + live CSS application (scale and the large-text body class).
import { HUD_SCALE } from './config_access.js';

export function cleanHudScale(value, fallback = HUD_SCALE.def) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(HUD_SCALE.min, Math.min(HUD_SCALE.max, n));
  return Number((Math.round(clamped / HUD_SCALE.step) * HUD_SCALE.step).toFixed(2));
}

export function hudScalePercent(scale) {
  return Math.round(cleanHudScale(scale) * 100) + '%';
}

export function applyHudScale(settings, doc = typeof document !== 'undefined' ? document : null) {
  const scale = cleanHudScale(settings && settings.hudScale);
  const large = !!(settings && settings.largeText === true);
  if (!doc || !doc.documentElement) return { scale, large };
  const st = doc.documentElement.style;
  st.setProperty('--hud-scale', String(scale));
  if (doc.body) {
    doc.body.classList.toggle('large-text', large);
    doc.body.classList.toggle('hud-scaled', Math.abs(scale - 1) > 1e-3);
  }
  return { scale, large };
}
