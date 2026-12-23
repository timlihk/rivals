// Small vector helpers of the vegetation (src/namwai_flora.js, src/flora_scan.js).
export const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const ball = (rnd) => norm([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]);
