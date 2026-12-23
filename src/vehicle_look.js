// Vehicle looks, pure functions: a deterministic story per placement (parked a month, abandoned for
// years, worked hard, wrecked) and the per-vertex paint inputs the paint shader weathers from
// (vehicle_paint.js): the clean panel colour, a dirt film (road film low down, spray fans behind the
// wheels, a filthy tail, dust settled on upward faces), metallic flake, and wear (sun-faded clear coat
// on the roof and bonnet, stone chips on the nose, rust at the sills, arch lips and round dents).
import { lin } from './vehicle_mesh.js';
import { smoothstep } from './vehicle_loft.js';

// Small deterministic hash -> [0, 1).
export function hash01(...v) {
  let h = 2166136261;
  for (const x of v) { h ^= Math.round(x * 1000) | 0; h = Math.imul(h, 16777619); h ^= h >>> 13; }
  return ((h >>> 0) % 100000) / 100000;
}
function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t) => t * t * (3 - 2 * t), u = s(xf), v = s(yf), w = s(zf);
  const h = (a, b, c) => hash01(xi + a, yi + b, zi + c);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v), l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), w);
}
export const fbm = (x, y, z) => vnoise(x, y, z) * 0.6 + vnoise(x * 2.7 + 5, y * 2.7, z * 2.7) * 0.4;

// 2010s showroom colours, sRGB, with their metallic flake: silver, white, black, graphite, dark blue,
// red, mid blue, burgundy, champagne.
export const PAINTS = [
  { rgb: [0.47, 0.48, 0.49], flake: 0.9 }, { rgb: [0.7, 0.7, 0.68], flake: 0.1 }, { rgb: [0.035, 0.035, 0.04], flake: 0.5 },
  { rgb: [0.25, 0.26, 0.28], flake: 0.85 }, { rgb: [0.045, 0.09, 0.2], flake: 0.7 }, { rgb: [0.5, 0.035, 0.035], flake: 0.15 },
  { rgb: [0.1, 0.22, 0.42], flake: 0.75 }, { rgb: [0.28, 0.03, 0.05], flake: 0.7 }, { rgb: [0.42, 0.38, 0.31], flake: 0.85 },
];
// The showroom colour nearest a map's requested colour.
export function pickPaint(rgb) {
  let best = PAINTS[0], bd = Infinity;
  for (const p of PAINTS) { const d = (p.rgb[0] - rgb[0]) ** 2 + (p.rgb[1] - rgb[1]) ** 2 + (p.rgb[2] - rgb[2]) ** 2; if (d < bd) { bd = d; best = p; } }
  return best;
}

// How worn the cars of a map are. Scene pass 2026-12-24: most cars are in use (lacquer that still reflects, glass you
// can see through); the heavy chalk and the milky windows are kept for the old and the wrecked. Before it the shares
// were 0.3 / 0.62 / 0.85, age [0.1, 0.35, 0.6, 0.4] and dust [0.12, 0.55, 0.35, 0.3, 0.4], and every car read as clay.
//   parked / dusty / old: upper bounds of the story shares (the rest are wrecks)
//   age:  sun fade of the lacquer for parked, dusty, old (base, range)
//   dust: film on upward faces for parked, dusty (base, range), old (base, range)
//   glassFilm: share of the dust that also lies on the glass
export const WEAR = Object.freeze({ parked: 0.42, dusty: 0.7, old: 0.88, age: [0.05, 0.2, 0.45, 0.35], dust: [0.05, 0.26, 0.22, 0.2, 0.3], glassFilm: 0.38 });

// Variant for a placement at (x, z): stable for that spot (and for its mirror twin), varied across a map.
export function pickVariant(x, z, o = {}) {
  const h = hash01(Math.abs(x), Math.abs(z), 7.3), h2 = hash01(Math.abs(z), Math.abs(x), 1.1), h3 = hash01(Math.abs(x) * 0.5, Math.abs(z) * 0.3, 9.9);
  const story = h < WEAR.parked ? 'parked' : h < WEAR.dusty ? 'dusty' : h < WEAR.old ? 'old' : 'wreck';
  const old = story === 'old' || story === 'wreck';
  return {
    story, age: story === 'parked' ? WEAR.age[0] : story === 'dusty' ? WEAR.age[1] : WEAR.age[2] + WEAR.age[3] * h2,
    dirt: story === 'parked' ? 0.2 + 0.2 * h2 : 0.4 + 0.45 * h2, spray: 0.3 + 0.6 * h3,
    dust: story === 'parked' ? WEAR.dust[0] : story === 'dusty' ? WEAR.dust[1] + WEAR.dust[2] * h3 : WEAR.dust[3] + WEAR.dust[4] * h3,
    rust: old ? 0.45 + 0.5 * h2 : 0, primer: story === 'wreck' ? (h2 > 0.5 ? 'wingF' : 'door') : null,
    flat: story !== 'parked' && h2 > 0.6 ? Math.floor(h3 * 4) : -1, blocks: story === 'wreck' && h2 <= 0.6 && !o.lite ? 3 : -1,
    broken: story === 'wreck' ? (h3 > 0.5 ? ['side0L', 'rs'] : ['side1R']) : [], crazed: old && h3 > 0.4 ? ['ws'] : [],
    dents: story === 'wreck' || (story === 'old' && h3 > 0.5), lit: story === 'parked' && h3 > 0.55 ? 1 : 0,
    flip: h2 > 0.5, plate: Math.floor(h3 * 8),
  };
}
export const CLEAN = { story: 'parked', age: 0, dirt: 0.12, spray: 0.2, dust: 0.05, rust: 0, primer: null, flat: -1, blocks: -1, broken: [], crazed: [], dents: false, lit: 0, flip: false, plate: 0 };

