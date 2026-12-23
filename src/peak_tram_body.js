// The drawn shell of the Peak tram car, laid over the unchanged collider boxes of src/peak_tram.js:
// an arched roof with eaves, bowed cab ends with a raked windscreen band and round headlamps, a skirt
// with a lining stripe, the under-frame with its bogies and wheels, and a coupler. Nothing here collides; the
// bowed ends stand 0.28 m proud of the flat bulkheads. Generic two-tone livery, no crest, no lettering.
import * as THREE from 'three';
import { cylGeo, place, rodGeo } from './geo.js';
import { noCast } from './peak_far.js';

// Track gauge, the height of the rail head above the floor y0 (src/peak_tram.js draws the rails to it), the
// thickness of the drawn floor plate under the walkable deck (y0 + 0.25) and the wheel that turns under it.
export const GAUGE = 1.52, RAIL_TOP = 0.06, DECK_T = 0.03, WHEEL_R = 0.085;
const BOGIE_Z = 3.4, AXLE_Z = 0.65, BAY = 1.15, WHEEL_SEG = 10;
// Clean painted saloon lining (reusing P.trim: smooth enamel with indoor lamps, zero extra draw calls)
// laid 8 mm proud of the speckled P.tramCream interior panels of peak_tram.js.
const SALOON = Object.freeze({
  inset: 0.008, wallIn: 0.19, endIn: 0.24,
  bulkY0: 1.25, ceilY: 2.71, friezeY0: 2.30, sillY: 1.05,
  lampHalfW: 0.15, lampEndPad: 0.8, pillarStep: 1.15, pillarW: 0.132,
  doors: [[-2.6, 2.4], [2.6, 2.4]],
});
// Tints of the running-gear steel: the web and the axles in plain steel, the tread a shade warmer for its
// rust. They are kept light enough to separate from the dark under-body (a 0.55 tint vanished in the shade).
const WEB_STEEL = [0.8, 0.81, 0.84], TREAD_STEEL = [0.95, 0.82, 0.68], FRAME_RED = [0.85, 0.16, 0.14];

function finish(pos, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Barrel vault over x = cx +- halfW from z0 to z1, springing at y and rising by `rise`, with closed ends.
export function archGeo(cx, y, z0, z1, halfW, rise, n = 10) {
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * i) / n, px = cx - Math.cos(a) * halfW, py = y + Math.sin(a) * rise;
    pos.push(px, py, z0, px, py, z1);
  }
  for (let i = 0; i < n; i++) { const a = i * 2, d = a + 1, b = a + 2, c = a + 3; idx.push(a, d, c, a, c, b); }
  const o0 = pos.length / 3; pos.push(cx, y, z0); const o1 = o0 + 1; pos.push(cx, y, z1);
  for (let i = 0; i < n; i++) { idx.push(o0, i * 2, i * 2 + 2, o1, i * 2 + 3, i * 2 + 1); }
  return finish(pos, idx);
}

// A wall bowed outwards in plan: x = cx +- halfW at the flat face z, bulging by `bulge` towards sz.
export function bowGeo(cx, z, sz, halfW, bulge, y0, y1, n = 8) {
  const pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * i) / n, px = cx - Math.cos(a) * halfW, pz = z + sz * Math.sin(a) * bulge;
    pos.push(px, y0, pz, px, y1, pz);
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2, d = a + 1, b = a + 2, c = a + 3;
    if (sz > 0) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  }
  return finish(pos, idx);
}

