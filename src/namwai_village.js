// Nam Wai, round 4: scanned things in place of three drawn ones a player stands next to. The bicycles that lean on
// the house walls (a CC-BY model, CREDITS.md), the condenser units on the walls, and what the two car ports keep
// along their walls (cartons on the shelving, gas bottles, cement bags, crates, a tool chest). Models of the
// pack-only groups `village` and `scenekit` (src/asset_pack_groups.js) through src/scene_props.js: nothing has a
// collider, nothing is drawn on Low and Medium, in the single-file page or when the pack is missing. Every function
// returns false when it drew nothing, and the caller then builds what it built before.
import { sceneProp, sceneLevel, sceneHas } from './scene_props.js';
import { nwHash as hash } from './namwai_geo.js';

export const VILLAGE = Object.freeze({
  bike: { s: 1.75 / 906.14 },                   // the model is 906 units long; a roadster is 1.75 m
  bikeShare: { high: 0.4, tablet: 0.2 },        // share of the map's bicycles drawn (about 10,000 triangles each, in every pass); the others are left out
  ac: { high: 64, tablet: 10 },                 // window units drawn as scans (about 940 triangles each; the map has 60); the rest stay boxes
  box: { w: 0.39, h: 0.34, d: 0.52 },           // cardboard_box as modelled (m)
  crate: 0.254, bag: 0.17, lpg: 0.44,           // stacking heights and the bottle spacing (m)
});

const has = () => sceneLevel() > 0 && sceneHas('sc_bike');
const P = (F, u, v, y) => [F.ox + F.ux * u + F.nx * v, y, F.oz + F.uz * u + F.nz * v];
const out = (F) => Math.atan2(F.nx, F.nz);      // turn of a model whose front (+z) looks off the wall
const along = (F) => Math.atan2(F.ux, F.uz);    // turn of a model whose long side (z) lies along the wall

// A bicycle standing at (x, y, z), its length along `yaw` (the drawn bicycle's own frame).
export function villageBike(b, x, y, z, yaw, seed = 0) {
  if (!has()) return false;
  if (hash(seed, 5) >= (sceneLevel() > 1 ? VILLAGE.bikeShare.high : VILLAGE.bikeShare.tablet)) return true; // none here
  return sceneProp(b, 'sc_bike', x, y, z, { s: VILLAGE.bike.s, ry: yaw + (hash(seed, 3) < 0.5 ? Math.PI : 0) });
}

// A condenser unit on wall frame F, centred on u with its underside at y, in the place of the drawn box (A: its
// size, HOUSE.ac). count: { n } shared by the whole village, so the scans stop at the tier's number.
export function villageAC(b, F, u, y, A, seed, count) {
  if (!has() || count.n >= (sceneLevel() > 1 ? VILLAGE.ac.high : VILLAGE.ac.tablet)) return false;
  const [x, , z] = P(F, u, A.out + A.d / 2, y);
  if (!sceneProp(b, hash(seed, 91) < 0.45 ? 'sc_aircon_old' : 'sc_aircon', x, y, z, { fit: [A.w, A.h, A.d], ry: out(F) })) return false;
  count.n++;
  return true;
}

// The outdoor unit of a split air-conditioner on wall frame F (S: FACADE.split), in the place of its drawn box.
export function villageSplit(b, F, u, y, S, seed) {
  if (!has()) return false;
  const [x, , z] = P(F, u, S.out + S.d / 2, y);
  return !!sceneProp(b, hash(seed, 93) < 0.5 ? 'sc_aircon_old' : 'sc_aircon', x, y, z, { fit: [S.w, S.h, S.d], ry: out(F) });
}

// One of n things at (u, v) on the inner wall frame I of a car port, foot at y.
const put = (b, I, key, u, v, y, o = {}) => { const [x, , z] = P(I, u, v, y); return sceneProp(b, key, x, y, z, o); };

// What a car-port bay holds, by the kind src/namwai_rooms.js gives it: 'shelf' fills the drawn steel shelving (sy:
// the height of each board), the others stand on the floor. True when the scans took the place of the drawn things.
export function villageBay(b, I, kind, id, u, y, sy = []) {
  if (!has()) return false;
  const h = (n) => hash(id, 900 + n), B = VILLAGE.box, a = along(I);
  if (kind === 'shelf') {
    sy.forEach((top, j) => {
      if (j === 2) { put(b, I, 'sc_vjerry', u - 0.3, 0.22, top, { ry: a + h(j) }); put(b, I, 'sc_vjerry', u + 0.02, 0.22, top, { ry: a + 0.4 }); return; }
      const n = j === 3 ? 1 : 2;
      for (let i = 0; i < n; i++) put(b, I, 'sc_box', u - 0.26 + i * 0.5 + (h(j * 3 + i) - 0.5) * 0.06, 0.225, top, { s: 0.74 + 0.1 * h(j + i), ry: a + (h(j * 7 + i) - 0.5) * 0.3 });
    });
    return true;
  }
  if (kind === 'bench') { // under the bench a tool chest, on it a can, beside it a tyre against the wall
    put(b, I, 'sc_vchest', u + 0.25, 0.23, y, { ry: out(I) });
    put(b, I, 'sc_vjerry', u - 0.42, 0.22, y + 0.87, { ry: a + 0.5 });
    put(b, I, 'sc_tyre', u + 1.0, 0.1, y, { ry: a + Math.PI / 2, pre: [0.16, 0, 0] });
    return true;
  }
  if (kind === 'gas') {
    for (const [i, o] of [-1, 0, 1].entries()) put(b, I, 'sc_vlpg', u + o * VILLAGE.lpg, 0.23, y, { ry: h(i) * 6.28 });
    put(b, I, 'sc_bucket', u + 0.95, 0.22, y, { s: 0.6, ry: h(7) * 6.28 });
    return true;
  }
  if (kind === 'sacks') {
    for (let j = 0; j < 4; j++) put(b, I, 'sc_cement', u - 0.4 + (h(j) - 0.5) * 0.07, 0.26, y + j * VILLAGE.bag, { ry: a + (h(j + 4) - 0.5) * 0.25 + (j % 2 ? Math.PI : 0) });
    return true;
  }
  if (kind === 'crates') {
    for (const [o, n] of [[-0.5, 2], [0.06, 1]]) for (let j = 0; j < n; j++) put(b, I, 'sc_vpcrate', u + o, 0.23, y + j * VILLAGE.crate * 0.93, { ry: out(I) + (h(j + n) - 0.5) * 0.2 });
    put(b, I, 'sc_vcrate', u + 0.95, 0.29, y, { s: 0.8, ry: a });
    for (let i = 0; i < 2; i++) put(b, I, 'sc_box', u + 0.72 + i * 0.44, 0.27, y + 0.37, { s: 0.8, ry: a + (h(i + 20) - 0.5) * 0.4 });
    return true;
  }
  return false;
}
