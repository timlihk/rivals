// Road-bridge detail: W-beam guard rail, kerbs, expansion joints, painted lines, the footbridge's steelwork
// seen from below, approach roads and the plain office blocks (banks: src/bridge_shore.js).
// All visual only.
import * as THREE from 'three';
import { boxGeo, cylGeo, beamGeo, place } from './geo.js';
import { paintMaterial, stain, tyreMarks, grate } from './props_decals.js';
import { lampPost } from './props_industrial.js';
import { tint } from './material_tint.js';
import { riverBanks } from './bridge_shore.js';
import { FACADE, facadeMaterial, officeFrame } from './bridge_facade.js';
import { bridgeLite } from './bridge_tier.js';

export { tint, FACADE, facadeMaterial, officeFrame, riverBanks };

// ------------------------------------------------------------------ W-beam guard rail on C posts
let wProfile = null;
function wBeamShape() {
  if (wProfile) return wProfile;
  const o = [[0, 0], [0.075, 0.045], [0.075, 0.11], [0.03, 0.155], [0.075, 0.2], [0.075, 0.265], [0, 0.31]];
  const s = new THREE.Shape();
  s.moveTo(o[0][0], o[0][1]);
  for (const p of o.slice(1)) s.lineTo(p[0], p[1]);
  for (const p of o.slice().reverse()) s.lineTo(p[0] - 0.008, p[1]);
  wProfile = s;
  return s;
}
// Rail centred at (cx, cz), length len along x (or z), beam on the `face` side (+1 / -1) of the posts.
export function wBeamRail(b, M, cx, cz, len, alongX, face, h = 0.9, y = 0) {
  const f = face < 0 ? -1 : 1, galv = M.paint(0.6, 0.62, 0.63);
  const put = (g) => { g.translate(cx, y, cz); b.add(galv, g); };
  // the profile's +x points away from the posts; the extrusion runs along +z
  const beam = new THREE.ExtrudeGeometry(wBeamShape(), { depth: len, bevelEnabled: false });
  beam.translate(0, 0, -len / 2);
  if (alongX) { beam.rotateY(-f * Math.PI / 2); beam.translate(0, h - 0.42, f * 0.2); } else {
    if (f < 0) beam.rotateY(Math.PI);
    beam.translate(f * 0.2, h - 0.42, 0);
  }
  put(beam);
  const n = Math.max(1, Math.round(len / 2));
  for (let i = 0; i <= n; i++) {
    const a = (i / n - 0.5) * (len - 0.2);
    const px = alongX ? a : 0, pz = alongX ? 0 : a;
    put(place(boxGeo(alongX ? 0.1 : 0.15, h - 0.05, alongX ? 0.15 : 0.1, 0.01), px, (h - 0.05) / 2, pz));
    put(place(boxGeo(alongX ? 0.14 : 0.12, 0.3, alongX ? 0.12 : 0.14, 0.01), alongX ? px : f * 0.12, h - 0.27, alongX ? f * 0.12 : pz));
  }
}

