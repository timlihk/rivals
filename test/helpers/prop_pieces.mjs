// Stand-ins for a map's material palette and a reader for the geometry a prop builder queued, so the prop
// tests run in plain Node (no WebGL, no DOM) and look at what is drawn.
const noop = () => {};

// Any key is a material; calling or cloning one returns another stand-in. `key` names the material.
export function fakeMaterials() {
  const cache = new Map();
  const mat = (key) => {
    if (!cache.has(key)) {
      const f = () => mat(key + '()');
      f.key = key; f.userData = {}; f.clone = () => mat('clone:' + key);
      f.color = { multiplyScalar: noop, setRGB: noop, copy: noop };
      cache.set(key, f);
    }
    return cache.get(key);
  };
  return new Proxy({}, { get: (t, k) => mat(String(k)) });
}

// Every piece in the builder's batches, with its material key, bounds, centre, size and triangle count.
export function pieces(b) {
  const out = [];
  for (const [mat, arr] of b.batches) for (const g of arr) {
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    out.push({
      mat: mat.key,
      min: [min.x, min.y, min.z], max: [max.x, max.y, max.z],
      mid: [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2],
      size: [max.x - min.x, max.y - min.y, max.z - min.z],
      tris: (g.index?.count || g.attributes.position.count) / 3,
    });
  }
  return out;
}

export const total = (list) => list.reduce((n, p) => n + p.tris, 0);
export const within = (v, lo, hi) => v >= lo && v <= hi;
