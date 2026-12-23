// Weather presets (pure data + seeded picks, no THREE / DOM). Every value is relative to the map's own
// photographed-sky grade (src/sky.js), so one preset looks right on all seven maps:
//   sun / env / exposure: multipliers on sun irradiance, image-based sky light, tone-mapping exposure
//   sunTint: multiplier on the sun colour; shadow: shadow strength (1 = hard sun, 0 = none)
//   fog: FogExp2 density (null keeps the map's); fogTint / fogMix: the fog colour moves toward the
//        map horizon's brightness in this tint; fogBright scales it
//   veil: overcast dome over the photo sky. a0 / a1 alpha at the horizon / zenith (the horizon colour
//         is the fog colour, so far geometry and sky meet without a seam); top: zenith colour as a
//         multiple of the fog colour; clouds: moving cloud texture 0..1; stars 0..1
//   grade: post white balance (xyz) and saturation (w) multipliers
//   precip: 'rain' | 'snow' | null, density 0..1 of the particle budget, fall m/s, wind [x, z] m/s, gust
//   wet / snow: surface wetness and snow cover 0..1; lens: 'rain' | 'frost' | null screen-edge effect
//   lamps: multiplier on the lamp glow; audio: loop gains
//   ambient: flat sky fill (fraction of the map's sun) that keeps interiors playable in dark presets
//   indoor: eye adaptation under cover, { exp: exposure lift, amb: extra flat fill } at full shelter
//   vmFill: lowest sky fill on the first-person weapon
//   adaptK: share of the eye's shade / interior lift (src/render_gi.js) the preset allows (night: dark stays dark)
//   night: analytic lights in the surface hook (linear RGB): lamp = warm pool colour under each lamp
//          head, fill = soft light around the player's eye out to fillR m, rim = soldier edge light,
//          solAmb = flat light on the soldier only, so the opponent never sinks into the dark
import { WEATHER } from './config.js';
import { seeded } from './mathx.js';

export { seeded };

export const PRESETS = {
  clear: {
    label: 'CLEAR', desc: 'Sunny, long views',
    sun: 1, env: 1, exposure: 1, sunTint: [1, 1, 1], shadow: 1,
    fog: null, fogTint: [1, 1, 1], fogMix: 0, fogBright: 1,
    veil: null, grade: [1, 1, 1, 1],
    precip: null, wet: 0, snow: 0, lens: null, lightning: false, lamps: 1, ambient: 0,
    audio: { rain: 0, wind: 0.15 },
  },
  rain: {
    label: 'RAIN', desc: 'Grey skies, wet ground',
    sun: 0.12, env: 1.0, exposure: 1.48, sunTint: [0.92, 0.96, 1.05], shadow: 0.35,
    fog: 0.011, fogTint: [0.8, 0.86, 0.92], fogMix: 0.75, fogBright: 0.62,
    veil: { a0: 1, a1: 1, top: [0.78, 0.8, 0.84], clouds: 0.7, stars: 0 },
    grade: [0.97, 1, 1.04, 0.8],
    precip: { kind: 'rain', density: 0.65, fall: 9, wind: [1.2, 0.6], gust: 0.8 },
    wet: 0.85, snow: 0, lens: 'rain', lightning: false, lamps: 2.5, ambient: 0.006,
    indoor: { exp: 0.45, amb: 0.02 },
    audio: { rain: 0.5, wind: 0.25 },
  },
  storm: {
    label: 'STORM', desc: 'Heavy rain, thunder',
    sun: 0.08, env: 1.2, exposure: 1.7, sunTint: [0.9, 0.95, 1.08], shadow: 0.15,
    fog: 0.016, fogTint: [0.72, 0.78, 0.86], fogMix: 0.85, fogBright: 0.42,
    veil: { a0: 1, a1: 1, top: [0.62, 0.64, 0.7], clouds: 1, stars: 0 },
    grade: [0.95, 1, 1.07, 0.7],
    precip: { kind: 'rain', density: 1, fall: 11, wind: [3.2, 1.4], gust: 2.4 },
    wet: 1, snow: 0, lens: 'rain', lightning: true, lamps: 4, ambient: 0.015,
    indoor: { exp: 0.6, amb: 0.03 },
    audio: { rain: 0.85, wind: 0.6 },
  },
  snow: {
    label: 'SNOW', desc: 'Falling snow, white roofs',
    sun: 0.3, env: 0.85, exposure: 1.2, sunTint: [0.96, 0.98, 1.04], shadow: 0.45,
    fog: 0.012, fogTint: [0.9, 0.93, 0.98], fogMix: 0.85, fogBright: 0.95,
    veil: { a0: 1, a1: 1, top: [0.86, 0.88, 0.92], clouds: 0.5, stars: 0 },
    grade: [0.98, 1, 1.04, 0.78],
    precip: { kind: 'snow', density: 0.8, fall: 1.1, wind: [0.6, 0.3], gust: 0.6 },
    wet: 0.15, snow: 0.85, lens: 'frost', lightning: false, lamps: 1.5, ambient: 0,
    audio: { rain: 0, wind: 0.35 },
  },
  fog: {
    label: 'FOG', desc: 'Thick mist, short sight',
    sun: 0.3, env: 0.85, exposure: 1.25, sunTint: [1, 0.99, 0.97], shadow: 0.4,
    fog: 0.034, fogTint: [0.86, 0.88, 0.9], fogMix: 0.9, fogBright: 0.95,
    veil: { a0: 1, a1: 1, top: [1.02, 1.02, 1.03], clouds: 0.15, stars: 0 },
    grade: [1, 1, 1.01, 0.82],
    precip: null, wet: 0.3, snow: 0, lens: null, lightning: false, lamps: 1.5, ambient: 0,
    audio: { rain: 0, wind: 0.12 },
  },
  dusk: {
    label: 'DUSK', desc: 'Low golden light',
    sun: 0.55, env: 0.55, exposure: 1.25, sunTint: [1.25, 0.82, 0.55], shadow: 0.9,
    fog: 0.0045, fogTint: [1.25, 0.82, 0.62], fogMix: 0.75, fogBright: 0.75,
    veil: { a0: 0.8, a1: 0.55, top: [0.42, 0.45, 0.78], clouds: 0.25, stars: 0 },
    grade: [1.04, 0.99, 0.94, 1.02],
    precip: null, wet: 0, snow: 0, lens: null, lightning: false, lamps: 3, ambient: 0,
    audio: { rain: 0, wind: 0.12 },
  },
  night: {
    label: 'NIGHT', desc: 'Moonlight, dark corners',
    sun: 0.22, env: 1.3, exposure: 2.95, sunTint: [0.62, 0.74, 1.15], shadow: 0.85,
    fog: 0.009, fogTint: [0.42, 0.52, 0.85], fogMix: 0.9, fogBright: 0.1,
    veil: { a0: 1, a1: 1, top: [0.32, 0.38, 0.62], clouds: 0.3, stars: 1 },
    grade: [0.94, 0.99, 1.1, 0.72],
    precip: null, wet: 0, snow: 0, lens: null, lightning: false, lamps: 12, ambient: 0.02,
    indoor: { exp: 0.25, amb: 0.012 }, vmFill: 0.55, adaptK: 0.45,
    night: { lamp: [4.2, 2.7, 1.15], fill: [0.28, 0.34, 0.48], fillK: 0.45, fillR: 15, rim: [0.3, 0.36, 0.5], solAmb: [0.32, 0.37, 0.5] },
    audio: { rain: 0, wind: 0.1 },
  },
};


