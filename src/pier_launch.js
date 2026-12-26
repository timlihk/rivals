// A harbour launch lying alongside the west rail. Hull and wheelhouse are lofted grids with smooth normals
// (the method of src/hk_car_body.js): the hull through seventeen stations from a rounded stern to a raked
// stem, the house as superellipse rings with tumblehome, a glazed band whose pillars are cells of the same
// grid, and a crowned, overhanging roof. It floats outboard of the handrail, so it needs no collider, and
// its oxide house is the mid tone a figure at that rail is seen against from the far spawn.
// The body is drawn on every tier; rails, mast, fenders and deck gear are full-tier detail (M.as('fine')).
import * as THREE from 'three';
import { fixture } from './pier_fabrication.js';
import { curve } from './hk_car_body.js';

const BEAM = curve([[-4.9, .92], [-4.3, 1.42], [-2, 1.74], [1.2, 1.74], [3.2, 1.36], [4.3, .70], [4.9, .04]]);
const SHEER = curve([[-4.9, 1.56], [-3, 1.36], [0, 1.28], [3, 1.42], [4.9, 1.80]]);
// height as a fraction of the sheer (or metres below the waterline), beam fraction
const SECTION = [[-.5, .30], [-.28, .66], [.1, .88], [.55, .975], [1, 1], [1.11, 1.0], [1.11, .93]];
const STATIONS = 17, RING = 24;

// Indexed grid from rows of points; cells [r0, r1) of every column become one geometry.
function grid(points, cols, r0, r1, flip, pickCol = null) {
  const rows = points.length / cols, pos = [], uv = [], idx = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { pos.push(...points[r * cols + c]); uv.push(c / (cols - 1) * 8, r / (rows - 1) * 3); }
  for (let r = r0; r < r1; r++) for (let c = 0; c < cols - 1; c++) {
    if (pickCol && !pickCol(c)) continue;
    const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
    if (flip) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function hull(f, tar, boot, deck) {
  for (const s of [-1, 1]) {
    const pts = [];
    for (const [h, w] of SECTION) for (let i = 0; i < STATIONS; i++) {
      const x = -4.9 + 9.8 * i / (STATIONS - 1), sheer = SHEER(x);
      pts.push([x, h < 0 ? h : h * sheer, s * BEAM(x) * w]);
    }
    f.add(boot, grid(pts, STATIONS, 0, 2, s > 0));
    f.add(tar, grid(pts, STATIONS, 2, SECTION.length - 1, s > 0));
    const planks = [];
    for (const w of [0, .93]) for (let i = 0; i < STATIONS; i++) { const x = -4.9 + 9.8 * i / (STATIONS - 1); planks.push([x, SHEER(x) - .2, s * BEAM(x) * w]); }
    f.add(deck, grid(planks, STATIONS, 0, 1, s < 0));
  }
}
// Superellipse ring at height y: half length a, half beam b, exponent n.
const ring = (cx, y, a, b, n) => Array.from({ length: RING + 1 }, (_, i) => {
  const t = i / RING * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
  return [cx + a * Math.sign(c) * Math.abs(c) ** (2 / n), y, b * Math.sign(s) * Math.abs(s) ** (2 / n)];
});
function house(f, paint, glass, trim) {
  const cx = -.3, rows = [
    ring(cx, 1.24, 1.62, 1.20, 4.5), ring(cx, 2.74, 1.56, 1.14, 4.5), ring(cx, 2.80, 1.54, 1.12, 4.5),   // plinth with a belt
    ring(cx, 3.40, 1.46, 1.05, 4.5), ring(cx, 3.46, 1.47, 1.06, 4.5),                                   // glazing, head rail
    ring(cx, 3.47, 1.80, 1.36, 3.6), ring(cx, 3.56, 1.82, 1.38, 3.6),                                   // eaves
    ring(cx, 3.66, 1.30, .98, 3.2), ring(cx, 3.71, .5, .38, 2.4), ring(cx, 3.72, .01, .01, 2),             // crown
  ].flat();
  const pillar = (c) => c % 4 === 0;
  f.add(paint, grid(rows, RING + 1, 0, 2, true));
  f.add(glass, grid(rows, RING + 1, 2, 3, true, (c) => !pillar(c)));
  f.add(paint, grid(rows, RING + 1, 2, 3, true, pillar));
  f.add(paint, grid(rows, RING + 1, 3, 6, true));
  f.add(trim, grid(rows, RING + 1, 6, 9, true));
}
// o.y: height of the keel line's datum (the Pier's water by default); a library without tier views draws the detail too
export function harbourLaunch(b, M, x, z, yaw, o = {}) {
  const f = fixture(b, x, o.y ?? -1.62, z, yaw), tar = M.paint(.045, .055, .058), boot = M.paint(.33, .13, .08), trim = M.paint(.55, .56, .51);
  hull(f, tar, boot, M.wood);
  house(f, boot, M.glass, trim);
  f.cylinder(tar, -1.1, 4.3, 0, .28, .36, 1.3, 12);
  f.cylinder(trim, -1.1, 4.62, 0, .30, .32, .2, 12);
  // full-tier detail
  const view = M.as?.('fine'), fine = view?.paint ? view : M, iron = fine.steel, pale = fine.paint(.55, .56, .51);
  for (const s of [-1, 1]) for (let i = 1; i < STATIONS; i++) {
    const xa = -4.9 + 9.8 * (i - 1) / (STATIONS - 1), xb = -4.9 + 9.8 * i / (STATIONS - 1);
    f.pipe(iron, [xa, SHEER(xa) * .62, s * BEAM(xa) * .985], [xb, SHEER(xb) * .62, s * BEAM(xb) * .985], .055, 5);
  }
  for (const dz of [-1.25, 1.25]) f.pipe(pale, [-1.5, 2.35, dz], [.9, 2.35, dz], .022, 6);
  f.box(iron, -1.93, 2.2, .5, .05, 1.7, .66, .01);
  f.pipe(pale, [.9, 3.6, 0], [.9, 5.7, 0], .05, 6);
  f.beam(pale, [.9, 5.1, -.7], [.9, 5.1, .7], .04);
  f.cylinder(iron, -3.3, 1.62, 0, .11, .13, .75, 10);
  f.box(iron, -3.3, 1.9, 0, .12, .1, .62, .02);
  f.box(pale, 2.55, 1.42, 0, 1.2, .2, 1.1, .04);
  for (const sx of [-2.6, .2, 2.7]) f.add(iron, new THREE.TorusGeometry(.33, .12, 6, 12).rotateY(Math.PI / 2).rotateX(Math.PI / 2).translate(sx, 1.0, -1.82 + (sx > 2 ? .38 : 0)));
}
