// A scanned tree as crossed upright planes (round 4). The texture is a strip of views of one Poly Haven tree
// scan, baked with its own shadows by tools/f4-impostor-bake.mjs and shipped as the prop 'f4_canopy' (a pack
// only: without it every caller keeps the trees it built before). Plane i stands across the direction frame i
// was drawn from, so from any side the tree is seen as the photograph taken nearest to that side.
import { hasProp, propMaterials } from './assets_props.js';

// frames: views in the strip, over half a turn; aspect: width / height of one frame in metres (the bake prints it)
// lite: the same strip at a third of the size, embedded in the single-file page (the pack-only one is not there)
export const IMPOSTOR = Object.freeze({ key: 'f4_canopy', lite: 'f4_canopy_lite', frames: 3, aspect: 1.26, rows: 3 });

// The strip, or null while it is not loaded.
export function impostorMap() {
  const key = [IMPOSTOR.key, IMPOSTOR.lite].find((k) => hasProp(k));
  if (!key) return null;
  return propMaterials(key).find((m) => m && m.map)?.map || null;
}

// Geometry of a tree `h` metres high standing on y = base. Plain arrays, one entry per vertex:
// position, normal (leaning out from the trunk and up, so the planes shade as one round crown), uv, plane (the
// plane's own facing), lift (0 at the foot, 1 at the top: wind weight), and the triangle index.
export function impostorPlanes(h, base = 0, o = {}) {
  const { frames, aspect, rows } = { ...IMPOSTOR, ...o }, w = h * aspect;
  const position = [], normal = [], uv = [], plane = [], lift = [], index = [];
  for (let f = 0; f < frames; f++) {
    const a = (f / frames) * Math.PI, rx = Math.cos(a), rz = -Math.sin(a), nx = Math.sin(a), nz = Math.cos(a), first = position.length / 3;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= 2; c++) {
      const s = c / 2 - 0.5, t = r / rows, x = rx * s * w, z = rz * s * w, y = base + t * h;
      position.push(x, y, z);
      // out from the trunk and always up: a normal through zero on the trunk's line lit as a pale wedge
      const d = [x, (0.3 + 0.6 * t) * h, z], l = Math.hypot(d[0], d[1], d[2]);
      normal.push(d[0] / l, d[1] / l, d[2] / l);
      uv.push((f + c / 2) / frames, 1 - t); // glTF texture space (the prop loader keeps it): v = 1 is the foot of the picture
      plane.push(nx, 0, nz); lift.push(t);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < 2; c++) {
      const i = first + r * 3 + c;
      index.push(i, i + 1, i + 4, i, i + 4, i + 3);
    }
  }
  return { position, normal, uv, plane, lift, index };
}
