// Trim laid onto a lofted body (vehicle space): folded door mirrors, pull handles in their recesses,
// wipers, roof aerial fin, tailpipe, wheel-tub walls, roof rails, a pickup's load bed (inner walls,
// floor, wheel-well humps, tailgate inner), a van's sliding-door track and rear door furniture, and
// the cabin seen through the glass (liner, seats with head restraints, dash, steering wheel).
// dress = spec.dress (vehicle_types.js); P = { paint, trim, glass, plate } part lists.
import * as THREE from 'three';
import { boxGeo } from './geo.js';
import { vgeo, lin, gridGeo, flip } from './vehicle_mesh.js';
import { RES } from './vehicle_body.js';

export const C = {
  black: [lin([0.045, 0.045, 0.048]), [0.75, 0, -0.2]], gloss: [lin([0.03, 0.03, 0.035]), [0.25, 0, 0]],
  chrome: [lin([0.8, 0.8, 0.81]), [0.1, 1, 0]], head: [lin([0.4, 0.42, 0.44]), [0.12, 0.8, 0]],
  tail: [lin([0.36, 0.02, 0.018]), [0.2, 0.3, 0]], amber: [lin([0.62, 0.3, 0.04]), [0.25, 0.3, 0]],
  rev: [lin([0.6, 0.6, 0.58]), [0.2, 0.5, 0]], grille: [lin([0.02, 0.02, 0.02]), [0.5, 0, 0]],
  fabric: [lin([0.1, 0.1, 0.105]), [0.92, 0, 0]], dash: [lin([0.04, 0.04, 0.045]), [0.6, 0, 0]],
  tub: [lin([0.02, 0.02, 0.02]), [0.95, 0, 0]], liner: [lin([0.12, 0.12, 0.125]), [0.9, 0, 0]],
  bed: [lin([0.06, 0.06, 0.062]), [0.8, 0, -0.5]], mirror: [lin([0.55, 0.6, 0.65]), [0.03, 1, 0]],
};
const T = (P, g, k) => { P.trim.push(vgeo(g, C[k][0], C[k][1])); return g; };
// A paint piece in one colour: the body colour where the piece sits.
function paintConst(g, look, at, n = [0, 1, 0]) { const r = look.paintFn(at, n); return vgeo(g, r.c, r.a); }
const at = (g, x, y, z) => { g.translate(x, y, z); return g; };

function sideBits(sh, P, d, look, spec) {
  for (const s of [1, -1]) {
    if (d.mirror) { // folded against the glass: housing, foot, mirror glass facing the door
      const [mx, my] = d.mirror, mz = sh.surfaceZ(mx, my - 0.02);
      const house = at(boxGeo(0.19, 0.115, 0.06, 0.028), mx - 0.02, my + 0.045, s * (mz + 0.026));
      const p = house.attributes.position; // tapered towards the front like a real housing
      for (let i = 0; i < p.count; i++) if (p.getX(i) > mx) p.setY(i, my + 0.045 + (p.getY(i) - my - 0.045) * 0.6);
      house.computeVertexNormals();
      if (d.bodyMirror) P.paint.push(paintConst(house, look, [mx, my - 0.1, s * mz], [0, 0, s])); else T(P, house, 'black');
      T(P, at(boxGeo(0.11, 0.035, 0.055, 0.012), mx + 0.03, my - 0.02, s * (mz + 0.012)), 'black');
    }
    for (const [hx, hy] of d.handles) {
      const hz = sh.surfaceZ(hx, hy);
      T(P, at(boxGeo(0.2, 0.06, 0.01, 0), hx, hy, s * (hz - 0.001)), 'gloss'); // recess shadow
      const bar = at(boxGeo(0.17, 0.026, 0.022, 0.009), hx, hy + 0.004, s * (hz + 0.014));
      if (d.chromeHandles) T(P, bar, 'chrome'); else P.paint.push(paintConst(bar, look, [hx, hy, s * hz], [0, 0, s]));
    }
    for (const a of sh.arches) { // inner wall of each wheel tub, so the arch never shows through to the other side
      const disc = new THREE.CircleGeometry(a.r + 0.02, 14, -0.25, Math.PI + 0.5);
      if (s < 0) disc.rotateY(Math.PI);
      T(P, at(disc, a.x, a.cy, s * (sh.hw0 - 0.32)), 'tub');
    }
    if (d.track) { const [x0, x1, y] = d.track; T(P, at(boxGeo(x1 - x0, 0.022, 0.012, 0.004), (x0 + x1) / 2, y, s * (sh.surfaceZ((x0 + x1) / 2, y) + 0.003)), 'gloss'); }
    if (d.rails) { // roof rails on their feet
      const [x0, x1] = d.rails, n = 5, path = [];
      for (let k = 0; k <= n; k++) { // on the crowned roof, 0.74 of the way out to the cant rail
        const x = x0 + (x1 - x0) * k / n, e = sh.ring(RES.far)(x).pts, [zc, yc] = e[e.length - 3], top = e[e.length - 1][1];
        path.push([x, top - (top - yc) * 0.74 * 0.74 + 0.035, s * (zc * 0.74 - 0.035)]);
      }
      for (let k = 0; k < n; k++) {
        const a = path[k], b = path[k + 1], g = boxGeo(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.022, 0.03, 0);
        g.rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0])); T(P, at(g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]), 'chrome');
      }
      for (const k of [0, n]) T(P, at(boxGeo(0.09, 0.04, 0.035, 0.01), path[k][0], path[k][1] - 0.02, path[k][2]), 'black');
    }
  }
}

