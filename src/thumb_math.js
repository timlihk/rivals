// Pure helpers for the weapon pictures and the loadout picker (no DOM, no three.js), unit-tested in
// test/thumb_math.test.mjs: framing a model's screen-space bounds into a picture, keeping one scale per
// weapon group, and the easy-to-read range tag / stat levels derived from the weapon config.

// Screen extent of a model { minX, maxX, minY, maxY } -> span: the picture width (world units) that
// just holds it at the picture's aspect (width / height).
export function spanOf(ext, aspect) {
  const w = Math.max(1e-6, ext.maxX - ext.minX), h = Math.max(1e-6, ext.maxY - ext.minY);
  return Math.max(w, h * aspect);
}

// One span per item so each fills its picture, but no item is blown up more than maxZoom times
// relative to the largest item of its group (keeps a pistol-sized gun from looking as big as a rifle).
// items: [{ id, group, ext }] -> Map id -> span.
export function groupSpans(items, aspect, maxZoom = 1.6) {
  const biggest = new Map();
  for (const it of items) biggest.set(it.group, Math.max(biggest.get(it.group) || 0, spanOf(it.ext, aspect)));
  const out = new Map();
  for (const it of items) out.set(it.id, Math.max(spanOf(it.ext, aspect), biggest.get(it.group) / maxZoom));
  return out;
}

// Orthographic frame for a model: centre of its extent and half sizes, with pad (share of the span)
// of empty margin around the widest side. span defaults to the model's own fit.
export function fitFrame(ext, aspect, pad = 0.08, span = spanOf(ext, aspect)) {
  const halfW = (span * (1 + pad * 2)) / 2;
  return { cx: (ext.minX + ext.maxX) / 2, cy: (ext.minY + ext.maxY) / 2, halfW, halfH: halfW / aspect };
}

// True when the extent lies inside the frame (used by the tests and as a sanity check before render).
export function frameHolds(frame, ext) {
  const e = 1e-9;
  return ext.minX >= frame.cx - frame.halfW - e && ext.maxX <= frame.cx + frame.halfW + e &&
    ext.minY >= frame.cy - frame.halfH - e && ext.maxY <= frame.cy + frame.halfH + e;
}

// Range tag a new player can read at a glance: CLOSE / MID / LONG from the weapon's range stat (0..1).
export const RANGE_TAGS = { close: { label: 'CLOSE', bars: 1 }, mid: { label: 'MID', bars: 2 }, long: { label: 'LONG', bars: 3 } };
export function rangeTag(w) {
  const r = w && w.stats ? w.stats.range : 0;
  const key = w && w.melee ? 'close' : r < 0.4 ? 'close' : r <= 0.75 ? 'mid' : 'long';
  return { key, ...RANGE_TAGS[key] };
}

// Stat 0..1 -> filled pips out of n (at least one, so every weapon shows something).
export function statLevel(v, n = 5) {
  const x = Number.isFinite(v) ? v : 0;
  return Math.min(n, Math.max(1, Math.round(x * n)));
}