// Dents on the sides of a battered car (vehicle space), from the variant.
export function dentsFor(spec, vr) {
  if (!vr.dents) return [];
  return [{ x: spec.axles[0] - 0.62, y: 0.6, r: 0.17, depth: 0.03, s: vr.flip ? 1 : -1 },
    { x: spec.axles[1] + 0.25, y: 0.74, r: 0.22, depth: 0.026, s: vr.flip ? -1 : 1 }, { x: spec.L / 2 - 0.6, y: 0.62, r: 0.13, depth: 0.02, s: 1 }];
}

// Per-vertex paint for a body (vehicle space): fn(p, n) -> { c: linear rgb, a: [dirt, flake, wear] }.
export function paintFn(spec, rgb, vr) {
  const paint = pickPaint(rgb), base = lin(paint.rgb), primer = lin([0.36, 0.36, 0.35]);
  const [axF, axR] = spec.axles, r = spec.tyre.r, L = spec.L, doors = spec.shut.doors, dents = dentsFor(spec, vr);
  const panelOf = (x) => { let k = 0; for (const d of doors) if (x < d) k++; return k; };
  // resprayed panels sit a shade off the factory colour
  const shade = [0, 1, 2, 3, 4].map((k) => 1 + (hash01(k, rgb[0], rgb[2]) - 0.5) * 0.09 * vr.age);
  return (p, n) => {
    const [x, y, z] = p, s = Math.sign(z) || 1;
    // every zone below fades in over a few centimetres: these values are interpolated across the
    // body's triangles, and a hard per-vertex switch would show up as a polygon-shaped patch
    const sideK = smoothstep(0.35, 0.65, Math.abs(n[2])), sideways = sideK > 0.5, pk = panelOf(x);
    let c = base.map((v) => v * (1 + (shade[pk] - 1) * sideK)), flake = paint.flake, wear = 0;
    const primed = (vr.primer === 'wingF' && s > 0 && x > doors[0] && y < spec.belt[3][1] + 0.1 && sideways) || (vr.primer === 'door' && s < 0 && pk === 1 && sideways);
    if (primed) { c = primer; flake = 0; wear = 0.22; }
    const nz = fbm(x * 2.3, y * 2.3, z * 2.3), nf = fbm(x * 7.0 + 3, y * 7.0, z * 7.0), up = smoothstep(0.45, 0.95, n[1]);
    // the dust film lies on the big flat panels, whose vertices are far apart: its variation is kept broad
    // enough for them to carry (the fine blotches are the shader's own per-pixel noise)
    const nd = vnoise(x * 1.3 + 11, y * 1.3, z * 1.3);
    // road film low down, spray fans behind each wheel, a filthy tail
    let g = smoothstep(0.7, 0.15, y) * 0.6 * vr.dirt;
    for (const ax of [axF, axR]) { const dx = ax - r * 0.7 - x; if (dx > 0 && dx < 1.2) g = Math.max(g, vr.spray * (1 - dx / 1.2) ** 1.5 * smoothstep(1.0, 0.3, y) * smoothstep(0, 0.15, dx)); }
    g = Math.max(g, vr.dirt * (0.55 + 0.35 * smoothstep(1.2, 0.4, y)) * smoothstep(-L / 2 + 0.45, -L / 2 + 0.2, x) * smoothstep(-0.05, -0.5, n[0]));
    g = Math.max(g, vr.dirt * 0.6 * smoothstep(L / 2 - 0.42, L / 2 - 0.15, x) * smoothstep(0.62, 0.42, y));
    let dirt = g * (0.6 + 0.8 * nz) + (0.12 + 0.88 * up) * vr.dust * 0.8 * (0.6 + 0.6 * nd);
    // sun fade on the roof, bonnet and boot; stone chips on the nose
    wear = Math.max(wear, up * vr.age * 0.3 * (0.6 + 0.6 * nz));
    wear = Math.max(wear, vr.age * (0.2 + 0.25 * nf) * smoothstep(L / 2 - 0.6, L / 2 - 0.35, x) * smoothstep(0.3, 0.65, n[0]));
    if (vr.rust > 0) {
      let k = smoothstep(0.4, 0.2, y) * 0.75;
      for (const ax of [axF, axR]) { const d = Math.hypot(x - ax, y - r) - (r + spec.archGap); if (d < 0.14) k = Math.max(k, 1 - Math.max(0, d) / 0.14); }
      for (const d of doors) k = Math.max(k, 0.8 * smoothstep(0.16, 0.05, Math.abs(x - d)) * smoothstep(0.6, 0.42, y));
      k *= vr.rust * smoothstep(0.3, 0.75, nz * 0.65 + nf * 0.35);
      wear = Math.max(wear, 0.3 * Math.min(1, k * 3) + 0.62 * k);
    }
    for (const d of dents) if (Math.sign(z) === d.s) { const q = ((x - d.x) ** 2 + (y - d.y) ** 2) / (d.r * d.r); if (q < 1.7) wear = Math.max(wear, (0.62 - q * 0.3) * smoothstep(1.7, 1.1, q)); }
    return { c, a: [Math.min(1, dirt), flake, Math.min(1, wear)] };
  };
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export { mix as mixRgb };