function topBits(sh, P, d, spec, look) {
  const ws = spec.glass.ws, xb = ws[1] - 0.03, yb = sh.top(xb) + 0.014;
  for (const [z, len] of [[-0.3, 0.52], [0.24, 0.46]]) {
    const arm = boxGeo(0.014, 0.012, len, 0); arm.rotateY(0.1); T(P, at(arm, xb - 0.012, yb, z), 'gloss');
    const blade = boxGeo(0.02, 0.016, len * 0.95, 0); blade.rotateY(0.1); T(P, at(blade, xb - 0.03, yb + 0.004, z), 'black');
  }
  if (d.wiperR && spec.glass.rs) { const x = spec.glass.rs[0] - 0.015; T(P, at(boxGeo(0.014, 0.014, 0.3, 0), x, sh.top(x) + 0.012, 0.1), 'gloss'); }
  if (d.aerial) { // shark-fin aerial
    const [ax, ay] = d.aerial, fin = boxGeo(0.15, 0.05, 0.045, 0.018), p = fin.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setX(i, p.getX(i) * 0.45 - 0.035);
    fin.computeVertexNormals(); P.paint.push(paintConst(at(fin, ax, ay + 0.02, 0), look, [ax, ay, 0]));
  }
  if (d.exhaust !== null && d.exhaust !== undefined) {
    const y = spec.bot.rear - 0.03;
    const ex = new THREE.CylinderGeometry(0.03, 0.03, 0.2, 10, 1, true); ex.rotateZ(Math.PI / 2); T(P, at(ex, -spec.L / 2 + 0.05, y, d.exhaust), 'chrome');
    const inr = new THREE.CylinderGeometry(0.027, 0.027, 0.2, 10, 1, true); inr.rotateZ(Math.PI / 2); flip(inr); T(P, at(inr, -spec.L / 2 + 0.05, y, d.exhaust), 'tub');
  }
}

// Cabin: a dark liner just inside the glass, seats, dash and steering wheel.
function cabin(sh, P, d, spec) {
  const G = spec.glass, x1 = G.ws[1] - 0.02, x0 = d.cabRear ?? (G.rs ? Math.max(G.rs[0], G.rs[1] - 0.6) + 0.03 : -spec.L / 2 + 0.4);
  const rows = [];
  for (let k = 0; k <= 3; k++) {
    const x = x0 + (x1 - x0) * k / 3, ring = sh.ring(RES.far)(x).pts;
    const full = [...ring, ...ring.slice(1, -1).reverse().map(([z, y]) => [-z, y])];
    const cy = (ring[0][1] + ring[ring.length - 1][1]) / 2;
    rows.push(full.map(([z, y]) => { const k2 = 0.06 / Math.max(0.2, Math.hypot(z, y - cy)); return [x, y - (y - cy) * k2, z - z * k2]; }));
  }
  const liner = gridGeo(rows, true, true); flip(liner); T(P, liner, 'liner');
  const floorY = spec.bot.base + 0.12;
  for (const [n, sx] of d.seats.entries()) {
    const zs = n === 0 ? [-0.37, 0.37] : [0];
    for (const z of zs) {
      const w = n === 0 ? 0.5 : 1.25;
      const head = Math.min(1.0, sh.top(sx - 0.37) - 0.13 - floorY), k = head / 1.0; // seats scale to the headroom
      T(P, at(boxGeo(0.5, 0.14, w, 0.05), sx, floorY + 0.28 * k, z), 'fabric');
      const back = boxGeo(0.13, 0.58 * k, w, 0.05); back.rotateZ(0.22); T(P, at(back, sx - 0.28, floorY + 0.62 * k, z), 'fabric');
      for (const hz of n === 0 ? [0] : [-0.4, 0.4]) { const hr = boxGeo(0.1, 0.16, 0.24, 0); hr.rotateZ(0.22); T(P, at(hr, sx - 0.37, floorY + head, z + hz), 'fabric'); }
    }
  }
  const dashY = sh.belt(d.dash) - 0.03;
  T(P, at(boxGeo(0.4, 0.2, spec.W - 0.3, 0.07), d.dash, dashY, 0), 'dash');
  T(P, at(boxGeo(0.2, 0.06, 0.34, 0), d.dash - 0.06, dashY + 0.12, -Math.abs(d.wheelZ)), 'dash'); // instrument cowl
  const wheel = new THREE.TorusGeometry(0.18, 0.016, 4, 12); wheel.rotateY(Math.PI / 2); wheel.rotateZ(-0.45);
  T(P, at(wheel, d.dash - 0.32, dashY + 0.07, -Math.abs(d.wheelZ)), 'dash');
}

