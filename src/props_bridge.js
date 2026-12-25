// Road-bridge detail: W-beam guard rail, kerbs, expansion joints, painted lines, the footbridge's steelwork
// seen from below, sloped river banks with a stone revetment, approach roads and an office-block skyline.
// All visual only.
import * as THREE from 'three';
import { boxGeo, cylGeo, beamGeo, place } from './geo.js';
import { Noise2D } from './textures.js';
import { paintMaterial, stain, tyreMarks, grate } from './props_decals.js';
import { lampPost } from './props_industrial.js';
import { tint } from './material_tint.js';
import { withAO } from './materials.js';
import { bankWoods } from './bridge_banks.js';
import { BRIDGE_SUN_DIR } from './config_bridge_geo.js';

export { tint };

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

// ------------------------------------------------------------------ banks
const noise = new Noise2D(77);
function bankHeight(ax, z) {
  // ax: distance from the river centre line. Stone revetment from the water up to the land, low
  // rolling ground further out, and a flat embankment carrying the approach road.
  const slope = THREE.MathUtils.smoothstep(ax, 41, 60);
  const roll = Math.max(0, noise.fbm(ax / 70, z / 70, 32, 4) - 0.42) * 14 * THREE.MathUtils.smoothstep(ax, 70, 110);
  const rough = (noise.get(ax / 3.1, z / 3.1, 255) - 0.5) * 0.5 * slope * (1 - THREE.MathUtils.smoothstep(ax, 54, 59));
  const bank = -15 + 15.2 * slope + roll + rough;
  const road = (1 - THREE.MathUtils.smoothstep(Math.abs(z), 14, 24)) * THREE.MathUtils.smoothstep(ax, 40, 41.5);
  return THREE.MathUtils.lerp(bank, -0.4, road);
}
function terrain(x0, x1, z0, z1, sx, sz, side, hFn) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.round((x1 - x0) / sx), Math.round((z1 - z0) / sz));
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, hFn(x, z));
    uv.setXY(i, x, -z);
  }
  if (side < 0) g.rotateY(Math.PI);
  g.computeVertexNormals();
  return g;
}
export function riverBanks(b, M) {
  const rock = tint(M.wall, 0.5, 0.49, 0.46), grass = tint(M.sand, 0.36, 0.41, 0.24);
  for (const s of [-1, 1]) {
    const g1 = terrain(39, 60, -260, 260, 1.5, 2.5, s, bankHeight);
    const g2 = terrain(60, 240, -260, 260, 5, 5, s, bankHeight);
    const g3 = terrain(240, 700, -700, 700, 25, 25, s, bankHeight); // coarse far ground to the horizon
    const g4 = terrain(60, 240, 260, 700, 15, 22, s, bankHeight);
    const g5 = terrain(60, 240, -700, -260, 15, 22, s, bankHeight);
    b.add(rock, g1);
    for (const g of [g2, g3, g4, g5]) b.add(grass, g);
    // approach road and abutment
    b.add(tint(M.asphalt, 1.16, 1.15, 1.13), place(boxGeo(200, 0.3, 26), s * 132, -0.15, 0)); // the deck's own weathered asphalt, flush with the deck at x = 32
    b.add(M.wall, place(boxGeo(5, 15, 30, 0.1), s * 38.5, -7.6, 0));
    for (const zz of [-1, 1]) b.add(M.wall, place(boxGeo(27.5, 1.14, 0.5, 0.05), s * 46.25, 0.5, zz * 13.2)); // parapets, from the guard rail to x = 60
  }
  bankWoods(b, M, rock, bankHeight, (ax, z) => noise.fbm(ax / 90 + 7.3, z / 90 + 2.1, 32, 3) * 1.9); // woods on the far ground
}

