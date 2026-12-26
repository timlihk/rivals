// Photographed skies of every map but The Peak (src/peak_real_config.js SKY): pure data, no THREE, no DOM.
// The photographs are CC0 pure-sky HDRIs (tools/real/sky_sources.mjs, CREDITS.md), baked by tools/real-skies.mjs
// with their sun turned and raised onto the map's own (MAP_SUNS, checked against the maps by test/photo_sky.test.mjs).
const unit = (v) => { const l = Math.hypot(...v); return v.map((c) => c / l); };
const MAP_SUNS = Object.freeze({
  pier: unit([0.9115, 0.2164, 0.3498]),
  port: unit([0.84, 0.25, 0.48]),
  bridge: unit([0.76, 0.24, -0.60]),
  town: [Math.cos(-2.79) * Math.cos(0.31), Math.sin(0.31), Math.sin(-2.79) * Math.cos(0.31)],
  school: unit([-0.853, 0.259, 0.453]),
  namwai: unit([-0.783, 0.276, -0.557]),
  oceanpark: unit([-0.24, 0.527, 0.92]),
  hkcentral: unit([0.131, 0.334, -0.933]),
});
export const mapSun = (map) => MAP_SUNS[map];
export const PHOTO_SKY_MAPS = Object.freeze(Object.keys(MAP_SUNS));

// gain: brings the photograph to the light the generated plate gave level ground, so shade and exposure stay where the
//   map was tuned (measured on the plates themselves: tools/sky-calibrate.mjs)
// blend: degrees above the horizon over which the photograph meets the map's fog colour
// haze: warm tint of that low band toward the sun
// away: the visible dome away from the sun, where the photograph at the gain above shows darker than the light it
//   gives (a map whose look multiplies the sky light, Old Town's fill of 1.5, showed a navy dome over sunlit fronts).
//   Seen only: the plate that lights the map and the reflections keep `gain`. gain: times the photograph there;
//   horizon: added to it at the horizon band, falling to 1/e every `fall` degrees of elevation (a clear sky pales
//   toward the horizon); desat: share of colour taken out (most low down); from / to: degrees from the sun over
//   which it fades from whole to nothing, so the glow round the sun stays as photographed.
export const PHOTO_SKY = Object.freeze({
  pier: { gain: 2.29, blend: 4, haze: 0.3 },
  port: { gain: 2.26, blend: 4, haze: 0.3 },
  bridge: { gain: 0.575, blend: 4, haze: 0.3 },
  town: { gain: 1.27, blend: 5, haze: 0.4, away: { gain: 2.2, horizon: 0.6, fall: 28, desat: 0.18, from: 80, to: 30 } },
  school: { gain: 0.282, blend: 4, haze: 0.3 },
  namwai: { gain: 0.285, blend: 4, haze: 0.3 },
  oceanpark: { gain: 2.7, blend: 4, haze: 0.3 },
  hkcentral: { gain: 2.58, blend: 4, haze: 0.3 },
});
