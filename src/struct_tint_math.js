// The arithmetic of a wall's colour (src/struct_tint.js), pure: no THREE / DOM; tests in test/struct_heap.test.mjs.
const LUM = [0.03, 0.62];  // a wall's colour is kept between these luminances (a probe can see white or black)
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function clampTint(c) {
  const l = lum(c);
  if (!(l > 0)) return [LUM[0], LUM[0], LUM[0]];
  const k = l > LUM[1] ? LUM[1] / l : l < LUM[0] ? LUM[0] / l : 1;
  return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
}
// area-weighted mean of [colour, weight] pairs, or null
export function meanTint(list) {
  let r = 0, g = 0, b = 0, w = 0;
  for (const [c, k] of list) { if (!c || !(k > 0)) continue; r += c[0] * k; g += c[1] * k; b += c[2] * k; w += k; }
  return w > 0 ? clampTint([r / w, g / w, b / w]) : null;
}

