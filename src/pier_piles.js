// The timber piles round the deck and the cast mooring bollards on it. Scenery only: a pile stands outboard of
// the rail line, and the bollard's collider belongs to the prefab (src/prefabs.js) and is not changed here.
// A pile is a round log with the grain running up it (the timber shader lays its boards along u, so u is the
// height), a little taper and lean, a chamfered head under a sheet cap, and a driving band below it. The weed
// and the shell line at the tide come from the timber shader (src/pier_surface.js).
import * as THREE from 'three';

export const PILE = Object.freeze({
  foot: -2.6, head: 0.7, headVar: 0.16,   // m: below the water, mean top, spread of the tops
  r: 0.21, rVar: 0.025, taper: 0.9,       // radius at the water, its spread, head radius as a share of it
  lean: 0.03, seg: 12,                    // largest lean (rad), sides
  cap: 0.035, band: 0.05,                 // sheet cap thickness, driving band height (m)
});
export const BOLLARD = Object.freeze({
  // lathe profile of the cast body, [radius, height] in m; the prefab's collider is 0.34 square and 0.57 tall
  body: [[0.19, 0.045], [0.19, 0.075], [0.165, 0.10], [0.138, 0.16], [0.128, 0.26], [0.13, 0.36], [0.15, 0.40]],
  head: [[0.15, 0.40], [0.195, 0.425], [0.222, 0.455], [0.226, 0.49], [0.21, 0.53], [0.16, 0.558], [0.07, 0.568], [0, 0.57]],
  seg: 20,
});

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// A tube between two rings with u = height and v = arc length, so the timber's boards run up the log.
function logGeo(r0, y0, r1, y1, seg, uOff) {
  const pos = [], nor = [], uv = [], idx = [], slope = (r0 - r1) / (y1 - y0);
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = 1 / Math.hypot(1, slope);
    pos.push(c * r0, y0, s * r0, c * r1, y1, s * r1);
    nor.push(c * n, slope * n, s * n, c * n, slope * n, s * n);
    uv.push(y0 + uOff, a * r0, y1 + uOff, a * r0);
    if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
// A flat disc facing up (the cap's top).
function discGeo(r, y, seg) {
  const g = new THREE.CircleGeometry(r, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return g;
}

// One pile at (x, z). k: its index, which decides head height, girth and lean.
export function pile(b, M, x, z, k = 0) {
  const P = PILE, top = P.head + (hash(k, 3) - 0.5) * 2 * P.headVar, r = P.r + (hash(k, 7) - 0.5) * 2 * P.rVar, rt = r * P.taper;
  const zinc = M.paint(0.38, 0.355, 0.30), iron = M.steel;
  const lean = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((hash(k, 11) - 0.5) * 2 * P.lean, hash(k, 13) * 6.28, (hash(k, 17) - 0.5) * 2 * P.lean));
  const put = (mat, g) => { g.applyMatrix4(lean); g.translate(x, 0, z); b.add(mat, g); };
  put(M.wood, logGeo(r, P.foot, rt, top - 0.04, P.seg, k * 7.3));
  put(M.wood, logGeo(rt, top - 0.04, rt - 0.03, top, P.seg, k * 7.3));                 // chamfered head
  // the sheet cap dressed over the head, and the driving band a hand below it
  put(zinc, logGeo(rt + 0.004, top - 0.06, rt - 0.022, top + P.cap * 0.4, P.seg, 0));
  put(zinc, logGeo(rt - 0.022, top + P.cap * 0.4, rt * 0.5, top + P.cap, P.seg, 0));
  put(zinc, discGeo(rt * 0.5, top + P.cap, P.seg));
  const by = top - 0.3 - 0.1 * hash(k, 19);
  put(iron, logGeo(rt + 0.022, by, rt + 0.02, by + P.band, P.seg, 0));
}

// The piles of the deck: every 6 m along the four sides, where the sea shader breaks its collar round them
// (SURFACE.shoreline.pierPileStep in src/config_surface.js).
export function deckPiles(b, M) {
  let k = 0;
  for (let x = -30; x <= 30; x += 6) for (const z of [-22.7, 22.7]) pile(b, M, x, z, k++);
  for (let z = -18; z <= 18; z += 6) for (const x of [-32.7, 32.7]) pile(b, M, x, z, k++);
}

function lathe(profile, seg) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg);
  const uv = g.attributes.uv, pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.9, pos.getY(i));
  return g;
}
// A cast pillar bollard: flared foot, waisted barrel and a mushroom head that keeps a line from riding off.
// Black, the head in the quay's worn yellow. Stands on the bolted base plate of src/pier_hardware.js.
export function castBollard(b, M, x, z) {
  b.add(M.steel, lathe(BOLLARD.body, BOLLARD.seg).translate(x, 0, z));
  b.add(M.rail, lathe(BOLLARD.head, BOLLARD.seg).translate(x, 0, z));
}
