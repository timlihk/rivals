// The lived-in layer on the Nam Wai houses: dirt runs under sills, rust under air-conditioners, window
// cages, canvas awnings, washing on poles and a few hand-painted boards. Drawn only; nothing here
// collides. The boards carry invented, generic words (no real names, numbers or marks).
import { nwHash as hash, distToPolyline } from './namwai_geo.js';
import * as THREE from 'three';
import { withAO } from './materials.js';
import { WIND_U } from './weather_wind.js';
import { nwMat } from './namwai_mats.js';
import { nwOn } from './namwai_fx.js';

export const DRESS = {
  off: 0.006,                 // m, stains float this far off the wall
  cage: { share: 0.34, out: 0.3, drop: 0.12 },   // share of upper windows with a projecting cage
  awning: { share: 0.2, out: 0.62, rise: 0.34, drop: 0.1 },
  pole: { share: 0.3, len: 1.7, y: 1.05, cloths: 4, acClear: 0.48, maxDrop: 0.85, topPad: 0.15 }, // washing poles, per upper storey side
  boards: 7,
  // things by the door. solid: per kind [half width, depth, height (0: by the stack)] of the collider; back: how far it
  // reaches into the wall; clear: it stays this far outside every lane corridor; square: least |cos| of the wall to an axis
  door: { solid: { 0: [0.34, 0.36, 0.66], 1: [0.22, 0.48, 0.44], 4: [0.33, 0.31, 0.36], 5: [0.3, 0.41, 0] }, back: 0.1, clear: 0.05, square: 0.94 },
  service: { box: 0.09, step: 0.22, share: 0.7 },   // meter box depth, threshold slab reach, share of side walls with a conduit run
  wire: { reach: 15, sag: 0.07, seg: 7, t: 0.012, max: 2 }, // service wires between neighbouring roofs                  // hand-painted boards in the whole village
  cloth: [[0.82, 0.80, 0.74], [0.62, 0.25, 0.22], [0.25, 0.36, 0.52], [0.78, 0.66, 0.30], [0.30, 0.44, 0.36], [0.20, 0.20, 0.22], [0.80, 0.55, 0.60]],
  awn: [[0.16, 0.34, 0.25], [0.20, 0.30, 0.46], [0.55, 0.20, 0.16]],
  words: [['士多', 'STORE'], ['茶檔', 'TEA STALL'], ['單車租賃', 'BIKE HIRE'], ['雜貨', 'GROCERY'], ['涼茶', 'HERBAL TEA'], ['豆腐花', 'TOFU PUDDING'], ['村公所', 'VILLAGE HALL'], ['海鮮', 'SEAFOOD']],
  ink: [['#7c1d16', '#f3e9d2'], ['#f1ead8', '#8a1c14'], ['#1d4a38', '#f0e6c8'], ['#e9c53c', '#7a1a12']],
};
const P = (F, u, v, y) => [F.ox + F.ux * u + F.nx * v, y, F.oz + F.uz * u + F.nz * v];
const FILM = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };

let boardMat = null, clothMat = null;
function boards() {
  if (boardMat) return boardMat;
  const W = 1024, H = 512, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const x = cv.getContext('2d'), cw = W / 2, ch = H / 4, font = '"PingFang HK","Heiti TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif';
  DRESS.words.forEach(([zh, en], i) => {
    const [bg, fg] = DRESS.ink[i % DRESS.ink.length], ox = (i % 2) * cw, oy = Math.floor(i / 2) * ch;
    x.fillStyle = bg; x.fillRect(ox, oy, cw, ch);
    x.strokeStyle = fg; x.lineWidth = 5; x.strokeRect(ox + 9, oy + 9, cw - 18, ch - 18);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '700 62px ' + font; x.fillText(zh, ox + cw / 2, oy + ch * 0.40, cw - 50);
    x.font = '600 26px ' + font; x.fillText(en, ox + cw / 2, oy + ch * 0.78, cw - 50);
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  boardMat = nwMat('board', [1, 1, 1], [0, 0, 1, 0], { std: { map: t } });
  return boardMat;
}
function cloths() {
  if (clothMat) return clothMat;
  clothMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95, metalness: 0 });
  withAO(clothMat, 'nw-cloth', (s) => {
    s.uniforms.wxWind = WIND_U.wxWind;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 wxWind; attribute float aWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{float wp=dot(position.xz,vec2(.9,.7)),ws=aWind*(.25+wxWind.z);
transformed.xz+=wxWind.xy*ws*(.16+.12*sin(wxWind.w*2.3+wp))+vec2(-wxWind.y,wxWind.x)*ws*.07*sin(wxWind.w*4.1+wp*3.+position.y*5.);}`);
  });
  clothMat.userData.noAOMesh = true;
  return clothMat;
}

export function dressMaterials() {
  return {
    cage: nwMat('cage', [0.30, 0.31, 0.32], [0.11, 0.4, 1, 0], { std: { ...FILM, polygonOffset: false, side: THREE.DoubleSide, metalness: 0.5 }, userData: { noAOMesh: true, giHooked: true } }),
    board: boards(),
  };
}

// A washing line's worth of cloth: quads with a colour and a wind weight that grows down the cloth.
export class Washing {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.wind = []; this.idx = []; }
  cloth(a, b, drop, n, rgb) {
    const i = this.pos.length / 3;
    for (const [p, d] of [[a, 0], [b, 0], [b, drop], [a, drop]]) {
      this.pos.push(p[0], p[1] - d, p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(rgb[0], rgb[1], rgb[2]); this.wind.push(d ? 1 : 0);
    }
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  flush(b) {
    if (!this.idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aWind', new THREE.Float32BufferAttribute(this.wind, 1));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(this.pos.length / 3 * 2), 2));
    g.setIndex(this.idx);
    b.add(cloths(), g);
  }
}

// A run down the wall: w wide at u, from y down by len. UV: 0..1 across, 0 (top) .. 1 down.
function run(g, F, u, w, y, len) {
  const o = DRESS.off;
  g.quad(P(F, u - w / 2, o, y - len), P(F, u + w / 2, o, y - len), P(F, u + w / 2, o, y), P(F, u - w / 2, o, y), [F.nx, 0, F.nz], 0, 1, 1, 0);
}

// c.q(name): the quad batch of material `name`. (u, y): centre of the sill; st: window style; k: storey.
export function dressWindow(c, F, u, y, st, id, k) {
  if (!nwOn('dress')) return;
  const u0 = u - st.w / 2, u1 = u + st.w / 2, y1 = y + st.h, N = [F.nx, 0, F.nz], h1 = hash(id, 1), h2 = hash(id, 2), h3 = hash(id, 3);
  const st0 = c.q('stain');
  run(st0, F, u0 - 0.02, 0.16 + 0.1 * h1, y - 0.1, 0.5 + 0.9 * h2);
  run(st0, F, u1 + 0.02, 0.16 + 0.1 * h2, y - 0.1, 0.5 + 0.9 * h1);
  if (h3 < 0.6) run(st0, F, u, st.w * 0.9, y - 0.1, 0.35 + 0.5 * h3);
  if (k === 0 || st.h < 0.8) return;
  const C = DRESS.cage, A = DRESS.awning;
  if (h1 < C.share) {
    const g = c.q('cage'), a = u0 - 0.05, b = u1 + 0.05, lo = y - C.drop, hi = y1 + 0.05, w = b - a;
    g.quad(P(F, a, C.out, lo), P(F, b, C.out, lo), P(F, b, C.out, hi), P(F, a, C.out, hi), N, 0, 0, w, hi - lo);
    for (const e of [a, b]) g.quad(P(F, e, 0, lo), P(F, e, C.out, lo), P(F, e, C.out, hi), P(F, e, 0, hi), [F.ux, 0, F.uz], 0, 0, C.out, hi - lo);
    g.quad(P(F, a, 0, lo), P(F, b, 0, lo), P(F, b, C.out, lo), P(F, a, C.out, lo), [0, -1, 0], 0, 0, w, C.out + 0.03);
    run(c.q('rust'), F, a + 0.1 + 0.6 * h2 * w, 0.12, lo, 0.6 + 0.8 * h3);
  } else if (h1 > 1 - A.share) {
    const g = c.q('awn' + Math.floor(h2 * DRESS.awn.length)), a = u0 - 0.14, b = u1 + 0.14, top = y1 + A.rise, lip = y1 + A.drop;
    g.quad(P(F, a, 0.01, top), P(F, b, 0.01, top), P(F, b, A.out, lip), P(F, a, A.out, lip), [F.nx * 0.4, 0.9, F.nz * 0.4], 0, 0, b - a, 1);
    g.quad(P(F, a, A.out, lip), P(F, b, A.out, lip), P(F, b, A.out, lip - 0.12), P(F, a, A.out, lip - 0.12), N, 0, 1, b - a, 1.2);
  }
}

// Rust and drip under an air-conditioner whose underside is at y.
export function dressAC(c, F, u, y, w, id) {
  if (!nwOn('dress')) return;
  run(c.q('rust'), F, u + (hash(id, 5) - 0.5) * w * 0.5, 0.14 + 0.1 * hash(id, 6), y, 1.2 + 1.4 * hash(id, 7));
  run(c.q('stain'), F, u, w * 0.8, y, 0.5);
}

// Box on a wall frame from (u0, v0, y0) to (u1, v1, y1): front, top, bottom and both sides.
export function wbox(g, F, u0, u1, v0, v1, y0, y1) {
  const N = [F.nx, 0, F.nz], U = [F.ux, 0, F.uz];
  g.quad(P(F, u0, v1, y0), P(F, u1, v1, y0), P(F, u1, v1, y1), P(F, u0, v1, y1), N, u0, y0, u1, y1);
  g.quad(P(F, u0, v0, y1), P(F, u1, v0, y1), P(F, u1, v1, y1), P(F, u0, v1, y1), [0, 1, 0], u0, v0, u1, v1);
  g.quad(P(F, u0, v0, y0), P(F, u1, v0, y0), P(F, u1, v1, y0), P(F, u0, v1, y0), [0, -1, 0], u0, v0, u1, v1);
  g.quad(P(F, u1, v0, y0), P(F, u1, v1, y0), P(F, u1, v1, y1), P(F, u1, v0, y1), U, v0, y0, v1, y1);
  g.quad(P(F, u0, v0, y0), P(F, u0, v1, y0), P(F, u0, v1, y1), P(F, u0, v0, y1), [-U[0], 0, -U[2]], v0, y0, v1, y1);
}

// Upright n-sided drum on a wall frame, centre (u, v), with a lid.
export function wdrum(g, F, u, v, y0, y1, r, n = 8) {
  const p = (i, y) => P(F, u + Math.cos(i * 6.2832 / n) * r, v + Math.sin(i * 6.2832 / n) * r, y);
  for (let i = 0; i < n; i++) { const a = (i + 0.5) * 6.2832 / n, x = Math.cos(a), z = Math.sin(a); g.quad(p(i, y0), p(i + 1, y0), p(i + 1, y1), p(i, y1), [F.ux * x + F.nx * z, 0, F.uz * x + F.nz * z], 0, y0, 1, y1); }
  for (let i = 0; i < n / 2 - 1; i++) g.quad(p(i, y1), p(i + 1, y1), p(n - 2 - i, y1), p(n - 1 - i, y1), [0, 1, 0], 0, 0, 1, 1);
}
// What stands by a village door: a letter box on the wall and, out from the door along the foot of the
// wall, some of: gas cylinders, a plastic chair, a mop and bucket, a potted plant, a shoe rack, stacked
// crates (bicycles and pot clusters come from src/namwai_props.js). All of it keeps within half a metre of the wall; the larger things are solid (see stood).
// The things standing along the foot of front wall F: [{ id, k (kind), h1, u, g (ground), box }]. The larger kinds
// (gas cylinders, chair, shoe rack, crates) are solid: `box` is their collider [x0, z0, x1, z1, height], or null
// where one would reach into a lane's corridor or a stair flight, or the wall is too far off the axes for an
// axis-aligned box; there the thing is left out instead of being drawn for a body to walk through.
function stood(c, F, seed) {
  const out = [], mid = F.len / 2, D = DRESS.door;
  for (const s of [-1, 1]) for (let n = 0, e = 1.2; n < 2; n++) {
    const id = seed + s * 7 + n * 31, k = Math.floor(hash(id, 500) * 8), w = [0.7, 0.5, 0.5, 0.5, 0.7, 0.6][k], h1 = hash(id, 501);
    if (!w || e + w > mid - 0.4) break;
    const u = mid + s * (e + w / 2), q = P(F, u, 0.25, 0), g = c.L.ground.heightAt(q[0], q[2]), S = D.solid[k];
    e += w + 0.15 + h1 * 0.5;
    let box = null;
    if (S && Math.max(Math.abs(F.ux), Math.abs(F.uz)) >= D.square) {
      const a = P(F, u - S[0], -D.back, 0), b = P(F, u + S[0], S[1], 0), x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[2], b[2]), z1 = Math.max(a[2], b[2]);
      const pts = [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, (z0 + z1) / 2]];
      const free = c.lanes.every((l) => pts.every((p) => distToPolyline(l.pts, p[0], p[1]) >= l.width / 2 + D.clear)) && !c.flights.some((f) => x1 > f.x0 && x0 < f.x1 && z1 > f.z0 && z0 < f.z1);
      if (free) box = [x0, z0, x1, z1, S[2] || (2 + Math.floor(h1 * 2)) * 0.29];
    }
    out.push({ id, k, h1, u, g, box, solid: !!S });
  }
  return out;
}
// Thin colliders of the solid things by the door (they exist whether or not the dressing is drawn).
export function doorColliders(c, F, seed) {
  for (const t of stood(c, F, seed)) if (t.box) c.b.collider(t.box[0], t.g - 0.05, t.box[1], t.box[2], t.g + t.box[4], t.box[3], { surface: t.k === 0 ? 'metal' : 'wood' });
}
function doorstep(c, F, seed, y0) {
  const dark = c.q('frame_dark'), alu = c.q('frame_alu'), steel = c.q('pipe'), pl = (i) => c.q('pl' + Math.floor(i) % 4), mid = F.len / 2;
  wbox(pl(seed), F, mid + 0.78, mid + 1.0, 0, 0.09, y0 + 1.3, y0 + 1.58);
  wbox(dark, F, mid + 0.81, mid + 0.97, 0.09, 0.093, y0 + 1.5, y0 + 1.52);
  // Potted plants flanking the doorway at most houses (non-colliding, tucked flush against the wall)
  if (F.len > 3.2 && hash(seed, 540) < 0.72) {
    const s = hash(seed, 541) < 0.5 ? -1 : 1;
    const pu = Math.min(F.len - 0.45, Math.max(0.45, mid + s * (1.42 + 0.35 * hash(seed, 542 + s))));
    const pg = c.L.ground.heightAt(...P(F, pu, 0.22, 0));
    wbox(c.q('pot'), F, pu - 0.16, pu + 0.16, 0.06, 0.38, pg, pg + 0.28);
    let j = 0;
    c.flora.shrub(...P(F, pu, 0.22, pg + 0.28), 0.34 + 0.16 * hash(seed, 543 + s), () => hash(seed, 545 + s * 9 + j++), 0.92);
  }
  for (const { id, k, h1, u, g, box, solid } of stood(c, F, seed)) {
    if (solid && !box) continue;
    if (k === 0) for (const o of [-0.17, 0.17]) { wdrum(steel, F, u + o, 0.2, g, g + 0.56, 0.15); wdrum(dark, F, u + o, 0.2, g + 0.56, g + 0.66, 0.09); }
    else if (k === 1) { // plastic chair, its back to the wall
      const m = pl(id);
      wbox(m, F, u - 0.2, u + 0.2, 0.08, 0.48, g + 0.40, g + 0.44); wbox(m, F, u - 0.2, u + 0.2, 0.08, 0.11, g + 0.44, g + 0.82);
      for (const a of [-0.2, 0.17]) for (const b of [0.08, 0.45]) wbox(m, F, u + a, u + a + 0.03, b, b + 0.03, g, g + 0.4);
    } else if (k === 2) { // mop and bucket, the handle stood against the wall
      wdrum(pl(id), F, u - 0.06, 0.28, g, g + 0.26, 0.14); wbox(alu, F, u + 0.19, u + 0.21, 0.02, 0.04, g, g + 1.25); wbox(c.q('pl2'), F, u + 0.12, u + 0.28, 0.24, 0.36, g, g + 0.06);
    } else if (k === 3) { let j = 0; wdrum(c.q('pot'), F, u, 0.25, g, g + 0.28, 0.17); c.flora.shrub(...P(F, u, 0.25, g + 0.28), 0.26 + h1 * 0.2, () => hash(id, 510 + j++), 0.9); }
    else if (k === 4) for (let j = 0; j < 2; j++) { // shoe rack
      const y = g + 0.14 + j * 0.22;
      wbox(alu, F, u - 0.32, u + 0.32, 0.02, 0.3, y, y + 0.02);
      for (const a of [-0.32, 0.3]) wbox(alu, F, u + a, u + a + 0.02, 0.02, 0.3, g, g + 0.36);
      for (let i = 0; i < 3; i++) if (hash(id, 520 + i + j * 3) < 0.75) wbox(i % 2 ? dark : pl(id + i + j), F, u - 0.27 + i * 0.2, u - 0.13 + i * 0.2, 0.05, 0.27, y + 0.02, y + 0.09);
    } else for (let j = 0, nn = 2 + Math.floor(h1 * 2); j < nn; j++) { // stacked crates, the top one open
      const o = (hash(id, 530 + j) - 0.5) * 0.06, y = g + j * 0.29;
      wbox(pl(id + j), F, u - 0.26 + o, u + 0.26 + o, 0.04, 0.4, y, y + 0.28);
      if (j === nn - 1) wbox(dark, F, u - 0.23 + o, u + 0.23 + o, 0.07, 0.37, y + 0.28, y + 0.282);
    }
  }
}

// Services on the walls: a meter box with its riser by the door, a conduit run with junction boxes under
// the first-floor band of the side walls, a second downpipe with a shoe, and a worn threshold slab.
function services(c, frames, front, floors, storeys, seed, top) {
  const S = DRESS.service, grey = c.q('frame_alu'), dark = c.q('frame_dark'), pipe = c.q('pipe');
  if (front && front.len > 3) {
    const u = hash(seed, 71) < 0.5 ? 0.42 : front.len - 0.42, y = floors[0] + 1.25;
    // steel meter cabinet: carcass, a door leaf proud of it with a shadow gap, hinges, louvres, lock, rain lip
    const w = 0.17, h = 0.46, d = S.box, f = d + 0.012;
    wbox(grey, front, u - w, u + w, 0, d, y, y + h);
    wbox(dark, front, u - w + 0.012, u + w - 0.012, d, d + 0.002, y + 0.012, y + h - 0.012);
    wbox(grey, front, u - w + 0.02, u + w - 0.02, d, f, y + 0.02, y + h - 0.02);
    wbox(grey, front, u - w - 0.015, u + w + 0.015, 0, d + 0.03, y + h, y + h + 0.012);
    for (const yy of [y + 0.08, y + h - 0.11]) wbox(dark, front, u - w + 0.005, u - w + 0.02, d, f + 0.006, yy, yy + 0.035);
    for (let k = 0; k < 4; k++) wbox(dark, front, u - 0.09, u + 0.09, f, f + 0.003, y + 0.05 + k * 0.022, y + 0.058 + k * 0.022);
    wbox(dark, front, u + w - 0.05, u + w - 0.032, f, f + 0.012, y + h * 0.5, y + h * 0.5 + 0.045);
    // conduit entries: the riser out of the top, two short tails into the wall below
    wbox(pipe, front, u - 0.016, u + 0.016, 0.01, 0.042, y + h, top);
    for (const o of [-0.07, 0.06]) wbox(pipe, front, u + o - 0.012, u + o + 0.012, 0.008, 0.032, y - 0.22, y);
    c.q('stain').quad(P(front, u - 0.25, DRESS.off, y - 0.9), P(front, u + 0.25, DRESS.off, y - 0.9), P(front, u + 0.25, DRESS.off, y), P(front, u - 0.25, DRESS.off, y), [front.nx, 0, front.nz], 0, 1, 1, 0);
    wbox(c.q('concrete'), front, front.len / 2 - 0.8, front.len / 2 + 0.8, 0, S.step, floors[0] - 0.3, floors[0] + 0.05);
    doorstep(c, front, seed, floors[0]);
  }
  for (const F of frames) {
    if (F === front || F.len < 3.2 || storeys < 2 || hash(seed, 80 + F.i) > S.share) continue;
    const y = floors[1] - 0.22, a = 0.3, b = F.len - 0.3;
    wbox(dark, F, a, b, 0, 0.028, y - 0.012, y + 0.012);
    for (const u of [a + 0.4 + hash(seed, 90 + F.i) * 1.2, b - 0.5]) {
      wbox(grey, F, u - 0.07, u + 0.07, 0, 0.06, y - 0.07, y + 0.07);
      wbox(dark, F, u - 0.011, u + 0.011, 0, 0.026, floors[0] + 0.5, y);
    }
    const ud = F.len * (0.35 + 0.3 * hash(seed, 95 + F.i));
    wbox(pipe, F, ud - 0.045, ud + 0.045, 0.02, 0.11, floors[0] + 0.25, top - 0.05);
    for (let k = 1; k < storeys; k++) wbox(dark, F, ud - 0.06, ud + 0.06, 0, 0.125, floors[k] - 0.5, floors[k] - 0.47);
    wbox(pipe, F, ud - 0.045, ud + 0.045, 0.02, 0.24, floors[0] + 0.16, floors[0] + 0.26);
    c.q('stain').quad(P(F, ud - 0.3, DRESS.off, floors[0]), P(F, ud + 0.3, DRESS.off, floors[0]), P(F, ud + 0.3, DRESS.off, floors[0] + 1.1), P(F, ud - 0.3, DRESS.off, floors[0] + 1.1), [F.nx, 0, F.nz], 0, 0, 1, 1);
  }
}

// What collects on a balcony: planters along the rail, a stool, a stack of crates, a mop bucket.
export function dressBalcony(c, F, u0, u1, v1, y, seed) {
  if (!nwOn('dress')) return;
  const pot = c.q('pot'), grey = c.q('frame_alu'), dark = c.q('frame_dark'), n = Math.floor((u1 - u0) / 0.7);
  for (let i = 0; i < n; i++) {
    const r = hash(seed, 300 + i), u = u0 + 0.3 + i * 0.7 + r * 0.2;
    if (r < 0.45) { wbox(pot, F, u - 0.13, u + 0.13, v1 - 0.3, v1 - 0.08, y, y + 0.2); let k = 0; c.flora.shrub(...P(F, u, v1 - 0.19, y + 0.2), 0.24 + r * 0.3, () => hash(seed, 400 + i * 60 + k++), 0.9); }
    else if (r < 0.62) { wbox(grey, F, u - 0.15, u + 0.15, 0.1, 0.4, y + 0.3, y + 0.33); for (const o of [-0.13, 0.11]) wbox(grey, F, u + o, u + o + 0.02, 0.12, 0.38, y, y + 0.3); }
    else if (r < 0.8) for (let k = 0; k < 2; k++) wbox(k ? grey : dark, F, u - 0.2 + k * 0.03, u + 0.2 - k * 0.02, 0.06, 0.4, y + k * 0.24, y + 0.23 + k * 0.24);
    else wbox(dark, F, u - 0.1, u + 0.1, 0.5, 0.7, y, y + 0.22);
  }
}

// True when a washing pole at (fi, u, y) whose cloths hang down by `drop` clears every AC box on that face.
export function clearOfAC(fi, u, y, drop, acBoxes, clear = DRESS.pole.acClear) {
  const yLo = y - drop, yHi = y + DRESS.pole.topPad;
  for (const a of acBoxes) {
    if (a.fi !== fi) continue;
    if (u >= a.u0 - clear && u <= a.u1 + clear && yHi >= a.y0 && yLo <= a.y1) return false;
  }
  return true;
}

// Washing poles out of the upper windows' side walls and, on a few houses, a board over the gate.
export function dressHouse(c, frames, front, floors, storeys, seed, idx, top, acBoxes = []) {
  if (!nwOn('dress')) return;
  services(c, frames, front, floors, storeys, seed, top);
  const D = DRESS.pole, wash = c.washing, pole = c.q('frame_alu');
  for (const F of frames) for (let k = 1; k < storeys; k++) {
    const id = seed * 3.7 + F.i * 13 + k;
    if (F.len < 3 || hash(id, 11) > D.share) continue;
    const uBase = 0.7 + hash(id, 12) * (F.len - 1.4), y = floors[k] + D.y;
    const tries = [uBase, uBase + 0.95, uBase - 0.95, uBase + 1.85, uBase - 1.85, 0.7, F.len - 0.7];
    const u = tries.find((cand) => cand >= 0.65 && cand <= F.len - 0.65 && clearOfAC(F.i, cand, y, D.maxDrop, acBoxes));
    if (u === undefined) continue;
    const a = P(F, u, 0, y), e = P(F, u, D.len, y + 0.1);
    const s = 0.014;
    pole.quad([a[0] - F.ux * s, a[1], a[2] - F.uz * s], [a[0] + F.ux * s, a[1], a[2] + F.uz * s], [e[0] + F.ux * s, e[1], e[2] + F.uz * s], [e[0] - F.ux * s, e[1], e[2] - F.uz * s], [0, 1, 0], 0, 0, 1, 1);
    pole.quad([a[0], a[1] - s, a[2]], [e[0], e[1] - s, e[2]], [e[0], e[1] + s, e[2]], [a[0], a[1] + s, a[2]], [F.ux, 0, F.uz], 0, 0, 1, 1);
    for (let j = 0; j < D.cloths; j++) {
      const t0 = 0.22 + j * 0.19 + 0.04 * hash(id, 20 + j), w = 0.1 + 0.05 * hash(id, 30 + j);
      if (hash(id, 40 + j) < 0.2) continue;
      const p0 = P(F, u, D.len * (t0 - w / 2 / D.len * 2), y + 0.1 * t0 - 0.02), p1 = P(F, u, D.len * (t0 + w / D.len), y + 0.1 * t0 - 0.02);
      wash.cloth(p0, p1, 0.45 + 0.4 * hash(id, 50 + j), [F.ux, 0, F.uz], DRESS.cloth[Math.floor(hash(id, 60 + j) * DRESS.cloth.length)]);
    }
  }
  // Clipped low courtyard shrubs & climbing vines along side walls between houses (non-colliding)
  for (const F of frames) {
    if (F === front || F.len < 4.0 || hash(seed, 560 + F.i) > 0.34) continue;
    const u = F.len * (0.25 + 0.5 * hash(seed, 561 + F.i)), p = P(F, u, 0.24, 0), gy = c.L.ground.heightAt(p[0], p[2]);
    let k = 0;
    c.flora.shrub(p[0], gy, p[2], 0.48 + 0.20 * hash(seed, 562 + F.i), () => hash(seed, 565 + k++), 0.88);
  }
  if (!front || front.len < 3.4 || idx % Math.max(1, Math.floor(c.L.houses.length / DRESS.boards)) !== 2) return;
  const n = c.boardN = (c.boardN || 0) + 1, cell = (n - 1) % DRESS.words.length, w = 1.5, h = 0.75, u = front.len / 2, y = floors[0] + 2.55;
  const u0 = (cell % 2) / 2, v1 = 1 - Math.floor(cell / 2) / 4, g = c.q('board');
  g.quad(P(front, u - w / 2, 0.05, y), P(front, u + w / 2, 0.05, y), P(front, u + w / 2, 0.05, y + h), P(front, u - w / 2, 0.05, y + h), [front.nx, 0, front.nz], u0, v1 - 0.25, u0 + 0.5, v1);
  for (const [a, b2, n2] of [[u - w / 2, u - w / 2, -1], [u + w / 2, u + w / 2, 1]]) c.q('frame_dark').quad(P(front, a, 0, y), P(front, b2, 0.05, y), P(front, b2, 0.05, y + h), P(front, a, 0, y + h), [front.ux * n2, 0, front.uz * n2], 0, 0, 1, 1);
}

// Service wires slung between neighbouring roofs: each house to its nearest one or two within reach.
export function dressWires(c, houses, tops) {
  if (!nwOn('dress')) return;
  const W = DRESS.wire, g = c.q('frame_dark'), done = new Set();
  houses.forEach((a, i) => {
    const near = houses.map((b, j) => ({ b, j, d: Math.hypot(b.cx - a.cx, b.cz - a.cz) })).filter((n) => n.j !== i && n.d < W.reach && n.d > 5).sort((p, q) => p.d - q.d).slice(0, W.max);
    for (const { b, j, d } of near) {
      const key = Math.min(i, j) + ':' + Math.max(i, j);
      if (done.has(key) || !tops.has(a) || !tops.has(b)) continue;
      done.add(key);
      const ya = tops.get(a) + 0.5, yb = tops.get(b) + 0.5, off = hash(i * 31 + j, 3) - 0.5, nx = -(b.cz - a.cz) / d, nz = (b.cx - a.cx) / d;
      const at = (t) => [a.cx + (b.cx - a.cx) * t + nx * off, ya + (yb - ya) * t - 4 * W.sag * d * t * (1 - t), a.cz + (b.cz - a.cz) * t + nz * off];
      for (let k = 0; k < W.seg; k++) {
        const p = at(k / W.seg), q = at((k + 1) / W.seg), lo = (v) => [v[0], v[1] - W.t, v[2]];
        g.quad(lo(p), lo(q), q, p, [nx, 0, nz], 0, 0, 1, 1);
        g.quad(lo(p), lo(q), q, p, [-nx, 0, -nz], 0, 0, 1, 1);
      }
    }
  });
}
