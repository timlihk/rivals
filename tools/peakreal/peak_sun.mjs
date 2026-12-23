// The Peak's sun direction as tools need it without loading three.js: the same numbers as PEAK_SUN in
// src/peak_fx.js (test/peak_real.test.mjs keeps the two equal).
const v = [-0.50, 0.548, 0.68], l = Math.hypot(...v);
export const PEAK_SUN_DIR = Object.freeze(v.map((c) => c / l));
