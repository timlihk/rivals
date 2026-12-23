// Two weather presets for Headland Park (available on every map): a bright clear seaside noon with crisp
// sea haze over the distant islands, and a warm golden-hour sunset over the South China Sea. Registered
// through the weather system's public tables (PRESETS, WEATHER.choices / rules) on load.
import { WEATHER } from './config.js';
import { PRESETS } from './weather_presets.js';

export const OP_PRESETS = {
  seaside: {
    label: 'SEASIDE NOON', desc: 'Bright clear day, sea haze',
    sun: 1.05, env: 1.25, exposure: 1.02, sunTint: [1.03, 1.0, 0.94], shadow: 1,
    fog: 0.00024, fogTint: [0.88, 0.95, 1.05], fogMix: 0.42, fogBright: 1.02,
    veil: { a0: 0.42, a1: 0.06, top: [0.76, 0.88, 1.0], clouds: 0.14, stars: 0 },
    grade: [1.01, 1.0, 0.99, 1.06],
    precip: null, wet: 0, snow: 0, lens: null, lightning: false, lamps: 1, ambient: 0.045,
    indoor: { exp: 0.35, amb: 0.16 },
    audio: { rain: 0, wind: 0.18 },
  },
  golden: {
    label: 'GOLDEN HOUR', desc: 'Warm low light over the sea',
    sun: 0.68, env: 0.64, exposure: 1.22, sunTint: [1.32, 0.84, 0.50], shadow: 0.92,
    fog: 0.00046, fogTint: [1.28, 0.86, 0.62], fogMix: 0.72, fogBright: 0.84,
    veil: { a0: 0.80, a1: 0.52, top: [0.46, 0.47, 0.78], clouds: 0.28, stars: 0 },
    grade: [1.06, 0.99, 0.93, 1.06],
    precip: null, wet: 0, snow: 0, lens: null, lightning: false, lamps: 3, ambient: 0.035,
    indoor: { exp: 0.32, amb: 0.14 },
    audio: { rain: 0, wind: 0.14 },
  },
};
export const OP_RULES = { seaside: { vis: 170, hear: 1 }, golden: { vis: 155, hear: 1 } };

for (const [k, p] of Object.entries(OP_PRESETS)) {
  if (!PRESETS[k]) PRESETS[k] = p;
  if (!WEATHER.rules[k]) WEATHER.rules[k] = OP_RULES[k];
  if (!WEATHER.choices.includes(k)) {
    const r = WEATHER.choices.indexOf('random');
    WEATHER.choices.splice(r < 0 ? WEATHER.choices.length : r, 0, k);
  }
}
