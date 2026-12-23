// ISO shipping container: corrugated side and end walls (real relief at the silhouette, with flat
// normals so the photo texture's own corrugation shading is not doubled), top and bottom side rails,
// corner posts and castings, and a recessed double door with lock rods, cam keepers, handles and hinges.
import * as THREE from 'three';
import { boxGeo, cylGeo, place } from './geo.js';

export const CONT = { H: 2.59, W: 2.44, L20: 6.06, L40: 12.19 };
export const CONT_COLORS = {
  red: [0.56, 0.17, 0.11], blue: [0.11, 0.25, 0.44], green: [0.13, 0.34, 0.24], ochre: [0.74, 0.52, 0.12],
  grey: [0.66, 0.67, 0.66], orange: [0.78, 0.33, 0.09], teal: [0.06, 0.36, 0.39], white: [0.80, 0.80, 0.78],
};

// Corrugation profile of the photo texture (assets/tex/corr_*): 8 flutes per 2 m tile = 0.25 m pitch.
// Within a pitch: rise, outer flat, fall, inner flat (measured from the normal map).
const PITCH = 0.25, BP = [0, 0.0714, 0.125, 0.196], DEPTH = 0.034;
function corrDepth(u) {
  const t = ((u % PITCH) + PITCH) % PITCH;
  if (t < BP[1]) return DEPTH * (t / BP[1]);
  if (t < BP[2]) return DEPTH;
  if (t < BP[3]) return DEPTH * (1 - (t - BP[2]) / (BP[3] - BP[2]));
  return 0;
}

// Wall panel L wide (x, centred) from y0 to y1, corrugated outwards (+z) by up to DEPTH.
// Normals stay flat (+z): the geometry gives the silhouette and shadows, the texture the shading.
export function corrPanel(L, y0, y1) {
  const us = [0];
  for (let k = 0; k * PITCH < L; k++) for (const b of BP) { const u = k * PITCH + b; if (u > 0 && u < L) us.push(u); }
  us.push(L);
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i < us.length; i++) {
    const u = us[i], x = u - L / 2, z = corrDepth(u);
    pos.push(x, y0, z, x, y1, z);
    nor.push(0, 0, 1, 0, 0, 1);
    uv.push(u, y0, u, y1);
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.userData.flutedWidth = L;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Body panels in the container's local frame (length along x, doors at +x).
function bodyGeos(len, H, W) {
  const geos = [], t = 0.11, yb = 0.15, yt = H - 0.1;
  const inner = W / 2 - 0.06;
  for (const s of [-1, 1]) {
    const g = corrPanel(len - 2 * t, yb, yt);
    if (s < 0) g.rotateY(Math.PI);
    g.translate(0, 0, s * inner);
    geos.push(g);
  }
  const front = corrPanel(W - 2 * t, yb, yt);
  front.rotateY(-Math.PI / 2);
  front.translate(-len / 2 + 0.07, 0, 0);
  geos.push(front);
  geos.push(place(boxGeo(len - 0.12, 0.05, W - 0.12, 0), 0, H - 0.05, 0)); // roof sheet
  geos.push(place(boxGeo(len - 0.12, 0.04, W - 0.12, 0), 0, 0.1, 0)); // floor
  // door leaves, recessed behind the corner posts, each with four broad flutes
  for (const sz of [-1, 1]) {
    const leaf = corrPanel(W / 2 - 0.1, 0.2, H - 0.2);
    leaf.rotateY(Math.PI / 2);
    leaf.translate(len / 2 - 0.06, 0, sz * (W / 4 - 0.01));
    geos.push(leaf);
  }
  geos.push(place(boxGeo(0.02, H - 0.3, W - 0.24, 0), len / 2 - 0.1, H / 2, 0)); // backing behind the door seam
  return geos;
}

function frameGeos(len, H, W) {
  const geos = [], t = 0.12;
  const add = (g, x, y, z) => geos.push(place(g, x, y, z));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(boxGeo(t, H, t, 0.012), sx * (len / 2 - t / 2), H / 2, sz * (W / 2 - t / 2));
    for (const yy of [0.062, H - 0.062]) add(boxGeo(0.18, 0.124, 0.165, 0.012), sx * (len / 2 - 0.088), yy, sz * (W / 2 - 0.08));
  }
  // side rails: deep top rail, C-section bottom rail
  for (const sz of [-1, 1]) {
    add(boxGeo(len - 2 * t, 0.1, 0.1, 0.012), 0, H - 0.05, sz * (W / 2 - 0.05));
    add(boxGeo(len - 2 * t, 0.16, 0.08, 0.01), 0, 0.08, sz * (W / 2 - 0.04));
  }
  for (const sx of [-1, 1]) {
    add(boxGeo(t, 0.1, W - 2 * t, 0.012), sx * (len / 2 - t / 2), H - 0.05 - (sx > 0 ? 0.05 : 0), 0);
    add(boxGeo(t, 0.15, W - 2 * t, 0.012), sx * (len / 2 - t / 2), 0.075, 0);
  }
  add(boxGeo(0.1, 0.2, W - 2 * t, 0.012), len / 2 - 0.05, H - 0.1, 0); // door header
  return geos;
}

