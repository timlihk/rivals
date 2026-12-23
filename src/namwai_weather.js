// Two weather presets made for the Nam Wai village map (available on every map): a bright humid
// afternoon and a rainy dusk. Registered through the weather system's public tables (PRESETS,
// WEATHER.choices / rules) when this module loads; they stay out of RANDOM's pool. Values follow the
// conventions documented in src/weather_presets.js.
import { WEATHER } from './config.js';
import { PRESETS } from './weather_presets.js';

export const NW_PRESETS = {
  afternoon: {
    label: 'HUMID AFTERNOON', desc: 'Bright sun, warm haze',
    sun: 1.05, env: 1.12, exposure: 1.02, sunTint: [1.05, 1.0, 0.92], shadow: 0.92,
    fog: 0.0045, fogTint: [1.03, 0.99, 0.9], fogMix: 0.55, fogBright: 1.06,
    veil: { a0: 0.6, a1: 0.12, top: [0.86, 0.91, 1.0], clouds: 0.22, stars: 0 },
    grade: [1.03, 1, 0.96, 1.05],
    precip: null, wet: 0, snow: 0, lens: null, lightning: false, lamps: 1, ambient: 0,
    audio: { rain: 0, wind: 0.16 },
  },
  raindusk: {
    label: 'RAINY DUSK', desc: 'Steady rain, lit windows',
    sun: 0.1, env: 0.85, exposure: 1.55, sunTint: [0.8, 0.88, 1.08], shadow: 0.2,
    fog: 0.0085, fogTint: [0.62, 0.7, 0.86], fogMix: 0.8, fogBright: 0.4,
    veil: { a0: 1, a1: 1, top: [0.5, 0.56, 0.72], clouds: 0.85, stars: 0 },
    grade: [0.94, 0.99, 1.08, 0.78],
    precip: { kind: 'rain', density: 0.6, fall: 9, wind: [1.4, 0.7], gust: 0.9 },
    wet: 0.9, snow: 0, lens: 'rain', lightning: false, lamps: 5, ambient: 0.012,
    indoor: { exp: 0.4, amb: 0.025 }, vmFill: 0.6,
    night: { lamp: [3.2, 2.25, 1.15], fill: [0.16, 0.2, 0.3], fillR: 14, rim: [0.2, 0.24, 0.36], solAmb: [0.22, 0.26, 0.38] },
    audio: { rain: 0.5, wind: 0.22 },
  },
};
// Bots see 140 m in the afternoon haze and 70 m in the rain; the rain also masks footsteps a little.
export const NW_RULES = { afternoon: { vis: 140, hear: 1 }, raindusk: { vis: 70, hear: 0.8 } };

for (const [k, p] of Object.entries(NW_PRESETS)) {
  if (!PRESETS[k]) PRESETS[k] = p;
  if (!WEATHER.rules[k]) WEATHER.rules[k] = NW_RULES[k];
  if (!WEATHER.choices.includes(k)) {
    const r = WEATHER.choices.indexOf('random');
    WEATHER.choices.splice(r < 0 ? WEATHER.choices.length : r, 0, k);
  }
}