// ------------------------------------------------------------------ deck furniture
export function deckDetail(b, M, D, W, kerbInner) {
  const kerb = tint(M.wall, 0.86, 0.85, 0.82);
  for (const s of [-1, 1]) {
    b.add(kerb, place(boxGeo(64, 0.19, 0.22, 0.03, 0, 0.095, s * kerbInner), 0, 0.095, s * (kerbInner + 0.11)));
    b.add(M.steel, place(boxGeo(64, 0.012, 0.3, 0), 0, 0.006, s * (kerbInner - 0.25))); // gutter channel
    for (let x = -28; x <= 28; x += 8) b.add(M.steel, place(boxGeo(0.5, 0.014, 0.3, 0.004), x, 0.007, s * (kerbInner - 0.25)));
  }
  // finger expansion joints over the piers
  for (const x of [-22, 22]) {
    b.add(M.steel, place(boxGeo(0.42, 0.012, 2 * kerbInner, 0.003), x, 0.006, 0));
    b.add(M.rubber, place(boxGeo(0.05, 0.014, 2 * kerbInner, 0), x, 0.007, 0));
    for (const s of [-1, 1]) b.add(M.steel, place(boxGeo(0.42, 0.18, 2.2, 0.003), x, 0.157, s * (W - 1.1)));
  }
  // lines: solid edge lines, dashed lane lines, a double centre line
  const white = paintMaterial(D, 'white'), yellow = paintMaterial(D, 'yellow');
  for (const s of [-1, 1]) {
    roadLine(b, white, 0, s * (kerbInner - 0.6), 64, 0.18);
    for (let x = -30; x <= 30; x += 6) roadLine(b, white, x, s * 4.4, 3, 0.15);
    roadLine(b, yellow, 0, s * 0.14, 64, 0.12);
  }
}
// A painted line len long, centred at (x, z), in 4 m pieces so the worn-paint texture does not stretch.
function roadLine(b, mat, x, z, len, w) {
  const n = Math.max(1, Math.round(len / 4)), seg = len / n;
  for (let i = 0; i < n; i++) {
    const g = new THREE.PlaneGeometry(seg, w);
    g.rotateX(-Math.PI / 2);
    b.add(mat, g.translate(x - len / 2 + seg * (i + 0.5), 0.007, z));
  }
}

// ------------------------------------------------------------------ approach roads beyond the bridge ends
// The deck's kerbs, footway and painted lines stop at the bridge end, which left the road beyond it a bare
// black slab between two plain parapets. This carries the carriageway on past the end of the play area: the
// same edge, lane and centre lines, a kerb and paved footway on both sides, an expansion joint where the deck
// ends, drain grates, stains, a coping and a tubular rail on the parapets and a lamp column per side. Visual
// only: everything stands outside the boundary collider at x = +-32.
const APPROACH = Object.freeze({ x0: 32, x1: 120, parapetX0: 32.5, parapetX1: 60, parapetZ: 13.2, parapetH: 1.0, postEvery: 2.7, lampX: 46, lampZ: 12.4, lampH: 8 });
export function approachDetail(b, M, D, W, kerbInner) {
  const A = APPROACH, kerb = tint(M.wall, 0.86, 0.85, 0.82), galv = M.paint(0.6, 0.62, 0.63);
  const white = paintMaterial(D, 'white'), yellow = paintMaterial(D, 'yellow');
  const len = A.x1 - A.x0, mid = (A.x0 + A.x1) / 2, plen = A.parapetX1 - A.parapetX0, pmid = (A.parapetX0 + A.parapetX1) / 2;
  const nPosts = Math.round(plen / A.postEvery);
  for (const s of [-1, 1]) {
    const x = s * mid, pz = s * A.parapetZ;
    b.add(M.wall, place(boxGeo(len, 0.15, W - kerbInner), x, 0.075, s * (kerbInner + (W - kerbInner) / 2))); // footway
    b.add(kerb, place(boxGeo(len, 0.19, 0.22, 0.03), x, 0.095, s * (kerbInner + 0.11)));                   // kerb
    b.add(M.steel, place(boxGeo(len, 0.012, 0.3), x, 0.006, s * (kerbInner - 0.25)));                       // gutter channel
    roadLine(b, white, x, s * (kerbInner - 0.6), len, 0.18);
    for (let d = A.x0 + 4; d <= A.x1 - 3; d += 6) roadLine(b, white, s * d, s * 4.4, 3, 0.15);
    roadLine(b, yellow, x, s * 0.14, len, 0.12);
    // expansion joint where the deck ends
    b.add(M.steel, place(boxGeo(0.42, 0.012, 2 * kerbInner, 0.003), s * (A.x0 + 0.21), 0.006, 0));
    b.add(M.rubber, place(boxGeo(0.05, 0.014, 2 * kerbInner), s * (A.x0 + 0.21), 0.007, 0));
    // parapet: coping and a tubular rail
    b.add(kerb, place(boxGeo(plen + 0.1, 0.08, 0.62, 0.02), s * pmid, A.parapetH + 0.04, pz));
    b.add(galv, place(boxGeo(plen, 0.05, 0.05), s * pmid, A.parapetH + 0.36, pz));
    for (let i = 0; i <= nPosts; i++) b.add(galv, place(boxGeo(0.04, 0.3, 0.04), s * (A.parapetX0 + 0.5 + i * (plen - 1) / nPosts), A.parapetH + 0.21, pz));
    // drain grates in the gutter, a lamp column on the footway, wear on the carriageway
    for (const gx of [38, 50, 62]) grate(b, s * gx, s * (kerbInner - 0.25), 0.5, 0.5);
    lampPost(b, M, s * A.lampX, s * A.lampZ, A.lampH, s * Math.PI / 2, 0.15);
    stain(b, s * 41, s * -3.2, 2.6, s * 0.4);
    stain(b, s * 53, s * 5.6, 2.0, s * 1.1);
    tyreMarks(b, s * 47, s * -5.4, 12, 0, 1.5);
  }
}