// A surface of revolution about the x axis through (x, y, z), turned towards dir (+1 east, -1 west).
// prof lists [radius, offset along dir] from the axis outwards; every profile segment keeps its own vertices,
// so edges stay sharp across the profile while the shading stays smooth around the axis. UVs are in metres
// (arc length around, profile length along), so the steel scan keeps its scale on the wheel.
function latheX(x, y, z, dir, prof, seg) {
  const pos = [], nor = [], uv = [], idx = [];
  const tri = (i, j, k) => {
    const ax = pos[i * 3], ay = pos[i * 3 + 1], az = pos[i * 3 + 2];
    const e1x = pos[j * 3] - ax, e1y = pos[j * 3 + 1] - ay, e1z = pos[j * 3 + 2] - az;
    const e2x = pos[k * 3] - ax, e2y = pos[k * 3 + 1] - ay, e2z = pos[k * 3 + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    const s = nx * (nor[i * 3] + nor[j * 3] + nor[k * 3]) + ny * (nor[i * 3 + 1] + nor[j * 3 + 1] + nor[k * 3 + 1]) + nz * (nor[i * 3 + 2] + nor[j * 3 + 2] + nor[k * 3 + 2]);
    if (s < 0) idx.push(i, k, j); else idx.push(i, j, k);
  };
  let run = 0;
  for (let i = 0; i + 1 < prof.length; i++) {
    const [r0, o0] = prof[i], [r1, o1] = prof[i + 1];
    const dr = r1 - r0, dl = Math.hypot(dr, o1 - o0) || 1, nr = -(o1 - o0) / dl, no = dr / dl, base = pos.length / 3;
    for (let s = 0; s <= seg; s++) {
      const a = (2 * Math.PI * s) / seg, c = Math.cos(a), sn = Math.sin(a);
      pos.push(x + dir * o0, y + r0 * c, z + r0 * sn, x + dir * o1, y + r1 * c, z + r1 * sn);
      nor.push(dir * no, nr * c, nr * sn, dir * no, nr * c, nr * sn);
      uv.push(a * r0, run, a * r1, run + dl);
    }
    for (let s = 0; s < seg; s++) {
      const a = base + s * 2, b = a + 1, c = a + 2, d = a + 3;
      tri(a, b, d);
      if (r0 > 1e-6) tri(a, d, c); // the first segment starts on the axis: its outer half is degenerate
    }
    run += dl;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

// One wheel of a bogie, standing on the rail head at (x, z) with its axis along x: the dished web and the rim
// face towards the platform (dir), the tread 11 cm wide over the rail and the flange on the gauge side, where
// it hangs 1.3 cm below the rail head and stays under the floor plate. Returns [web, tread] so the web is
// clean steel and the tread the rustier one. The inner face is left open: it only shows from under the car.
export function wheelGeo(x, y, z, dir, r = WHEEL_R, seg = WHEEL_SEG) {
  const hw = 0.055;
  return [
    latheX(x, y, z, dir, [[0, 0.045], [r * 0.7, 0.036], [r, hw]], seg),
    latheX(x, y, z, dir, [[r, hw], [r, -hw], [r + 0.013, -hw - 0.008]], seg),
  ];
}

// Steel for the running gear. The wheels stand in the dark under the body, where the baked sky-visibility
// volume (0.75 m voxels) is almost zero and every material hooked to it goes black. This is the same
// photographed painted-steel scan as P.steel without that hook, so the wheel faces take the map's ambient
// light, which stands in for the bounce off the platform that the bake does not carry. One material per
// tint: the web and the axles in steel, the tread a shade warmer for the rust the scan carries, and the
// frame bar in the livery red, so that the bay reads as a bogie and not as a black hole with two discs.
const gearSteel = new Map();
function gearMat(P, [r, g, b]) {
  const key = r + ',' + g + ',' + b;
  if (!gearSteel.has(key)) {
    const src = P.steel;
    const m = new THREE.MeshStandardMaterial({
      map: src.map ?? null, normalMap: src.normalMap ?? null, roughnessMap: src.roughnessMap ?? null,
      metalnessMap: src.metalnessMap ?? null, aoMap: src.aoMap ?? null,
      roughness: src.roughness ?? 1, metalness: src.metalness ?? 1,
      color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace),
    });
    m.userData.noShadow = true;
    gearSteel.set(key, m);
  }
  return gearSteel.get(key);
}

// Running gear on one side of the car (sx = +1 east face, -1 west face), between the floor y0 and the deck
// y0 + 0.25. The drawn floor of src/peak_tram.js is a thin plate over an open under-frame, so each bogie bay
// in the skirt shows its two wheels on the rails. The truck is an inside-frame one: the frame bar, the
// pedestal axle boxes with their brass caps and the leaf springs sit between the wheels, so nothing stands
// in front of the wheel faces from the platform.
function runningGear(b, P, sx, cx, hw, y0, cz, len) {
  const NO = { collide: false }, hl = len / 2, xf = cx + sx * hw, xi = cx + sx * (GAUGE / 2 - 0.13);
  const dark = noCast(P.dark), slate = noCast(P.stuccoSlate), galv = noCast(P.galv), brass = noCast(P.brass), red = noCast(P.tramRed);
  const put = (mat, out, yy, z, w, h, d) => b.box(mat, xf + sx * out, y0 + yy, z, w, h, d, NO);
  const at = (mat, x, yy, z, w, h, d) => b.box(mat, x, y0 + yy, z, w, h, d, NO);
  // skirt: 2.5 cm proud of the body face, left open over the two bogie bays
  for (const [z0, z1] of [[-hl + 0.1, -BOGIE_Z - BAY], [-BOGIE_Z + BAY, BOGIE_Z - BAY], [BOGIE_Z + BAY, hl - 0.1]]) {
    put(dark, 0.012, 0.13, cz + (z0 + z1) / 2, 0.03, 0.22, z1 - z0);
  }
  for (const s of [-1, 1]) {
    const z = cz + s * BOGIE_Z;
    at(gearMat(P, FRAME_RED), xi, 0.13, z, 0.05, 0.16, 2.1); // frame bar between the wheels, in the livery
    for (const a of [-AXLE_Z, AXLE_Z]) {
      at(gearMat(P, FRAME_RED), xi, 0.125, z + a, 0.08, 0.17, 0.24); // pedestal axle box
      b.add(brass, place(cylGeo(0.045, 0.045, 0.03, 6), xi - sx * 0.055, y0 + 0.125, z + a, 0, 0, Math.PI / 2));
      at(galv, xi, 0.225, z + a, 0.05, 0.035, 0.6); // leaf spring
      const [web, tread] = wheelGeo(cx + sx * (GAUGE / 2), y0 + RAIL_TOP + WHEEL_R, z + a, sx);
      b.add(gearMat(P, WEB_STEEL), web);
      b.add(gearMat(P, TREAD_STEEL), tread);
    }
    b.add(galv, rodGeo(xf + sx * 0.035, y0 + 0.07, z - AXLE_Z, xf + sx * 0.035, y0 + 0.07, z + AXLE_Z, 0.012, 5)); // brake rod
  }
  // underfloor equipment between the bogies: battery box with its lid, air reservoir, louvred resistor box
  put(slate, 0.05, 0.12, cz - 1.15, 0.07, 0.17, 0.9);
  put(galv, 0.052, 0.215, cz - 1.15, 0.085, 0.02, 0.94);
  b.add(galv, place(cylGeo(0.075, 0.075, 0.8, 8), xf + sx * 0.07, y0 + 0.115, cz + 0.1, 0, Math.PI / 2, 0));
  put(galv, 0.05, 0.12, cz + 1.3, 0.07, 0.16, 0.8);
  for (const yy of [0.075, 0.12, 0.165]) put(slate, 0.088, yy, cz + 1.3, 0.012, 0.018, 0.66);
}

// Under-frame under the thin floor plate: headstocks at both ends and cross members closing the four bogie
// bays, so the plate is carried by a frame and the bays read as openings in it rather than a floating floor.
function underFrame(b, P, cx, y0, cz, len, w) {
  const NO = { collide: false }, hl = len / 2, dark = noCast(P.dark), top = 0.25 - DECK_T, hgt = top - 0.03;
  for (const sz of [-1, 1]) {
    b.box(dark, cx, y0 + 0.03 + hgt / 2, cz + sz * (hl - 0.06), w - 0.12, hgt, 0.1, NO);
    for (const e of [-1, 1]) b.box(dark, cx, y0 + 0.03 + hgt / 2, cz + sz * (BOGIE_Z + e * (BAY + 0.05)), w - 0.12, hgt, 0.08, NO);
  }
}

function liningQuad(p0, p1, p2, p3, nx, ny, nz) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...p0, ...p1, ...p2, ...p3]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz]), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

