// Shared hardware for the energy weapons (ARC CASTER, FROSTBITE RAY, RICOCHET DISC): gun-shaded accent
// materials (glazed ceramic, enamel paints, frost), fasteners, panel lines, cables with connectors and
// strain reliefs, helical windings, heat-sink fin blocks, dial gauges. Everything is built from the
// weapon_geo.js helpers so parts merge per material (compact) and get edge wear / AO / finish patterns.
import * as THREE from 'three';
import { add, box, cyl, finish, lathe, normalize, rbox, repeat } from './weapon_geo.js';
import { FIN, R, hd } from './weapon_kit.js';
import { facingSocket } from './weapon_trim.js';
import { gunHook } from './weapon_shader.js';

const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const CACHE = new WeakMap();

// Gun-shaded material sharing the gun detail textures of material set M (plain PBR when M has none).
function gunMat(M, color, rough, metal, o, extra = {}) {
  const mat = new THREE.MeshPhysicalMaterial({ color: srgb(...color), roughness: rough, metalness: metal, ...extra });
  const u = M.anod && M.anod.userData && M.anod.userData.gun;
  return u ? gunHook(mat, { detail: u.uDetail.value, smudge: u.uSmudge.value }, o) : mat;
}

// Accent materials for the energy family, one set per material set M (created on first use).
export function energyMats(M) {
  let e = CACHE.get(M);
  if (e) return e;
  e = {
    // glazed HV porcelain: grey glaze, glossy, chips show the darker body
    ceramic: gunMat(M, [0.6, 0.61, 0.6], 0.18, 0, { wearCol: [0.4, 0.36, 0.32], wear: 0.35, scratch: 0.05, grain: 0.06, wearMetal: 0, grime: 0.7, smear: 0.25, edge: 0.5 },
      { clearcoat: 0.9, clearcoatRoughness: 0.08 }),
    // slate-blue industrial enamel over steel (tesla / disc housings)
    navy: gunMat(M, [0.07, 0.095, 0.14], 0.55, 0.1, { wearCol: [0.5, 0.5, 0.5], wear: 0.8, scratch: 0.3, grain: 0.25, bump: 0.15, wearMetal: 0.8, smear: 0.4 },
      { clearcoat: 0.35, clearcoatRoughness: 0.4 }),
    // cryo-equipment white enamel
    white: gunMat(M, [0.58, 0.61, 0.64], 0.5, 0.05, { wearCol: [0.42, 0.43, 0.44], wear: 0.75, scratch: 0.3, grain: 0.2, bump: 0.12, wearMetal: 0.8, smear: 0.35, grime: 0.7 },
      { clearcoat: 0.3, clearcoatRoughness: 0.4 }),
    // safety-yellow enamel for warning plates and bands
    hazard: gunMat(M, [0.8, 0.56, 0.05], 0.5, 0, { wearCol: [0.45, 0.45, 0.45], wear: 0.85, scratch: 0.3, grain: 0.2, wearMetal: 0.7, smear: 0.3 },
      { clearcoat: 0.2, clearcoatRoughness: 0.5 }),
    // hoar frost on cold lines: matte, crystalline bump, no metal under it
    frost: gunMat(M, [0.6, 0.67, 0.74], 0.85, 0, { wear: 0, scratch: 0, grain: 0.7, bump: 0.8, edge: 0, wearMetal: 0, smear: 0, grime: 0.05 },
      { sheen: 0.3, sheenRoughness: 0.7, sheenColor: srgb(0.7, 0.8, 0.9) }),
  };
  CACHE.set(M, e);
  return e;
}

// Rounded box: 2 bevel segments at hd, 1 at lite (a third of the triangles).
export function rb(w, h, d, r = 0.002) {
  return rbox(w, h, d, r, hd() ? 2 : 1);
}

// Socket-head cap screw on a surface: head along `axis` ('x' | 'y' | 'z', sign s = which way it faces).
// hd only (arm's-reach detail). r = head radius.
export function capScrew(g, M, x, y, z, axis = 'x', s = 1, r = 0.0022) {
  if (!hd()) return;
  add(g, facingSocket(r, r * .9, axis, s), M.park, x, y, z);
}

// Flush rivet / button head (dome), hd only.
export function rivet(g, M, mat, x, y, z, axis = 'x', s = 1, r = 0.0016) {
  if (!hd()) return;
  const d = lathe([[0, 0], [r, 0], [r * 0.9, r * 0.35], [r * 0.5, r * 0.6], [0, r * 0.65]], 10);
  const rot = { x: [0, s * Math.PI / 2, 0], y: [-s * Math.PI / 2, 0, 0], z: [0, s > 0 ? 0 : Math.PI, 0] }[axis];
  add(g, d, mat, x, y, z, rot[0], rot[1], rot[2]);
}

// Panel seam: a dark groove strip proud of a flat surface by a hair (w x h x d box, M.black).
export function seam(g, M, x, y, z, w, h, d) {
  add(g, box(w, h, d), M.black, x, y, z);
}

