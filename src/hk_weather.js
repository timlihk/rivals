// Two weather presets made for the Hong Kong Central map (available on every map): NEON RAIN, a wet
// subtropical night with the city lit up, and HUMID SUN, a clear day in warm harbour haze. Registered
// through the weather system's public tables (PRESETS, WEATHER.choices / rules) when this module loads;
// they stay out of RANDOM's pool. Values follow the conventions documented in src/weather_presets.js.
import { WEATHER } from './config.js';
import { PRESETS } from './weather_presets.js';

export const HK_PRESETS = {
  neon: {
    label: 'NEON RAIN', desc: 'Wet night, city lights',
    sun: 0.16, env: 3.0, exposure: 2.5, sunTint: [0.62, 0.7, 1.12], shadow: 0.45,
    fog: 0.0105, fogTint: [0.58, 0.52, 0.78], fogMix: 0.9, fogBright: 0.24,
    veil: { a0: 1, a1: 1, top: [0.34, 0.3, 0.44], clouds: 0.75, stars: 0 },
    grade: [0.99, 0.96, 1.08, 0.95],
    precip: { kind: 'rain', density: 0.7, fall: 9, wind: [1.0, 0.5], gust: 0.8 },
    wet: 1, snow: 0, lens: 'rain', lightning: false, lamps: 12, ambient: 0.05,
    indoor: { exp: 0.2, amb: 0.02 }, vmFill: 0.8,
    night: { lamp: [3.0, 2.15, 1.3], fill: [0.3, 0.3, 0.46], fillR: 15, rim: [0.36, 0.3, 0.52], solAmb: [0.34, 0.34, 0.5] },
    audio: { rain: 0.55, wind: 0.2 },
  },
  humid: {
    label: 'HUMID SUN', desc: 'Clear day, warm haze',
    sun: 0.95, env: 1.1, exposure: 1.0, sunTint: [1.04, 1.0, 0.93], shadow: 0.9,
    fog: 0.0042, fogTint: [1.02, 0.98, 0.9], fogMix: 0.5, fogBright: 1.05,
    veil: { a0: 0.55, a1: 0.1, top: [0.85, 0.9, 1.0], clouds: 0.2, stars: 0 },
    grade: [1.02, 1, 0.97, 1.04],
    precip: null, wet: 0, snow: 0, lens: null, lightning: false, lamps: 1, ambient: 0,
    audio: { rain: 0, wind: 0.12 },
  },
};
// Central's own CLEAR (src/weather.js swaps it in on this map only): the
// same light and rules as CLEAR, on streets a shower has just left wet. No rain falls: the menu says Clear.
export const afterRain = {
  ...PRESETS.clear, wet: 0.92,
  audio: { rain: 0, wind: 0.14 },
};
export const HK_RULES = { neon: { vis: 60, hear: 0.75 }, humid: { vis: 140, hear: 1 } };

for (const [k, p] of Object.entries(HK_PRESETS)) {
  if (!PRESETS[k]) PRESETS[k] = p;
  if (!WEATHER.rules[k]) WEATHER.rules[k] = HK_RULES[k];
  if (!WEATHER.choices.includes(k)) {
    const r = WEATHER.choices.indexOf('random');
    WEATHER.choices.splice(r < 0 ? WEATHER.choices.length : r, 0, k);
  }
}
