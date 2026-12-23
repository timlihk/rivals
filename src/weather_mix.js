// Blend of two weather presets (pure, no THREE / DOM), for a weather change in progress. Every number moves
// linearly from preset a (k = 0) to preset b (k = 1); a part one side lacks starts from "none": no overcast
// veil (alpha 0), no rain (density 0), no lens drops. The result is a preset like those in
// src/weather_presets.js, plus lensK / lightK (0..1 shares of the rain lens and of the storm's lightning).
//   mixPreset(a, b, k, baseFog)   baseFog: the map's own fog density, for a preset whose fog is null
//   mixRules(ra, rb, k)           AI vision range (by its reciprocal, so Infinity blends) and hearing
const lerp = (x, y, k) => x + (y - x) * k;
const NUM = ['sun', 'env', 'exposure', 'shadow', 'fogMix', 'fogBright', 'wet', 'snow', 'lamps', 'ambient'];
const ARR = ['sunTint', 'fogTint', 'grade'];
const arr = (x, y, k) => x.map((v, i) => lerp(v, y[i], k));

function mixVeil(a, b, k) {
  if (!a && !b) return null;
  const none = (o) => ({ a0: 0, a1: 0, top: o.top, clouds: 0, stars: 0 });
  const va = a || none(b), vb = b || none(a);
  return {
    a0: lerp(va.a0, vb.a0, k), a1: lerp(va.a1, vb.a1, k), top: arr(va.top, vb.top, k),
    clouds: lerp(va.clouds, vb.clouds, k), stars: lerp(va.stars, vb.stars, k),
  };
}

// a precip block with every optional field filled as src/weather_particles.js would fill it
const fullPrecip = (p) => ({
  kind: p.kind, density: p.density, fall: p.fall, wind: p.wind, gust: p.gust,
  length: p.length ?? 0.45 + p.fall * 0.03, width: p.width ?? 0.014, alpha: p.alpha ?? 0.5,
});

function mixPrecip(a, b, k) {
  if (!a && !b) return null;
  const pa = fullPrecip(a || { ...b, density: 0 }), pb = fullPrecip(b || { ...a, density: 0 });
  const out = { kind: k < 0.5 ? pa.kind : pb.kind, wind: arr(pa.wind, pb.wind, k) };
  for (const f of ['density', 'fall', 'gust', 'length', 'width', 'alpha']) out[f] = lerp(pa[f], pb[f], k);
  return out;
}

const indoorOf = (p) => p.indoor || { exp: 0, amb: 0 };

export function mixPreset(a, b, k, baseFog) {
  const out = { label: (k < 0.5 ? a : b).label, desc: (k < 0.5 ? a : b).desc };
  for (const f of NUM) out[f] = lerp(a[f] || 0, b[f] || 0, k);
  for (const f of ARR) out[f] = arr(a[f], b[f], k);
  out.fog = lerp(a.fog ?? baseFog, b.fog ?? baseFog, k);
  out.veil = mixVeil(a.veil, b.veil, k);
  out.precip = mixPrecip(a.precip, b.precip, k);
  const ia = indoorOf(a), ib = indoorOf(b);
  out.indoor = { exp: lerp(ia.exp, ib.exp, k), amb: lerp(ia.amb, ib.amb, k) };
  out.vmFill = lerp(a.vmFill || 0, b.vmFill || 0, k);
  out.lensK = lerp(a.lens === 'rain' ? 1 : 0, b.lens === 'rain' ? 1 : 0, k);
  out.lens = out.lensK > 0 ? 'rain' : null;
  out.lightK = lerp(a.lightning ? 1 : 0, b.lightning ? 1 : 0, k);
  out.lightning = out.lightK > 0;
  out.audio = { rain: lerp(a.audio.rain, b.audio.rain, k), wind: lerp(a.audio.wind, b.audio.wind, k) };
  return out;
}

const inv = (v) => (v > 0 && Number.isFinite(v) ? 1 / v : 0);
export function mixRules(ra, rb, k) {
  const r = lerp(inv(ra.vis), inv(rb.vis), k);
  return {
    vis: r > 0 ? 1 / r : Infinity,
    hear: lerp(ra.hear, rb.hear, k),
    shot: lerp(ra.shot ?? 1, rb.shot ?? 1, k),
  };
}