// A menu choice to a concrete preset key: 'random' draws from the pool with rnd(); unknown -> 'clear'.
export function resolveChoice(choice, rnd) {
  if (choice === 'random') {
    const pool = WEATHER.randomPool;
    return pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))];
  }
  return PRESETS[choice] ? choice : 'clear';
}

// The weather of a match: resolved preset plus the seed that drives lightning timing.
export function pickWeather(choice, seed) {
  const s = seed >>> 0;
  return { wx: resolveChoice(choice, seeded(s ^ 0x9e3779b9)), ws: s };
}

// Lightning strikes as [{ t, pulses: [{ t, k }], thunder }] from `from` to `until` s, deterministic per
// seed. Pulses of one strike are at least L.pulseGap s apart and there are at most L.pulses[1] of them
// (no strobing); strikes are L.gap[0]..L.gap[1] s apart.
export function lightningSchedule(seed, from, until, L = WEATHER.lightning) {
  const rnd = seeded(seed), out = [];
  let t = from + L.gap[0] * 0.5 + rnd() * (L.gap[1] - L.gap[0]) * 0.5;
  while (t < until) {
    const n = L.pulses[0] + Math.floor(rnd() * (L.pulses[1] - L.pulses[0] + 1));
    const pulses = [];
    for (let i = 0; i < n; i++) pulses.push({ t: t + i * (L.pulseGap + rnd() * 0.1), k: i === 0 ? 1 : 0.55 + rnd() * 0.3 });
    out.push({ t, pulses, thunder: L.thunder[0] + rnd() * (L.thunder[1] - L.thunder[0]) });
    t += L.gap[0] + rnd() * (L.gap[1] - L.gap[0]);
  }
  return out;
}

// Flash brightness 0..1 at time t for one strike: each pulse rises in 20 ms and decays over L.pulseLen.
export function flashAt(strike, t, L = WEATHER.lightning) {
  let f = 0;
  for (const p of strike.pulses) {
    const a = t - p.t;
    if (a < 0 || a > L.pulseLen * 3) continue;
    const v = a < 0.02 ? a / 0.02 : Math.exp(-(a - 0.02) / L.pulseLen);
    f = Math.max(f, v * p.k);
  }
  return f;
}