// ------------------------------------------------------------------ office blocks with a procedural facade
// One material for the whole skyline. The window grid, mullions, spandrel panels, blinds, the few panes with
// the lights on and the rain streaks under the sills are computed per pixel from the box's metre UVs (boxGeo
// gives planar UVs in metres), so a block is a handful of boxes instead of two per floor. The per-block seed
// rides in the UV offset (u = local metres + seed * FACADE.seedSpan), which keeps the skyline in one draw call;
// the bay width comes from the same seed, so the builder can snap the block to its own bay grid.
// boxGeo takes the u of the +-x faces from the z offset and mirrors u on the -x and -z faces, so the offset is
// passed for both axes and the shader reads |u|: every side face then yields the same seed and its own signed
// local metres. |u| is the offset plus those metres, which may be negative, so the seed is the nearest whole
// span (blocks stay under half a span wide). The bay index is (seed - 1) % bays here and mod(fSeed - 1.0, n)
// in the shader.
export const FACADE = Object.freeze({
  base: 4.4, floor: 3.4, seedSpan: 512, bays: Object.freeze([1.6, 2.0, 2.4, 3.0]),
  sill: 0.95, head: 2.6, mullion: 0.07, groundSill: 0.6, groundHead: 0.9, litAbove: 0.965, blindAbove: 0.7,
  soot: 0.38, paneTilt: 0.07, // soot runs, pane tilt (rad)
  // Three kinds of front, by seed: 0 punched windows in a rendered wall, 1 ribbon windows between tiled spandrels
  // with a pier every fourth bay, 2 a curtain wall with dark spandrel glass. Per kind: sill, head (m above the
  // floor), mullion (share of the bay), how far the glass sits behind the face (m).
  kinds: Object.freeze([[0.95, 2.6, 0.07, 0.32], [1.05, 2.45, 0.022, 0.22], [0.5, 3.12, 0.03, 0.1]]),
  // wall colours (linear), picked by seed: render grey, warm stone, pale tile, brown brick, dark panel
  shells: Object.freeze([[0.30, 0.29, 0.275], [0.36, 0.31, 0.245], [0.44, 0.44, 0.42], [0.22, 0.15, 0.115], [0.16, 0.17, 0.18]]),
  shade: 0.34, // what is left of a sunlit face's colour inside the shadow its own reveals cast
});
const FACADE_VS = (vs) => vs
  .replace('#include <common>', '#include <common>\nvarying vec2 vFacUv;\nvarying vec3 vFacN;')
  .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacUv = uv;\nvFacN = normal;');
