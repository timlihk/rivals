// Machine detail of the Headland Park cable car (desktop tiers only, src/oceanpark_detail.js):
// on every pylon the sheave trains under each cable with their side plates and hangers, braces under the
// cross-arm, a work platform with handrails, the access ladder with stand-off brackets, the lightning mast
// and the anchor bolts at the foot; on every cabin a second instanced layer with the grip carriage and its
// rollers, the hanger yoke onto the roof, the sliding doors with seams, rail and handle, window seals and
// mullions, the roof hatch and the floor bumper. Nothing here has a collider.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxGeo, cylGeo, rodGeo, place } from './geo.js';
import { OP_RIDES } from './oceanpark_config.js';
import { OP_CABLE_DETAIL as K } from './oceanpark_geo_config.js';

// A sheave wheel turning about the x axis (the cable runs along z).
const wheelX = (r, t, x, y, z) => place(cylGeo(r, r, t, 10).rotateZ(Math.PI / 2), x, y, z);

// The head of one pylon: (x, gy) its foot, h its height to the cross-arm (src/oceanpark_cableway.js).
export function pylonHead(D, P, x, gy, z, h) {
  const top = gy + h, [r, t] = K.sheave;
  for (const s of [-1.2, 1.2]) {
    for (let k = 0; k < K.wheels; k++) {
      const wz = z + (k - (K.wheels - 1) / 2) * K.wheelStep;
      D.add(P.steel, wheelX(r, t, x + s, top - 0.04, wz));
    }
    const len = K.wheels * K.wheelStep;
    for (const side of [-1, 1]) D.box(P.galv, x + s + side * (t / 2 + 0.03), top - 0.04, z, 0.03, r * 1.6, len);
    D.box(P.galv, x + s, top + 0.06, z, 0.1, 0.16, 0.1);
    D.add(P.galv, rodGeo(x + Math.sign(s) * 0.25, top - K.brace, z, x + s * 1.05, top - 0.12, z, 0.045, 5));
  }
  // work platform just under the arm: grating deck, toe boards and a handrail round it
  const py = top - K.platform, [pw, pd] = K.deck;
  D.box(P.dark, x, py, z, pw, 0.05, pd);
  for (const [dx, dz, w, d] of [[0, pd / 2, pw, 0.04], [0, -pd / 2, pw, 0.04], [pw / 2, 0, 0.04, pd], [-pw / 2, 0, 0.04, pd]]) {
    D.box(P.galv, x + dx, py + 1.0, z + dz, w, 0.04, d);
    D.box(P.galv, x + dx, py + 0.08, z + dz, w, 0.12, d);
  }
  for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) D.box(P.galv, x + dx * pw / 2, py + 0.5, z + dz * pd / 2, 0.04, 1.0, 0.04);
  // the ladder up the south face, from above the plinth to the platform
  const lz = z + K.ladderOff, y0 = gy + 1.2, y1 = py + 1.0;
  for (const side of [-0.22, 0.22]) D.box(P.galv, x + side, (y0 + y1) / 2, lz, 0.05, y1 - y0, 0.05);
  for (let y = y0 + 0.2; y < y1 - 0.1; y += K.rung) D.box(P.galv, x, y, lz, 0.44, 0.03, 0.03);
  for (let y = y0 + 1; y < y1; y += 2.4) D.box(P.galv, x, y, (z + lz) / 2 + 0.05, 0.06, 0.05, K.ladderOff - 0.3);
  // lightning mast, warning light and foot flange with anchor bolts
  D.add(P.galv, rodGeo(x, top + 0.14, z, x, top + K.mast, z, 0.025, 5));
  D.box(P.dark, x, top + K.mast + 0.06, z, 0.12, 0.14, 0.12);
  D.add(P.galv, place(cylGeo(0.7, 0.72, 0.06, 12), x, gy + 1.13, z));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    D.add(P.steel, place(cylGeo(0.035, 0.035, 0.12, 6), x + Math.cos(a) * 0.6, gy + 1.2, z + Math.sin(a) * 0.6));
  }
}

// Detail layer of one cabin in the cabin's own frame (grip at the origin, travel along +z), vertex-coloured
// like the cabin body: near-white parts take the instance tint, the dark and grey ones stay as they are.
export function cabinDetailGeo() {
  const [w, h, d] = OP_RIDES.gondola.cabin, drop = OP_RIDES.gondola.drop, parts = [];
  const part = (src, c) => {
    const g = src.index ? src.toNonIndexed() : src;
    if (g.attributes.uv) g.deleteAttribute('uv');
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) col.set(c, i);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  };
  const steel = [0.3, 0.32, 0.34], seal = [0.04, 0.05, 0.06], white = [0.95, 0.95, 0.95];
  const yWin = -drop - h * 0.33, yHull = -drop - h * 0.74, roof = -drop;
  // grip carriage over the cable: body, two rollers riding it, the spring box
  part(boxGeo(0.16, 0.12, 0.7).translate(0, 0.14, 0), steel);
  for (const z of [-0.26, 0.26]) part(cylGeo(0.07, 0.07, 0.1, 6).rotateZ(Math.PI / 2).translate(0, 0.09, z), seal);
  part(boxGeo(0.12, 0.1, 0.28).translate(0.13, 0.02, 0), steel);
  // hanger yoke: a cross-head at the hanger foot and four struts down to the roof corners
  part(boxGeo(0.12, 0.08, d * 0.7).translate(0, roof + 0.18, 0), steel);
  for (const sz of [-1, 1]) for (const sx of [-1, 1]) {
    part(rodGeo(0, roof + 0.18, sz * d * 0.33, sx * w * 0.34, roof + 0.02, sz * d * 0.4, 0.022, 4), steel);
  }
  // sliding doors on both flanks: frame seams, centre split, top rail and handle
  for (const sx of [-1, 1]) {
    const fx = sx * (w * 0.5 + 0.012);
    for (const dz of [-0.42, 0, 0.42]) part(boxGeo(0.012, h * 0.84, dz === 0 ? 0.014 : 0.03).translate(fx, -drop - h * 0.53, dz), seal);
    part(boxGeo(0.03, 0.05, 1.1).translate(fx + sx * 0.02, -drop - h * 0.1, 0), steel);
    part(boxGeo(0.02, 0.24, 0.03).translate(fx + sx * 0.02, yHull + 0.1, 0.07), steel);
  }
  // window seals top and bottom, a mullion at mid-height of the glass on the ends
  for (const y of [yWin + h * 0.215, yWin - h * 0.215]) part(boxGeo(w * 0.955, 0.025, d * 0.955).translate(0, y, 0), seal);
  for (const sz of [-1, 1]) part(boxGeo(w * 0.9, 0.035, 0.01).translate(0, yWin, sz * d * 0.475), white);
  // ventilation grilles low on each end, roof hatch, floor bumper ring
  for (const sz of [-1, 1]) part(boxGeo(w * 0.5, 0.1, 0.012).translate(0, yHull - h * 0.1, sz * (d * 0.5 + 0.006)), seal);
  part(boxGeo(w * 0.36, 0.05, d * 0.3).translate(0, roof + 0.06, -d * 0.2), white);
  part(boxGeo(w * 1.01, 0.05, d * 1.01).translate(0, -drop - h * 0.9, 0), steel);
  return mergeGeometries(parts, false);
}