function saloonLining(b, mat, cx, deckY, cz, len, w) {
  const S = SALOON, hw = w / 2, hl = len / 2;
  const inHW = hw - S.wallIn, inHL = hl - S.endIn, yC = deckY + S.ceilY;
  // Single downward-facing ceiling quad sitting below P.tramCream (deckY+2.715) and above lamp underside (deckY+2.675).
  b.add(mat, liningQuad([cx - inHW, yC, cz - inHL], [cx + inHW, yC, cz - inHL], [cx + inHW, yC, cz + inHL], [cx - inHW, yC, cz + inHL], 0, -1, 0));
  // North and south interior upper bulkheads above the crimson lower bulkhead.
  const yB0 = deckY + S.bulkY0;
  for (const sz of [-1, 1]) {
    const zf = cz + sz * (inHL - S.inset);
    const p = sz > 0
      ? [[cx + inHW, yB0, zf], [cx - inHW, yB0, zf], [cx - inHW, yC, zf], [cx + inHW, yC, zf]]
      : [[cx - inHW, yB0, zf], [cx + inHW, yB0, zf], [cx + inHW, yC, zf], [cx - inHW, yC, zf]];
    b.add(mat, liningQuad(p[0], p[1], p[2], p[3], 0, 0, -sz));
  }
  // West and east upper side friezes and inner window-pillar faces (respecting both open doorways).
  const yF0 = deckY + S.friezeY0, yS = deckY + S.sillY;
  const spans = [];
  let cur = cz - hl;
  for (const [dc, dw] of S.doors) { spans.push([cur, cz + dc - dw / 2]); cur = cz + dc + dw / 2; }
  spans.push([cur, cz + hl]);
  const sideQuad = (x, sx, z0, z1, y0, y1) => {
    const p = sx > 0
      ? [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]]
      : [[x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]];
    b.add(mat, liningQuad(p[0], p[1], p[2], p[3], -sx, 0, 0));
  };
  for (const sx of [-1, 1]) {
    const xIn = cx + sx * (inHW - S.inset), xOut = cx + sx * (hw - 0.01 + S.inset);
    sideQuad(xIn, sx, cz - inHL, cz + inHL, yF0, yC);
    const halfP = S.pillarW / 2;
    for (let si = 0; si < spans.length; si++) {
      const [a, c] = spans[si], slen = c - a, n = Math.max(1, Math.round(slen / S.pillarStep));
      for (let i = 0; i <= n; i++) {
        const pz = a + (slen * i) / n;
        sideQuad(xIn, sx, pz - halfP, pz + halfP, yS, yF0);
        // Intermediate mullions expose both z faces; doorway-jamb mullions expose only the doorway-facing reveal.
        const zFaces = i > 0 && i < n ? [-1, 1]
          : (i === 0 && si > 0 ? [-1] : (i === n && si < spans.length - 1 ? [1] : []));
        for (const ez of zFaces) {
          const zf = pz + ez * (halfP + 0.002);
          const xa = Math.min(xIn, xOut), xb = Math.max(xIn, xOut);
          const q = ez > 0
            ? [[xa, yS, zf], [xb, yS, zf], [xb, yF0, zf], [xa, yF0, zf]]
            : [[xb, yS, zf], [xa, yS, zf], [xa, yF0, zf], [xb, yF0, zf]];
          b.add(mat, liningQuad(q[0], q[1], q[2], q[3], 0, 0, ez));
        }
      }
    }
  }
}

