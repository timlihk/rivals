// The crown of the West Lookout (round 7): the shallow upturned crescent that carries the top viewing deck,
// the form the real Peak's lookout is known by, built as a plain bronze shell (no copy of its cladding or
// signs). Drawn only: it hangs under and beside the deck slab, its belly above head height on the roof deck
// below and its tips below the top of the deck's balustrade, so it hides nobody and blocks no sightline.
import * as THREE from 'three';

// x0..x1: the shell's span (the deck slab is x -46..-28), z0..z1 its depth, belly: lowest point of the underside,
// tip: height of the ends, deckUnder: underside of the deck slab, seg: segments across the span
export const CROWN = Object.freeze({ x0: -47.6, x1: -26.4, z0: -13.1, z1: 1.6, belly: 26.15, tip: 28.55, deckUnder: 27.64, rim: 0.28, seg: 22 });

export function crownUnderY(x, C = CROWN) {
  const u = (x - (C.x0 + C.x1) / 2) / ((C.x1 - C.x0) / 2);
  return C.belly + (C.tip - C.rim - C.belly) * u * u;
}
export const crownTopY = (x, C = CROWN) => Math.max(C.deckUnder, crownUnderY(x, C) + C.rim);

export function crownGeometry(C = CROWN) {
  const pos = [], idx = [];
  const quad = (a, b, c, d) => { const i = pos.length / 3; pos.push(...a, ...b, ...c, ...d); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  for (let k = 0; k < C.seg; k++) {
    const xa = C.x0 + ((C.x1 - C.x0) * k) / C.seg, xb = C.x0 + ((C.x1 - C.x0) * (k + 1)) / C.seg;
    const ua = crownUnderY(xa, C), ub = crownUnderY(xb, C), ta = crownTopY(xa, C), tb = crownTopY(xb, C);
    quad([xa, ua, C.z1], [xa, ua, C.z0], [xb, ub, C.z0], [xb, ub, C.z1]);       // underside
    quad([xa, ua, C.z0], [xa, ta, C.z0], [xb, tb, C.z0], [xb, ub, C.z0]);       // north fascia
    quad([xb, ub, C.z1], [xb, tb, C.z1], [xa, ta, C.z1], [xa, ua, C.z1]);       // south fascia
    if (ta > C.deckUnder + 1e-6 || tb > C.deckUnder + 1e-6) quad([xa, ta, C.z0], [xa, ta, C.z1], [xb, tb, C.z1], [xb, tb, C.z0]); // rim top
  }
  for (const [x, flip] of [[C.x0, false], [C.x1, true]]) {                        // end caps
    const u = crownUnderY(x, C), t = crownTopY(x, C);
    if (flip) quad([x, u, C.z0], [x, t, C.z0], [x, t, C.z1], [x, u, C.z1]); else quad([x, u, C.z1], [x, t, C.z1], [x, t, C.z0], [x, u, C.z0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // the builder merges it with boxes: the same attributes (position, normal, uv) and an index
  const uv = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] + pos[i + 1], pos[i + 2]);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
