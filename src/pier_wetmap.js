// The apron's static low-frequency fields, computed once on the CPU when Pier's deck material is first built
// and read with one bilinear tap: R the standing-water field of src/pier_apron.js (slow settlement of the deck,
// wheel ruts along the two traffic lanes and the quay walks), G the broad tonal cloud of the concrete.
// Neither changes after load, and together they were eleven value-noise evaluations on every deck pixel.
// Fine terms (hollows under half a metre, sand, the joint lip, the weather's level) stay in the shader, so
// a pool's edge never shows this map's texels.
import * as THREE from 'three';

export const WETMAP = Object.freeze({ half: [36, 26], size: [768, 544], rutLane: 10.4, rutHalf: .86, rutWidth: .34, quay: 19.35, quayHalf: .62, quayWidth: .42 });
export const wetMapU = { pierWetMap: { value: null } };

// the shader's noise (src/surface_weathering.js), in single precision so the pools lie where the shader put them
const fr = Math.fround, fract = (x) => x - Math.floor(x);
export function ph(x, y) {
  let a = fract(fr(x * fr(.1031))), b = fract(fr(y * fr(.11369))), c = fract(fr(x * fr(.13787)));
  const d = fr(a * (b + 19.19) + b * (c + 19.19) + c * (a + 19.19));
  a = fr(a + d); b = fr(b + d); c = fr(c + d);
  return fract(fr((a + b) * c));
}
export function pn(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = ph(ix, iy), b = ph(ix + 1, iy), c = ph(ix, iy + 1), d = ph(ix + 1, iy + 1);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}
export const pf = (x, y) => .56 * pn(x, y) + .28 * pn(x * 2.1 + 8, y * 2.1 + 8) + .16 * pn(x * 4.23 - 13, y * 4.23 - 13);

// world metres -> water field scalar (without allocating)
export function wetFieldLevel(x, z) {
  const W = WETMAP, sz = Math.sign(z);
  const lane = Math.abs(z) - W.rutLane + .28 * Math.sin(x * .32), rt = Math.abs(Math.abs(lane) - W.rutHalf) / W.rutWidth;
  const qt = Math.abs(Math.abs(Math.abs(z) - W.quay) - W.quayHalf) / W.quayWidth;
  const rut = Math.exp(-rt * rt) * (.35 + .65 * pn(x * .11, sz * 3 + 2)) + Math.exp(-qt * qt) * (.30 + .70 * pn(x * .085 + 5, sz * 7));
  return .56 * pf(x * .083 + 4.3, z * .071 + 1.7) + .20 * pf(x * .31 + 3, z * .31 + 3) - .115 * rut;
}

// world metres -> [water field without its fine terms, tonal cloud]
export function wetField(x, z) {
  return [wetFieldLevel(x, z), pf(x * .085 + 7, z * .085 + 7)];
}

export function wetMapData() {
  const [w, h] = WETMAP.size, [hx, hz] = WETMAP.half, data = new Uint16Array(w * h * 2);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const f = wetField(((i + .5) / w * 2 - 1) * hx, ((j + .5) / h * 2 - 1) * hz), o = (j * w + i) * 2;
    data[o] = THREE.DataUtils.toHalfFloat(f[0]); data[o + 1] = THREE.DataUtils.toHalfFloat(f[1]);
  }
  return data;
}
export function pierWetMap() {
  if (!wetMapU.pierWetMap.value) {
    const t = new THREE.DataTexture(wetMapData(), WETMAP.size[0], WETMAP.size[1], THREE.RGFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.name = 'Pier apron fields'; t.needsUpdate = true;
    wetMapU.pierWetMap.value = t;
  }
  return wetMapU.pierWetMap;
}
// GLSL: uv of a world point in the map
export const wetMapUV = `(w*vec2(${(.5 / WETMAP.half[0]).toFixed(6)},${(.5 / WETMAP.half[1]).toFixed(6)})+.5)`;