// ------------------------------------------------------------------ footbridge steelwork seen from below
// The shared catwalk / stairs prefabs (src/world.js) are a deck plate on two thin stringers, square posts and
// bare treads. From the carriageway underneath, the middle of the map, that reads as a black slab on sticks.
// These add what a real steel footbridge shows from below, in the galvanised steel of the guard rail: a soffit
// plate, plate girders with flanges, cross beams, plan bracing, knee braces, a drain pipe, column casings and
// tread pans. Visual only: no colliders, and nothing lower than the prefab's own stringers by more than 0.2 m.
const FOOT = Object.freeze({
  galv: [0.6, 0.62, 0.63],   // the guard rail's galvanised paint
  girderX: 0.09, girderWeb: 0.03, girderDepth: 0.28, flange: 0.18, flangeT: 0.03,
  crossW: 0.09, crossDepth: 0.2, bearerW: 0.05, bearerDepth: 0.1,
  braceW: 0.06, braceT: 0.012, pipeR: 0.05, pipeInset: 0.3, casing: 0.14, knee: 0.05,
  rise: 0.2, run: 0.28, panT: 0.012, stringerW: 0.1, stringerDepth: 0.2,
});
// Deck along z, centred at x, from z0 to z1, top at y. Mirrors catwalk()'s own post and cross-beam positions.
export function footbridgeDressing(b, M, x, z0, z1, y, width) {
  const F = FOOT, galv = M.paint(...F.galv), len = z1 - z0, zc = (z0 + z1) / 2, hw = width / 2;
  const put = (g) => b.add(galv, g);
  const webX = hw - F.girderX, soffitY = y - 0.06, flangeY = soffitY - F.girderDepth - F.flangeT / 2;
  put(place(boxGeo(width - 0.2, 0.02, len - 0.04), x, soffitY - 0.01, zc)); // soffit plate under the deck
  for (const s of [-1, 1]) {
    put(place(boxGeo(F.girderWeb, F.girderDepth, len), x + s * webX, soffitY - F.girderDepth / 2, zc));
    put(place(boxGeo(F.flange, F.flangeT, len), x + s * webX, flangeY, zc));
  }
  const nCross = Math.max(2, Math.round(len / 2)), span = width - 2 * F.girderX - 0.06;
  for (let i = 0; i <= nCross; i++) {
    const z = zc + (i / nCross - 0.5) * (len - 0.1);
    put(place(boxGeo(span, F.crossDepth, F.crossW), x, soffitY - 0.02 - F.crossDepth / 2, z)); // over the prefab's own
    if (i === nCross) break;
    const zn = zc + ((i + 0.5) / nCross - 0.5) * (len - 0.1), by = flangeY - 0.07;
    put(place(boxGeo(span, F.bearerDepth, F.bearerW), x, soffitY - 0.02 - F.bearerDepth / 2, zn));
    // plan bracing between the girders, the two bars stacked so they do not share a face
    put(beamGeo(x - webX, by, z, x + webX, by, zn, F.braceW, F.braceT));
    put(beamGeo(x + webX, by - 0.014, z, x - webX, by - 0.014, zn, F.braceW, F.braceT));
  }
  const nP = Math.max(1, Math.round(len / 5));
  for (let i = 0; i <= nP; i++) {
    const pz = zc + (i / nP - 0.5) * (len - 0.3);
    for (const s of [-1, 1]) {
      const px = x + s * (hw - 0.1);
      put(place(boxGeo(F.casing, y - 0.1, F.casing, 0.012), px, (y - 0.1) / 2 + 0.01, pz)); // lighter casing round the post
      for (const d of (i === 0 ? [1] : i === nP ? [-1] : [-1, 1])) {
        put(beamGeo(px, y - 0.85, pz + d * 0.05, px, flangeY - 0.01, pz + d * 0.75, F.knee, F.knee));
      }
    }
  }
  const pipe = cylGeo(F.pipeR, F.pipeR, len - 0.5, 8, true);
  pipe.rotateX(Math.PI / 2);
  const pipeX = x + hw - F.pipeInset, pipeY = flangeY + 0.02;
  put(place(pipe, pipeX, pipeY, zc));
  for (let i = 0; i < 4; i++) put(place(boxGeo(0.02, soffitY - pipeY, 0.03), pipeX, (soffitY + pipeY) / 2, zc + (i / 3 - 0.5) * (len - 1.2)));
}
// Stair flight from (x, z) at y0 up to y1 in direction dir ('+z' / '-z'). Mirrors stairs()'s treads.
export function stairDressing(b, M, x, z, y0, y1, dir, width) {
  const F = FOOT, galv = M.paint(...F.galv), dz = dir === '+z' ? 1 : -1;
  const n = Math.round((y1 - y0) / F.rise), total = n * F.run;
  for (let i = 0; i < n; i++) {
    const along = (i + 0.5) * F.run, top = y0 + (i + 1) * F.rise;
    b.add(galv, place(boxGeo(width - 0.08, F.panT, F.run + 0.01), x, top - 0.04 - F.panT / 2, z + dz * along)); // tread pan
  }
  // mid stringer: its top runs along the tread undersides, starting clear of the ground
  const under = (along) => y0 + (along / F.run) * F.rise + F.rise / 2 - 0.04 - F.stringerDepth / 2 - 0.01;
  const a0 = 0.9, a1 = total - 0.1;
  b.add(galv, beamGeo(x, under(a0), z + dz * a0, x, under(a1), z + dz * a1, F.stringerW, F.stringerDepth));
}

