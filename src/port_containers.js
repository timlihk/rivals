// Variety for the Container Port's boxes: no two neighbours the same. Every box gets its own colour drift, sun
// fading and rust share (vertex colour and aRust in the port's shared tinted materials, so it costs nothing), and
// some ground-level boxes get a dent pressed into a long side. Dents only push inward, so the box never grows
// past its collider; the dented strip gets real normals so the dent catches the light.
import { container, CONT } from './props_container.js';
import { reeferFace } from './port_reefer.js';
import { liteTier } from './props_port.js';
import { BOX_VARIETY as V } from './config_port_geo.js';

let current = null;

// Deterministic 0..1 values from a seed (the same on every build and every client).
export function seeded(seed) {
  let a = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
}

// The look of one box from its seed: colour gains per channel, how far the paint has faded, a rust factor and
// (for boxes allowed one) a dent on a long side: u in 0..1 along the side, y in m above the box floor; uShift slides
// the photo texture along the flutes by whole flutes, so neighbours do not show the same streaks in the same place.
export function varietyOf(seed, dentable = false) {
  const r = seeded(seed), g = 1 + V.tint * (r() * 2 - 1);
  const gains = [g * (1 + 0.04 * (r() - 0.5)), g * (1 + 0.04 * (r() - 0.5)), g * (1 + 0.04 * (r() - 0.5))];
  const fade = V.fade * r() * r(), rust = V.rust[0] + (V.rust[1] - V.rust[0]) * r();
  let dent = null;
  if (dentable && r() < V.dentShare) {
    dent = { side: r() < 0.5 ? 1 : -1, u: 0.15 + 0.7 * r(), y: 0.6 + 1.3 * r(),
      depth: V.dentDepth[0] + (V.dentDepth[1] - V.dentDepth[0]) * r(), radius: V.dentRadius[0] + (V.dentRadius[1] - V.dentRadius[0]) * r() };
  }
  const uShift = Math.floor(r() * V.uSteps) * V.pitch;
  return { gains, fade, rust, dent, uShift };
}

// Paint colour of a box under its variety: per-channel gain, then faded toward a pale chalky grey.
export function tintColour(rgb, v) {
  if (!v) return rgb;
  const c = rgb.map((x, i) => x * v.gains[i]), lum = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const pale = Math.min(1, lum * 1.15 + 0.1);
  return c.map((x) => Math.min(1, x + (pale - x) * v.fade));
}

export const rustShare = (amt, v) => (v ? Math.min(1, amt * v.rust) : amt);
export const currentVariety = () => current;

// container() with this box's variety active while its pieces are added (the port's tint redirect reads it).
export function variedContainer(b, M, cx, cz, o = {}) {
  withVariety(Math.round(cx * 37 + cz * 101 + (o.y || 0) * 7 + (o.seed || 1) * 13), !(o.y > 0.1) && !o.far, () => container(b, M, cx, cz, o));
  if (o.color === 'white' && !o.far && !liteTier()) reeferFace(b, M, cx, cz, { len: o.len || CONT.L20, axis: o.axis || 'x', y: o.y || 0 });
}

// Runs fn with the variety of `seed` active (dents only where `dentable`).
export function withVariety(seed, dentable, fn) {
  current = varietyOf(seed, dentable);
  try { fn(); } finally { current = null; }
}

// Displacement into the wall (m) of a dent at (du, dy) from its centre: a cosine bowl of the given radius.
export function dentAt(du, dy, d) {
  const q = Math.hypot(du, dy) / d.radius;
  return q >= 1 ? 0 : d.depth * 0.5 * (1 + Math.cos(Math.PI * q));
}
