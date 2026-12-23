// Central's parked cars: a modern saloon and a squarer taxi-style saloon. The body is one lofted surface
// (src/hk_car_body.js) with its kit (src/hk_car_parts.js), gathered into two meshes per version: the opaque
// body and the glazing, both shaded by the car program (src/hk_car_paint.js). Two versions: near (the full
// kit) and far (the silhouette, roof, glass, wheels); the tier's `nearCut` distance picks one per map cell
// (src/hk_frame.js). Invented shapes, no badges, plates that cannot be read. Local frame: x forward, z across.
// No collider here: the rank's boxes are src/hk_vehicles.js `taxi()`.
import * as THREE from 'three';
import { nearBuilder, nearOf, farOf, sheetQuad, vehicleOf } from './hk_near.js';
import { SALOON, TAXI, shape, loftBody } from './hk_car_body.js';
import { dress } from './hk_car_parts.js';
import { makeSoup } from './hk_car_soup.js';

const TAXI_RED = [0.5, 0.035, 0.035], TAXI_ROOF = [0.74, 0.75, 0.76];
const cache = new Map();
// One body in one version, in its own frame: { meshes: [body, glazing], quads, tris }.
export function carTemplate(taxi, far) {
  const key = (taxi ? 't' : 's') + (far ? 'f' : 'n');
  if (!cache.has(key)) {
    const soup = makeSoup(), sh = shape(taxi ? TAXI : SALOON);
    loftBody(soup, sh, far);
    const quads = dress(soup, sh, far);
    cache.set(key, { meshes: soup.done(), quads, tris: soup.tris + quads.length * 2 });
  }
  return cache.get(key);
}

const _c = new THREE.Color();
// A template mesh stood at (x, z) heading ry, its paint zones filled with the car's colours (sRGB).
export function stand(t, x, z, ry, body, roof) {
  const cs = Math.cos(ry), sn = Math.sin(ry), n = t.z.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = t.c.slice();
  const zone = [null, _c.setRGB(...body, THREE.SRGBColorSpace).toArray(), _c.setRGB(...roof, THREE.SRGBColorSpace).toArray()];
  for (let i = 0; i < n; i++) {
    const k = i * 3;
    P[k] = x + t.p[k] * cs + t.p[k + 2] * sn; P[k + 1] = t.p[k + 1]; P[k + 2] = z - t.p[k] * sn + t.p[k + 2] * cs;
    N[k] = t.n[k] * cs + t.n[k + 2] * sn; N[k + 1] = t.n[k + 1]; N[k + 2] = -t.n[k] * sn + t.n[k + 2] * cs;
    if (t.z[i]) C.set(zone[t.z[i]], k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('uv', new THREE.BufferAttribute(t.u.slice(), 2)); g.setIndex(new THREE.BufferAttribute(t.i.slice(), 1));
  return g;
}

// One car at (x, z) heading ry. o.plain: a car beyond the play area, only ever the far version. o.taxi: the taxi body, red under a silver roof, with its roof sign. rgb: body colour (sRGB).
export function centralCar(b, M, x, z, ry, rgb, o = {}) {
  const D = nearBuilder(b, M), body = rgb || TAXI_RED, roof = o.taxi ? TAXI_ROOF : body, cs = Math.cos(ry), sn = Math.sin(ry);
  for (const far of o.plain ? [true] : [false, true]) {
    const t = carTemplate(!!o.taxi, far), of = o.plain ? (m) => m : far ? farOf : nearOf; // o.plain: the far version at every distance
    t.meshes.forEach((m, i) => { if (m.i.length) b.add(of(vehicleOf(i ? M.carPane : M.carCoat), x, z), stand(m, x, z, ry, body, roof)); });
    if (!o.plain) for (const [cell, lx, ly, lz, w, h, face] of t.quads) b.add(of(cell === 'taxi' ? D.K.lit : D.K.plate, x, z), sheetQuad(cell, x + lx * cs + lz * sn, ly, z - lx * sn + lz * cs, w, 0, ry + face * Math.PI / 2, h));
  }
  D.mark('shade', x, z, 5.4, 2.7, ry, 0.016);                    // the soft shade round the car, and the dark under it
  D.mark('shade', x, z, 4.3, 1.75, ry, 0.019);
}