// Pickup load bed: the loft leaves the bed top open; this is the tub inside it.
function bed(sh, P, spec, look, lite = false) {
  const [x0, x1] = spec.bed, d = spec.dress, y0 = d.bedFloor, xm = (x0 + x1) / 2, e = sh.ring(RES.far)(xm), k = e.tags.indexOf('s5');
  const [zr, yr] = e.pts[k], len = x1 - x0;
  const inner = new THREE.BoxGeometry(len, yr - y0, 2 * zr, 4, 1, 1); // seen from inside, open at the top
  const idx = inner.index.array, keep = [], p = inner.attributes.position;
  for (let t = 0; t < idx.length; t += 3) if (!(p.getY(idx[t]) > 0 && p.getY(idx[t + 1]) > 0 && p.getY(idx[t + 2]) > 0)) keep.push(idx[t], idx[t + 2], idx[t + 1]);
  inner.setIndex(keep); inner.deleteAttribute('normal'); inner.computeVertexNormals();
  inner.translate(xm, (yr + y0) / 2, 0);
  const g = vgeo(inner, C.bed[0], C.bed[1]), col = g.attributes.color, q = g.attributes.position; // walls body colour, floor a scuffed liner
  const wall = look.paintFn([xm, yr - 0.05, zr], [0, 0, -1]).c;
  for (let i = 0; i < q.count; i++) if (q.getY(i) > y0 + 0.02) col.setXYZ(i, wall[0] * 0.8, wall[1] * 0.8, wall[2] * 0.8);
  P.trim.push(g);
  if (lite) return;
  for (const s of [1, -1]) { // wheel-well humps
    const a = sh.arches[1], hump = boxGeo(a.r * 2 + 0.1, a.cy + a.r - y0 + 0.02, 0.2, 0.05);
    T(P, at(hump, a.x, y0 + (a.cy + a.r - y0 + 0.02) / 2 - 0.02, s * (zr - 0.1)), 'bed');
  }
  for (let k2 = 1; k2 < 8; k2++) T(P, at(boxGeo(len - 0.06, 0.012, 0.03, 0), xm, y0 + 0.006, -zr + k2 * zr / 4), 'bed'); // floor ribs
}

// Van rear doors above the fascia: centre seam, hinges and a handle on the flat tail.
function vanRear(P, spec, d) {
  const x = -spec.L / 2 - 0.004, [y0, y1] = d.rearDoors;
  T(P, at(boxGeo(0.008, y1 - y0, 0.012, 0), x, (y0 + y1) / 2, 0), 'grille');
  for (const s of [1, -1]) {
    for (const y of [y0 + 0.12, y1 - 0.14]) T(P, at(boxGeo(0.03, 0.09, 0.03, 0.008), x - 0.006, y, s * (spec.W / 2 - 0.16)), 'black');
    T(P, at(boxGeo(0.01, y1 - y0 - 0.5, 0.5, 0.004), x + 0.001, y0 + 0.55 + (y1 - y0 - 0.5) / 2 - 0.1, s * 0.4), 'gloss'); // blanked window pressing
  }
  T(P, at(boxGeo(0.025, 0.03, 0.14, 0.008), x - 0.01, y0 + 0.08, -0.1), 'black');
}

export function addDetails(sh, P, look, spec) {
  const d = spec.dress;
  sideBits(sh, P, d, look, spec);
  topBits(sh, P, d, spec, look);
  cabin(sh, P, d, spec);
  if (spec.bed) bed(sh, P, spec, look);
  if (d.rearDoors) vanRear(P, spec, d);
}

// Mid-detail extras: door shut lines as dark ribbons on the skin (the mid loft has no groove stations)
// and the bed tub.
export function addMidDetails(sh, P, look, spec) {
  for (const x of spec.shut.doors) for (const s of [1, -1]) {
    const y0 = sh.botY(x) + 0.03, y1 = sh.belt(x) - 0.01, n = 4, pos = [], idx = [];
    for (let k = 0; k <= n; k++) { const y = y0 + (y1 - y0) * k / n, z = s * (sh.surfaceZ(x, y) + 0.004); pos.push(x - 0.007, y, z, x + 0.007, y, z); }
    for (let k = 0; k < n; k++) { const a = k * 2; if (s > 0) idx.push(a, a + 1, a + 3, a, a + 3, a + 2); else idx.push(a, a + 3, a + 1, a, a + 2, a + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    T(P, g, 'grille');
  }
  if (spec.bed) bed(sh, P, spec, look, true);
}
