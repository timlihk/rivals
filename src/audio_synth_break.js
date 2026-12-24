// Pure recipes for breaking things (src/destruct.js raises AudioSys.destruct(kind, level, pos)): a pane
// cracking or shattering with shards raining down, a car's tempered window bursting into granules, a crate
// or pallet splintering, a tyre bursting and hissing flat, a lamp popping, a bin crumpling, a tyre stack falling,
// a wall breached, a timber wall split, a small building coming down. Float32Arrays at sample rate sr.
import { sec, white, brown, filter, envAD, fadeOut, mix, normalize, modes, grains, glide } from './audio_dsp.js';

const shards = (n, sr, rnd, count, span, at, hp) => filter(grains(n, sr, rnd, count, span, at, 0.003, 0.6), 'hp', hp, 0.7, sr);
const tinkles = (x, sr, rnd, count, from, span, gain) => {
  for (let k = 0; k < count; k++) {
    const f = 3000 + rnd() * 5000, at = sec(sr, from + Math.pow(rnd(), 0.8) * span), n = sec(sr, 0.12);
    const m = modes(n, sr, [[f, 0.03, 1], [f * 1.6, 0.02, 0.5]], rnd, 0.05);
    mix(x, m, gain * (0.3 + 0.7 * rnd()) * Math.exp(-(at / sr - from) / span), at);
  }
};

// hard pieces knocking against each other: short two-mode clacks between f0 and f1 Hz, thinning out over `span`
const knocks = (x, sr, rnd, count, from, span, gain, f0, f1) => {
  for (let k = 0; k < count; k++) {
    const f = f0 + rnd() * (f1 - f0), t = from + Math.pow(rnd(), 1.3) * span;
    const m = modes(sec(sr, 0.12), sr, [[f, 0.012 + rnd() * 0.02, 1], [f * 2.3, 0.008, 0.5]], rnd, 0.05);
    mix(x, m, gain * (0.35 + 0.65 * rnd()) * Math.exp(-(t - from) / span), sec(sr, t));
  }
};

