// Low clutter a working terminal leaves on the ground (desktop tiers only): lashing bars dropped in bundles by the
// stacks, twistlocks in heaps, timber dunnage, coiled mooring lines by the bollards, a reefer face on the white
// boxes. Nothing here is taller than a kerb, so it has no collider and cannot pass for cover.
import * as THREE from 'three';
import { beamGeo, cylGeo, place } from './geo.js';
import { seeded } from './port_containers.js';
import { CLUTTER } from './config_port_geo.js';

// A bundle of n lashing bars lying along angle `ry` at (x, z), a little splayed.
function lashingBundle(b, M, x, z, ry, n, rnd) {
  const L = CLUTTER.lashLen;
  for (let i = 0; i < n; i++) {
    const a = ry + (rnd() - 0.5) * 0.16, off = (i - n / 2) * 0.05, y = 0.02 + (i % 3 === 2 ? 0.035 : 0);
    const cx = x + Math.sin(a) * off, cz = z + Math.cos(a) * off, dx = Math.cos(a) * L / 2, dz = -Math.sin(a) * L / 2;
    b.add(M.steel, beamGeo(cx - dx, y, cz - dz, cx + dx, y, cz + dz, 0.032, 0.032));
    b.add(M.steel, place(cylGeo(0.05, 0.05, 0.03, 8), cx + dx, y, cz + dz, 0, 0, Math.PI / 2)); // eye end
  }
}

// A heap of twistlocks: small castings with a cone on top, scattered over a ~0.6 m patch.
function twistlockHeap(b, M, x, z, n, rnd) {
  for (let i = 0; i < n; i++) {
    const r = 0.32 * Math.sqrt(rnd()), a = rnd() * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    const ry = rnd() * Math.PI, y = 0.04 + (r < 0.15 ? 0.07 : 0);
    b.box(M.steel, px, y, pz, 0.18, 0.08, 0.1, { collide: false, ry });
    b.add(M.steel, place(cylGeo(0.02, 0.05, 0.07, 6), px, y + 0.075, pz));
  }
}

// Timber dunnage: a few square baulks lying roughly parallel.
function dunnage(b, M, x, z, ry, n, rnd) {
  for (let i = 0; i < n; i++) {
    const a = ry + (rnd() - 0.5) * 0.25, len = 1.6 + rnd() * 1.4, off = (i - n / 2) * 0.32 + rnd() * 0.08;
    const cx = x + Math.sin(a) * off, cz = z + Math.cos(a) * off, y = 0.06;
    b.box(M.wood, cx, y, cz, len, 0.12, 0.12, { collide: false, ry: a });
  }
}

// A coiled line lying flat: stacked rings of a rope-coloured paint.
function ropeCoil(b, M, x, z, r, colour) {
  const rope = M.paint(...colour);
  for (let k = 0; k < 3; k++) {
    const ring = new THREE.TorusGeometry(r - k * 0.06, 0.028, 5, 18);
    ring.rotateX(Math.PI / 2);
    b.add(rope, place(ring, x + k * 0.03, 0.03 + k * 0.05, z - k * 0.02));
  }
}

// m = +1 / -1: the map half (point mirror through the centre).
export function portClutter(b, M, m) {
  const rnd = seeded(m > 0 ? 71 : 113), X = (v) => v * m;
  for (const [x, z, ry, n] of CLUTTER.lashing) lashingBundle(b, M, X(x), X(z), ry, n, rnd);
  for (const [x, z, n] of CLUTTER.twistlocks) twistlockHeap(b, M, X(x), X(z), n, rnd);
  for (const [x, z, ry, n] of CLUTTER.dunnage) dunnage(b, M, X(x), X(z), ry, n, rnd);
  CLUTTER.coils.forEach(([x, z, r], i) => ropeCoil(b, M, X(x), X(z), r, CLUTTER.ropeColours[i % CLUTTER.ropeColours.length]));
}
