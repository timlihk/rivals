// Central's parked cars: a modern saloon and a squarer taxi-style saloon. The body is one lofted surface
// (src/hk_car_body.js) with its kit (src/hk_car_parts.js), gathered into two meshes per version: the opaque
// body and the glazing, both shaded by the car program (src/hk_car_paint.js). Two versions: near (the full
// kit) and far (the silhouette, roof, glass, wheels); the tier's `nearCut` distance picks one per map cell
// (src/hk_frame.js). Invented shapes, no badges, plates that cannot be read. Local frame: x forward, z across.
// No collider here: the rank's boxes are src/hk_vehicles.js `taxi()`.
import * as THREE from 'three';
import { nearBuilder, nearOf, sheetQuad, vehicleOf } from './hk_near.js';
import { SALOON, TAXI, shape, loftBody } from './hk_car_body.js';
import { dress } from './hk_car_parts.js';
import { makeSoup } from './hk_car_soup.js';
import { boxGeo, place } from './geo.js';
import { placeVehicleSmart } from './vehicle_real_hook.js';
import { CAR_TYPES } from './vehicle_types.js';
import { CLEAN, hash01 } from './vehicle_look.js';
import { sceneLevel } from './scene_props.js';

const TAXI_RED = [0.5, 0.035, 0.035], TAXI_ROOF = [0.74, 0.75, 0.76];
const KERB_TYPES = ['sedan', 'estate', 'hatch', 'sedan'];        // what stands at the kerbs beside the taxis
const TAXI_SIGN = { x: 0.02, y: 1.452, w: 0.36, h: 0.115, d: 0.1 }; // the roof sign: along the car, base height, width, height, depth (m)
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

// One car at (x, z) heading ry. o.plain: a car beyond the play area, only ever the far lofted version. o.taxi: red
// under a silver roof; o.sign: with its roof sign. rgb: body colour (sRGB). A car that is not plain is the shared vehicle
// kit's saloon (src/vehicle_real_hook.js: the modelled body where its pack has loaded, the kit's built one until
// then), kept clean: a rank in use, not an abandoned street.
export function centralCar(b, M, x, z, ry, rgb, o = {}) {
  const D = nearBuilder(b, M), body = rgb || TAXI_RED, roof = o.taxi ? TAXI_ROOF : body, cs = Math.cos(ry), sn = Math.sin(ry);
  if (o.plain) {
    const t = carTemplate(!!o.taxi, true);
    t.meshes.forEach((m, i) => { if (m.i.length) b.add(vehicleOf(i ? M.carPane : M.carCoat), stand(m, x, z, ry, body, roof)); });
    return;
  }
  const h = hash01(x, z, 4.2), kind = o.taxi ? 'sedan' : KERB_TYPES[Math.floor(hash01(z, x, 1.7) * KERB_TYPES.length)];
  const vr = { ...CLEAN, dirt: 0.1 + 0.12 * h, dust: 0.03, spray: 0.25, age: 0.06, lit: 0, plate: Math.floor(h * 8) };
  placeVehicleSmart(b, M, CAR_TYPES[kind], x, z, ry, body, vr, { lite: sceneLevel() === 0, ...(o.taxi ? { roofRgb: TAXI_ROOF } : {}) }); // below High: the middle version only
  if (o.taxi && o.sign) {
    const S = TAXI_SIGN, at = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs], [sx, sz] = at(S.x, 0);
    D.P(place(boxGeo(S.d + 0.06, 0.03, S.w + 0.06, 0.008), sx, S.y + 0.015, sz, ry), 0.05, 0.05, 0.055);
    D.P(place(boxGeo(S.d, S.h, S.w, 0.02), sx, S.y + 0.03 + S.h / 2, sz, ry), 0.9, 0.88, 0.8);
    for (const s of [1, -1]) { const [qx, qz] = at(S.x + s * (S.d / 2 + 0.002), 0); b.add(nearOf(D.K.lit, x, z), sheetQuad('taxi', qx, S.y + 0.03 + S.h / 2, qz, S.w - 0.04, 0, ry + s * Math.PI / 2, S.h - 0.02)); }
  }
}