const RECIPES = {
  // pane: level 1 = crack (a sharp tick and a short craze), 2 = shatter (burst, then shards fall for ~1 s)
  glass(sr, rnd, level) {
    if (level < 2) {
      const n = sec(sr, 0.25), x = envAD(filter(white(n, rnd), 'hp', 3000, 0.7, sr), sr, 0.0002, 0.003);
      mix(x, shards(n, sr, rnd, 18, 0.08, sec(sr, 0.003), 4000), 0.5);
      return x;
    }
    const n = sec(sr, 1.4), x = envAD(filter(white(n, rnd), 'hp', 1500, 0.6, sr), sr, 0.0003, 0.03);
    mix(x, envAD(filter(brown(n, rnd), 'lp', 600, 0.7, sr), sr, 0.001, 0.03), 0.4);
    mix(x, shards(n, sr, rnd, 160, 0.5, sec(sr, 0.005), 2500), 0.8);
    tinkles(x, sr, rnd, 26, 0.25, 0.8, 0.5);
    return x;
  },
  // tempered car glass: a burst into thousands of small granules
  vglass(sr, rnd, level) {
    if (level < 2) return RECIPES.glass(sr, rnd, 1);
    const n = sec(sr, 0.9), x = envAD(filter(white(n, rnd), 'hp', 2000, 0.6, sr), sr, 0.0003, 0.02);
    mix(x, filter(grains(n, sr, rnd, 400, 0.35, 0, 0.0012, 0.5), 'bp', 5000, 0.5, sr), 0.9);
    tinkles(x, sr, rnd, 10, 0.2, 0.5, 0.3);
    return x;
  },
  crate(sr, rnd) {
    const n = sec(sr, 0.9), x = modes(n, sr, [[260, 0.04, 0.6], [590, 0.025, 0.45], [1150, 0.015, 0.3]], rnd, 0.1);
    mix(x, envAD(filter(white(n, rnd), 'bp', 1600, 0.6, sr), sr, 0.0005, 0.03), 0.9);                    // the crack
    mix(x, filter(grains(n, sr, rnd, 40, 0.3, sec(sr, 0.01), 0.002, 0.5), 'bp', 2400, 0.7, sr), 0.5);    // splinters
    for (let k = 0; k < 4; k++) mix(x, envAD(filter(brown(n, rnd), 'lp', 700, 0.7, sr), sr, 0.001, 0.025), 0.4, sec(sr, 0.18 + rnd() * 0.45)); // pieces landing
    return x;
  },
  // tyre: a bang, then air rushing out
  tyre(sr, rnd) {
    const n = sec(sr, 1.6), x = envAD(filter(brown(n, rnd), 'lp', 900, 0.7, sr), sr, 0.0005, 0.02);
    mix(x, glide(n, sr, 110, 50, 0.05), 0.6);
    const hiss = filter(white(n, rnd), 'bp', 4500, 0.5, sr);
    for (let i = 0; i < n; i++) hiss[i] *= Math.min(1, i / (sr * 0.02)) * Math.exp(-i / (sr * 0.5));
    mix(x, hiss, 0.45, sec(sr, 0.01));
    return x;
  },
  // glassware (a bottle, a jar, a lamp globe): a short smash and a few pieces skittering
  glassware(sr, rnd) {
    const n = sec(sr, 0.7), x = envAD(filter(white(n, rnd), 'hp', 2200, 0.7, sr), sr, 0.0002, 0.012);
    mix(x, shards(n, sr, rnd, 60, 0.25, sec(sr, 0.003), 3000), 0.7);
    tinkles(x, sr, rnd, 12, 0.08, 0.45, 0.45);
    return x;
  },
  // a sheet-metal bin crumpling: a ringing clang, a rattle, the lid landing
  bin(sr, rnd) {
    const n = sec(sr, 0.9), x = modes(n, sr, [[420, 0.12, 0.7], [1130, 0.08, 0.5], [2310, 0.05, 0.35]], rnd, 0.08);
    mix(x, envAD(filter(white(n, rnd), 'bp', 2600, 0.6, sr), sr, 0.0004, 0.02), 0.6);
    mix(x, modes(sec(sr, 0.4), sr, [[700, 0.06, 0.5], [1650, 0.04, 0.3]], rnd, 0.05), 0.5, sec(sr, 0.3 + rnd() * 0.2));
    return x;
  },
  // a stack of tyres knocked over: dull rubber thumps, one after another
  tyreStack(sr, rnd) {
    const n = sec(sr, 1.1), x = new Float32Array(n);
    for (let k = 0; k < 4; k++) mix(x, envAD(filter(brown(n, rnd), 'lp', 260, 0.7, sr), sr, 0.001, 0.06), 0.8, sec(sr, k * (0.12 + rnd() * 0.1)));
    return x;
  },
  lamp(sr, rnd) {
    const n = sec(sr, 0.5), x = envAD(filter(white(n, rnd), 'hp', 2500, 0.7, sr), sr, 0.0002, 0.006);
    mix(x, glide(n, sr, 400, 200, 0.02), 0.3);
    tinkles(x, sr, rnd, 8, 0.05, 0.3, 0.4);
    return x;
  },
  // terracotta pot or stoneware crockery shattering: crisp clink modes + falling potsherds
  ceramic(sr, rnd) {
    const n = sec(sr, 0.8), x = modes(n, sr, [[1450, 0.05, 0.65], [2680, 0.035, 0.5], [4120, 0.022, 0.35]], rnd, 0.12);
    mix(x, envAD(filter(white(n, rnd), 'hp', 2000, 0.7, sr), sr, 0.0002, 0.014), 0.75);
    mix(x, shards(n, sr, rnd, 55, 0.3, sec(sr, 0.006), 2400), 0.65);
    for (let k = 0; k < 5; k++) mix(x, modes(sec(sr, 0.14), sr, [[1800 + rnd() * 1900, 0.02, 0.6]], rnd, 0.08), 0.45, sec(sr, 0.1 + rnd() * 0.4));
    return x;
  },
  // light plastic, moulded chair, cone or basket snapping and skittering
  plastic(sr, rnd) {
    const n = sec(sr, 0.65), x = modes(n, sr, [[380, 0.04, 0.55], [920, 0.025, 0.45], [1780, 0.015, 0.3]], rnd, 0.1);
    mix(x, envAD(filter(white(n, rnd), 'bp', 2100, 0.7, sr), sr, 0.0003, 0.018), 0.8);
    mix(x, filter(grains(n, sr, rnd, 24, 0.22, sec(sr, 0.008), 0.002, 0.5), 'bp', 1900, 0.8, sr), 0.45);
    return x;
  },
  // a wall breached (src/struct.js): the crack of masonry giving way, a dull thud, then bricks and stones
  // knocking down on each other and gravel running out for a second
  breach(sr, rnd) {
    const n = sec(sr, 1.9), x = envAD(filter(white(n, rnd), 'bp', 850, 0.5, sr), sr, 0.0004, 0.045);
    mix(x, envAD(filter(brown(n, rnd), 'lp', 170, 0.7, sr), sr, 0.002, 0.13), 1.1);
    knocks(x, sr, rnd, 16, 0.07, 1.1, 0.55, 420, 1500);
    mix(x, filter(grains(n, sr, rnd, 260, 1.2, sec(sr, 0.03), 0.0025, 0.5), 'bp', 1700, 0.5, sr), 0.42);
    return x;
  },
  // a wooden wall split open: boards cracking along the grain, splinters, planks dropping
  timber(sr, rnd) {
    const n = sec(sr, 1.3), x = modes(n, sr, [[190, 0.05, 0.7], [430, 0.03, 0.5], [960, 0.018, 0.3]], rnd, 0.1);
    mix(x, envAD(filter(white(n, rnd), 'bp', 1500, 0.6, sr), sr, 0.0004, 0.035), 1);
    for (let k = 0; k < 3; k++) mix(x, envAD(filter(white(n, rnd), 'bp', 1900 + rnd() * 900, 0.8, sr), sr, 0.0003, 0.012), 0.6, sec(sr, 0.03 + rnd() * 0.12));
    mix(x, filter(grains(n, sr, rnd, 70, 0.5, sec(sr, 0.01), 0.002, 0.5), 'bp', 2400, 0.7, sr), 0.5);
    knocks(x, sr, rnd, 6, 0.2, 0.8, 0.5, 240, 700);
    return x;
  },
  // a small building coming down: a rumble that swells and rolls off, heavy pieces landing, masonry knocking
  // and gravel running for two seconds
  collapse(sr, rnd) {
    const n = sec(sr, 3), x = filter(brown(n, rnd), 'lp', 130, 0.7, sr);
    for (let i = 0; i < n; i++) { const t = i / sr; x[i] *= 1.5 * Math.min(1, t / 0.12) * Math.exp(-Math.max(0, t - 0.3) / 0.8); }
    mix(x, envAD(filter(white(n, rnd), 'bp', 700, 0.5, sr), sr, 0.0005, 0.06), 0.8);
    for (let k = 0; k < 7; k++) mix(x, envAD(filter(brown(n, rnd), 'lp', 220 + rnd() * 120, 0.7, sr), sr, 0.001, 0.05), 0.7, sec(sr, 0.1 + rnd() * 1.5));
    knocks(x, sr, rnd, 34, 0.1, 2.2, 0.5, 350, 1400);
    mix(x, filter(grains(n, sr, rnd, 620, 2.3, sec(sr, 0.05), 0.0025, 0.5), 'bp', 1500, 0.5, sr), 0.4);
    return x;
  },
};
RECIPES.pallet = RECIPES.crate;
RECIPES.pot = RECIPES.ceramic;
RECIPES.crockery = RECIPES.ceramic;
RECIPES.can = RECIPES.bin;
RECIPES.sign = RECIPES.bin;
RECIPES.cone = RECIPES.plastic;
RECIPES.chair = RECIPES.plastic;
RECIPES.smallTable = RECIPES.crate;
RECIPES.fruitCrate = RECIPES.crate;
RECIPES.marketGoods = RECIPES.plastic;
RECIPES.screen = RECIPES.glassware;
RECIPES.lampFit = RECIPES.lamp;
export const BREAK_KINDS = Object.keys(RECIPES);

export function breakSound(sr, rnd, kind, level) {
  const r = RECIPES[kind] || RECIPES.crate, x = r(sr, rnd, level);
  filter(x, 'hp', 60, 0.7, sr);
  return normalize(fadeOut(x, sr, 0.08), 0.85);
}
