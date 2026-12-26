// The cable car: the two gondola loops out of the station hall, tapered steel pylons with cross-arms,
// haul cables and moving cabins. Cabins are proportioned realistically against a 1.8 m soldier
// (1.65 m W x 1.85 m H x 1.55 m D), vertex-coloured with per-instance park hues in one InstancedMesh.
// Map data (c) OpenStreetMap contributors (ODbL).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { withAO } from './materials.js';
import { boxGeo, cylGeo, rodGeo, place } from './geo.js';
import { oceanparkGround, pairs } from './oceanpark_ground.js';
import { parkedCabins } from './oceanpark_station_hall.js';
import { stationHall } from './oceanpark_station.js';
import { OP_RIDES as R, OP_STATION as S, OP_FAR } from './oceanpark_config.js';
import { castsIntoPlay } from './oceanpark_far.js';
import { lerp } from './mathx.js';
import { parkDetail } from './oceanpark_detail.js';
import { parkTrim } from './oceanpark_tier.js';
import { pylonHead, cabinDetailGeo } from './oceanpark_cable_detail.js';
import { OP_G, OP_Y } from '../assets/maps/hk_oceanpark/oceanpark_data.js';

// Gondola instance tints (multiplied onto the neutral body panels; glass & steel stay dark/metallic).
const CABIN_TINTS = [
  [0.22, 0.56, 0.82], // coastal ocean blue
  [0.86, 0.30, 0.22], // coral red
  [0.92, 0.74, 0.24], // warm gold
  [0.24, 0.66, 0.52], // seafoam green
];

// Realistic CWA-style 6-person gondola hanging from its cable grip at origin (1.65 x 1.85 x 1.55 m).
function cabinGeo() {
  const [w, h, d] = R.gondola.cabin, drop = R.gondola.drop, parts = [];
  const part = (src, c) => {
    const g = src.index ? src.toNonIndexed() : src;
    if (g.attributes.uv) g.deleteAttribute('uv');
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set(c, i);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  };
  // Painted lower cabin hull + bevelled bottom skirt (white base receives per-instance tint cleanly)
  part(boxGeo(w, h * 0.44, d, 0.14).translate(0, -drop - h * 0.74, 0), [0.95, 0.95, 0.95]);
  part(boxGeo(w * 0.88, h * 0.10, d * 0.88, 0.05).translate(0, -drop - h * 0.97, 0), [0.35, 0.37, 0.40]);
  // Dark panoramic window band + 4 slim corner mullions
  part(boxGeo(w * 0.94, h * 0.42, d * 0.94, 0.08).translate(0, -drop - h * 0.33, 0), [0.06, 0.09, 0.12]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    part(boxGeo(0.07, h * 0.44, 0.07, 0.01).translate(sx * w * 0.45, -drop - h * 0.33, sz * d * 0.45), [0.85, 0.85, 0.85]);
  }
  // Curved roof cap + top vent pod
  part(boxGeo(w * 0.96, 0.14, d * 0.96, 0.06).translate(0, -drop - 0.07, 0), [0.92, 0.92, 0.90]);
  part(boxGeo(w * 0.48, 0.08, d * 0.56, 0.03).translate(0, -drop + 0.03, 0), [0.70, 0.72, 0.74]);
  // Steel hanger arm + top cable grip clamp
  part(boxGeo(0.09, drop, 0.11, 0.01).translate(0, -drop / 2, 0), [0.36, 0.38, 0.40]);
  part(boxGeo(0.22, 0.16, 0.42, 0.02).translate(0, 0.02, 0), [0.28, 0.30, 0.32]);
  return mergeGeometries(parts, false);
}