// Lock rods with guides and cam keepers, handles, hinges. `far` skips the small parts.
function hardwareGeos(len, H, W) {
  const geos = [], xf = len / 2 + 0.005;
  const add = (g, x, y, z) => geos.push(place(g, x, y, z));
  for (const sz of [-1, 1]) {
    for (const zz of [0.22, 0.78]) {
      const z = sz * zz;
      add(cylGeo(0.018, 0.018, H - 0.3, 8), xf, H / 2, z);
      for (const yy of [0.5, H / 2 + 0.4, H - 0.55]) add(boxGeo(0.035, 0.06, 0.06, 0.004), xf - 0.01, yy, z);
      for (const yy of [0.2, H - 0.22]) add(boxGeo(0.06, 0.09, 0.08, 0.006), xf - 0.005, yy, z);
      add(boxGeo(0.03, 0.045, 0.28, 0.008), xf + 0.02, 1.1, z + sz * 0.13);
      add(boxGeo(0.04, 0.09, 0.05, 0.006), xf + 0.005, 1.1, z + sz * 0.27);
    }
    for (const yy of [0.42, 0.95, H - 0.95, H - 0.42]) add(boxGeo(0.05, 0.12, 0.06, 0.004), xf - 0.02, yy, sz * (W / 2 - 0.135));
  }
  return geos;
}

// Once per container size and detail level. A short, local ray can then seat the
// mark on the painted flute, recessed door or rail actually visible at contact.
const skins = new Map();
function panelSkin(len, far) {
  const key = len + '/' + !!far;
  if (!skins.has(key)) {
    const geos = [...bodyGeos(len, CONT.H, CONT.W), ...frameGeos(len, CONT.H, CONT.W)];
    if (!far) geos.push(...hardwareGeos(len, CONT.H, CONT.W));
    const material = new THREE.MeshBasicMaterial();
    skins.set(key, geos.map(g => { g.computeBoundingBox(); return new THREE.Mesh(g, material); }));
  }
  return skins.get(key);
}

export function container(b, M, cx, cz, o = {}) {
  const len = o.len || CONT.L20, axis = o.axis || 'x', y0 = o.y || 0, col = CONT_COLORS[o.color || 'red'];
  const H = CONT.H, W = CONT.W;
  const body = M.corr(col[0], col[1], col[2], o.seed || 1);
  const frame = M.paint(col[0] * 0.82, col[1] * 0.82, col[2] * 0.82);
  const put = (g, mat) => {
    if (body.userData.pierCargo && mat === body && g.userData.flutedWidth) {
      // Reserve separate UV strips for the long-side livery and the short door data plate.
      const uv = g.attributes.uv, offset = g.userData.flutedWidth > 4 ? 16 : 32;
      for(let i=0;i<uv.count;i++) uv.setX(i,uv.getX(i)+offset);
    }
    if (axis === 'z') g.rotateY(Math.PI / 2); g.translate(cx, y0, cz); b.add(mat, g); };
  for (const g of bodyGeos(len, H, W)) put(g, body);
  for (const g of frameGeos(len, H, W)) put(g, frame);
  if (!o.far) for (const g of hardwareGeos(len, H, W)) put(g, frame);
  if (o.collide === false) return;
  const hl = len / 2, hw = W / 2;
  const ex = axis === 'x' ? hl : hw, ez = axis === 'x' ? hw : hl;
  const c = b.collider(cx-ex, y0, cz-ez, cx+ex, y0+H, cz+ez, { surface:'metal' });
  if (c) c.panelSkin = { origin:new THREE.Vector3(cx,y0,cz), turned:axis==='z', parts:panelSkin(len,o.far) };
}
