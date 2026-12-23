// Effect budgets of Headland Park per quality tier (read by src/post.js through lighting.mapFx, and by the
// map's own runtime, src/oceanpark_runtime.js). A zero switches that effect off. Every heavy effect has its
// own entry so one can be stepped down without touching the others; `?parkfx=name:value,...` in the page
// URL overrides entries for measurements.
//   mirror     px width of the lagoon's planar reflection target (0: sky reflection only); mirrorEvery its redraw cadence in frames
//   shafts     shadow-map steps of the sun shafts in the haze (0: off)
//   aoScale    linear scale of the screen-space AO target (0: off), aoSamples its sample count
//   bloomScale linear scale of the bloom chain (0: off)
//   shadow     sun shadow map size, shadowEvery the redraw cadence in frames
//   detail     1: relief of joints, courses and grain as a screen-space bump; 0: flat shading normal (colour stays)
//   caustics   1: moving caustic light on the lagoon floor
//   wind       1: palms and planting move
//   fine       1: the surface shaders' desktop-only terms (the lean tiers take the cheap path)
const full = Object.freeze({ mirror: 640, mirrorEvery: 1, shafts: 8, aoScale: 0.44, aoSamples: 8, bloomScale: 0.55, shadow: 3072, shadowEvery: 2, detail: 1, caustics: 1, wind: 1, fine: 1 });
// Tablet, from the measurements: the screen-space AO (a second pass over the scene)
// and the 3072 shadow map were the costs that did not pay for themselves; the reflection is drawn every
// other frame at 448 px. Everything else stays on.
const tablet = Object.freeze({ ...full, mirror: 448, mirrorEvery: 2, shafts: 5, aoScale: 0, bloomScale: 0.4, shadow: 2048, shadowEvery: 3, fine: 0 });
const medium = Object.freeze({ ...full, mirror: 320, shafts: 4, aoScale: 0.30, aoSamples: 6, bloomScale: 0.35, shadow: 2048, shadowEvery: 1 });
const low = Object.freeze({ mirror: 0, mirrorEvery: 1, shafts: 0, aoScale: 0, aoSamples: 6, bloomScale: 0, shadow: 1024, shadowEvery: 3, detail: 0, caustics: 0, wind: 0, fine: 0 });
const ultra = Object.freeze({ mirror: full.mirror, shafts: 0, detail: 1, caustics: 1, wind: 1, fine: 1 }); // ultra owns AO, bloom, shafts, shadows
const TIERS = Object.freeze({ high: full, tablet, medium, low, ultra });

// Parses "mirror:0,shafts:4" into { mirror: 0, shafts: 4 }; unknown names and non-numbers are dropped.
export function parseFxOverride(text) {
  const out = {};
  for (const part of String(text || '').split(',')) {
    const [k, v] = part.split(':');
    if (!(k in full) || v === undefined || v === '' || !Number.isFinite(+v) || +v < 0) continue;
    out[k] = +v;
  }
  return out;
}

let override = null;
function urlOverride() {
  if (override) return override;
  let text = '';
  try { text = new URLSearchParams(globalThis.location?.search || '').get('parkfx') || ''; } catch { text = ''; }
  override = Object.freeze(parseFxOverride(text));
  return override;
}

export function parkEffects(tier) {
  const base = TIERS[tier] || full, o = urlOverride();
  return Object.keys(o).length ? { ...base, ...o } : base;
}