const FACADE_FS_DECL = [
  'varying vec2 vFacUv;',
  'varying vec3 vFacN;',
  'float facHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float facStreak(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(facHash(vec2(i, 7.0)), facHash(vec2(i + 1.0, 7.0)), f); }',
].join('\n');
const v3 = (c) => 'vec3(' + c.map((v) => v.toFixed(3)).join(', ') + ')';
const pick = (name, type, list, index) => `${type} ${name} = ` + list.slice(0, -1).reduceRight((rest, v, i) => `${index} < ${i + 0.5} ? ${v} : (${rest})`, list.at(-1)) + ';';
// sun: the map's sun direction (world), for the shadow each window's reveal casts on its own glass
function facadeCompile(shader, sun) {
  const F = FACADE, bays = 'float[' + F.bays.length + '](' + F.bays.map((v) => v.toFixed(2)).join(', ') + ')', n = F.kinds.length;
  const kind = (i) => F.kinds.map((k) => k[i].toFixed(3));
  shader.vertexShader = FACADE_VS(shader.vertexShader);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + FACADE_FS_DECL)
    .replace('#include <map_fragment>', [
      '#include <map_fragment>',
      'float fSeed = floor(abs(vFacUv.x) / ' + F.seedSpan.toFixed(1) + ' + 0.5);',
      'vec2 fu = vec2(abs(vFacUv.x) - fSeed * ' + F.seedSpan.toFixed(1) + ', vFacUv.y);',
      'const float fBays[' + F.bays.length + '] = ' + bays + ';',
      'float fBay = fBays[int(mod(fSeed - 1.0, ' + F.bays.length.toFixed(1) + '))];',
      'float fTone = facHash(vec2(fSeed, 5.3)), fRhythm = facHash(vec2(fSeed, 1.7));',
      'float fKind = floor(facHash(vec2(fSeed, 9.1)) * ' + n.toFixed(1) + ');',
      pick('fSill', 'float', kind(0), 'fKind'), pick('fHead0', 'float', kind(1), 'fKind'), pick('fMk', 'float', kind(2), 'fKind'), pick('fDeep', 'float', kind(3), 'fKind'),
      'float fRoof = step(0.5, abs(vFacN.y));',
      'float fUp = fu.y - ' + F.base.toFixed(2) + ';',
      'float fFi = floor(fUp / ' + F.floor.toFixed(2) + '), fFy = fUp - fFi * ' + F.floor.toFixed(2) + ';',
      'float fBi = floor(fu.x / fBay), fBu = fu.x - fBi * fBay;',
      'float fAA = max(fwidth(fu.x), fwidth(fu.y)) * 1.2 + 1e-4;',
      'float fWall = (1.0 - fRoof);',
      'float fWin = step(0.0, fUp) * fWall;',
      'float fHead = fKind < 0.5 ? mix(fHead0, fHead0 - 0.5, step(0.5, fRhythm)) : fHead0;',
      'float fMx = fMk * fBay;',
      // a ribbon front has a solid pier every fourth bay
      'float fPier = step(0.5, fKind) * step(fKind, 1.5) * step(mod(fBi, 4.0), 0.5);',
      'float fWx = smoothstep(fMx, fMx + fAA, fBu) * (1.0 - smoothstep(fBay - fMx - fAA, fBay - fMx, fBu)) * (1.0 - fPier);',
      'float fWy = smoothstep(fSill, fSill + fAA, fFy) * (1.0 - smoothstep(fHead - fAA, fHead, fFy));',
      'float fPane = fWx * fWy * fWin;',
      'float fMull = fWy * fWin * (1.0 - fWx) * (1.0 - fPier);',
      'float fGx = smoothstep(2.3 * fMx, 2.3 * fMx + fAA, fBu) * (1.0 - smoothstep(fBay - 2.3 * fMx - fAA, fBay - 2.3 * fMx, fBu));',
      'float fGy = smoothstep(' + F.groundSill.toFixed(2) + ', ' + F.groundSill.toFixed(2) + ' + fAA, fu.y) * (1.0 - smoothstep(' + (F.base - F.groundHead).toFixed(2) + ' - fAA, ' + (F.base - F.groundHead).toFixed(2) + ', fu.y));',
      'float fShop = fGx * fGy * (1.0 - fWin) * fWall;',
      'float fGlass = max(fPane, fShop);',
      'float fH = facHash(vec2(fBi + fSeed * 17.0, fFi + fSeed * 3.0));',
      'float fH2 = facHash(vec2(fBi * 1.31 + fSeed, fFi * 2.17 + 5.0));',
      'float fBlindY = mix(fSill + 0.5, fHead - 0.15, fH2 * fH2);',
      'float fBlind = fPane * step(' + F.blindAbove.toFixed(2) + ', fH2) * smoothstep(fBlindY, fBlindY + 0.05, fFy);',
      'float fLit = fGlass * step(' + F.litAbove.toFixed(3) + ', fH) * (1.0 - fBlind);',
      'float fPal = floor(facHash(vec2(fSeed, 3.7)) * ' + F.shells.length.toFixed(1) + ');',
      pick('fShell', 'vec3', F.shells.map(v3), 'fPal'),
      // a curtain wall's spandrels are back-painted glass: darker and bluer than any wall
      'fShell = mix(fShell, vec3(0.05, 0.065, 0.08) + 0.03 * fTone, step(1.5, fKind) * fWin);',
      // tiled spandrels (ribbon fronts) and cast panels (punched fronts): a joint grid, each unit its own shade
      'vec2 fUnit = fKind < 0.5 ? vec2(fBay, ' + F.floor.toFixed(2) + ') : vec2(0.6, 0.3);',
      'vec2 fJ = abs(fract(fu / fUnit) - 0.5) * fUnit;',
      'float fJoint = (1.0 - smoothstep(0.012, 0.012 + fAA, min(fJ.x, fJ.y))) * (1.0 - smoothstep(0.02, 0.1, fAA)) * step(fKind, 1.5);',
      'fShell *= mix(0.9, 1.07, facHash(floor(fu / fUnit) + fSeed * 11.0));',
      'fShell *= 1.0 - 0.3 * fJoint;',
      'fShell *= 1.0 - 0.18 * facStreak(fu.x * 2.3 + fSeed) * (1.0 - fWy) * fWin;',
      'fShell *= 1.0 - 0.3 * smoothstep(fHead - 0.3, fHead, fFy) * (1.0 - fWy) * fWin;',
      // the ground floor: a darker plinth, and over each shopfront a fascia in the tenant's own faded colour
      'fShell *= mix(0.7, 1.0, fWin);',
      'float fFascia = (1.0 - fWin) * fWall * step(' + (F.base - F.groundHead + 0.08).toFixed(2) + ', fu.y) * step(fu.y, ' + (F.base - 0.2).toFixed(2) + ');',
      'float fTen = facHash(vec2(floor(fBi / 3.0) + fSeed * 5.0, 2.0));',
      'fShell = mix(fShell, mix(vec3(0.05, 0.055, 0.06), 0.18 + 0.16 * cos(6.2832 * (fTen + vec3(0.0, 0.33, 0.67))), step(0.45, fTen) * 0.6), fFascia);',
      'vec3 fCol = mix(fShell, mix(vec3(0.40, 0.41, 0.42), vec3(0.10, 0.10, 0.105), step(0.5, fKind)), fMull);',
      'fCol = mix(fCol, vec3(0.09, 0.09, 0.09), fRoof);',
      // glass: dark rooms, darker toward the ceiling; a shopfront shows a little of its floor
      'vec3 fGlassCol = mix(vec3(0.03, 0.04, 0.05), vec3(0.07, 0.085, 0.10), fH) * mix(1.25, 0.6, clamp((fFy - fSill) / max(fHead - fSill, 0.1), 0.0, 1.0));',
      'fGlassCol = mix(fGlassCol, vec3(0.05, 0.048, 0.044) * (0.6 + 0.8 * fTen), fShop * 0.7);',
      // depth: the glass sits back in its reveal. On a sunlit face the head and the jamb on the sun's side throw
      // a true shadow over it (the sun is low, so the jamb's is the long one); on the others the reveal is only shaded.
      'vec3 fSun = normalize(' + v3(sun) + '), fNw = normalize(vec3(vFacN.x, 0.0, vFacN.z) + 1e-5);',
      'float fSn = dot(fSun, fNw), fSt = abs(fNw.x) > 0.5 ? fSun.z : fSun.x, fFace = smoothstep(0.03, 0.12, fSn);',
      'float fJamb = fSt > 0.0 ? fBay - fMx - fBu : fBu - fMx;',
      'float fReach = fDeep / max(fSn, 0.06);',
      'float fCast = max(1.0 - smoothstep(fReach * abs(fSt) - fAA, fReach * abs(fSt) + fAA, fJamb), 1.0 - smoothstep(fReach * fSun.y - fAA, fReach * fSun.y + fAA, fHead - fFy));',
      'float fSoft = max(1.0 - smoothstep(0.0, fDeep, fHead - fFy), 1.0 - smoothstep(0.0, fDeep * 0.7, min(fBu - fMx, fBay - fMx - fBu)));',
      'float fRev = fPane * mix(fSoft * 0.7, fCast, fFace);',
      // wear: soot under the parapet and each sill, washed pale where rain runs, darker toward the street
      'float fRun = facStreak(fu.x * 0.9 + fSeed * 3.1) * facStreak(fu.x * 4.7 + fSeed);',
      'float fSoot = (1.0 - fWy) * fWin * smoothstep(0.25, 0.8, fRun) * (0.35 + 0.65 * smoothstep(fSill, 0.0, fFy));',
      'fCol *= 1.0 - ' + F.soot.toFixed(2) + ' * fSoot;',
      'fCol *= mix(0.8, 1.04, smoothstep(0.0, 14.0, fu.y)) * mix(0.93, 1.05, facStreak(fu.x * 0.13 + fu.y * 0.07 + fSeed * 5.0));',
      'diffuseColor.rgb = mix(fCol, fGlassCol, fGlass);',
      'diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.16, 0.16, 0.155), vec3(0.27, 0.26, 0.24), fH), fBlind * 0.85);',
      'diffuseColor.rgb *= 1.0 - ' + (1 - F.shade).toFixed(2) + ' * fRev;',
    ].join('\n'))
    .replace('#include <roughnessmap_fragment>', [
      '#include <roughnessmap_fragment>',
      'roughnessFactor = mix(mix(mix(0.86, 0.3, step(1.5, fKind) * fWin), 0.45, fMull), 0.06, fGlass);',
      'roughnessFactor = mix(roughnessFactor, 0.75, fBlind);',
      'roughnessFactor = mix(roughnessFactor, 0.9, fRev);',
    ].join('\n'))
    .replace('#include <metalnessmap_fragment>', [
      '#include <metalnessmap_fragment>',
      'metalnessFactor = mix(mix(0.0, 0.55, fMull), 0.92, fGlass) * (1.0 - fBlind) * (1.0 - fRev);',
    ].join('\n'))
    // no two panes of a real curtain wall lie in one plane: each tilts a little, so the sky breaks up across them
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + vec3(fH - 0.5, fH2 - 0.5, 0.0) * (' + F.paneTilt.toFixed(3) + ' * fGlass * (1.0 - fBlind)));')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, 0.70, 0.40) * (fLit * 0.4);');
}
let facade = null;
export function facadeMaterial() {
  if (!facade) facade = withAO(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0 }), 'bridge-facade', (shader) => facadeCompile(shader, BRIDGE_SUN_DIR));
  return facade;
}
// tone (0, 0.5, 1) still picks the block's character; the seed is derived from its place so each block differs.
// The block's seed, bay, footprint snapped to its bay grid and body height (src/bridge_skyline.js reuses it).
export function officeFrame(x, z, w, h, d, tone = 0) {
  const F = FACADE, seed = 1 + (Math.round(Math.abs(x * 3 + z * 7) + tone * 4) % 8);
  const bay = F.bays[(seed - 1) % F.bays.length], cells = (v) => Math.max(2, Math.round(v / (2 * bay))) * 2 * bay;
  const n = Math.max(2, Math.round((h - F.base) / F.floor));
  return { seed, bay, cells, bw: cells(w), bd: cells(d), bodyH: F.base + n * F.floor }; // centred, so the grid meets the edges
}
export function officeBlock(b, M, x, z, w, h, d, tone = 0) {
  const F = FACADE, { seed, bw, bd, bodyH } = officeFrame(x, z, w, h, d, tone), cx = x, cz = z;
  const shell = tint(M.wall, 0.6, 0.58, 0.56);
  b.add(facadeMaterial(), place(boxGeo(bw, bodyH, bd, 0, seed * F.seedSpan, bodyH / 2, seed * F.seedSpan), cx, bodyH / 2, cz));
  b.add(shell, place(boxGeo(bw + 0.16, 0.35, bd + 0.16, 0.03), cx, F.base + 0.17, cz));      // string course over the ground floor
  b.add(shell, place(boxGeo(bw + 0.24, 0.9, bd + 0.24, 0.04), cx, bodyH + 0.45, cz));        // parapet
  b.add(M.steel, place(boxGeo(bw * 0.3, 2.2, bd * 0.3, 0.05), cx - bw * 0.15, bodyH + 1.1, cz + bd * 0.1)); // plant room
  b.add(M.paint(0.6, 0.6, 0.58), place(boxGeo(2.4, 1.4, 1.6, 0.05), cx + bw * 0.25, bodyH + 0.7, cz - bd * 0.2)); // AC units
  for (const [mx, mz, mh] of [[0.12, 0.1, 5.5], [-0.2, -0.15, 3.8]]) b.add(M.steel, place(boxGeo(0.12, mh, 0.12), cx + bw * mx, bodyH + mh / 2, cz + bd * mz)); // masts
}
