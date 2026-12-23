// Foliage of Central built from leaf cards: flat sprays of leaves (the leaves themselves are cut out of
// each card in the shader, src/hk_surface.js "leafCard") scattered through a crown, facing every way, with
// normals that point out of the crown so the mass shades as one rounded form. No sphere clumps.
import * as THREE from 'three';

const rnd = (seed, k) => { const s = Math.sin(seed * 91.3 + k * 47.7) * 43758.5453; return s - Math.floor(s); };

// n cards of about `size` metres inside the ellipsoid (rx, ry, rz) at (cx, cy, cz); nothing leaves it.
// droop > 0 hangs the cards (palms, weeping figs); shell 0..1 keeps them towards the outside.
export function leafCards(cx, cy, cz, rx, ry, rz, n, seed, size, o = {}) {
  // typed arrays written in place: thousands of cards per map, so no growing lists for the collector to chase
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uv = new Float32Array(n * 8), idx = new Uint16Array(n * 6), shell = o.shell ?? 0.45, droop = o.droop || 0;
  let v = 0;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const u = rnd(seed, i * 5 + 1) * Math.PI * 2, el = Math.acos(1.6 * rnd(seed, i * 5 + 2) - 0.75), t = shell + (1 - shell) * Math.sqrt(rnd(seed, i * 5 + 3));
    N.set(Math.sin(el) * Math.cos(u), Math.cos(el), Math.sin(el) * Math.sin(u));
    const s = size * (0.7 + 0.6 * rnd(seed, i * 5 + 4)), k = Math.max(0, 1 - (s * 0.62) / Math.min(rx, ry, rz));
    P.set(cx + N.x * rx * t * k, cy + N.y * ry * t * k, cz + N.z * rz * t * k);
    // the card lies roughly across the outward direction, tilted at random, its long side falling away
    A.set(rnd(seed, i * 5 + 5) - 0.5, rnd(seed, i * 7 + 6) - 0.5 - droop, rnd(seed, i * 9 + 7) - 0.5).normalize();
    B.crossVectors(N, A).normalize(); A.crossVectors(B, N).lerp(N, 0.35 * (rnd(seed, i * 3 + 8) - 0.3)).normalize();
    const base = v, h = s * 0.5;
    for (let c = 0; c < 4; c++, v++) {
      const a = c === 0 || c === 3 ? -1 : 1, b2 = c < 2 ? -1 : 1;
      Q.copy(P).addScaledVector(A, a * h).addScaledVector(B, b2 * h * 0.8);
      pos[v * 3] = Q.x; pos[v * 3 + 1] = Q.y; pos[v * 3 + 2] = Q.z;
      nor[v * 3] = N.x * 0.8; nor[v * 3 + 1] = N.y * 0.8 + 0.35; nor[v * 3 + 2] = N.z * 0.8;
      uv[v * 2] = a * 0.5 + 0.5; uv[v * 2 + 1] = b2 * 0.5 + 0.5;
    }
    idx.set([base, base + 1, base + 2, base, base + 2, base + 3], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// Sprays for a crown lobe: n cards whose foot stands inside the ellipsoid (rx, ry, rz) at (cx, cy, cz) and whose
// length runs outward and a little up (the scanned twig is drawn from the middle of the card's v = 1 edge to its tip
// at v = 0, src/hk_leaf_scan.js), so the outline of the crown is leaf tips with sky between them and never the edge
// of a sheet. o.axis: [x, y, z] the crown's own centre, which the cards' normals point away from (the whole crown
// shades as one rounded mass, each lobe a swelling on it); o.droop hangs the lower sprays; o.shell as leafCards.
export function sprayCards(cx, cy, cz, rx, ry, rz, n, seed, size, o = {}) {
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uv = new Float32Array(n * 8), idx = new Uint16Array(n * 6);
  const shell = o.shell ?? 0.4, droop = o.droop || 0, ax = o.axis || [cx, cy, cz];
  const D = new THREE.Vector3(), U = new THREE.Vector3(), R = new THREE.Vector3(), F = new THREE.Vector3(), N = new THREE.Vector3(), Q = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < n; i++) {
    const u = rnd(seed, i * 5 + 1) * Math.PI * 2, el = Math.acos(1.7 * rnd(seed, i * 5 + 2) - 0.8), t = shell + (1 - shell) * Math.sqrt(rnd(seed, i * 5 + 3));
    D.set(Math.sin(el) * Math.cos(u), Math.cos(el), Math.sin(el) * Math.sin(u));
    const s = size * (0.72 + 0.56 * rnd(seed, i * 5 + 4));
    // the foot sits back from the lobe's surface by most of the spray's length, so the tips make the outline
    F.set(cx + D.x * Math.max(0, rx * t - s * 0.55), cy + D.y * Math.max(0, ry * t - s * 0.45), cz + D.z * Math.max(0, rz * t - s * 0.55));
    N.set(F.x - ax[0], (F.y - ax[1]) * 1.2, F.z - ax[2]).normalize();
    // outward from the lobe, pulled outward from the crown, turned up to the light or hung where the crown is low
    D.multiplyScalar(0.6).addScaledVector(N, 0.55);
    D.x += (rnd(seed, i * 7 + 5) - 0.5) * 0.7; D.z += (rnd(seed, i * 9 + 6) - 0.5) * 0.7;
    D.y += 0.28 - droop * (0.5 + 0.9 * Math.max(0, -D.y)) + (rnd(seed, i * 3 + 7) - 0.5) * 0.5;
    D.normalize();
    R.set(rnd(seed, i * 11 + 8) - 0.5, rnd(seed, i * 13 + 9) - 0.5, rnd(seed, i * 17 + 10) - 0.5);
    U.crossVectors(D, R).normalize();
    const w = s * 0.5, base = v, twist = (rnd(seed, i * 19 + 11) - 0.5) * 0.3 * s;
    R.crossVectors(U, D); // the card's own face normal: its far corners lie a little off the plane
    for (let c = 0; c < 4; c++, v++) {
      const side = c === 0 || c === 3 ? -1 : 1, far = c > 1 ? 1 : 0;
      Q.copy(F).addScaledVector(U, side * w).addScaledVector(D, far * s).addScaledVector(R, far * side * twist);
      pos[v * 3] = Q.x; pos[v * 3 + 1] = Q.y; pos[v * 3 + 2] = Q.z;
      nor[v * 3] = N.x * 0.8; nor[v * 3 + 1] = N.y * 0.8 + 0.35; nor[v * 3 + 2] = N.z * 0.8;
      uv[v * 2] = side * 0.5 + 0.5; uv[v * 2 + 1] = 1 - far;
    }
    idx.set([base, base + 1, base + 2, base, base + 2, base + 3], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
