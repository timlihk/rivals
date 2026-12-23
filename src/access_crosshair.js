// Pure crosshair validation & geometry maths + live DOM updater for #crosshair.
// Supports shape (cross, dot, circle, crossCircle), size (0.6..2.0), colour and dark outline.
import { CROSSHAIR, CROSSHAIR_SHAPES, CROSSHAIR_COLORS } from './config_access.js';

const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);

export function cleanCrosshairShape(value, fallback = 'cross') {
  return CROSSHAIR_SHAPES.includes(value) ? value : fallback;
}

export function cleanCrosshairSize(value, fallback = CROSSHAIR.sizeDef) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(CROSSHAIR.sizeMin, Math.min(CROSSHAIR.sizeMax, n));
  return Number((Math.round(clamped / CROSSHAIR.sizeStep) * CROSSHAIR.sizeStep).toFixed(2));
}

export function cleanCrosshairColor(value, fallback = 'white') {
  return own(CROSSHAIR_COLORS, value) ? value : fallback;
}

export function crosshairColorHex(colorId) {
  return CROSSHAIR_COLORS[cleanCrosshairColor(colorId)];
}

export function crosshairSizePercent(size) {
  return Math.round(cleanCrosshairSize(size) * 100) + '%';
}

// Compute pixel dimensions for bars, dot and circle ring at a given dynamic spread gap.
export function crosshairMetrics(settings, gapPx = 4) {
  const shape = cleanCrosshairShape(settings && settings.crosshairShape);
  const scale = cleanCrosshairSize(settings && settings.crosshairSize);
  const gap = Math.max(2, Number.isFinite(gapPx) ? Math.round(gapPx) : 4);
  const armLen = Math.max(4, Math.round(CROSSHAIR.baseArmLen * scale));
  const thick = Math.max(2, Math.round(CROSSHAIR.baseThick * scale));
  const dotSize = shape === 'dot'
    ? Math.max(3, Math.round(CROSSHAIR.dotOnlySize * scale))
    : Math.max(2, Math.round(CROSSHAIR.baseDot * scale));
  const ringR = Math.max(Math.round(CROSSHAIR.circleMinR * scale), gap + Math.round(2 * scale));
  return {
    shape,
    scale,
    color: crosshairColorHex(settings && settings.crosshairColor),
    outline: !!(settings && settings.crosshairOutline === true),
    showBars: shape === 'cross' || shape === 'crossCircle',
    showDot: true,
    showRing: shape === 'circle' || shape === 'crossCircle',
    armLen,
    thick,
    dotSize,
    gap,
    up: -gap - armLen,
    dn: gap,
    ringDiameter: ringR * 2,
  };
}

function ensureRing(ch) {
  if (!ch || typeof ch.querySelector !== 'function') return null;
  let ring = ch.querySelector('.ring');
  if (!ring && ch.ownerDocument) {
    ring = ch.ownerDocument.createElement('span');
    ring.className = 'ring';
    ch.appendChild(ring);
  }
  return ring;
}

export function applyCrosshairStyle(ch, settings, gapPx = 4) {
  if (!ch) return crosshairMetrics(settings, gapPx);
  const m = crosshairMetrics(settings, gapPx);
  const st = ch.style;
  if (st && typeof st.setProperty === 'function') {
    st.setProperty('--ch-color', m.color);
    st.setProperty('--ch-len', m.armLen + 'px');
    st.setProperty('--ch-thick', m.thick + 'px');
    st.setProperty('--ch-half', (-m.thick / 2) + 'px');
    st.setProperty('--ch-dot', m.dotSize + 'px');
    st.setProperty('--ch-dot-half', (-m.dotSize / 2) + 'px');
  }
  if (ch.classList) {
    ch.classList.toggle('ch-outline', m.outline);
    ch.classList.toggle('ch-dot-only', m.shape === 'dot');
    ch.classList.toggle('ch-circle', m.shape === 'circle');
    ch.classList.toggle('ch-cross-circle', m.shape === 'crossCircle');
  }
  ensureRing(ch);
  updateCrosshairGap(ch, gapPx, settings, true);
  return m;
}

// Per-frame gap updater (zero allocations when gap and size are unchanged).
export function updateCrosshairGap(ch, gapPx, settings, force = false) {
  if (!ch) return;
  const scale = cleanCrosshairSize(settings && settings.crosshairSize);
  const shape = cleanCrosshairShape(settings && settings.crosshairShape);
  const gap = Math.max(2, Number.isFinite(gapPx) ? Math.round(gapPx) : 4);
  if (!force && ch._chGap === gap && ch._chScale === scale && ch._chShape === shape) return; // no per-frame garbage
  ch._chGap = gap; ch._chScale = scale; ch._chShape = shape;
  const armLen = Math.max(4, Math.round(CROSSHAIR.baseArmLen * scale));
  const up = (-gap - armLen) + 'px';
  const dn = gap + 'px';
  const k = ch.children;
  if (k && k.length >= 4) {
    k[0].style.top = up;
    k[1].style.top = dn;
    k[2].style.left = up;
    k[3].style.left = dn;
  }
  if (shape === 'circle' || shape === 'crossCircle') {
    const ring = ensureRing(ch);
    if (ring) {
      const r = Math.max(Math.round(CROSSHAIR.circleMinR * scale), gap + Math.round(2 * scale));
      const d = r * 2;
      ring.style.width = d + 'px';
      ring.style.height = d + 'px';
      ring.style.left = (-r) + 'px';
      ring.style.top = (-r) + 'px';
    }
  }
}
