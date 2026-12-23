// Two-sided sign plate geometry shared by the Central and Hillside School sign builders (src/hk_signs.js,
// src/school_signs.js): one atlas cell drawn as a front quad and a back quad, so the lettering reads
// correctly from both sides. Callers keep their own atlas and material; only the quad maths is shared.
import * as THREE from 'three';

// The plate of atlas cell `cell` ([u0, v0, u1, v1] or null when the atlas has no such key), w x h metres,
// turned by ry about the vertical. The two faces sit `t` metres either side of the plate's centre, so the
// geometry is local to the plate and the caller places it. Returns null when the cell is missing.
export function signFaceGeo(cell, w, h, ry, t) {
  if (!cell) return null;
  const pos = [], nor = [], uv = [], idx = [];
  for (const side of [1, -1]) {
    const base = pos.length / 3, off = t * side, u0 = side > 0 ? cell[0] : cell[2], u1 = side > 0 ? cell[2] : cell[0];
    for (const [lx, ly, u, v] of [[-w / 2, -h / 2, u0, cell[1]], [w / 2, -h / 2, u1, cell[1]], [w / 2, h / 2, u1, cell[3]], [-w / 2, h / 2, u0, cell[3]]]) {
      pos.push(lx * Math.cos(ry) + off * Math.sin(ry), ly, -lx * Math.sin(ry) + off * Math.cos(ry));
      nor.push(side * Math.sin(ry), 0, side * Math.cos(ry));
      uv.push(u, v);
    }
    if (side > 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3); else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