// ------------------------------------------------------------------ office blocks (their fronts: src/bridge_facade.js)
// The plain block every tier but the desktop ones draws: one box with the procedural front, a string course, a
// parapet and roof plant. The desktop tiers hide the box and draw the block's modelled front in its place
// (src/bridge_skyline.js, src/bridge_fronts.js); the trim and the plant are drawn on every tier.
export function officeBlock(b, M, x, z, w, h, d, seed = 1) {
  const F = FACADE, { bw, bd, bodyH } = officeFrame(x, z, w, h, d, seed), cx = x, cz = z;
  const shell = tint(M.wall, 0.6, 0.58, 0.56);
  b.add(bridgeLite(facadeMaterial()), place(boxGeo(bw, bodyH, bd, 0, seed * F.seedSpan, bodyH / 2, seed * F.seedSpan), cx, bodyH / 2, cz));
  b.add(shell, place(boxGeo(bw + 0.16, 0.35, bd + 0.16, 0.03), cx, F.base + 0.17, cz));      // string course over the ground floor
  b.add(shell, place(boxGeo(bw + 0.24, 0.9, bd + 0.24, 0.04), cx, bodyH + 0.45, cz));        // parapet
  b.add(M.steel, place(boxGeo(bw * 0.3, 2.2, bd * 0.3, 0.05), cx - bw * 0.15, bodyH + 1.1, cz + bd * 0.1)); // plant room
  b.add(M.paint(0.6, 0.6, 0.58), place(boxGeo(2.4, 1.4, 1.6, 0.05), cx + bw * 0.25, bodyH + 0.7, cz - bd * 0.2)); // AC units
  for (const [mx, mz, mh] of [[0.12, 0.1, 5.5], [-0.2, -0.15, 3.8]]) b.add(M.steel, place(boxGeo(0.12, mh, 0.12), cx + bw * mx, bodyH + mh / 2, cz + bd * mz)); // masts
}
