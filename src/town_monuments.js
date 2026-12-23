// Two parish churches share the original nave and tower footprints. One is a
// Romanesque campanile, the other has a copper lantern and a smaller parish bell.
import * as THREE from 'three';
import { cylGeo, place, rodGeo } from './geo.js';
import { cornice } from './props_street.js';
import { facade, archShape, archStones, turnProfile, roof } from './town_shapes.js';
import { inscription } from './town_graphics.js';
import { registryOf } from './destruct_registry.js';
import { towerDress } from './town_fronts.js';
import { recess } from './town_gates.js';
import { detailOf } from './town_history.js';

const ornament = new WeakMap();
export function metals(M) {
  if (!ornament.has(M))
    ornament.set(M, {
      black: recess(M),
      lead: M.plain('lead', 0x475a53, { metalness: 0.42, roughness: 0.52 }),
      // High tiers: the same weathered limewash as the houses (worn coats, mends, fallen render); the tablet
      // keeps the cheaper plain plaster finish.
      ochre: detailOf(globalThis.__game?.qualityLevel) > 0.9 ? M.surface('limewash', 0xd9b990) : M.surface('plaster', 0xd9b990),
      brick: M.surface('brick', 0xdfc1a3),
      glass: M.plain('bottle-green glass', 0x424b43, { metalness: 0.34, roughness: 0.28 }),
    });
  return ornament.get(M);
}
// Clear glazing: the belfry's storm panes and the casements standing open in the houses.
export function stormGlass(M) {
  const A = metals(M);
  if (!A.storm) {
    A.storm = M.plain('storm glazing', 0xc6d6d0, { transparent: true, opacity: 0.11, roughness: 0.09, metalness: 0.31, depthWrite: false });
    A.storm.userData.noShadow = true;
    // Clear glazing over the open belfry: a shattered pane opens a hole instead of the opaque facade card.
    A.storm.userData.seeThroughPane = true;
  }
  return A.storm;
}
const fill = (F, mat, u, y, k, r, spring) => F.add(mat, new THREE.ShapeGeometry(archShape(r, spring), 16), u, y, k);
function jambs(F, M, u, y, r, spring, t, k) {
  for (const sign of [-1, 1]) {
    const x = u + sign * (r + t * 0.5);
    F.box(M.dressed, x, y + spring * 0.5, k, t, spring, k * 1.8);
    F.box(M.dressed, x, y + spring - 0.03, k, t + 0.12, 0.14, k * 2.3);
    F.box(M.dressed, x, y + 0.14, k, t + 0.1, 0.26, k * 2.1);
  }
}
function portal(F, M, y, r, spring) {
  const A = metals(M);
  fill(F, A.black, 0, y, 0.012, r, spring);
  fill(F, M.darkWood, 0, y, 0.026, r * 0.9, spring - 0.04);
  archStones(F, M, 0, y + spring, 0.025, r, 0.28, 0.21, 15);
  jambs(F, M, 0, y, r, spring, 0.27, 0.125);
  F.box(M.iron, 0, y + spring * 0.48, 0.047, 0.023, spring * 0.95, 0.02);
  for (const s of [-1, 1])
    for (const h of [0.25, 0.74]) {
      const u = s * r * 0.45;
      F.box(M.darkWood, u, y + spring * h, 0.057, r * 0.73, spring * 0.37, 0.05);
      for (const edge of [-1, 1]) F.box(M.bronze, u + edge * r * 0.31, y + spring * h, 0.087, 0.035, spring * 0.32, 0.018);
      F.box(M.bronze, u, y + spring * h + 0.125 * spring, 0.086, r * 0.61, 0.027, 0.026);
    }
  for (const s of [-1, 1]) F.add(M.bronze, new THREE.TorusGeometry(0.066, 0.015, 6, 16), s * 0.19, y + 1.03, 0.12);
}
function roundel(F, M, u, y, r) {
  const A = metals(M);
  F.add(A.glass, new THREE.CircleGeometry(r, 40), u, y, 0.024);
  for (const scale of [1, 0.87, 0.26])
    F.add(M.dressed, new THREE.TorusGeometry(r * scale, scale === 1 ? 0.095 : 0.045, 6, 44), u, y, 0.092);
  for (let j = 0; j < 10; j++) {
    const a = (2 * Math.PI * j) / 10,
      ox = Math.cos(a) * r * 0.54,
      oy = Math.sin(a) * r * 0.54;
    const g = new THREE.TorusGeometry(r * 0.15, 0.027, 5, 16).scale(1, 2.03, 1).rotateZ(a - Math.PI / 2);
    F.add(M.dressed, g, u + ox, y + oy, 0.1);
  }
}
function naveFace(F, M, w) {
  portal(F, M, 0.06, 1.14, 1.91);
  roundel(F, M, 0, 5.93, 0.92);
  for (const s of [-1, 1]) {
    F.box(M.dressed, s * w * 0.42, 3.96, 0.07, 0.33, 7.9, 0.19);
    F.box(M.dressed, s * w * 0.42, 0.29, 0.12, 0.65, 0.53, 0.27);
  }
  for (const y of [3.83, 7.75]) F.box(M.dressed, 0, y, 0.12, w, 0.15, 0.25);
}
function bellTower(b, M, tx, z, th, m) {
  const A = metals(M),
    r = 2.2,
    base = th - 3.55;
  // The tower body remains a single solid. The belfry above it is open on all sides.
  b.box(A.brick, tx, base / 2, z, 2 * r, base, 2 * r, { collide: false });
  b.collider(tx - r, 0, z - r, tx + r, th, z + r, { surface: 'stone' });
  towerDress(b, M, tx, z, r, base, m);
  for (const h of [0.32, base - 0.5, base - 0.08, th - 0.08, th + 0.19])
    cornice(b, M.dressed, tx, z, 4.4, 4.4, h, h > th ? 0.21 : 0.13, 0.17);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      b.box(M.dressed, tx + sx * 1.88, base + 1.75, z + sz * 1.88, 0.64, 3.55, 0.64, { collide: false });
      b.box(M.dressed, tx + sx * 2.13, base / 2, z + sz * 2.13, 0.21, base, 0.21, { collide: false });
    }
  for (let j = 0; j < 4; j++) {
    const a = (j * Math.PI) / 2,
      F = facade(b, tx + Math.sin(a) * r, z + Math.cos(a) * r, a);
    const dy = base + 1.93;
    F.box(M.dressed, 0, base + 0.96, -0.08, 0.25, 1.93, 0.27);
    F.box(M.dressed, 0, dy, -0.08, 0.45, 0.18, 0.41);
    for (const s of [-1, 1]) archStones(F, M, s * 0.88, dy, -0.28, 0.738, 0.22, 0.33, 11);
    F.box(A.ochre, 0, th - 0.39, -0.14, 4.4, 0.78, 0.31);
    F.add(M.bronze, new THREE.TorusGeometry(0.91, 0.07, 7, 48), 0, base - 2.1, 0.09);
    inscription(b, 'clock', ...F.point(0, base - 2.1, 0.096), 1.78, 1.78, a, true);
    for (let k = -4; k <= 4; k++) F.box(M.dressed, k * 0.47, th - 0.36, 0.073, 0.18, 0.26, 0.22);
  }
  b.add(M.darkWood, place(cylGeo(0.09, 0.09, 3.25, 12), tx, base + 1.9, z));
  b.add(
    M.bronze,
    place(
      turnProfile(
        [
          [0.56, 0],
          [0.65, 0.07],
          [0.65, 0.13],
          [0.5, 0.24],
          [0.37, 0.57],
          [0.33, 0.74],
          [0.17, 0.8],
        ],
        24
      ),
      tx,
      base + 0.62,
      z
    )
  );
  b.box(M.dressed, tx, th + 0.17, z, 4.74, 0.31, 4.74, { collide: false });
  const roofH = m > 0 ? 3.35 : 1.3;
  const cap = new THREE.ConeGeometry(3.5, roofH, 4).rotateY(Math.PI / 4);
  b.add(m > 0 ? M.roof : A.lead, place(cap, tx, th + 0.32 + roofH / 2, z));
  if (m < 0) {
    b.add(
      A.lead,
      place(
        turnProfile(
          [
            [0.64, 0],
            [0.49, 0.18],
            [0.4, 0.77],
            [0.29, 1.06],
            [0.06, 1.3],
          ],
          12
        ),
        tx,
        th + 1.49,
        z
      )
    );
  }
  const fin = th + (m > 0 ? 3.67 : 2.8);
  b.add(M.iron, rodGeo(tx, fin, z, tx, fin + 1.12, z, 0.035));
  b.add(M.iron, rodGeo(tx - 0.24, fin + 0.81, z, tx + 0.24, fin + 0.81, z, 0.028));
}
export function church(b, M, x, z, w, d, h, m) {
  const A = metals(M),
    wall = m > 0 ? M.stone : A.ochre;
  b.box(wall, x, h / 2, z, w, h, d, { surface: 'stone', c: 0.04 });
  roof(b, M, x, z, w + 0.62, d + 0.58, h, h * 0.4375, true, wall);
  const tx = x - m * (w / 2 + 2.2);
  bellTower(b, M, tx, z, h * 2.1, m);
  // Four clear storm panes in the belfry, three leaded lights in the nave.
  // Preserve the breakable IDs and impact planes of the original churches.
  const storm = stormGlass(M);
  for (const [ox, oz] of [
    [0, -2.21],
    [0, 2.21],
    [-2.21, 0],
    [2.21, 0],
  ]) {
    const w = ox ? 0.04 : 1.2,
      d = ox ? 1.2 : 0.04,
      y = h * 2.1 - 2.4;
    const pg = b.box(storm, tx + ox, y, z + oz, w, 2, d, { collide: false });
    registryOf(b)?.pane(tx + ox, y, z + oz, w, 2, d, storm, pg);
  }
  for (let j = -1; j <= 1; j++) {
    const px = x + j * w * 0.28,
      pz = z - m * (d / 2 + 0.01);
    const pane = b.box(M.sash, px, h * 0.55, pz, 1.1, 3, 0.04, { collide: false });
    const uv = pane.attributes.uv,
      pos = pane.attributes.position;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (pos.getX(k) - px) / 1.1 + 0.5, (pos.getY(k) - h * 0.55) / 3 + 0.5);
  }
  naveFace(facade(b, x + m * (w / 2 + 0.006), z, (m * Math.PI) / 2), M, d);
  // The gable behind the campanile: the tower hides its middle, so it carries the same dressed pilasters,
  // base blocks, string courses and top cornice as the nave sides; the strips either side of the shaft read
  // as the church's end wall and not a blank box.
  {
    const E = facade(b, x - m * (w / 2 + 0.006), z, (-m * Math.PI) / 2);
    for (const s of [-1, 1]) {
      E.box(M.dressed, s * d * 0.42, 3.96, 0.07, 0.33, 7.9, 0.19);
      E.box(M.dressed, s * d * 0.42, 0.29, 0.12, 0.65, 0.53, 0.27);
    }
    for (const y of [3.83, 7.75]) E.box(M.dressed, 0, y, 0.12, d, 0.15, 0.25);
    E.box(M.dressed, 0, 7.98, 0.09, d + 0.35, 0.21, 0.32);
  }
  for (const s of [-1, 1]) {
    const F = facade(b, x, z + (s * d) / 2, s > 0 ? 0 : Math.PI);
    const bay = w * (s === -m ? 0.28 : 0.33);
    for (const u of [-bay, 0, bay]) {
      if (u === 0 && s === m) {
        portal(F, M, 0.03, 1, 1.87);
        roundel(F, M, 0, 5.64, 0.64);
      } else {
        fill(F, A.glass, u, 2.9, 0.018, 0.53, 2.12);
        archStones(F, M, u, 5.02, 0.018, 0.53, 0.18, 0.14, 11);
        jambs(F, M, u, 2.9, 0.53, 2.12, 0.16, 0.1);
        F.box(M.bronze, u, 4.16, 0.06, 0.036, 2.53, 0.025);
        for (const hh of [3.46, 4.21, 4.9]) F.box(M.bronze, u, hh, 0.064, 0.99, 0.033, 0.024);
      }
    }
    for (const u of [-5.79, -2.04, 2.04, 5.79]) {
      F.box(M.dressed, u, 3.92, 0.075, 0.29, 7.82, 0.18);
      F.box(M.dressed, u, 0.45, 0.1, 0.49, 0.86, 0.25);
      F.box(M.dressed, u, 7.52, 0.1, 0.51, 0.23, 0.27);
    }
    for (let j = 0; j < 24; j++) F.box(M.dressed, (j - 11.5) * 0.49, 7.81, 0.1, 0.19, 0.2, 0.23);
    F.box(M.dressed, 0, 7.98, 0.09, w + 0.35, 0.21, 0.32);
  }
}