export function tramShell(b, P, cx, y0, cz, len, w, h) {
  const hw = w / 2, hl = len / 2, deckY = y0 + 0.25, NO = { collide: false };
  const roof = noCast(P.canopyMetal), cream = P.trim, red = noCast(P.tramRed), dark = noCast(P.dark);
  saloonLining(b, cream, cx, deckY, cz, len, w);
  // roof: barrel vault over the flat slab, gutter rails at the eaves, ventilators along the ridge
  b.add(roof, archGeo(cx, y0 + h, cz - hl - 0.12, cz + hl + 0.12, hw + 0.08, 0.36));
  for (const sx of [-1, 1]) b.box(dark, cx + sx * (hw + 0.07), y0 + h + 0.01, cz, 0.06, 0.07, len + 0.3, NO);
  for (const vz of [-3.6, -1.2, 1.2, 3.6]) b.box(noCast(P.stuccoSlate), cx, y0 + h + 0.4, cz + vz, 0.5, 0.12, 0.9, { collide: false, c: 0.04 });
  // cab ends: bowed panels in the livery, a windscreen band with a centre post, headlamps, buffer beam
  for (const sz of [-1, 1]) {
    const zf = cz + sz * hl, bw = hw - 0.16;
    b.add(red, bowGeo(cx, zf, sz, bw, 0.28, deckY - 0.02, deckY + 1.18));
    b.add(cream, bowGeo(cx, zf, sz, bw, 0.28, deckY + 1.18, deckY + 1.42));
    b.add(noCast(P.glass), bowGeo(cx, zf, sz, bw, 0.28, deckY + 1.42, deckY + 2.28));
    b.add(cream, bowGeo(cx, zf, sz, bw, 0.28, deckY + 2.28, deckY + 2.78));
    b.add(noCast(P.brass), bowGeo(cx, zf, sz, bw + 0.012, 0.292, deckY + 1.15, deckY + 1.2));
    b.box(cream, cx, deckY + 1.85, zf + sz * 0.275, 0.09, 0.86, 0.04, NO);
    for (const sx of [-0.62, 0.62]) {
      b.add(noCast(P.brass), place(cylGeo(0.13, 0.13, 0.05, 14), cx + sx, deckY + 0.72, zf + sz * 0.235, 0, Math.PI / 2, 0));
      b.add(P.lamp, place(cylGeo(0.1, 0.1, 0.06, 14), cx + sx, deckY + 0.72, zf + sz * 0.245, 0, Math.PI / 2, 0));
    }
    b.box(dark, cx, y0 + 0.2, zf + sz * 0.2, w - 0.5, 0.2, 0.22, { collide: false, c: 0.04 });
    b.box(noCast(P.steel), cx, y0 + 0.2, zf + sz * 0.29, 0.22, 0.14, 0.12, NO);
  }
  // sides: running gear on the skirt band, lining stripe under the waist, cant rail above the windows
  for (const sx of [-1, 1]) {
    const xs = cx + sx * (hw + 0.005);
    runningGear(b, P, sx, cx, hw, y0, cz, len);
    b.box(cream, xs, deckY + 0.86, cz, 0.012, 0.035, len, NO);
    b.box(noCast(P.brass), xs, deckY + 2.33, cz, 0.016, 0.03, len, NO);
    b.box(red, xs - sx * 0.02, deckY + 2.56, cz, 0.03, 0.3, len + 0.02, NO);
    // panel beading on the lower side, and the sliding door leaves standing open against the pillars
    for (let bz = -hl + 0.6; bz < hl - 0.3; bz += 1.15) if (Math.abs(Math.abs(bz) - 2.6) > 1.25) b.box(dark, xs + sx * 0.004, deckY + 0.5, cz + bz, 0.012, 0.9, 0.03, NO);
    for (const dc of [-2.6, 2.6]) for (const e of [-1, 1]) {
      const dz = cz + dc + e * 1.5;
      b.box(red, xs + sx * 0.03, deckY + 0.52, dz, 0.035, 1.0, 0.56, NO);
      b.box(noCast(P.glazingFixed), xs + sx * 0.03, deckY + 1.62, dz, 0.02, 1.1, 0.5, NO);
      b.box(cream, xs + sx * 0.03, deckY + 2.24, dz, 0.035, 0.14, 0.56, NO);
    }
  }
  // bogies: one axle through each pair of wheels, its ends standing 3 cm proud of the wheel faces as the hub
  const steel = gearMat(P, WEB_STEEL), wy = y0 + RAIL_TOP + WHEEL_R;
  for (const s of [-1, 1]) for (const a of [-AXLE_Z, AXLE_Z]) {
    b.add(steel, place(cylGeo(0.03, 0.03, GAUGE + 0.15, 6), cx, wy, cz + s * BOGIE_Z + a, 0, 0, Math.PI / 2));
  }
  underFrame(b, P, cx, y0, cz, len, w);
}