// Adds cables, tapered pylons and moving gondolas to WorldBuilder b.
export function buildCableway(b, M, P, hgt, far = b) {
  const pick = (x, z) => (castsIntoPlay(x, z) ? b : far);
  const g = oceanparkGround(), G = R.gondola, H = stationHall(), up = H.y + S.cableY;
  const loops = OP_G.map((l) => pairs(l, 1));
  const zEnd = Math.min(...loops.map((p) => Math.min(...p.map((q) => q[1]))));
  const ground = (x, z) => (g.inPlay(x, z) ? g.groundY(x, z) : hgt(x, z));
  const cableY = (x, z) => {
    if (z >= H.z0) return up;
    const run = lerp(up, ground(60, zEnd) + S.cableY, Math.min(1, (H.z0 - z) / (H.z0 - zEnd)));
    return Math.max(run, ground(x, z) + G.minClear);
  };
  const lines = loops.map((pts) => {
    const out = [], back = [];
    for (const p of pts) { if (p[1] < G.cut) break; out.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { if (pts[i][1] < G.cut) break; back.push(pts[i]); }
    for (const strand of [out, back]) for (let i = 0; i + 1 < strand.length; i++) {
      const [x0, z0] = strand[i], [x1, z1] = strand[i + 1];
      far.add(P.steel, rodGeo(x0, cableY(x0, z0), z0, x1, cableY(x1, z1), z1, 0.04, 4));
    }
    const path = [...out, ...back.slice(1).reverse().slice(0, -1)].map(([x, z]) => [x, cableY(x, z), z]);
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]));
    return { path, cum, len: cum[cum.length - 1] };
  });
  // Pylons: tapered steel towers with concrete base plinth, twin cross-arms & sheave beams
  const seen = new Set();
  for (let i = 0; i < OP_Y.length; i += 2) {
    const x = OP_Y[i] * 0.1, z = OP_Y[i + 1] * 0.1, key = Math.round(x * 2) + ',' + Math.round(z * 2);
    if (z < G.cut || seen.has(key)) continue;
    seen.add(key);
    const gy = ground(x, z), h = cableY(x, z) - 0.15 - gy, inside = g.inPlay(x, z);
    const o = pick(x, z);
    o.box(P.kerb, x, gy + 0.45, z, 1.3, 1.3, 1.3, { collide: false });
    o.add(P.galv, place(cylGeo(0.26, 0.52, h, 8), x, gy + h / 2, z));
    o.box(P.galv, x, gy + h, z, 2.8, 0.32, 0.52, { collide: false });
    for (const s of [-1.2, 1.2]) o.box(P.steel, x + s, gy + h + 0.18, z, 0.22, 0.22, 2.2, { collide: false });
    if (inside) b.collider(x - 0.5, gy, z - 0.5, x + 0.5, gy + h, z + 0.5, { surface: 'metal' });
    pylonHead(parkDetail(o), P, x, gy, z, h);
  }
  // Animated cabins: one InstancedMesh with per-instance park colours and instance-aware AO lookup
  const count = lines.reduce((n, l) => n + Math.floor(l.len / G.spacing), 0);
  const mat = withAO(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12 }), 'op-gondola', (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      'vWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      '#ifdef USE_INSTANCING\nvWPosAO = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif'
    );
  });
  // ... plus the out-of-service cabins standing in the station hall (fixed instances after the moving ones)
  const parked = parkedCabins(H), mesh = new THREE.InstancedMesh(cabinGeo(), mat, count + parked.length);
  const cTmp = new THREE.Color();
  for (let k = 0; k < count + parked.length; k++) {
    const t = CABIN_TINTS[(k < count ? k : (k - count) * 3) % CABIN_TINTS.length]; // parked: blue, green
    cTmp.setRGB(t[0], t[1], t[2]);
    mesh.setColorAt(k, cTmp);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up3 = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const place2 = (t) => {
    for (let k = 0; k < count; k++) {
      const L = lines[k % lines.length], s = (t + Math.floor(k / lines.length) * G.spacing) % L.len;
      let i = 0;
      while (i + 2 < L.cum.length && L.cum[i + 1] < s) i++;
      const a = L.path[i], c = L.path[i + 1], u = (s - L.cum[i]) / Math.max(1e-6, L.cum[i + 1] - L.cum[i]);
      pos.set(lerp(a[0], c[0], u), lerp(a[1], c[1], u), lerp(a[2], c[2], u));
      q.setFromAxisAngle(up3, Math.atan2(c[0] - a[0], c[2] - a[2]));
      mesh.setMatrixAt(k, m4.compose(pos, q, one));
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.castShadow = OP_FAR.gondolaShadow; mesh.matrixAutoUpdate = false;
  place2(0);
  parked.forEach((c, i) => mesh.setMatrixAt(count + i, m4.compose(pos.set(c.x, c.y, c.z), q.setFromAxisAngle(up3, c.ry), one)));
  // The desktop detail layer (doors, grip, yoke) shares the cabins' matrices and tints; whichever of the
  // two draws in a pass moves both (the clock moves microseconds between them), so they never part.
  const trim = parkTrim(mat);
  trim.userData.noMirror = true; // too small to show in the lagoon's low-resolution reflection
  const detail = new THREE.InstancedMesh(cabinDetailGeo(), trim, count + parked.length);
  detail.userData.noAO = true; // not drawn again in the screen-space AO normal pass
  detail.instanceMatrix = mesh.instanceMatrix; detail.instanceColor = mesh.instanceColor;
  detail.frustumCulled = false; detail.castShadow = false; detail.matrixAutoUpdate = false;
  const move = () => place2(performance.now() * 0.001 * G.speed);
  mesh.onBeforeRender = move; detail.onBeforeRender = move;
  b.group.add(mesh, detail);
  return count;
}