// Tube geometry along points [[x,y,z]...] (smooth Catmull-Rom path), radius r. Keeps its smooth normals.
export function cableGeo(points, r, radial = 10) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const n = Math.max(8, Math.round(curve.getLength() / 0.006));
  return normalize(new THREE.TubeGeometry(curve, hd() ? n : Math.ceil(n / 2), r, R(radial), false), null, 0, false);
}

// Helical winding (wire radius wr) on radius rc from z0 to z1 with `turns` turns, around the z axis.
export function helixGeo(rc, wr, z0, z1, turns, radial = 6) {
  const per = R(28);
  class Helix extends THREE.Curve {
    getPoint(t, out = new THREE.Vector3()) {
      const a = t * turns * Math.PI * 2;
      return out.set(Math.cos(a) * rc, Math.sin(a) * rc, z0 + (z1 - z0) * t);
    }
  }
  return normalize(new THREE.TubeGeometry(new Helix(), Math.ceil(turns * per), wr, Math.min(radial,R(radial)), false), null, 0, false);
}

// Cable end: knurled coupling nut + ribbed rubber strain-relief boot, built along +z from the origin
// (nut at z 0..len*0.35, boot tapering to the cable radius cr). Returns [nutGeo, bootGeo].
export function connectorGeo(cr, nr, len) {
  const nl = len * 0.35;
  const nut = finish(lathe([[nr * 0.7, 0], [nr, 0.0008], [nr, nl - 0.0008], [nr * 0.8, nl]], R(16)), FIN.knurl, 'z');
  const pts = [[nr * 0.82, nl]];
  const ribs = hd() ? 4 : 0;
  for (let i = 0; i < ribs; i++) {
    const t0 = nl + ((len - nl) * (i + 0.2)) / (ribs + 1), rr = nr * 0.82 + (cr * 1.15 - nr * 0.82) * (i / ribs);
    pts.push([rr, t0], [rr * 1.08, t0 + 0.001], [rr, t0 + 0.002]);
  }
  pts.push([cr * 1.12, len], [cr, len + 0.002]);
  return [nut, lathe(pts, R(14))];
}

// Place a geometry built along +z so that +z points along direction d (unit [x,y,z]) at p.
export function addAlong(g, geo, mat, p, d) {
  const m = add(g, geo, mat, p[0], p[1], p[2]);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...d).normalize());
  return m;
}

// Heat-sink block on the side sx (+1 right / -1 left) of a housing whose wall is at x = wallX: base plate
// and n vertical fins from z0 to z1, y0..y1, fins depth fd. All in material mat.
export function finBlock(g, mat, sx, wallX, z0, z1, y0, y1, fd, n) {
  const h = y1 - y0, yc = (y0 + y1) / 2;
  add(g, rb(0.003, h + 0.006, z1 - z0 + 0.006, 0.001), mat, sx * (wallX + 0.0015), yc, (z0 + z1) / 2);
  const fin = hd() ? rbox(0.0016, h, fd, 0.0006, 1) : box(0.0016, h, fd);
  repeat(n, (i) => add(g, fin, mat, sx * (wallX + 0.003 + fd / 2), yc, z0 + ((z1 - z0) * (i + 0.5)) / n, 0, Math.PI / 2, 0));
}

// Round dial gauge facing +z of a local frame (bezel radius r): stainless bezel, white face with tick
// marks, yellow sector, black needle. Returns a Group: place / orient it, then mergeInto(g, it).
export function gauge(M, E, r) {
  const q = new THREE.Group();
  add(q, lathe([[0, -0.012], [r * 0.92, -0.012], [r, -0.009], [r, 0.001], [r * 0.86, 0.0022], [r * 0.82, 0.0012]], R(28)), M.stainless);
  add(q, cyl(r * 0.82, r * 0.82, 0.001, R(28), 'z'), E.white, 0, 0, 0.0006);
  if (hd()) {
    repeat(9, (i) => {
      const a = -2.4 + (i / 8) * 4.8;
      add(q, box(0.0006, r * 0.18, 0.0004), M.black, Math.sin(a) * r * 0.66, Math.cos(a) * r * 0.66, 0.0013, 0, 0, -a);
    });
    add(q, box(r * 0.3, 0.0012, 0.0004), E.hazard, r * 0.5, -r * 0.32, 0.0013, 0, 0, -0.7);
  }
  add(q, box(0.0009, r * 0.62, 0.0006), M.black, r * 0.12, r * 0.22, 0.0018, 0, 0, -0.5);
  add(q, cyl(r * 0.1, r * 0.1, 0.0012, 10, 'z'), M.black, 0, 0, 0.0018);
  return q;
}

// Move every mesh of sub-group `sub` (positioned / rotated in g's space) into g, so compact(g) merges them.
export function mergeInto(g, sub) {
  sub.updateMatrix();
  for (const c of [...sub.children]) {
    c.applyMatrix4(sub.matrix);
    g.add(c);
  }
}
